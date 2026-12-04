mod publisher;
mod recorder;
mod sources;
mod window_ops;

use publisher::publish_file_blocking;
use recorder::{default_recordings_dir, RecorderManager, StartRecordingRequest};
use slscreen_core::cursor_zoom::{generate_auto_zoom_regions, generate_smart_pace_regions};
use slscreen_core::media_server::MediaServer;
use slscreen_core::presets::{
    built_in_presets, create_user_preset, delete_user_preset, load_user_presets, StudioPreset,
    StyleAppearance,
};
use slscreen_core::projects::{
    delete_project, repair_and_discover_recordings, upsert_project, StudioProject,
};
use slscreen_core::publish::{
    delete_share_item, load_publish_config, load_share_history, save_publish_config, PublishConfig,
    PublishedShareItem,
};
use slscreen_core::teleprompter::{
    load_teleprompter_state, save_teleprompter_state, TeleprompterState,
};
use sources::{list_capture_inventory, CaptureInventory};
use std::path::PathBuf;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use window_ops::{
    close_annotation_overlay, open_compact_hud, restore_main_window, reveal_in_folder,
    set_annotation_passthrough, set_window_capture_excluded, toggle_annotation_overlay,
    toggle_annotation_passthrough, toggle_teleprompter, ExportFileRegistry,
};

fn data_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("slscreen"))
}

fn presets_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("presets.json")
}

fn projects_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("projects.json")
}

fn teleprompter_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("teleprompter.json")
}

fn publish_config_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("publish_config.json")
}

fn shares_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("shares.json")
}

fn allow_project_files(app: &AppHandle, media: &MediaServer, project: &StudioProject) {
    if !project.video_path.is_empty() {
        let vp = std::path::Path::new(&project.video_path);
        media.allow_file(vp);
        let _ = app.asset_protocol_scope().allow_file(vp);
    }
    if let Some(ref wp) = project.webcam_path {
        if !wp.is_empty() {
            let p = std::path::Path::new(wp);
            media.allow_file(p);
            let _ = app.asset_protocol_scope().allow_file(p);
        }
    }
}

#[tauri::command]
fn get_capture_inventory() -> CaptureInventory {
    list_capture_inventory()
}

#[tauri::command]
fn start_recording(
    app: AppHandle,
    recorder: State<'_, RecorderManager>,
    request: StartRecordingRequest,
) -> Result<(), String> {
    recorder.start(&app, &data_dir(&app), request)?;
    let _ = open_compact_hud(&app, true);
    Ok(())
}

#[tauri::command]
fn pause_recording(recorder: State<'_, RecorderManager>) -> Result<(), String> {
    recorder.set_paused(true)
}

#[tauri::command]
fn resume_recording(recorder: State<'_, RecorderManager>) -> Result<(), String> {
    recorder.set_paused(false)
}

#[tauri::command]
async fn stop_recording(app: AppHandle) -> Result<StudioProject, String> {
    let app_for_stop = app.clone();
    let project = tauri::async_runtime::spawn_blocking(move || {
        let recorder = app_for_stop.state::<RecorderManager>();
        let index = projects_path(&app_for_stop);
        recorder.stop(&app_for_stop, &index)
    })
    .await
    .map_err(|e| format!("stop recording task failed: {e}"))??;

    let media = app.state::<MediaServer>();
    allow_project_files(&app, &media, &project);
    let _ = restore_main_window(&app, true);
    let _ = app.emit("project-ready", &project);
    Ok(project)
}

#[tauri::command]
fn is_recording(recorder: State<'_, RecorderManager>) -> bool {
    recorder.is_recording()
}

#[tauri::command]
fn list_projects(app: AppHandle, media: State<'_, MediaServer>) -> Vec<StudioProject> {
    let projects = repair_and_discover_recordings(&projects_path(&app), &default_recordings_dir());
    for p in &projects {
        allow_project_files(&app, &media, p);
    }
    projects
}

#[tauri::command]
fn recover_recordings(app: AppHandle, media: State<'_, MediaServer>) -> Vec<StudioProject> {
    let rec_dir = default_recordings_dir();
    media.allow_root(&rec_dir);
    let _ = app.asset_protocol_scope().allow_directory(&rec_dir, true);
    let projects = repair_and_discover_recordings(&projects_path(&app), &rec_dir);
    for p in &projects {
        allow_project_files(&app, &media, p);
    }
    projects
}

#[tauri::command]
fn open_recordings_folder() -> Result<(), String> {
    reveal_in_folder(&default_recordings_dir().to_string_lossy())
}

#[tauri::command]
fn save_project(
    app: AppHandle,
    media: State<'_, MediaServer>,
    project: StudioProject,
) -> Result<StudioProject, String> {
    allow_project_files(&app, &media, &project);
    upsert_project(&projects_path(&app), project)
}

#[tauri::command]
fn remove_project(app: AppHandle, id: String) -> Result<bool, String> {
    delete_project(&projects_path(&app), &id)
}

#[tauri::command]
fn import_video_project(
    app: AppHandle,
    media: State<'_, MediaServer>,
    video_path: String,
    duration_ms: Option<u64>,
    width: Option<u32>,
    height: Option<u32>,
) -> Result<StudioProject, String> {
    let p = PathBuf::from(&video_path);
    let title = p
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Imported Video".to_string());
    let project = StudioProject::new(
        title,
        video_path,
        None,
        None,
        duration_ms.unwrap_or(10_000),
        width.unwrap_or(1920),
        height.unwrap_or(1080),
        Vec::new(),
        Vec::new(),
    );
    allow_project_files(&app, &media, &project);
    upsert_project(&projects_path(&app), project)
}

#[tauri::command]
fn regenerate_auto_zoom(project: StudioProject) -> StudioProject {
    let mut updated = project;
    updated.zoom_regions =
        generate_auto_zoom_regions(&updated.cursor_samples, updated.duration_ms);
    updated
}

#[tauri::command]
fn auto_pace_idle_gaps(project: StudioProject) -> StudioProject {
    let mut updated = project;
    updated.speed_regions = generate_smart_pace_regions(
        &updated.cursor_samples,
        &updated.zoom_regions,
        updated.duration_ms,
    );
    updated
}

#[tauri::command]
fn get_publish_config(app: AppHandle) -> PublishConfig {
    load_publish_config(&publish_config_path(&app))
}

#[tauri::command]
fn save_publish_config_cmd(app: AppHandle, config: PublishConfig) -> Result<(), String> {
    save_publish_config(&publish_config_path(&app), &config)
}

#[tauri::command]
fn list_published_shares(app: AppHandle) -> Vec<PublishedShareItem> {
    load_share_history(&shares_path(&app))
}

#[tauri::command]
fn delete_published_share(app: AppHandle, id: String) -> Result<bool, String> {
    delete_share_item(&shares_path(&app), &id)
}

#[tauri::command]
fn create_temp_publish_path(ext: String) -> String {
    let clean_ext = if ext.eq_ignore_ascii_case("gif") {
        "gif"
    } else {
        "mp4"
    };
    let dir = std::env::temp_dir().join("slscreen-publish");
    let _ = std::fs::create_dir_all(&dir);
    dir.join(format!("slscreen-{}.{clean_ext}", uuid::Uuid::new_v4()))
        .to_string_lossy()
        .to_string()
}

#[tauri::command]
async fn publish_media_file(
    app: AppHandle,
    file_path: String,
    title: String,
    provider: String,
    litterbox_expiry: String,
    cleanup_after: Option<bool>,
) -> Result<PublishedShareItem, String> {
    let cfg = load_publish_config(&publish_config_path(&app));
    let hist = shares_path(&app);
    let path_buf = PathBuf::from(&file_path);
    let should_cleanup = cleanup_after.unwrap_or(false);

    tauri::async_runtime::spawn_blocking(move || {
        let res = publish_file_blocking(
            &path_buf,
            &title,
            &provider,
            &litterbox_expiry,
            &cfg,
            &hist,
        );
        if should_cleanup {
            let _ = std::fs::remove_file(&path_buf);
        }
        res
    })
    .await
    .map_err(|e| format!("publish task failed: {e}"))?
}

#[tauri::command]
fn list_style_presets(app: AppHandle) -> Vec<StudioPreset> {
    let mut all = built_in_presets();
    all.extend(load_user_presets(&presets_path(&app)));
    all
}

#[tauri::command]
fn create_style_preset(
    app: AppHandle,
    name: String,
    appearance: StyleAppearance,
) -> Result<StudioPreset, String> {
    create_user_preset(&presets_path(&app), &name, appearance)
}

#[tauri::command]
fn delete_style_preset(app: AppHandle, id: String) -> Result<bool, String> {
    delete_user_preset(&presets_path(&app), &id)
}

#[tauri::command]
fn load_teleprompter(app: AppHandle) -> TeleprompterState {
    load_teleprompter_state(&teleprompter_path(&app))
}

#[tauri::command]
fn save_teleprompter(app: AppHandle, state: TeleprompterState) -> Result<(), String> {
    save_teleprompter_state(&teleprompter_path(&app), &state)
}

#[tauri::command]
fn toggle_teleprompter_window(app: AppHandle) -> Result<bool, String> {
    toggle_teleprompter(&app)
}

#[tauri::command]
fn open_hud_mode(app: AppHandle, hide_main: Option<bool>) -> Result<(), String> {
    open_compact_hud(&app, hide_main.unwrap_or(true))
}

#[tauri::command]
fn exit_hud_mode(app: AppHandle, close_hud: Option<bool>) -> Result<(), String> {
    restore_main_window(&app, close_hud.unwrap_or(true))
}

#[tauri::command]
fn toggle_annotation_mode(
    app: AppHandle,
    recorder: State<'_, RecorderManager>,
) -> Result<bool, String> {
    toggle_annotation_overlay(&app, recorder.current_bounds())
}

#[tauri::command]
fn set_annotation_click_through(app: AppHandle, passthrough: bool) -> Result<bool, String> {
    set_annotation_passthrough(&app, passthrough)
}

#[tauri::command]
fn close_annotation_mode(app: AppHandle) -> Result<(), String> {
    close_annotation_overlay(&app)
}

#[tauri::command]
fn create_sample_video_path(app: AppHandle, media: State<'_, MediaServer>) -> String {
    let dir = std::env::temp_dir().join("slscreen-samples");
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("SLScreen-Sample-Demo-v25.mp4");
    media.allow_root(&dir);
    media.allow_file(&path);
    let _ = app.asset_protocol_scope().allow_directory(&dir, true);
    let _ = app.asset_protocol_scope().allow_file(&path);
    path.to_string_lossy().to_string()
}

#[tauri::command]
fn set_capture_excluded(window: tauri::WebviewWindow, excluded: bool) -> Result<bool, String> {
    set_window_capture_excluded(&window, excluded)
}

#[tauri::command]
fn open_in_folder(path: String) -> Result<(), String> {
    reveal_in_folder(&path)
}

#[tauri::command]
fn export_begin(
    registry: State<'_, ExportFileRegistry>,
    output_path: String,
) -> Result<String, String> {
    registry.begin(&output_path)
}

#[tauri::command]
fn export_chunk(
    registry: State<'_, ExportFileRegistry>,
    export_id: String,
    chunk_base64: String,
) -> Result<usize, String> {
    registry.append_base64(&export_id, &chunk_base64)
}

#[tauri::command]
fn export_write_at(
    registry: State<'_, ExportFileRegistry>,
    export_id: String,
    position: u64,
    chunk_base64: String,
) -> Result<usize, String> {
    registry.write_at_base64(&export_id, position, &chunk_base64)
}

#[tauri::command]
fn export_finish(
    registry: State<'_, ExportFileRegistry>,
    export_id: String,
) -> Result<String, String> {
    registry.finish(&export_id)
}

#[tauri::command]
fn export_abort(registry: State<'_, ExportFileRegistry>, export_id: String) {
    registry.abort(&export_id);
}

#[tauri::command]
fn get_app_info(media: State<'_, MediaServer>) -> serde_json::Value {
    serde_json::json!({
        "name": "SLScreen",
        "version": env!("CARGO_PKG_VERSION"),
        "engine": "Rust + Tauri v2 + Windows Graphics Capture",
        "hasNativeWgc": env!("SLSCREEN_HAS_WGC_BIN") == "1",
        "repository": "https://github.com/SalyyS1/SLScreen",
        "license": "MIT",
        "mediaPort": media.port(),
        "mediaToken": media.token(),
        "recordingsDir": default_recordings_dir().to_string_lossy().to_string()
    })
}

pub fn run() {
    let media_server = MediaServer::start(vec![default_recordings_dir(), std::env::temp_dir()])
        .expect("failed to start local media server");

    tauri::Builder::default()
        .manage(media_server)
        .manage(RecorderManager::default())
        .manage(ExportFileRegistry::default())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let rec_dir = default_recordings_dir();
            let _ = app.asset_protocol_scope().allow_directory(&rec_dir, true);
            let _ = app
                .asset_protocol_scope()
                .allow_directory(std::env::temp_dir(), true);

            let show_item = MenuItem::with_id(app, "show", "Open SLScreen Studio", true, None::<&str>)?;
            let hud_item = MenuItem::with_id(
                app,
                "hud",
                "Compact Recording Bar (Ctrl+Shift+M)",
                true,
                None::<&str>,
            )?;
            let draw_item = MenuItem::with_id(
                app,
                "annotate",
                "Screen Draw & Notes (Ctrl+Shift+D)",
                true,
                None::<&str>,
            )?;
            let tele_item = MenuItem::with_id(
                app,
                "teleprompter",
                "Toggle Teleprompter",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit SLScreen", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&show_item, &hud_item, &draw_item, &tele_item, &quit_item],
            )?;

            if let Ok(sc_draw) = "CommandOrControl+Shift+D".parse::<Shortcut>() {
                let _ = app.global_shortcut().on_shortcut(sc_draw, |handle, _sc, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        let bounds = handle.state::<RecorderManager>().current_bounds();
                        let _ = toggle_annotation_overlay(handle, bounds);
                    }
                });
            }
            if let Ok(sc_pass) = "CommandOrControl+Shift+X".parse::<Shortcut>() {
                let _ = app.global_shortcut().on_shortcut(sc_pass, |handle, _sc, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        let _ = toggle_annotation_passthrough(handle);
                    }
                });
            }
            if let Ok(sc_hud) = "CommandOrControl+Shift+M".parse::<Shortcut>() {
                let _ = app.global_shortcut().on_shortcut(sc_hud, |handle, _sc, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        let _ = open_compact_hud(handle, true);
                    }
                });
            }
            if let Ok(sc_rec) = "CommandOrControl+Shift+R".parse::<Shortcut>() {
                let _ = app.global_shortcut().on_shortcut(sc_rec, |handle, _sc, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        let recorder = handle.state::<RecorderManager>();
                        if recorder.is_recording() {
                            let app_for_stop = handle.clone();
                            tauri::async_runtime::spawn(async move {
                                let app_inner = app_for_stop.clone();
                                let res = tauri::async_runtime::spawn_blocking(move || {
                                    let rec = app_inner.state::<RecorderManager>();
                                    let idx = projects_path(&app_inner);
                                    rec.stop(&app_inner, &idx)
                                })
                                .await;
                                if let Ok(Ok(project)) = res {
                                    let media = app_for_stop.state::<MediaServer>();
                                    allow_project_files(&app_for_stop, &media, &project);
                                    let _ = restore_main_window(&app_for_stop, true);
                                    let _ = app_for_stop.emit("project-ready", &project);
                                }
                            });
                        } else {
                            let _ = open_compact_hud(handle, true);
                            let _ = handle.emit("hud-quick-record", ());
                        }
                    }
                });
            }

            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .menu(&menu)
                    .tooltip("SLScreen Studio")
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "show" => {
                            let _ = restore_main_window(app, false);
                        }
                        "hud" => {
                            let _ = open_compact_hud(app, true);
                        }
                        "annotate" => {
                            let bounds = app.state::<RecorderManager>().current_bounds();
                            let _ = toggle_annotation_overlay(app, bounds);
                        }
                        "teleprompter" => {
                            let _ = toggle_teleprompter(app);
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            if let Some(win) = app.get_webview_window("main") {
                                let _ = win.unminimize();
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    })
                    .build(app);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_capture_inventory,
            start_recording,
            pause_recording,
            resume_recording,
            stop_recording,
            is_recording,
            list_projects,
            recover_recordings,
            open_recordings_folder,
            save_project,
            remove_project,
            import_video_project,
            regenerate_auto_zoom,
            auto_pace_idle_gaps,
            get_publish_config,
            save_publish_config_cmd,
            list_published_shares,
            delete_published_share,
            create_temp_publish_path,
            publish_media_file,
            list_style_presets,
            create_style_preset,
            delete_style_preset,
            load_teleprompter,
            save_teleprompter,
            toggle_teleprompter_window,
            open_hud_mode,
            exit_hud_mode,
            toggle_annotation_mode,
            set_annotation_click_through,
            close_annotation_mode,
            create_sample_video_path,
            set_capture_excluded,
            open_in_folder,
            export_begin,
            export_chunk,
            export_write_at,
            export_finish,
            export_abort,
            get_app_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running SLScreen");
}

#[cfg(test)]
mod tests {
    use super::window_ops::ExportFileRegistry;
    use base64::Engine;
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn export_registry_streams_chunks_to_disk() {
        let dir = std::env::temp_dir().join(format!("slscreen-export-{}", Uuid::new_v4()));
        let target = dir.join("out.mp4");
        let reg = ExportFileRegistry::default();
        let id = reg.begin(target.to_str().unwrap()).expect("begin");
        let b64 = base64::engine::general_purpose::STANDARD.encode(b"SLScreen-MP4");
        assert_eq!(reg.append_base64(&id, &b64).expect("chunk"), 12);
        let saved = reg.finish(&id).expect("finish");
        assert_eq!(fs::read(&saved).expect("read"), b"SLScreen-MP4");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_registry_supports_random_access_write_at() {
        let dir = std::env::temp_dir().join(format!("slscreen-pwrite-{}", Uuid::new_v4()));
        let target = dir.join("faststart.mp4");
        let reg = ExportFileRegistry::default();
        let id = reg.begin(target.to_str().unwrap()).expect("begin");
        let body = base64::engine::general_purpose::STANDARD.encode(b"MDAT");
        let header = base64::engine::general_purpose::STANDARD.encode(b"MOOV");
        assert_eq!(reg.write_at_base64(&id, 4, &body).expect("write body"), 4);
        assert_eq!(reg.write_at_base64(&id, 0, &header).expect("write header"), 4);
        let saved = reg.finish(&id).expect("finish");
        assert_eq!(fs::read(&saved).expect("read"), b"MOOVMDAT");
        let _ = fs::remove_dir_all(&dir);
    }
}
