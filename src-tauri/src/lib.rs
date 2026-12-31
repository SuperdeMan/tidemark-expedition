use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use serde::Serialize;
use tauri::{LogicalPosition, LogicalSize, Manager, PhysicalPosition, Position, Size, State, WindowEvent};

const MIN_WINDOW_WIDTH: u32 = 1024;
const MIN_WINDOW_HEIGHT: u32 = 640;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DisplayMode {
    Windowed,
    Borderless,
    Fullscreen,
}

fn parse_display_mode(raw: &str) -> Result<DisplayMode, String> {
    match raw {
        "windowed" => Ok(DisplayMode::Windowed),
        "borderless" => Ok(DisplayMode::Borderless),
        "fullscreen" => Ok(DisplayMode::Fullscreen),
        _ => Err(format!("unsupported display mode: {raw}")),
    }
}

fn clamp_logical_bounds(width: u32, height: u32) -> (u32, u32) {
    (width.max(MIN_WINDOW_WIDTH), height.max(MIN_WINDOW_HEIGHT))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeMonitorInfo {
    name: Option<String>,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    scale_factor: f64,
}

#[derive(Serialize)]
struct NativeWindowState {
    mode: String,
    maximized: bool,
    minimized: bool,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    monitors: Vec<NativeMonitorInfo>,
}

#[derive(Default)]
struct WindowCloseRecord {
    ready: bool,
    pending_request_id: Option<u64>,
    next_request_id: u64,
    allow_destroy: bool,
}

impl WindowCloseRecord {
    fn mark_ready(&mut self) -> Option<u64> {
        self.ready = true;
        self.pending_request_id
    }

    fn on_close_requested(&mut self) -> Option<u64> {
        if self.allow_destroy || !self.ready {
            return None;
        }
        let req_id = match self.pending_request_id {
            Some(existing) => existing,
            None => {
                self.next_request_id += 1;
                self.pending_request_id = Some(self.next_request_id);
                self.next_request_id
            }
        };
        Some(req_id)
    }

    fn begin_confirm(&mut self, request_id: u64) -> bool {
        if self.pending_request_id == Some(request_id) {
            self.pending_request_id = None;
            self.allow_destroy = true;
            true
        } else {
            false
        }
    }

    fn rollback_confirm(&mut self, request_id: u64) {
        self.allow_destroy = false;
        if self.pending_request_id.is_none() {
            self.pending_request_id = Some(request_id);
        }
    }
}

#[derive(Default)]
struct CloseCoordState(Mutex<HashMap<String, WindowCloseRecord>>);

/// Strict whitelist validation for save keys: prevents any path traversal (`..`, `/`, `\`, drive letters).
fn validate_save_key(key: &str) -> Result<(), String> {
    if key.is_empty() || key.len() > 96 {
        return Err("invalid save key length".into());
    }
    if !key
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(format!("invalid characters in save key: {key}"));
    }
    Ok(())
}

/// Resolve authoritative application-data saves root (never relies on process CWD!).
fn resolve_saves_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // Release qualification uses a disposable WebView profile and its own sibling
    // save directory. Never let a test invocation fall back to the player's saves.
    let base = if let Some(id) = std::env::args().find_map(|a|
        a.strip_prefix("--isolated-profile=").map(str::to_owned)) {
        validate_save_key(&id)?;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        exe.parent().ok_or("missing executable directory")?.join("playtests").join(id)
    } else {
        app.path().app_data_dir().map_err(|e| format!("failed to resolve app_data_dir: {e}"))?
    };
    let saves = base.join("saves");
    fs::create_dir_all(&saves).map_err(|e| format!("create_dir_all failed: {e}"))?;
    Ok(saves)
}

// A separate test build can stop a real native write at a known boundary. The
// shipping binary contains neither a pause point nor any test-file writes.
#[cfg(feature = "qa-write-barriers")]
fn write_barrier(dir: &Path, filename: &str, point: &str) -> Result<(), String> {
    let wanted = format!("--qa-cut={filename}@{point}");
    if !std::env::args().any(|a| a == wanted) {
        return Ok(());
    }
    let marker = dir.join("qa-write-stage.txt");
    let mut ready = File::create_new(&marker).map_err(|e| e.to_string())?;
    ready.write_all(wanted.as_bytes()).map_err(|e| e.to_string())?;
    ready.sync_all().map_err(|e| e.to_string())?;
    drop(ready);
    // The supervisor terminates the isolated process, with an upper bound if it exits early.
    std::thread::sleep(std::time::Duration::from_secs(45));
    Err("QA write supervisor timed out".into())
}

fn atomic_write_with_fsync(dir: &Path, filename: &str, content: &str) -> Result<String, String> {
    let target = dir.join(filename);
    let tmp = dir.join(format!("{filename}.tmp"));
    {
        let mut file = File::create(&tmp).map_err(|e| format!("create tmp failed: {e}"))?;
        #[cfg(feature = "qa-write-barriers")]
        {
            write_barrier(dir, filename, "created")?;
            let (first, second) = content.as_bytes().split_at(content.len()/2);
            file.write_all(first).map_err(|e| format!("first half failed: {e}"))?;
            write_barrier(dir, filename, "half")?;
            file.write_all(second).map_err(|e| format!("second half failed: {e}"))?;
        }
        #[cfg(not(feature = "qa-write-barriers"))]
        file.write_all(content.as_bytes())
            .map_err(|e| format!("write tmp failed: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("fsync tmp failed: {e}"))?;
        #[cfg(feature = "qa-write-barriers")]
        write_barrier(dir, filename, "synced")?;
    }
    // On replacement failure keep the old target intact. The game can retry this exact write.
    fs::rename(&tmp, &target).map_err(|e| format!("atomic rename failed: {e}"))?;
    #[cfg(feature = "qa-write-barriers")]
    write_barrier(dir, filename, "replaced")?;
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
fn atomic_save_key(app: tauri::AppHandle, key: String, content: String) -> Result<String, String> {
    validate_save_key(&key)?;
    let saves = resolve_saves_dir(&app)?;
    atomic_write_with_fsync(&saves, &format!("{key}.json"), &content)
}

#[tauri::command]
fn read_save_key(app: tauri::AppHandle, key: String) -> Result<String, String> {
    validate_save_key(&key)?;
    let saves = resolve_saves_dir(&app)?;
    let target = saves.join(format!("{key}.json"));
    // A torn UTF-8 sequence invalidates this envelope, not its other six copies.
    let bytes = fs::read(&target).map_err(|e| format!("read failed: {e}"))?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[tauri::command]
fn delete_save_key(app: tauri::AppHandle, key: String) -> Result<bool, String> {
    validate_save_key(&key)?;
    let saves = resolve_saves_dir(&app)?;
    let target = saves.join(format!("{key}.json"));
    if target.exists() {
        fs::remove_file(&target).map_err(|e| format!("delete failed: {e}"))?;
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
fn list_save_keys(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let saves = resolve_saves_dir(&app)?;
    let mut keys = Vec::new();
    let entries = fs::read_dir(&saves).map_err(|e| format!("read_dir failed: {e}"))?;
    for entry in entries {
        let path = entry.map_err(|e| format!("read entry failed: {e}"))?.path();
        if path.extension().and_then(|s| s.to_str()) == Some("json") {
            if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                if validate_save_key(stem).is_ok() {
                    keys.push(stem.to_string());
                }
            }
        }
    }
    keys.sort();
    Ok(keys)
}

/// Legacy compatibility command strictly constrained inside app_data_dir/saves/ (zero arbitrary path escape!).
#[tauri::command]
fn atomic_save_text(
    app: tauri::AppHandle,
    _dir: String,
    filename: String,
    content: String,
) -> Result<String, String> {
    let stem = filename.strip_suffix(".json").unwrap_or(&filename);
    validate_save_key(stem)?;
    let saves = resolve_saves_dir(&app)?;
    atomic_write_with_fsync(&saves, &format!("{stem}.json"), &content)
}

/// Legacy compatibility reader strictly constrained inside app_data_dir/saves/.
#[tauri::command]
fn read_save_text(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let file_name = Path::new(&path)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "invalid filename".to_string())?;
    let stem = file_name.strip_suffix(".json").unwrap_or(file_name);
    validate_save_key(stem)?;
    let saves = resolve_saves_dir(&app)?;
    let target = saves.join(format!("{stem}.json"));
    // A torn UTF-8 sequence invalidates this envelope, not its other six copies.
    let bytes = fs::read(&target).map_err(|e| format!("read failed: {e}"))?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[tauri::command]
fn close_ready(
    window: tauri::WebviewWindow,
    state: State<'_, CloseCoordState>,
) -> Result<Option<u64>, String> {
    let label = window.label().to_string();
    let mut map = state
        .0
        .lock()
        .map_err(|_| "close state lock poisoned".to_string())?;
    let rec = map.entry(label).or_default();
    Ok(rec.mark_ready())
}

#[tauri::command]
fn get_window_state(window: tauri::WebviewWindow) -> Result<NativeWindowState, String> {
    let is_fs = window.is_fullscreen().map_err(|e| e.to_string())?;
    let is_dec = window.is_decorated().map_err(|e| e.to_string())?;
    let is_max = window.is_maximized().map_err(|e| e.to_string())?;
    let is_min = window.is_minimized().unwrap_or(false);
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let pos = window.outer_position().unwrap_or(PhysicalPosition::new(80, 60));
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let logical_x = ((pos.x as f64) / scale).round() as i32;
    let logical_y = ((pos.y as f64) / scale).round() as i32;
    let logical_w = ((size.width as f64) / scale).round() as u32;
    let logical_h = ((size.height as f64) / scale).round() as u32;
    let monitors: Vec<NativeMonitorInfo> = window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let ms = m.scale_factor().max(0.5);
            let area = m.work_area();
            NativeMonitorInfo {
                name: m.name().map(|s| s.to_string()),
                x: ((area.position.x as f64) / ms).round() as i32,
                y: ((area.position.y as f64) / ms).round() as i32,
                width: ((area.size.width as f64) / ms).round().max(1.0) as u32,
                height: ((area.size.height as f64) / ms).round().max(1.0) as u32,
                scale_factor: ms,
            }
        })
        .collect();
    let mode = if is_fs {
        "fullscreen"
    } else if !is_dec {
        "borderless"
    } else {
        "windowed"
    };
    Ok(NativeWindowState {
        mode: mode.to_string(),
        maximized: is_max,
        minimized: is_min,
        x: logical_x,
        y: logical_y,
        width: logical_w,
        height: logical_h,
        monitors,
    })
}

/// B4-28 / F16: Strictly bounded window mode command (only accepts windowed/borderless/fullscreen + clamped bounds).
#[tauri::command]
fn set_window_mode(
    window: tauri::WebviewWindow,
    mode: String,
    x: Option<i32>,
    y: Option<i32>,
    width: Option<u32>,
    height: Option<u32>,
) -> Result<NativeWindowState, String> {
    let parsed = parse_display_mode(&mode)?;
    match parsed {
        DisplayMode::Fullscreen => {
            window.set_decorations(true).map_err(|e| e.to_string())?;
            window.set_fullscreen(true).map_err(|e| e.to_string())?;
        }
        DisplayMode::Borderless => {
            window.set_fullscreen(false).map_err(|e| e.to_string())?;
            let _ = window.unmaximize();
            window.set_decorations(false).map_err(|e| e.to_string())?;
            if let Ok(Some(mon)) = window.current_monitor() {
                let scale = mon.scale_factor().max(0.5);
                let area = mon.work_area();
                let pos = area.position;
                let sz = area.size;
                let lx = ((pos.x as f64) / scale).round();
                let ly = ((pos.y as f64) / scale).round();
                let lw = ((sz.width as f64) / scale).round();
                let lh = ((sz.height as f64) / scale).round();
                let _ = window.set_position(Position::Logical(LogicalPosition::new(lx, ly)));
                let _ = window.set_size(Size::Logical(LogicalSize::new(lw, lh)));
            }
        }
        DisplayMode::Windowed => {
            window.set_fullscreen(false).map_err(|e| e.to_string())?;
            let _ = window.unmaximize();
            window.set_decorations(true).map_err(|e| e.to_string())?;
            if let (Some(w), Some(h)) = (width, height) {
                let (cw, ch) = clamp_logical_bounds(w, h);
                let _ = window.set_size(Size::Logical(LogicalSize::new(cw as f64, ch as f64)));
            }
            if let (Some(px), Some(py)) = (x, y) {
                let _ = window.set_position(Position::Logical(LogicalPosition::new(px as f64, py as f64)));
            }
        }
    }
    get_window_state(window)
}

/// B4-28: Zero-argument saves directory opener using resolve_saves_dir (strictly respects --isolated-profile!).
#[tauri::command]
fn open_saves_dir(app: tauri::AppHandle) -> Result<String, String> {
    let dir = resolve_saves_dir(&app)?;
    let path_str = dir.to_string_lossy().to_string();
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("failed to launch explorer: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("failed to launch Finder: {e}"))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("failed to launch file manager: {e}"))?;
    }
    Ok(path_str)
}

#[tauri::command]
fn confirm_close(
    window: tauri::WebviewWindow,
    state: State<'_, CloseCoordState>,
    request_id: u64,
) -> Result<bool, String> {
    let label = window.label().to_string();
    let should_destroy = {
        let mut map = state
            .0
            .lock()
            .map_err(|_| "close state lock poisoned".to_string())?;
        let rec = map.entry(label.clone()).or_default();
        rec.begin_confirm(request_id)
    };
    if should_destroy {
        if let Err(e) = window.destroy() {
            if let Ok(mut map) = state.0.lock() {
                let rec = map.entry(label).or_default();
                rec.rollback_confirm(request_id);
            }
            return Err(format!("destroy window failed: {e}"));
        }
        Ok(true)
    } else {
        Ok(false)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(feature = "qa-write-barriers")]
    if !std::env::args().any(|a| {
        a.starts_with("--isolated-profile=v16-cut-") || a.starts_with("--isolated-profile=v17-cut-")
    }) {
        return;
    }
    tauri::Builder::default()
        .manage(CloseCoordState::default())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<CloseCoordState>();
                let pending_id: Option<u64> = {
                    let mut map = match state.0.lock() {
                        Ok(m) => m,
                        Err(_) => return,
                    };
                    let rec = map.entry(window.label().to_string()).or_default();
                    match rec.on_close_requested() {
                        Some(req_id) => {
                            api.prevent_close();
                            Some(req_id)
                        }
                        None => None,
                    }
                };
                if let Some(req_id) = pending_id {
                    if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                        let js = format!(
                            "window.dispatchEvent(new CustomEvent('tidemark-close-requested',{{detail:{{requestId:{req_id}}}}}));"
                        );
                        let _ = wv.eval(&js);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            atomic_save_key,
            read_save_key,
            delete_save_key,
            list_save_keys,
            atomic_save_text,
            read_save_text,
            close_ready,
            confirm_close,
            get_window_state,
            set_window_mode,
            open_saves_dir
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tidemark Expedition desktop shell");
}

#[cfg(test)]
mod tests {
    use super::WindowCloseRecord;

    #[test]
    fn rollback_confirm_restores_pending_request_and_prevents_bypass() {
        let mut rec = WindowCloseRecord::default();
        assert_eq!(rec.on_close_requested(), None);
        assert_eq!(rec.mark_ready(), None);

        let req_id = rec.on_close_requested().expect("expected request id");
        assert_eq!(req_id, 1);
        assert_eq!(rec.on_close_requested(), Some(1));

        assert!(rec.begin_confirm(1));
        assert!(!rec.begin_confirm(1));

        rec.rollback_confirm(1);
        assert_eq!(rec.on_close_requested(), Some(1));
        assert!(rec.begin_confirm(1));
        assert_eq!(rec.on_close_requested(), None);
    }

    #[test]
    fn display_mode_validation_and_bounds_clamping() {
        use super::{clamp_logical_bounds, parse_display_mode, validate_save_key, DisplayMode};
        assert_eq!(parse_display_mode("windowed").unwrap(), DisplayMode::Windowed);
        assert_eq!(parse_display_mode("borderless").unwrap(), DisplayMode::Borderless);
        assert_eq!(parse_display_mode("fullscreen").unwrap(), DisplayMode::Fullscreen);
        assert!(parse_display_mode("arbitrary").is_err());
        assert_eq!(clamp_logical_bounds(400, 300), (1024, 640));
        assert_eq!(clamp_logical_bounds(1600, 900), (1600, 900));
        assert!(validate_save_key("isolated-run-01").is_ok());
        assert!(validate_save_key("../escape").is_err());
    }
}
