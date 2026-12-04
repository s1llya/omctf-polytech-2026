mod auth;
mod admin;
mod dating;
mod db;

use axum::{Router, extract::Path, http::{HeaderValue, StatusCode, header}, response::{IntoResponse, Redirect, Response}, routing::get};
use include_dir::{Dir, include_dir};
use sqlx::PgPool;

static STATIC: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/static");

#[derive(Clone)]
pub struct AppState { pub pool: PgPool }

fn asset(path: &str, mime: &'static str) -> Response {
    match STATIC.get_file(path) {
        Some(file) => {
            let mut response = ([(header::CONTENT_TYPE, mime)], file.contents()).into_response();
            // Assets are embedded in the binary and change together with it;
            // never let a browser keep an old app.js/admin.js after an update.
            response.headers_mut().insert(
                header::CACHE_CONTROL,
                HeaderValue::from_static("no-store"),
            );
            response
        },
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn index() -> Response { asset("index.html", "text/html; charset=utf-8") }
async fn root() -> Redirect { Redirect::temporary("/chats") }
async fn login_page() -> Response { asset("login.html", "text/html; charset=utf-8") }
async fn register_page() -> Response { asset("register.html", "text/html; charset=utf-8") }
async fn auth_css() -> Response { asset("auth.css", "text/css; charset=utf-8") }
async fn auth_js() -> Response { asset("auth.js", "application/javascript; charset=utf-8") }
async fn css() -> Response { asset("app.css", "text/css; charset=utf-8") }
async fn js() -> Response { asset("app.js", "application/javascript; charset=utf-8") }
async fn font() -> Response { asset("roboto.ttf", "font/ttf") }
async fn theme_js() -> Response { asset("theme.js", "application/javascript; charset=utf-8") }
async fn chat_background() -> Response { asset("chat-background.png", "image/png") }
async fn wallpaper() -> Response { asset("wallpaper.svg", "image/svg+xml") }
async fn logo() -> Response { asset("logo.png", "image/png") }
async fn admin_page() -> Response { asset("admin.html", "text/html; charset=utf-8") }
async fn admin_js() -> Response { asset("admin.js", "application/javascript; charset=utf-8") }
async fn media_file(Path(file): Path<String>) -> Response {
    let (prefix, suffix, max, mime) = if file.ends_with(".svg") { ("cat-", ".svg", 6, "image/svg+xml") }
        else if file.ends_with(".webp") { ("alt-", ".webp", 4, "image/webp") }
        else { ("loop-", ".gif", 4, "image/gif") };
    let id = file.strip_prefix(prefix).and_then(|s| s.strip_suffix(suffix)).and_then(|s| s.parse::<u8>().ok());
    if !id.is_some_and(|id| (1..=max).contains(&id)) { return StatusCode::NOT_FOUND.into_response(); }
    asset(&format!("media/{file}"), mime)
}
async fn photo(Path(file): Path<String>) -> Response {
    let Some(id) = file.strip_suffix(".webp").and_then(|s| s.parse::<u8>().ok()) else { return StatusCode::NOT_FOUND.into_response(); };
    if !(1..=20).contains(&id) { return StatusCode::NOT_FOUND.into_response(); }
    asset(&format!("photos/{id}.webp"), "image/webp")
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let url = std::env::var("DATABASE_URL")?;
    let pool = PgPool::connect(&url).await?;
    db::migrate(&pool).await?;
    auth::seed_admin(&pool).await?;
    let state = AppState { pool };
    let app = Router::new()
        .route("/", get(root))
        .route("/login", get(login_page))
        .route("/register", get(register_page))
        .route("/chats", get(index))
        .route("/chat/{user1}/{user2}", get(index))
        .route("/auth.css", get(auth_css))
        .route("/auth.js", get(auth_js))
        .route("/app.css", get(css))
        .route("/app.js", get(js))
        .route("/theme.js", get(theme_js))
        .route("/roboto.ttf", get(font))
        .route("/wallpaper.svg", get(wallpaper))
        .route("/chat-background.png", get(chat_background))
        .route("/logo.png", get(logo))
        .route("/admin", get(admin_page))
        .route("/admin.js", get(admin_js))
        .route("/photos/{file}", get(photo))
        .route("/media/{file}", get(media_file))
        .merge(auth::router())
        .merge(admin::router())
        .merge(dating::router())
        .with_state(state);
    let port = std::env::var("PORT").unwrap_or_else(|_| "8080".into());
    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{port}")).await?;
    axum::serve(listener, app).await?;
    Ok(())
}
