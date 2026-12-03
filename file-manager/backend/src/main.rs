use std::{
    env,
    fs::{self, OpenOptions},
    io::Write,
    path::{Component, Path, PathBuf},
    sync::{Arc, Mutex},
};

use axum::{
    Json, Router,
    body::Body,
    extract::{DefaultBodyLimit, Multipart, Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use tokio_util::io::ReaderStream;

const MAX_UPLOAD_BYTES: usize = 100 * 1024 * 1024;

#[derive(Clone)]
struct AppState {
    root: Arc<PathBuf>,
    token: Arc<str>,
    favorites_file: Arc<PathBuf>,
    favorites: Arc<Mutex<Vec<String>>>,
}

#[derive(Debug)]
struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }

    fn bad_request(message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, message)
    }

    fn internal(message: impl Into<String>) -> Self {
        Self::new(StatusCode::INTERNAL_SERVER_ERROR, message)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(serde_json::json!({ "error": self.message })),
        )
            .into_response()
    }
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct PathQuery {
    path: String,
}

#[derive(Serialize)]
struct DirectoryListing {
    path: String,
    full_path: String,
    entries: Vec<FileEntry>,
}

#[derive(Serialize)]
struct FileEntry {
    name: String,
    path: String,
    full_path: String,
    is_dir: bool,
    size: u64,
    modified: Option<String>,
}

#[derive(Deserialize)]
struct CreateFileRequest {
    path: String,
    name: String,
    content: String,
    #[serde(default = "default_encoding")]
    encoding: String,
}

fn default_encoding() -> String {
    "text".to_owned()
}

#[derive(Deserialize)]
struct CreateDirectoryRequest {
    path: String,
    name: String,
}

#[derive(Deserialize)]
struct FavoriteRequest {
    path: String,
}

fn authorize(headers: &HeaderMap, token: &str) -> Result<(), ApiError> {
    let supplied = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    if supplied == Some(token) {
        Ok(())
    } else {
        Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "A valid bearer token is required.",
        ))
    }
}

fn safe_relative(path: &str) -> Result<PathBuf, ApiError> {
    let mut result = PathBuf::new();
    for component in Path::new(path).components() {
        match component {
            Component::Normal(part) => result.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(ApiError::bad_request(
                    "Path must stay within the configured root.",
                ));
            }
        }
    }
    Ok(result)
}

fn valid_name(name: &str) -> Result<(), ApiError> {
    if name.is_empty()
        || name == "."
        || name == ".."
        || name.contains('/')
        || name.contains('\\')
        || name.contains('\0')
    {
        return Err(ApiError::bad_request(
            "Name must be a single, non-empty file or folder name.",
        ));
    }
    Ok(())
}

fn resolve_existing(root: &Path, relative: &str) -> Result<PathBuf, ApiError> {
    let relative = safe_relative(relative)?;
    let path = root.join(relative);
    let canonical = fs::canonicalize(path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            ApiError::new(StatusCode::NOT_FOUND, "Path does not exist.")
        } else {
            ApiError::new(StatusCode::BAD_REQUEST, "Path could not be accessed.")
        }
    })?;
    if !canonical.starts_with(root) {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "Path is outside the configured root.",
        ));
    }
    Ok(canonical)
}

fn resolve_directory(root: &Path, relative: &str) -> Result<PathBuf, ApiError> {
    let path = resolve_existing(root, relative)?;
    if !path.is_dir() {
        return Err(ApiError::bad_request("Path is not a directory."));
    }
    Ok(path)
}

fn child_path(root: &Path, parent: &str, name: &str) -> Result<(PathBuf, String), ApiError> {
    valid_name(name)?;
    let parent_relative = safe_relative(parent)?;
    let parent_path = resolve_directory(root, parent)?;
    let relative = parent_relative.join(name);
    let relative_text = relative.to_string_lossy().into_owned();
    Ok((parent_path.join(name), relative_text))
}

fn relative_text(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn file_entry(root: &Path, path: &Path) -> Result<FileEntry, ApiError> {
    let metadata =
        fs::metadata(path).map_err(|_| ApiError::internal("Could not read file metadata."))?;
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let relative = path
        .strip_prefix(root)
        .map_err(|_| ApiError::internal("File escaped the configured root."))?;
    let modified = metadata.modified().ok().map(|time| {
        let date: DateTime<Utc> = time.into();
        date.to_rfc3339()
    });
    Ok(FileEntry {
        name,
        path: relative_text(relative),
        full_path: path.to_string_lossy().into_owned(),
        is_dir: metadata.is_dir(),
        size: if metadata.is_file() {
            metadata.len()
        } else {
            0
        },
        modified,
    })
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok" }))
}

async fn list_files(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<PathQuery>,
) -> Result<Json<DirectoryListing>, ApiError> {
    authorize(&headers, &state.token)?;
    let directory = resolve_directory(&state.root, &query.path)?;
    let mut entries = Vec::new();
    for entry in
        fs::read_dir(&directory).map_err(|_| ApiError::internal("Could not read directory."))?
    {
        let entry = entry.map_err(|_| ApiError::internal("Could not read a directory entry."))?;
        if entry
            .file_type()
            .map_err(|_| ApiError::internal("Could not inspect a directory entry."))?
            .is_symlink()
        {
            continue;
        }
        entries.push(file_entry(&state.root, &entry.path())?);
    }
    entries.sort_by(|left, right| {
        right
            .is_dir
            .cmp(&left.is_dir)
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
    });
    Ok(Json(DirectoryListing {
        path: relative_text(Path::new(&query.path)),
        full_path: directory.to_string_lossy().into_owned(),
        entries,
    }))
}

async fn create_file(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CreateFileRequest>,
) -> Result<impl IntoResponse, ApiError> {
    authorize(&headers, &state.token)?;
    let (path, _) = child_path(&state.root, &request.path, &request.name)?;
    let content = match request.encoding.as_str() {
        "text" => request.content.into_bytes(),
        "base64" => STANDARD
            .decode(request.content)
            .map_err(|_| ApiError::bad_request("File contents are not valid base64."))?,
        _ => {
            return Err(ApiError::bad_request(
                "Encoding must be 'text' or 'base64'.",
            ));
        }
    };
    if content.len() > MAX_UPLOAD_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Files must be 100 MB or smaller.",
        ));
    }
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::AlreadyExists {
                ApiError::new(
                    StatusCode::CONFLICT,
                    "A file with that name already exists.",
                )
            } else {
                ApiError::bad_request("Could not create the file.")
            }
        })?;
    if let Err(error) = file.write_all(&content) {
        let _ = fs::remove_file(&path);
        return Err(ApiError::internal(format!("Could not write file: {error}")));
    }
    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({ "created": true })),
    ))
}

async fn create_directory(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CreateDirectoryRequest>,
) -> Result<impl IntoResponse, ApiError> {
    authorize(&headers, &state.token)?;
    let (path, _) = child_path(&state.root, &request.path, &request.name)?;
    fs::create_dir(&path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::AlreadyExists {
            ApiError::new(
                StatusCode::CONFLICT,
                "A file or folder with that name already exists.",
            )
        } else {
            ApiError::bad_request("Could not create the folder.")
        }
    })?;
    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({ "created": true })),
    ))
}

async fn upload_files(
    State(state): State<AppState>,
    headers: HeaderMap,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, ApiError> {
    authorize(&headers, &state.token)?;
    let mut target_path: Option<String> = None;
    let mut uploaded = Vec::new();
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| ApiError::bad_request("Malformed multipart upload."))?
    {
        let field_name = field.name().unwrap_or_default().to_owned();
        if field_name == "path" {
            let value = field
                .text()
                .await
                .map_err(|_| ApiError::bad_request("Upload path is invalid."))?;
            target_path = Some(value);
            continue;
        }
        let Some(name) = field.file_name().map(str::to_owned) else {
            continue;
        };
        let parent = target_path.as_deref().ok_or_else(|| {
            ApiError::bad_request("Upload folder must be provided before file data.")
        })?;
        let (path, relative) = child_path(&state.root, parent, &name)?;
        let contents = field
            .bytes()
            .await
            .map_err(|_| ApiError::bad_request("Could not read uploaded file."))?;
        if contents.len() > MAX_UPLOAD_BYTES {
            return Err(ApiError::new(
                StatusCode::PAYLOAD_TOO_LARGE,
                "Each file must be 100 MB or smaller.",
            ));
        }
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|error| {
                if error.kind() == std::io::ErrorKind::AlreadyExists {
                    ApiError::new(
                        StatusCode::CONFLICT,
                        format!("A file named '{name}' already exists."),
                    )
                } else {
                    ApiError::bad_request("Could not save uploaded file.")
                }
            })?;
        if let Err(error) = file.write_all(&contents) {
            let _ = fs::remove_file(&path);
            return Err(ApiError::internal(format!(
                "Could not save uploaded file: {error}"
            )));
        }
        uploaded.push(relative);
    }
    if target_path.is_none() || uploaded.is_empty() {
        return Err(ApiError::bad_request(
            "No files were included in the upload.",
        ));
    }
    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({ "uploaded": uploaded })),
    ))
}

async fn download_file(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<PathQuery>,
) -> Result<Response, ApiError> {
    authorize(&headers, &state.token)?;
    let path = resolve_existing(&state.root, &query.path)?;
    if !path.is_file() {
        return Err(ApiError::bad_request("Path is not a file."));
    }
    let file = tokio::fs::File::open(&path)
        .await
        .map_err(|_| ApiError::new(StatusCode::NOT_FOUND, "File could not be opened."))?;
    let stream = ReaderStream::new(file);
    Ok((
        [
            (header::CONTENT_TYPE, "application/octet-stream"),
            (header::CONTENT_DISPOSITION, "attachment"),
        ],
        Body::from_stream(stream),
    )
        .into_response())
}

async fn get_favorites(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, ApiError> {
    authorize(&headers, &state.token)?;
    let favorites = state
        .favorites
        .lock()
        .map_err(|_| ApiError::internal("Favorites are temporarily unavailable."))?
        .clone();
    Ok(Json(serde_json::json!({ "favorites": favorites })))
}

async fn add_favorite(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<FavoriteRequest>,
) -> Result<impl IntoResponse, ApiError> {
    authorize(&headers, &state.token)?;
    safe_relative(&request.path)?;
    let canonical = resolve_directory(&state.root, &request.path)?;
    let normalized = relative_text(canonical.strip_prefix(state.root.as_path()).map_err(|_| {
        ApiError::new(
            StatusCode::FORBIDDEN,
            "Favorite is outside the configured root.",
        )
    })?);
    let mut favorites = state
        .favorites
        .lock()
        .map_err(|_| ApiError::internal("Favorites are temporarily unavailable."))?;
    if !favorites.contains(&normalized) {
        favorites.push(normalized);
        persist_favorites(&state.favorites_file, &favorites)?;
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn remove_favorite(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<PathQuery>,
) -> Result<StatusCode, ApiError> {
    authorize(&headers, &state.token)?;
    let requested = relative_text(&safe_relative(&query.path)?);
    let mut favorites = state
        .favorites
        .lock()
        .map_err(|_| ApiError::internal("Favorites are temporarily unavailable."))?;
    favorites.retain(|favorite| favorite != &requested);
    persist_favorites(&state.favorites_file, &favorites)?;
    Ok(StatusCode::NO_CONTENT)
}

fn persist_favorites(path: &Path, favorites: &[String]) -> Result<(), ApiError> {
    let data = serde_json::to_vec(favorites)
        .map_err(|_| ApiError::internal("Could not serialize Favorites."))?;
    let temporary_path = path.with_extension("tmp");
    fs::write(&temporary_path, data)
        .map_err(|_| ApiError::internal("Could not save Favorites."))?;
    fs::rename(temporary_path, path)
        .map_err(|_| ApiError::internal("Could not save Favorites."))?;
    Ok(())
}

fn home_directory() -> Result<PathBuf, String> {
    env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "HOME is not set; configure FILE_MANAGER_ROOT.".to_owned())
}

fn build_state() -> Result<(AppState, String), String> {
    let root = env::var_os("FILE_MANAGER_ROOT")
        .map(PathBuf::from)
        .map(Ok)
        .unwrap_or_else(home_directory)?;
    let root = fs::canonicalize(&root)
        .map_err(|error| format!("Could not access FILE_MANAGER_ROOT: {error}"))?;
    if !root.is_dir() {
        return Err("FILE_MANAGER_ROOT must point to a directory.".to_owned());
    }
    let token = env::var("FILE_MANAGER_TOKEN")
        .map_err(|_| "FILE_MANAGER_TOKEN is required; set a long, unique token.".to_owned())?;
    if token.trim().len() < 24 {
        return Err("FILE_MANAGER_TOKEN must contain at least 24 characters.".to_owned());
    }
    let home = home_directory()?;
    let data_dir = env::var_os("FILE_MANAGER_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".local/share/remote-file-manager"));
    fs::create_dir_all(&data_dir)
        .map_err(|error| format!("Could not create Favorites data directory: {error}"))?;
    let favorites_file = data_dir.join("favorites.json");
    let favorites = if favorites_file.exists() {
        serde_json::from_slice::<Vec<String>>(
            &fs::read(&favorites_file)
                .map_err(|error| format!("Could not read Favorites: {error}"))?,
        )
        .map_err(|error| format!("Favorites data is invalid: {error}"))?
    } else {
        Vec::new()
    };
    let bind = env::var("FILE_MANAGER_BIND").unwrap_or_else(|_| "127.0.0.1:8080".to_owned());
    Ok((
        AppState {
            root: Arc::new(root),
            token: Arc::from(token),
            favorites_file: Arc::new(favorites_file),
            favorites: Arc::new(Mutex::new(favorites)),
        },
        bind,
    ))
}

#[tokio::main]
async fn main() {
    let (state, bind) = build_state().unwrap_or_else(|error| {
        eprintln!("Configuration error: {error}");
        std::process::exit(2);
    });
    let listener = tokio::net::TcpListener::bind(&bind)
        .await
        .unwrap_or_else(|error| {
            eprintln!("Could not bind to {bind}: {error}");
            std::process::exit(2);
        });
    println!(
        "Remote Files API listening on {bind}; root is {}",
        state.root.display()
    );
    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/files", get(list_files).post(create_file))
        .route("/api/directories", post(create_directory))
        .route("/api/uploads", post(upload_files))
        .route("/api/download", get(download_file))
        .route(
            "/api/favorites",
            get(get_favorites)
                .post(add_favorite)
                .delete(remove_favorite),
        )
        .layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES))
        .with_state(state);
    if let Err(error) = axum::serve(listener, app).await {
        eprintln!("Server error: {error}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_paths_that_escape_or_replace_the_root() {
        for path in ["../secret", "a/../../secret", "/etc/passwd"] {
            assert!(safe_relative(path).is_err(), "{path} should be rejected");
        }
        assert_eq!(
            safe_relative("projects/notes").unwrap(),
            PathBuf::from("projects/notes")
        );
    }

    #[test]
    fn allows_only_single_component_names() {
        for name in ["", ".", "..", "nested/file.txt", "nested\\file.txt"] {
            assert!(valid_name(name).is_err(), "{name:?} should be rejected");
        }
        assert!(valid_name("meeting notes.md").is_ok());
        assert!(valid_name("文件.yaml").is_ok());
    }

    #[test]
    fn canonical_paths_cannot_escape_through_symlinks() {
        let scratch = env::temp_dir().join(format!("remote-files-test-{}", std::process::id()));
        let outside = scratch.join("outside");
        let root = scratch.join("root");
        fs::create_dir_all(&outside).unwrap();
        fs::create_dir_all(&root).unwrap();
        fs::write(outside.join("secret.txt"), "secret").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&outside, root.join("escape")).unwrap();
        #[cfg(unix)]
        assert!(resolve_existing(&root, "escape/secret.txt").is_err());
        fs::remove_dir_all(scratch).unwrap();
    }
}
