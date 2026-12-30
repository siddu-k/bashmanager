pub mod commands;
pub mod db;
pub mod error;
pub mod menu;
pub mod models;
pub mod runner;
pub mod security;
pub mod state;
pub mod terminal;
pub mod workspace;

use tauri::Manager;

use crate::db::Database;
use crate::state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .menu(|app| menu::build_menu(app))
        .on_menu_event(|app, event| menu::handle_menu_event(app, event.id().as_ref()))
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db = Database::open(&data_dir.join("bashmanager.sqlite3"))?;

            let stored_workspace = db.get_setting("workspace")?;
            let default_workspace = app
                .path()
                .document_dir()
                .or_else(|_| app.path().home_dir())
                .unwrap_or_else(|_| data_dir.clone())
                .join("bashmanager");
            let explicit_workspace = std::env::var("BASHMANAGER_WORKSPACE")
                .ok()
                .filter(|value| !value.trim().is_empty());
            let (workspace, needs_workspace_setup) = commands::initialize_workspace(
                explicit_workspace,
                default_workspace.clone(),
                stored_workspace,
            );

            app.manage(AppState::new(
                db,
                workspace,
                default_workspace,
                data_dir,
                needs_workspace_setup,
            ));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::refresh_scripts,
            commands::list_folders,
            commands::create_folder,
            commands::read_script,
            commands::save_script,
            commands::create_script,
            commands::delete_script,
            commands::rename_script,
            commands::toggle_favorite,
            commands::set_lock,
            commands::remove_lock,
            commands::save_queue,
            commands::set_workspace,
            commands::open_workspace_folder,
            commands::run_script,
            commands::run_command,
            commands::write_run_input,
            commands::resize_run,
            commands::cancel_run,
            commands::list_runs,
            commands::clear_runs,
            commands::get_analytics,
            commands::terminal_open,
            commands::terminal_write,
            commands::terminal_resize,
            commands::terminal_close,
            commands::quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building bashmanager");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<AppState>() {
                terminal::close_all_terminals(&state);
                if let Ok(mut active) = state.active_runs.lock() {
                    for (_, sender) in active.drain() {
                        let _ = sender.send(());
                    }
                }
            }
        }
    });
}
