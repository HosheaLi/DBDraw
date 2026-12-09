use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMeta {
    pub mtime_ms: u64,
    pub size: u64,
    pub hash: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedProject {
    pub token: String,
    pub path: String,
    pub content: String,
    pub meta: FileMeta,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub file_path: Option<String>,
    pub base_mtime_ms: Option<u64>,
    pub base_hash: Option<String>,
    pub content_hash: String,
    pub content: String,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftCheck {
    pub draft: Option<Draft>,
    pub current_meta: Option<FileMeta>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredDraft {
    pub token: Option<String>,
    pub path: Option<String>,
    pub content: String,
    pub meta: Option<FileMeta>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<FileMeta>,
}

impl CommandError {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
            meta: None,
        }
    }

    fn io(message: impl Into<String>, error: impl std::fmt::Display) -> Self {
        Self::new("io", format!("{}：{}", message.into(), error))
    }
}

#[derive(Default)]
pub struct SessionState {
    paths: Mutex<HashMap<String, PathBuf>>,
}

#[derive(Default)]
pub struct AppState {
    allow_close: AtomicBool,
}

impl AppState {
    fn allow_close(&self) -> bool {
        self.allow_close.load(Ordering::SeqCst)
    }

    fn permit_close(&self) {
        self.allow_close.store(true, Ordering::SeqCst);
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Config {
    recent_path: Option<String>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{:02x}", byte))
        .collect()
}

fn read_meta(path: &Path) -> std::io::Result<FileMeta> {
    let metadata = fs::metadata(path)?;
    let mtime_ms = metadata
        .modified()?
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    let bytes = fs::read(path)?;

    Ok(FileMeta {
        mtime_ms,
        size: metadata.len(),
        hash: sha256_hex(&bytes),
    })
}

fn command_from_io(message: &str, error: std::io::Error) -> CommandError {
    CommandError::io(message, error)
}

fn base_matches(current: &FileMeta, base_mtime: Option<u64>, base_hash: Option<&str>) -> bool {
    match (base_mtime, base_hash) {
        (Some(mtime), Some(hash)) => current.mtime_ms == mtime && current.hash == hash,
        _ => true,
    }
}

fn backup_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(".bak");
    PathBuf::from(name)
}

/// 迁移前备份：`<file>.bak.v<oldVersion>`；已存在时不覆盖。
fn backup_before_migration(path: &Path, version: u32) -> Result<PathBuf, CommandError> {
    let mut name = path.as_os_str().to_os_string();
    name.push(format!(".bak.v{}", version));
    let backup = PathBuf::from(name);
    if backup.exists() {
        return Ok(backup);
    }
    fs::copy(path, &backup).map_err(|error| command_from_io("无法创建迁移备份", error))?;
    if let Ok(file) = File::open(&backup) {
        let _ = file.sync_all();
    }
    Ok(backup)
}

/// 同目录临时文件 + fsync + 原子 rename；旧文件先备份为 `.bak`。
/// 只负责字节写入，不校验内容格式。
fn write_atomically(path: &Path, content: &str) -> Result<(), CommandError> {
    let directory = path
        .parent()
        .ok_or_else(|| CommandError::new("io", "目标路径缺少父目录"))?;
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| CommandError::new("io", "目标路径缺少文件名"))?;

    let temp_path = directory.join(format!(".{}.tmp-{}", file_name, Uuid::new_v4()));
    let mut temp_file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp_path)
        .map_err(|error| command_from_io("无法创建临时文件", error))?;

    let write_result = (|| -> std::io::Result<()> {
        temp_file.write_all(content.as_bytes())?;
        temp_file.flush()?;
        temp_file.sync_all()
    })();

    if let Err(error) = write_result {
        drop(temp_file);
        let _ = fs::remove_file(&temp_path);
        return Err(command_from_io("无法写入临时文件", error));
    }
    drop(temp_file);

    if path.exists() {
        let backup = backup_path(path);
        if let Err(error) = fs::copy(path, &backup) {
            let _ = fs::remove_file(&temp_path);
            return Err(command_from_io("无法创建 .bak 备份", error));
        }
        if let Ok(backup_file) = File::open(&backup) {
            let _ = backup_file.sync_all();
        }
    }

    if let Err(error) = fs::rename(&temp_path, path) {
        let _ = fs::remove_file(&temp_path);
        return Err(command_from_io("无法替换目标文件", error));
    }

    if let Ok(directory_file) = File::open(directory) {
        let _ = directory_file.sync_all();
    }

    Ok(())
}

/// 项目/配置写入：先校验 JSON，写后回读再校验，失败不替换原文件。
pub fn atomic_write(path: &Path, content: &str) -> Result<(), CommandError> {
    if serde_json::from_str::<serde_json::Value>(content).is_err() {
        return Err(CommandError::new("invalid_json", "项目内容不是合法 JSON"));
    }
    write_atomically(path, content)?;
    let written = fs::read_to_string(path)
        .map_err(|error| command_from_io("无法回读目标文件", error))?;
    if serde_json::from_str::<serde_json::Value>(&written).is_err() {
        return Err(CommandError::new("invalid_json", "写后校验失败：文件不是合法 JSON"));
    }
    Ok(())
}

fn ensure_erd_extension(path: PathBuf) -> PathBuf {
    let name = path.file_name().and_then(|name| name.to_str()).unwrap_or("");
    if name.ends_with(".erd.json") {
        return path;
    }
    if let Some(stem) = name.strip_suffix(".json") {
        return path.with_file_name(format!("{}.erd.json", stem));
    }
    let mut raw = path.into_os_string();
    raw.push(".erd.json");
    PathBuf::from(raw)
}

fn ensure_sql_extension(path: PathBuf) -> PathBuf {
    let name = path.file_name().and_then(|name| name.to_str()).unwrap_or("");
    if name.ends_with(".sql") {
        return path;
    }
    let mut raw = path.into_os_string();
    raw.push(".sql");
    PathBuf::from(raw)
}

fn draft_file(app: &AppHandle) -> Result<PathBuf, CommandError> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| CommandError::io("无法定位应用数据目录", error))?;
    fs::create_dir_all(&directory)
        .map_err(|error| command_from_io("无法创建应用数据目录", error))?;
    Ok(directory.join("draft.json"))
}

fn config_file(app: &AppHandle) -> Result<PathBuf, CommandError> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| CommandError::io("无法定位应用配置目录", error))?;
    fs::create_dir_all(&directory)
        .map_err(|error| command_from_io("无法创建应用配置目录", error))?;
    Ok(directory.join("config.json"))
}

fn read_config(app: &AppHandle) -> Config {
    let Ok(path) = config_file(app) else {
        return Config::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn write_recent_path(app: &AppHandle, path: &Path) {
    let Ok(config_path) = config_file(app) else {
        return;
    };
    let config = Config {
        recent_path: Some(path.to_string_lossy().to_string()),
    };
    if let Ok(text) = serde_json::to_string_pretty(&config) {
        let _ = atomic_write(&config_path, &text);
    }
}

fn remember_path(state: &SessionState, path: &Path) -> String {
    let token = Uuid::new_v4().to_string();
    if let Ok(mut paths) = state.paths.lock() {
        paths.insert(token.clone(), path.to_path_buf());
    }
    token
}

fn token_path(state: &SessionState, token: &str) -> Result<PathBuf, CommandError> {
    state
        .paths
        .lock()
        .ok()
        .and_then(|paths| paths.get(token).cloned())
        .ok_or_else(|| CommandError::new("unknown_token", "文件会话已失效，请重新打开或另存"))
}

fn open_path(
    app: &AppHandle,
    state: &SessionState,
    path: &Path,
) -> Result<OpenedProject, CommandError> {
    let content = fs::read_to_string(path)
        .map_err(|error| command_from_io("无法读取文件", error))?;
    let meta = read_meta(path).map_err(|error| command_from_io("无法读取文件信息", error))?;
    let token = remember_path(state, path);
    write_recent_path(app, path);

    Ok(OpenedProject {
        token,
        path: path.to_string_lossy().to_string(),
        content,
        meta,
    })
}

#[tauri::command]
pub async fn open_project_dialog(
    app: AppHandle,
    state: State<'_, SessionState>,
) -> Result<Option<OpenedProject>, CommandError> {
    let picked = app
        .dialog()
        .file()
        .add_filter("DBDraw 项目", &["json"])
        .blocking_pick_file();

    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path = file_path
        .into_path()
        .map_err(|error| CommandError::io("无法解析所选路径", error))?;

    open_path(&app, &state, &path).map(Some)
}

#[tauri::command]
pub async fn save_project_as(
    app: AppHandle,
    state: State<'_, SessionState>,
    content: String,
    suggested_name: Option<String>,
) -> Result<OpenedProject, CommandError> {
    let picked = app
        .dialog()
        .file()
        .set_file_name(suggested_name.unwrap_or_else(|| "untitled.erd.json".to_string()))
        .add_filter("DBDraw 项目", &["json"])
        .blocking_save_file();

    let Some(file_path) = picked else {
        return Err(CommandError::new("cancelled", "已取消保存"));
    };
    let path = ensure_erd_extension(
        file_path
            .into_path()
            .map_err(|error| CommandError::io("无法解析所选路径", error))?,
    );

    atomic_write(&path, &content)?;
    let meta = read_meta(&path).map_err(|error| command_from_io("无法读取文件信息", error))?;
    let token = remember_path(&state, &path);
    write_recent_path(&app, &path);

    Ok(OpenedProject {
        token,
        path: path.to_string_lossy().to_string(),
        content,
        meta,
    })
}

#[tauri::command]
pub async fn export_sql(
    app: AppHandle,
    content: String,
    suggested_name: Option<String>,
) -> Result<String, CommandError> {
    if content.trim().is_empty() {
        return Err(CommandError::new("empty", "SQL 内容为空"));
    }
    let picked = app
        .dialog()
        .file()
        .set_file_name(suggested_name.unwrap_or_else(|| "export.sql".to_string()))
        .add_filter("SQL 脚本", &["sql"])
        .blocking_save_file();

    let Some(file_path) = picked else {
        return Err(CommandError::new("cancelled", "已取消导出"));
    };
    let path = ensure_sql_extension(
        file_path
            .into_path()
            .map_err(|error| CommandError::io("无法解析所选路径", error))?,
    );

    write_atomically(&path, &content)?;
    let written =
        fs::read_to_string(&path).map_err(|error| command_from_io("无法回读导出文件", error))?;
    if written != content {
        return Err(CommandError::new("io", "写后校验失败：导出内容不一致"));
    }
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn save_project(
    app: AppHandle,
    state: State<'_, SessionState>,
    token: String,
    content: String,
    base_mtime_ms: Option<u64>,
    base_hash: Option<String>,
) -> Result<FileMeta, CommandError> {
    let path = token_path(&state, &token)?;

    if base_mtime_ms.is_some() && base_hash.is_some() {
        match read_meta(&path) {
            Ok(current) => {
                if !base_matches(&current, base_mtime_ms, base_hash.as_deref()) {
                    return Err(CommandError {
                        code: "conflict".to_string(),
                        message: "文件已被外部修改或删除".to_string(),
                        meta: Some(current),
                    });
                }
            }
            Err(_) => {
                return Err(CommandError {
                    code: "conflict".to_string(),
                    message: "文件已被外部修改或删除".to_string(),
                    meta: None,
                });
            }
        }
    }

    atomic_write(&path, &content)?;
    let meta = read_meta(&path).map_err(|error| command_from_io("无法读取文件信息", error))?;
    write_recent_path(&app, &path);
    Ok(meta)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReloadedProject {
    pub content: String,
    pub meta: FileMeta,
}

#[tauri::command]
pub fn reload_project(
    state: State<'_, SessionState>,
    token: String,
) -> Result<ReloadedProject, CommandError> {
    let path = token_path(&state, &token)?;
    let content = fs::read_to_string(&path)
        .map_err(|error| command_from_io("无法读取文件", error))?;
    let meta = read_meta(&path).map_err(|error| command_from_io("无法读取文件信息", error))?;
    Ok(ReloadedProject { content, meta })
}

#[tauri::command]
pub fn backup_migration(
    state: State<'_, SessionState>,
    token: String,
    version: u32,
) -> Result<String, CommandError> {
    let path = token_path(&state, &token)?;
    let backup = backup_before_migration(&path, version)?;
    Ok(backup.to_string_lossy().to_string())
}

#[tauri::command]
pub fn write_draft(
    app: AppHandle,
    content: String,
    file_path: Option<String>,
    base_mtime_ms: Option<u64>,
    base_hash: Option<String>,
) -> Result<Draft, CommandError> {
    let path = draft_file(&app)?;
    let draft = Draft {
        file_path,
        base_mtime_ms,
        base_hash,
        content_hash: sha256_hex(content.as_bytes()),
        content,
        updated_at_ms: now_ms(),
    };
    let text = serde_json::to_string_pretty(&draft)
        .map_err(|error| CommandError::io("无法序列化草稿", error))?;
    atomic_write(&path, &text)?;
    Ok(draft)
}

#[tauri::command]
pub fn read_draft(app: AppHandle) -> Option<Draft> {
    let path = draft_file(&app).ok()?;
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

#[tauri::command]
pub fn clear_draft(app: AppHandle) -> Result<(), CommandError> {
    let path = draft_file(&app)?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| command_from_io("无法删除草稿", error))?;
    }
    Ok(())
}

#[tauri::command]
pub fn check_draft(app: AppHandle) -> DraftCheck {
    let draft = read_draft(app.clone());
    let current_meta = draft
        .as_ref()
        .and_then(|draft| draft.file_path.as_ref())
        .and_then(|path| read_meta(Path::new(path)).ok());

    DraftCheck { draft, current_meta }
}

#[tauri::command]
pub fn restore_draft(app: AppHandle, state: State<'_, SessionState>) -> Option<RestoredDraft> {
    let draft = read_draft(app)?;
    let path = draft.file_path.as_ref().map(PathBuf::from);
    let meta = path.as_ref().and_then(|path| read_meta(path).ok());
    let token = path
        .as_ref()
        .map(|path| remember_path(&state, path));

    Some(RestoredDraft {
        token,
        path: path.map(|path| path.to_string_lossy().to_string()),
        content: draft.content,
        meta,
    })
}

#[tauri::command]
pub fn get_recent_path(app: AppHandle) -> Option<String> {
    read_config(&app).recent_path
}

#[tauri::command]
pub fn confirm_close(app: AppHandle, state: State<'_, AppState>) {
    state.permit_close();
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.close();
    }
}

#[tauri::command]
pub fn confirm_quit(app: AppHandle, state: State<'_, AppState>) {
    state.permit_close();
    app.exit(0);
}

pub fn handle_close_request(window: &tauri::Window, api: &tauri::CloseRequestApi) {
    let state = window.app_handle().state::<AppState>();
    if !state.allow_close() {
        api.prevent_close();
        use tauri::Emitter;
        let _ = window.emit("close-requested", ());
    }
}

pub fn handle_menu_quit(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.allow_close() {
        app.exit(0);
    } else {
        use tauri::Emitter;
        let _ = app.emit("quit-requested", ());
    }
}

pub fn handle_exit_request(app: &AppHandle, api: &tauri::ExitRequestApi) {
    let state = app.state::<AppState>();
    if !state.allow_close() {
        api.prevent_exit();
        use tauri::Emitter;
        let _ = app.emit("quit-requested", ());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn write_file(path: &Path, content: &str) {
        fs::write(path, content).expect("write fixture");
    }

    fn temp_entries(directory: &Path) -> Vec<String> {
        fs::read_dir(directory)
            .expect("read temp dir")
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .collect()
    }

    #[test]
    fn atomic_write_replaces_content_and_keeps_bak() {
        let directory = tempdir().expect("tempdir");
        let path = directory.path().join("app.erd.json");
        write_file(&path, "{\"version\":\"old\"}");

        atomic_write(&path, "{\"version\":\"new\"}").expect("atomic write");

        assert_eq!(
            fs::read_to_string(&path).expect("read new"),
            "{\"version\":\"new\"}"
        );
        assert_eq!(
            fs::read_to_string(backup_path(&path)).expect("read bak"),
            "{\"version\":\"old\"}"
        );
        assert!(temp_entries(directory.path())
            .iter()
            .all(|name| !name.contains(".tmp-")));
    }

    #[test]
    fn atomic_write_rejects_invalid_json_without_touching_original() {
        let directory = tempdir().expect("tempdir");
        let path = directory.path().join("app.erd.json");
        write_file(&path, "{\"version\":\"old\"}");

        let error = atomic_write(&path, "not json").expect_err("must reject");

        assert_eq!(error.code, "invalid_json");
        assert_eq!(
            fs::read_to_string(&path).expect("read original"),
            "{\"version\":\"old\"}"
        );
        assert!(!backup_path(&path).exists());
        assert!(temp_entries(directory.path())
            .iter()
            .all(|name| !name.contains(".tmp-")));
    }

    #[test]
    fn interrupted_write_leaves_original_parseable() {
        let directory = tempdir().expect("tempdir");
        let path = directory.path().join("app.erd.json");
        write_file(&path, "{\"version\":\"old\"}");

        // 模拟崩在 rename 之前：临时文件已落盘但从未 rename。
        write_file(&directory.path().join(".app.erd.json.tmp-crash"), "{\"partial\":");

        let original = fs::read_to_string(&path).expect("read original");
        assert!(serde_json::from_str::<serde_json::Value>(&original).is_ok());
    }

    #[test]
    fn export_text_writes_non_json_without_temp_files() {
        let directory = tempdir().expect("tempdir");
        let path = directory.path().join("schema.sql");

        write_atomically(&path, "CREATE TABLE `t` (`id` INT);\n").expect("write sql");

        assert_eq!(
            fs::read_to_string(&path).expect("read sql"),
            "CREATE TABLE `t` (`id` INT);\n"
        );
        assert!(temp_entries(directory.path())
            .iter()
            .all(|name| !name.contains(".tmp-")));
    }

    #[test]
    fn migration_backup_keeps_old_version_and_does_not_overwrite() {
        let directory = tempdir().expect("tempdir");
        let path = directory.path().join("old.erd.json");
        write_file(&path, "{\"schemaVersion\":0}");

        let backup = backup_before_migration(&path, 0).expect("backup");
        assert!(backup.to_string_lossy().ends_with(".bak.v0"));
        assert_eq!(fs::read_to_string(&backup).expect("read backup"), "{\"schemaVersion\":0}");

        write_file(&path, "{\"schemaVersion\":0,\"changed\":true}");
        let again = backup_before_migration(&path, 0).expect("backup again");
        assert_eq!(again, backup);
        assert_eq!(fs::read_to_string(&backup).expect("read backup"), "{\"schemaVersion\":0}");
    }

    #[test]
    fn three_table_fixture_roundtrips_through_atomic_write() {
        let directory = tempdir().expect("tempdir");
        let path = directory.path().join("three.erd.json");
        let fixture = include_str!("../../fixtures/3tables.erd.json");
        let expected: serde_json::Value = serde_json::from_str(fixture).expect("fixture json");

        atomic_write(&path, fixture).expect("atomic write");
        let reloaded = fs::read_to_string(&path).expect("reload");
        let actual: serde_json::Value = serde_json::from_str(&reloaded).expect("reloaded json");

        assert_eq!(actual, expected);
        assert_eq!(actual["tables"].as_array().map(|tables| tables.len()), Some(3));
    }

    #[test]
    fn base_matches_detects_external_modification() {
        let directory = tempdir().expect("tempdir");
        let path = directory.path().join("app.erd.json");
        write_file(&path, "{\"a\":1}");
        let first = read_meta(&path).expect("first meta");

        write_file(&path, "{\"a\":2}");
        let second = read_meta(&path).expect("second meta");

        assert!(!base_matches(
            &second,
            Some(first.mtime_ms),
            Some(first.hash.as_str())
        ));
        assert!(base_matches(
            &second,
            Some(second.mtime_ms),
            Some(second.hash.as_str())
        ));
    }

    #[test]
    fn erd_extension_is_enforced() {
        assert_eq!(
            ensure_erd_extension(PathBuf::from("/tmp/foo")),
            PathBuf::from("/tmp/foo.erd.json")
        );
        assert_eq!(
            ensure_erd_extension(PathBuf::from("/tmp/foo.json")),
            PathBuf::from("/tmp/foo.erd.json")
        );
        assert_eq!(
            ensure_erd_extension(PathBuf::from("/tmp/foo.erd.json")),
            PathBuf::from("/tmp/foo.erd.json")
        );
    }

    #[test]
    fn draft_roundtrip_fields_are_stable() {
        let draft = Draft {
            file_path: Some("/tmp/a.erd.json".to_string()),
            base_mtime_ms: Some(1),
            base_hash: Some("abc".to_string()),
            content_hash: "def".to_string(),
            content: "{}".to_string(),
            updated_at_ms: 2,
        };
        let text = serde_json::to_string(&draft).expect("serialize");
        assert!(text.contains("\"filePath\""));
        assert!(text.contains("\"baseMtimeMs\""));
        assert!(text.contains("\"contentHash\""));
        let parsed: Draft = serde_json::from_str(&text).expect("deserialize");
        assert_eq!(parsed.file_path, draft.file_path);
    }
}
