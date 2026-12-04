use axum::{extract::{Path, Query, State}, http::{HeaderMap, StatusCode}, response::{IntoResponse, Response}, routing::{get, post}, Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgPool};

use crate::AppState;

type ApiResult<T> = Result<Json<T>, Response>;
fn error(status: StatusCode, message: &str) -> Response { (status, Json(json!({"error": message}))).into_response() }
fn db_error(_: sqlx::Error) -> Response { error(StatusCode::INTERNAL_SERVER_ERROR, "Ошибка базы данных") }
async fn current(state: &AppState, headers: &HeaderMap) -> Result<i64, Response> {
    crate::auth::user_id(state, headers).await.map_err(|_| error(StatusCode::UNAUTHORIZED, "Войдите в аккаунт"))
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct PublicCard { pub id: i64, pub login: String, pub display_name: String, pub age: i16, pub description: String, pub photo_id: i16 }
#[derive(Serialize, FromRow)]
struct FeedCard { id: i64, display_name: String, age: i16, description: String, photo_id: i16 }
#[derive(Serialize)]
struct FeedResponse { card: Option<FeedCard>, exhausted: bool }
#[derive(Deserialize, Default)]
struct FeedQuery { seen: Option<String> }
#[derive(Deserialize)]
struct SkipRequest { seen: Vec<i64> }
#[derive(Serialize)]
struct ChatItem { user1: i64, user2: i64, other: PublicCard }
#[derive(Serialize)]
struct ChatResponse { chat: ChatItem }
#[derive(Serialize)]
struct ChatsResponse { chats: Vec<ChatItem> }
#[derive(Deserialize, Default)]
struct MessagesQuery { after: Option<i64> }
#[derive(Serialize, FromRow)]
struct Message { id: i64, sender_id: i64, body: String, created_at: String }
#[derive(Serialize)]
struct MessagesResponse { messages: Vec<Message> }
#[derive(Deserialize)]
struct SendRequest { body: String }

const CARD_SQL: &str = "SELECT u.id, u.login, p.display_name, p.age, p.description, p.photo_id FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=$1";

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/feed", get(feed))
        .route("/api/skip", post(skip))
        .route("/api/cards/{id}", get(card))
        .route("/api/hearts/{id}", post(heart))
        .route("/api/chats", get(chats))
        .route("/api/chat/{user1}/{user2}/messages", get(messages).post(send_message))
}

fn parse_seen(raw: Option<String>) -> Result<Vec<i64>, Response> {
    let mut ids = Vec::new();
    if let Some(raw) = raw {
        if raw.len() > 20000 { return Err(error(StatusCode::BAD_REQUEST, "Слишком длинный список")); }
        for part in raw.split(',').filter(|p| !p.is_empty()) {
            let id = part.parse::<i64>().map_err(|_| error(StatusCode::BAD_REQUEST, "Некорректный ID"))?;
            if id < 1 { return Err(error(StatusCode::BAD_REQUEST, "Некорректный ID")); }
            ids.push(id);
        }
    }
    Ok(ids)
}
async fn next_card(pool: &PgPool, viewer: i64, seen: Vec<i64>) -> Result<FeedResponse, Response> {
    if seen.len() > 2000 { return Err(error(StatusCode::BAD_REQUEST, "Слишком длинный список")); }
    let previous = seen.last().copied().unwrap_or(0);
    let card = sqlx::query_as::<_, FeedCard>("SELECT u.id, p.display_name, p.age, p.description, p.photo_id
        FROM users u JOIN profiles p ON p.user_id=u.id
        WHERE u.id<>$1 AND NOT (u.id = ANY($2::bigint[]))
        ORDER BY CASE WHEN EXISTS (
            SELECT 1 FROM profiles prev WHERE prev.user_id=$3 AND prev.photo_id=p.photo_id
            AND NOT EXISTS (SELECT 1 FROM avatars a WHERE a.user_id IN (u.id,$3))
        ) THEN 1 ELSE 0 END, u.id DESC LIMIT 1")
        .bind(viewer).bind(seen).bind(previous).fetch_optional(pool).await.map_err(db_error)?;
    Ok(FeedResponse { exhausted: card.is_none(), card })
}
async fn feed(State(state): State<AppState>, headers: HeaderMap, Query(query): Query<FeedQuery>) -> ApiResult<FeedResponse> {
    let viewer = current(&state, &headers).await?;
    Ok(Json(next_card(&state.pool, viewer, parse_seen(query.seen)?).await?))
}
async fn skip(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<SkipRequest>) -> ApiResult<FeedResponse> {
    let viewer = current(&state, &headers).await?;
    Ok(Json(next_card(&state.pool, viewer, req.seen).await?))
}
async fn card(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> ApiResult<PublicCard> {
    current(&state, &headers).await?;
    if id.len() > 4096 { return Err(error(StatusCode::BAD_REQUEST, "Слишком длинный ID")); }
    // Intentional CTF weakness: ID expressions are interpolated into a six-column SELECT.
    // Keep CARD_SQL parameterized for hearts and other ordinary card reads.
    let query = format!("SELECT u.id, u.login, p.display_name, p.age, p.description, p.photo_id FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id={id}");
    let found = sqlx::query_as::<_, PublicCard>(&query).fetch_optional(&state.pool).await.map_err(db_error)?;
    found.map(Json).ok_or_else(|| error(StatusCode::NOT_FOUND, "Анкета не найдена"))
}
async fn heart(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> ApiResult<ChatResponse> {
    let viewer = current(&state, &headers).await?;
    if id == viewer { return Err(error(StatusCode::BAD_REQUEST, "Нельзя открыть чат с собой")); }
    let other = sqlx::query_as::<_, PublicCard>(CARD_SQL).bind(id).fetch_optional(&state.pool).await.map_err(db_error)?
        .ok_or_else(|| error(StatusCode::NOT_FOUND, "Анкета не найдена"))?;
    let (user1, user2) = if viewer < id { (viewer, id) } else { (id, viewer) };
    sqlx::query("INSERT INTO chats (user1,user2) VALUES ($1,$2) ON CONFLICT (user1,user2) DO NOTHING")
        .bind(user1).bind(user2).execute(&state.pool).await.map_err(db_error)?;
    Ok(Json(ChatResponse { chat: ChatItem { user1, user2, other } }))
}
async fn chats(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<ChatsResponse> {
    let viewer = current(&state, &headers).await?;
    let rows = sqlx::query_as::<_, (i64, i64, i64, String, String, i16, String, i16)>(
        "SELECT c.user1,c.user2,u.id,u.login,p.display_name,p.age,p.description,p.photo_id FROM chats c JOIN users u ON u.id=CASE WHEN c.user1=$1 THEN c.user2 ELSE c.user1 END JOIN profiles p ON p.user_id=u.id WHERE c.user1=$1 OR c.user2=$1 ORDER BY c.id DESC")
        .bind(viewer).fetch_all(&state.pool).await.map_err(db_error)?;
    Ok(Json(ChatsResponse { chats: rows.into_iter().map(|(user1,user2,id,login,display_name,age,description,photo_id)| ChatItem {user1,user2,other:PublicCard{id,login,display_name,age,description,photo_id}}).collect() }))
}
async fn chat_id(pool: &PgPool, viewer: i64, a: i64, b: i64) -> Result<i64, Response> {
    if a < 1 || b < 1 || a == b || (viewer != a && viewer != b) { return Err(error(StatusCode::FORBIDDEN, "Нет доступа к переписке")); }
    let (user1,user2) = if a < b {(a,b)} else {(b,a)};
    sqlx::query_scalar::<_, i64>("SELECT id FROM chats WHERE user1=$1 AND user2=$2")
        .bind(user1).bind(user2).fetch_optional(pool).await.map_err(db_error)?
        .ok_or_else(|| error(StatusCode::FORBIDDEN, "Нет доступа к переписке"))
}
async fn messages(State(state): State<AppState>, headers: HeaderMap, Path((a,b)): Path<(i64,i64)>, Query(q): Query<MessagesQuery>) -> ApiResult<MessagesResponse> {
    let viewer = current(&state, &headers).await?;
    let id = chat_id(&state.pool, viewer, a, b).await?;
    let after = q.after.unwrap_or(0);
    if after < 0 { return Err(error(StatusCode::BAD_REQUEST, "Некорректный ID сообщения")); }
    let messages = sqlx::query_as::<_, Message>("SELECT id,sender_id,body,created_at::text AS created_at FROM messages WHERE chat_id=$1 AND id>$2 ORDER BY id LIMIT 200")
        .bind(id).bind(after).fetch_all(&state.pool).await.map_err(db_error)?;
    Ok(Json(MessagesResponse { messages }))
}
async fn send_message(State(state): State<AppState>, headers: HeaderMap, Path((a,b)): Path<(i64,i64)>, Json(req): Json<SendRequest>) -> ApiResult<Message> {
    let viewer = current(&state, &headers).await?;
    let id = chat_id(&state.pool, viewer, a, b).await?;
    let body = req.body.trim();
    if body.is_empty() || body.chars().count() > 4000 { return Err(error(StatusCode::BAD_REQUEST, "Сообщение должно содержать от 1 до 4000 символов")); }
    // Serialize sends per chat so polling by ID cannot skip a late commit.
    let mut tx = state.pool.begin().await.map_err(db_error)?;
    sqlx::query("SELECT id FROM chats WHERE id=$1 FOR UPDATE")
        .bind(id).execute(&mut *tx).await.map_err(db_error)?;
    let message = sqlx::query_as::<_, Message>("INSERT INTO messages (chat_id,sender_id,body) VALUES ($1,$2,$3) RETURNING id,sender_id,body,created_at::text AS created_at")
        .bind(id).bind(viewer).bind(body).fetch_one(&mut *tx).await.map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(message))
}
