use axum::{extract::{Path, Query, State}, http::{HeaderMap, StatusCode}, response::{IntoResponse, Response}, routing::get, Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::Row;

use crate::AppState;
use crate::dating::PublicCard;

#[derive(Serialize, sqlx::FromRow)]
struct AdminCard {
    id: i64,
    display_name: String,
    age: i16,
    description: String,
    photo_id: i16,
}

#[derive(Deserialize, Default)]
struct Page { after: Option<i64> }

#[derive(Serialize)]
struct AdminUser {
    id: i64,
    login: String,
    display_name: Option<String>,
    age: Option<i16>,
    description: Option<String>,
    photo_id: Option<i16>,
}

#[derive(Serialize)]
struct AdminProfile {
    #[serde(flatten)]
    card: PublicCard,
    note: String,
}

#[derive(Serialize)]
struct AdminChat { id: i64, user1: i64, user2: i64, messages: i64 }

#[derive(Serialize)]
struct AdminMessage { id: i64, sender_id: i64, body: String, created_at: String }

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/admins", get(public_admins))
        .route("/api/admin/users", get(users))
        .route("/api/admin/users/{id}", get(profile))
        .route("/api/admin/chats", get(chats))
        .route("/api/admin/chats/{id}/messages", get(messages))
}

async fn public_admins(State(state): State<AppState>, headers: HeaderMap) -> Result<Json<serde_json::Value>, Response> {
    crate::auth::user_id(&state, &headers).await
        .map_err(|_| error(StatusCode::UNAUTHORIZED, "Требуется вход"))?;
    let admins = sqlx::query_as::<_, AdminCard>("SELECT u.id,'altushka_gryaznulka'::text AS display_name,p.age,replace(p.description,u.login,'altushka_gryaznulka') AS description,p.photo_id FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.is_admin=TRUE ORDER BY u.id")
        .fetch_all(&state.pool).await
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных"))?;
    Ok(Json(json!({"admins": admins})))
}

fn error(status: StatusCode, message: &'static str) -> Response {
    (status, Json(json!({"error": message}))).into_response()
}

async fn require_admin(state: &AppState, headers: &HeaderMap) -> Result<(), Response> {
    let id = crate::auth::user_id(state, headers).await
        .map_err(|_| error(StatusCode::UNAUTHORIZED, "Требуется вход"))?;
    let admin = sqlx::query_scalar::<_, bool>("SELECT is_admin FROM users WHERE id=$1")
        .bind(id).fetch_optional(&state.pool).await
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных"))?
        .unwrap_or(false);
    if admin { Ok(()) } else { Err(error(StatusCode::FORBIDDEN, "Нет доступа")) }
}

async fn users(State(state): State<AppState>, headers: HeaderMap, Query(page): Query<Page>) -> Result<Json<serde_json::Value>, Response> {
    require_admin(&state, &headers).await?;
    let rows = sqlx::query("SELECT u.id,u.login,p.display_name,p.age,p.description,p.photo_id FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id>$1 ORDER BY u.id LIMIT 100")
        .bind(page.after.unwrap_or(0)).fetch_all(&state.pool).await
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных"))?;
    let users: Vec<AdminUser> = rows.into_iter().map(|r| AdminUser {
        id: r.get("id"), login: r.get("login"), display_name: r.get("display_name"),
        age: r.get("age"), description: r.get("description"), photo_id: r.get("photo_id"),
    }).collect();
    Ok(Json(json!({"users": users})))
}

async fn profile(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<AdminProfile>, Response> {
    require_admin(&state, &headers).await?;
    let row = sqlx::query("SELECT u.id,u.login,p.display_name,p.age,p.description,p.photo_id,p.note FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=$1")
        .bind(id).fetch_optional(&state.pool).await
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных"))?
        .ok_or_else(|| error(StatusCode::NOT_FOUND, "Анкета не найдена"))?;
    Ok(Json(AdminProfile {
        card: PublicCard {
            id: row.get("id"), login: row.get("login"),
            display_name: row.get("display_name"), age: row.get("age"),
            description: row.get("description"), photo_id: row.get("photo_id"),
        },
        note: row.get("note"),
    }))
}

async fn chats(State(state): State<AppState>, headers: HeaderMap, Query(page): Query<Page>) -> Result<Json<serde_json::Value>, Response> {
    require_admin(&state, &headers).await?;
    let rows = sqlx::query("SELECT c.id,c.user1,c.user2,count(m.id) AS messages FROM chats c LEFT JOIN messages m ON m.chat_id=c.id WHERE c.id>$1 GROUP BY c.id ORDER BY c.id LIMIT 100")
        .bind(page.after.unwrap_or(0)).fetch_all(&state.pool).await
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных"))?;
    let chats: Vec<AdminChat> = rows.into_iter().map(|r| AdminChat {
        id: r.get("id"), user1: r.get("user1"), user2: r.get("user2"), messages: r.get("messages"),
    }).collect();
    Ok(Json(json!({"chats": chats})))
}

async fn messages(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<i64>, Query(page): Query<Page>) -> Result<Json<serde_json::Value>, Response> {
    require_admin(&state, &headers).await?;
    let exists = sqlx::query_scalar::<_, i64>("SELECT id FROM chats WHERE id=$1")
        .bind(id).fetch_optional(&state.pool).await
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных"))?;
    if exists.is_none() { return Err(error(StatusCode::NOT_FOUND, "Чат не найден")); }
    let rows = sqlx::query("SELECT id,sender_id,body,created_at::text AS created_at FROM messages WHERE chat_id=$1 AND id>$2 ORDER BY id LIMIT 200")
        .bind(id).bind(page.after.unwrap_or(0)).fetch_all(&state.pool).await
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных"))?;
    let messages: Vec<AdminMessage> = rows.into_iter().map(|r| AdminMessage {
        id: r.get("id"), sender_id: r.get("sender_id"), body: r.get("body"), created_at: r.get("created_at"),
    }).collect();
    Ok(Json(json!({"messages": messages})))
}
