mod session;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    Emitter, Manager,
};

fn install_menu(app: &tauri::App) -> tauri::Result<()> {
    let quit = MenuItem::with_id(app, "quit", "退出 DBDraw", true, Some("CmdOrCtrl+Q"))?;
    let app_menu = Submenu::with_items(
        app,
        "DBDraw",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("关于 DBDraw"), None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    let new_item = MenuItem::with_id(app, "new", "新建项目", true, Some("CmdOrCtrl+N"))?;
    let open_item = MenuItem::with_id(app, "open", "打开…", true, Some("CmdOrCtrl+O"))?;
    let save_item = MenuItem::with_id(app, "save", "保存", true, Some("CmdOrCtrl+S"))?;
    let save_as_item =
        MenuItem::with_id(app, "save-as", "另存为…", true, Some("CmdOrCtrl+Shift+S"))?;
    let export_sql_item = MenuItem::with_id(app, "export-sql", "导出 SQL…", true, None::<&str>)?;
    let export_java_item =
        MenuItem::with_id(app, "export-java", "导出 Java…", true, None::<&str>)?;
    let file_menu = Submenu::with_items(
        app,
        "文件",
        true,
        &[
            &new_item,
            &open_item,
            &PredefinedMenuItem::separator(app)?,
            &save_item,
            &save_as_item,
            &PredefinedMenuItem::separator(app)?,
            &export_sql_item,
            &export_java_item,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        app,
        "编辑",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let fit_item = MenuItem::with_id(app, "fit", "适配窗口", true, None::<&str>)?;
    let view_menu = Submenu::with_items(app, "视图", true, &[&fit_item])?;
    let window_menu = Submenu::with_items(
        app,
        "窗口",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    let help_item = MenuItem::with_id(app, "help", "键盘快捷键", true, None::<&str>)?;
    let help_menu = Submenu::with_items(app, "帮助", true, &[&help_item])?;

    let menu = Menu::with_items(
        app,
        &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu, &help_menu],
    )?;
    app.set_menu(menu)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(session::SessionState::default())
        .manage(session::AppState::default())
        .invoke_handler(tauri::generate_handler![
            session::open_project_dialog,
            session::save_project,
            session::save_project_as,
            session::export_sql,
            session::pick_java_dir,
            session::java_export_conflicts,
            session::export_java,
            session::reload_project,
            session::backup_migration,
            session::write_draft,
            session::read_draft,
            session::clear_draft,
            session::check_draft,
            session::restore_draft,
            session::get_recent_path,
            session::confirm_close,
            session::confirm_quit,
        ])
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            if id == "quit" {
                session::handle_menu_quit(app);
                return;
            }
            if matches!(
                id,
                "new" | "open" | "save" | "save-as" | "export-sql" | "export-java" | "fit" | "help"
            ) {
                let _ = app.emit("menu-command", id);
            }
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                session::handle_close_request(window, api);
            }
        })
        .setup(|app| {
            install_menu(app)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                session::handle_exit_request(app, &api);
            }
        });
}
