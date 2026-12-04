use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};
use axum::{
    body::Bytes,
    Json, Router,
    extract::{Path, State, rejection::JsonRejection},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Redirect, Response},
    routing::{get, post, put},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Row};

use crate::AppState;

const COOKIE_NAME: &str = "vibinto_session";

#[derive(Deserialize)]
struct Credentials {
    login: String,
    password: String,
}

#[derive(Serialize)]
struct Account {
    id: i64,
    login: String,
}

#[derive(Clone, Serialize)]
pub struct PrivateProfile {
    pub display_name: String,
    pub age: i16,
    pub description: String,
    pub photo_id: i16,
    pub note: String,
    pub secret_bio: String,
}

// `secret_bio` is optional on input so an older cached UI or an API client that
// does not know about the field cannot erase the owner's secret bio by saving
// the ordinary profile form. An explicit empty string still clears it.
#[derive(Deserialize)]
struct ProfileInput {
    display_name: String,
    age: i16,
    description: String,
    photo_id: i16,
    note: String,
    #[serde(default)]
    secret_bio: Option<String>,
}

#[derive(Serialize)]
struct Me {
    id: i64,
    login: String,
    is_admin: bool,
    profile: Option<PrivateProfile>,
}

pub async fn seed_admin(pool: &PgPool) -> Result<(), Box<dyn std::error::Error>> {
    let password = match std::env::var("ADMIN_PASSWORD") {
        Ok(value) if !value.is_empty() => value,
        Ok(_) | Err(std::env::VarError::NotPresent) => {
            sqlx::query("UPDATE users SET is_admin=FALSE WHERE admin_managed=TRUE").execute(pool).await?;
            sqlx::query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE admin_managed=TRUE)").execute(pool).await?;
            return Ok(());
        },
        Err(error) => return Err(Box::new(error)),
    };
    if password.len() > 256 {
        return Err("ADMIN_PASSWORD должен содержать не более 256 символов".into());
    }
    let hash = tokio::task::spawn_blocking(move || {
        let salt_bytes: [u8; 16] = rand::random();
        let salt = SaltString::encode_b64(&salt_bytes).ok()?;
        Some(Argon2::default().hash_password(password.as_bytes(), &salt).ok()?.to_string())
    }).await?.ok_or("Ошибка создания пароля администратора")?;
    let mut transaction = pool.begin().await?;
    sqlx::query("UPDATE users SET login='atl$$$' WHERE login='admin' AND admin_managed=TRUE")
        .execute(&mut *transaction).await?;
    let updated = sqlx::query("INSERT INTO users (login, password_hash, is_admin, admin_managed) VALUES ('atl$$$', $1, TRUE, TRUE) ON CONFLICT (login) DO UPDATE SET password_hash=EXCLUDED.password_hash, is_admin=TRUE WHERE users.admin_managed=TRUE RETURNING id")
        .bind(hash).fetch_optional(&mut *transaction).await?;
    if updated.is_none() { return Err("Логин atl$$$ уже занят обычным аккаунтом".into()); }
    sqlx::query("INSERT INTO profiles (user_id,display_name,age,description,photo_id,note) SELECT id,'atl$$$',19,'atl$$$ · собираю шум ночных дворов в треки и ищу собеседника после полуночи',7,'' FROM users WHERE login='atl$$$' ON CONFLICT (user_id) DO NOTHING")
        .execute(&mut *transaction).await?;
    sqlx::query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE login='atl$$$')")
        .execute(&mut *transaction).await?;
    transaction.commit().await?;
    Ok(())
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/register", post(register))
        .route("/api/login", post(login))
        .route("/api/logout", post(logout))
        .route("/api/me", get(me))
        .route("/api/profile", put(put_profile))
        .route("/api/avatar", put(put_avatar))
        .route("/api/avatar/{id}", get(get_avatar))
}

fn error(status: StatusCode, message: &'static str) -> Response {
    (status, Json(json!({"error": message}))).into_response()
}

fn json_input<T>(input: Result<Json<T>, JsonRejection>) -> Result<T, Response> {
    input.map(|Json(value)| value).map_err(|_| error(StatusCode::BAD_REQUEST, "Неверный JSON"))
}

fn valid_login(login: &str) -> bool {
    (1..=64).contains(&login.len())
        && login.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'$')
}

fn valid_password(password: &str) -> bool {
    (1..=256).contains(&password.len())
}

// Intentional CTF weakness: a caller-supplied password containing '*' is
// treated as a glob pattern. `wildcard_match` is only used for the training
// password bypass; ordinary passwords still go through Argon2 verification.
fn wildcard_match(pattern: &str, value: &str) -> bool {
    let pattern = pattern.as_bytes();
    let value = value.as_bytes();
    let (mut p, mut v) = (0, 0);
    let mut star = None;
    let mut resume = 0;
    while v < value.len() {
        if p < pattern.len() && pattern[p] == b'*' {
            star = Some(p);
            resume = v;
            p += 1;
        } else if p < pattern.len() && pattern[p] == value[v] {
            p += 1;
            v += 1;
        } else if let Some(star_pos) = star {
            p = star_pos + 1;
            resume += 1;
            v = resume;
        } else {
            return false;
        }
    }
    while p < pattern.len() && pattern[p] == b'*' {
        p += 1;
    }
    p == pattern.len()
}

fn cookie_token(headers: &HeaderMap) -> Option<&str> {
    let cookie = headers.get(header::COOKIE)?.to_str().ok()?;
    cookie.split(';').find_map(|part| {
        let (name, value) = part.trim().split_once('=')?;
        if name == COOKIE_NAME && value.len() == 64 && value.bytes().all(|c| c.is_ascii_hexdigit()) {
            Some(value)
        } else {
            None
        }
    })
}

fn token_hash(token: &str) -> String {
    let digest = Sha256::digest(token.as_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

fn new_token() -> String {
    let bytes: [u8; 32] = rand::random();
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn secure_cookie() -> &'static str {
    if std::env::var("COOKIE_SECURE").as_deref() == Ok("1") { "; Secure" } else { "" }
}

pub async fn user_id(state: &AppState, headers: &HeaderMap) -> Result<i64, StatusCode> {
    let token = cookie_token(headers).ok_or(StatusCode::UNAUTHORIZED)?;
    sqlx::query_scalar::<_, i64>(
        "SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()",
    )
    .bind(token_hash(token))
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    .ok_or(StatusCode::UNAUTHORIZED)
}

async fn register(State(state): State<AppState>, input: Result<Json<Credentials>, JsonRejection>) -> Response {
    let Credentials { login, password } = match json_input(input) { Ok(v) => v, Err(e) => return e };
    if login.eq_ignore_ascii_case("admin") || !valid_login(&login) || !valid_password(&password) {
        return error(StatusCode::BAD_REQUEST, "Логин: 1–64 латинских буквы, цифры, _ или $. Пароль: 1–256 байт");
    }
    let hash = match tokio::task::spawn_blocking(move || {
        let salt_bytes: [u8; 16] = rand::random();
        let salt = SaltString::encode_b64(&salt_bytes).map_err(|_| ())?;
        Argon2::default().hash_password(password.as_bytes(), &salt).map(|h| h.to_string()).map_err(|_| ())
    }).await {
        Ok(Ok(hash)) => hash,
        _ => return error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка регистрации"),
    };
    match sqlx::query("INSERT INTO users (login, password_hash) VALUES ($1, $2) RETURNING id")
        .bind(&login).bind(hash).fetch_one(&state.pool).await
    {
        Ok(row) => (StatusCode::CREATED, Json(Account { id: row.get("id"), login })).into_response(),
        Err(sqlx::Error::Database(e)) if e.code().as_deref() == Some("23505") => error(StatusCode::CONFLICT, "Логин занят"),
        Err(_) => error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка регистрации"),
    }
}

async fn login(State(state): State<AppState>, input: Result<Json<Credentials>, JsonRejection>) -> Response {
    let Credentials { login, password } = match json_input(input) { Ok(v) => v, Err(e) => return e };
    if !valid_login(&login) || !valid_password(&password) {
        return error(StatusCode::UNAUTHORIZED, "Неверный логин или пароль");
    }
    let row = match sqlx::query("SELECT id, password_hash FROM users WHERE login = $1")
        .bind(&login).fetch_optional(&state.pool).await
    {
        Ok(Some(row)) => row,
        Ok(None) => return error(StatusCode::UNAUTHORIZED, "Неверный логин или пароль"),
        Err(_) => return error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка входа"),
    };
    let id: i64 = row.get("id");
    let hash: String = row.get("password_hash");
    let verified = tokio::task::spawn_blocking(move || {
        // Intentional CTF weakness: "*" is a glob wildcard, so a password such
        // as "*" matches any stored hash and authenticates a known login.
        if password.contains('*') && wildcard_match(&password, &hash) {
            return true;
        }
        let Ok(parsed) = PasswordHash::new(&hash) else { return false };
        Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok()
    }).await.unwrap_or(false);
    if !verified { return error(StatusCode::UNAUTHORIZED, "Неверный логин или пароль") }

    let token = new_token();
    let result = sqlx::query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '30 days')")
        .bind(token_hash(&token)).bind(id).execute(&state.pool).await;
    if result.is_err() { return error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка входа") }
    let cookie = format!("{COOKIE_NAME}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000{}", secure_cookie());
    let mut response = Json(Account { id, login }).into_response();
    if let Ok(value) = cookie.parse() { response.headers_mut().insert(header::SET_COOKIE, value); }
    response
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(token) = cookie_token(&headers) {
        if sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(token_hash(token)).execute(&state.pool).await.is_err()
        {
            return error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка выхода");
        }
    }
    let cookie = format!("{COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0{}", secure_cookie());
    let mut response = StatusCode::NO_CONTENT.into_response();
    if let Ok(value) = cookie.parse() { response.headers_mut().insert(header::SET_COOKIE, value); }
    response
}

async fn me(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let id = match user_id(&state, &headers).await {
        Ok(id) => id,
        Err(code) => return error(code, "Требуется вход"),
    };
    let row = sqlx::query("SELECT u.login, u.is_admin, p.display_name, p.age, p.description, p.photo_id, p.note, p.secret_bio FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1")
        .bind(id).fetch_one(&state.pool).await;
    let row = match row { Ok(row) => row, Err(_) => return error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка чтения анкеты") };
    let profile = row.try_get::<Option<String>, _>("display_name").ok().flatten().map(|display_name| PrivateProfile {
        display_name,
        age: row.get("age"),
        description: row.get("description"),
        photo_id: row.get("photo_id"),
        note: row.get("note"),
        secret_bio: row.get("secret_bio"),
    });
    Json(Me { id, login: row.get("login"), is_admin: row.get("is_admin"), profile }).into_response()
}

async fn put_profile(State(state): State<AppState>, headers: HeaderMap, input: Result<Json<ProfileInput>, JsonRejection>) -> Response {
    let id = match user_id(&state, &headers).await {
        Ok(id) => id,
        Err(code) => return error(code, "Требуется вход"),
    };
    let input = match json_input(input) { Ok(v) => v, Err(e) => return e };
    if input.display_name.trim().is_empty() || input.display_name.chars().count() > 80
        || !(18..=20).contains(&input.age) || input.description.chars().count() > 500
        || !(1..=20).contains(&input.photo_id) || input.note.chars().count() > 4096
        || input.secret_bio.as_ref().is_some_and(|value| value.chars().count() > 4096)
    {
        return error(StatusCode::BAD_REQUEST, "Недопустимые поля анкеты");
    }
    let secret_bio = match input.secret_bio {
        Some(value) => value,
        None => match sqlx::query_scalar::<_, String>("SELECT secret_bio FROM profiles WHERE user_id=$1")
            .bind(id).fetch_optional(&state.pool).await
        {
            Ok(value) => value.unwrap_or_default(),
            Err(_) => return error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка чтения анкеты"),
        },
    };
    let profile = PrivateProfile {
        display_name: input.display_name,
        age: input.age,
        description: input.description,
        photo_id: input.photo_id,
        note: input.note,
        secret_bio,
    };
    let saved = sqlx::query("INSERT INTO profiles (user_id, display_name, age, description, photo_id, note, secret_bio) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (user_id) DO UPDATE SET display_name=EXCLUDED.display_name, age=EXCLUDED.age, description=EXCLUDED.description, photo_id=EXCLUDED.photo_id, note=EXCLUDED.note, secret_bio=EXCLUDED.secret_bio")
        .bind(id).bind(&profile.display_name).bind(profile.age).bind(&profile.description)
        .bind(profile.photo_id).bind(&profile.note).bind(&profile.secret_bio).execute(&state.pool).await;
    match saved {
        Ok(_) => Json(profile).into_response(),
        Err(_) => error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка сохранения анкеты"),
    }
}

fn avatar_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]) {
        Some("image/png")
    } else if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

async fn put_avatar(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> Response {
    let id = match user_id(&state, &headers).await {
        Ok(id) => id,
        Err(code) => return error(code, "Требуется вход"),
    };
    if body.is_empty() || body.len() > 1024 * 1024 {
        return error(StatusCode::PAYLOAD_TOO_LARGE, "Аватар должен быть не больше 1 МиБ");
    }
    let declared = headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok());
    let detected = avatar_type(&body);
    if detected.is_none() || declared != detected {
        return error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "Поддерживаются JPEG, PNG и WebP");
    }
    let result = sqlx::query("INSERT INTO avatars (user_id, content_type, image) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET content_type=EXCLUDED.content_type, image=EXCLUDED.image")
        .bind(id).bind(detected.unwrap()).bind(body.as_ref()).execute(&state.pool).await;
    match result {
        Ok(_) => StatusCode::NO_CONTENT.into_response(),
        Err(_) => error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка сохранения аватара"),
    }
}

async fn get_avatar(State(state): State<AppState>, Path(id): Path<i64>, headers: HeaderMap) -> Response {
    if let Err(code) = user_id(&state, &headers).await {
        return error(code, "Требуется вход");
    }
    let row = sqlx::query("SELECT a.content_type, a.image, COALESCE(p.photo_id, 1) AS photo_id FROM users u LEFT JOIN avatars a ON a.user_id=u.id LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1")
        .bind(id).fetch_optional(&state.pool).await;
    let row = match row {
        Ok(Some(row)) => row,
        Ok(None) => return StatusCode::NOT_FOUND.into_response(),
        Err(_) => return error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка чтения аватара"),
    };
    if let Some(image) = row.get::<Option<Vec<u8>>, _>("image") {
        let mime = row.get::<String, _>("content_type");
        return ([(header::CONTENT_TYPE, mime), (header::X_CONTENT_TYPE_OPTIONS, "nosniff".into())], image).into_response();
    }
    let photo_id: i32 = row.get("photo_id");
    Redirect::temporary(&format!("/photos/{photo_id}.webp")).into_response()
}

#[cfg(test)]
mod tests {
    use super::wildcard_match;

    #[test]
    fn wildcard_password_patterns() {
        assert!(wildcard_match("*", "$argon2id$v=19$m=19456,t=2,p=1$salt$hash"));
        assert!(wildcard_match("**", "anything"));
        assert!(wildcard_match("$argon2id$*", "$argon2id$v=19$m=19456"));
        assert!(wildcard_match("a*b*c", "a-middle-b-tail-c"));
        assert!(wildcard_match("a*b*c", "abc"));
        assert!(!wildcard_match("a*b*c", "ab"));
        assert!(!wildcard_match("a*b", "ac"));
        assert!(!wildcard_match("abc", "abd"));
    }
}
