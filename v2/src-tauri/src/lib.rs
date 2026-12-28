pub mod commands;
pub mod db;
pub mod error;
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
        .plugin(tauri_plugin_dialog::init())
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
            let (workspace, should_seed) = commands::initialize_workspace(
                explicit_workspace,
                default_workspace,
                stored_workspace,
            );
            if should_seed {
                commands::seed_default_workspace(&workspace);
            }

            app.manage(AppState::new(db, workspace, data_dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::refresh_scripts,
            commands::read_script,
            commands::save_script,
            commands::create_script,
            commands::delete_script,
            commands::rename_script,
            commands::toggle_favorite,
            commands::set_lock,
            commands::remove_lock,
            commands::set_workspace,
            commands::open_workspace_folder,
            commands::run_script,
            commands::run_command,
            commands::cancel_run,
            commands::list_runs,
            commands::clear_runs,
            commands::get_analytics,
            commands::terminal_open,
            commands::terminal_write,
            commands::terminal_resize,
            commands::terminal_close,
        ])
        .build(tauri::generate_context!())
        .expect("error while building bashmanager");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<AppState>() {
                terminal::close_all_terminals(&state);
            }
        }
    });
}
