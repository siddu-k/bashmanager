use std::process::Command;

use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
#[cfg(target_os = "macos")]
use tauri::menu::AboutMetadata;
use tauri::{AppHandle, Emitter, Runtime};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

pub const MENU_EVENT: &str = "menu-action";

const DOCUMENTATION_URL: &str = "https://github.com/siddu-k/bashmanager#readme";
const ISSUES_URL: &str = "https://github.com/siddu-k/bashmanager/issues/new/choose";

pub fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let new_script = MenuItemBuilder::with_id("new-script", "New Script")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let save_script = MenuItemBuilder::with_id("save-script", "Save Script")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let run_script = MenuItemBuilder::with_id("run-script", "Run Script")
        .accelerator("F5")
        .build(app)?;
    let switch_workspace = MenuItemBuilder::with_id("switch-workspace", "Switch Workspace…")
        .accelerator("CmdOrCtrl+Shift+O")
        .build(app)?;
    let settings = MenuItemBuilder::with_id("settings", "Settings…")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;
    let close_window = MenuItemBuilder::with_id("close-window", "Close Window")
        .accelerator("CmdOrCtrl+W")
        .build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit bashmanager")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;

    let command_palette = MenuItemBuilder::with_id("command-palette", "Command Palette…")
        .accelerator("CmdOrCtrl+K")
        .build(app)?;
    let toggle_inspector = MenuItemBuilder::with_id("toggle-inspector", "Toggle Inspector")
        .accelerator("CmdOrCtrl+B")
        .build(app)?;
    let view_scripts = MenuItemBuilder::with_id("view-scripts", "Scripts")
        .accelerator("CmdOrCtrl+1")
        .build(app)?;
    let view_queue = MenuItemBuilder::with_id("view-queue", "Exe Queue")
        .accelerator("CmdOrCtrl+2")
        .build(app)?;
    let view_terminal = MenuItemBuilder::with_id("view-terminal", "Terminal")
        .accelerator("CmdOrCtrl+3")
        .build(app)?;
    let view_runs = MenuItemBuilder::with_id("view-runs", "Run History")
        .accelerator("CmdOrCtrl+4")
        .build(app)?;
    let view_insights = MenuItemBuilder::with_id("view-insights", "Insights")
        .accelerator("CmdOrCtrl+5")
        .build(app)?;
    let view_settings = MenuItemBuilder::with_id("view-settings", "Settings")
        .accelerator("CmdOrCtrl+6")
        .build(app)?;

    let documentation = MenuItemBuilder::with_id("documentation", "Documentation").build(app)?;
    let report_issue = MenuItemBuilder::with_id("report-issue", "Report an Issue").build(app)?;
    let about = MenuItemBuilder::with_id("about", "About bashmanager").build(app)?;

    let mut file_builder = SubmenuBuilder::new(app, "File")
        .item(&new_script)
        .item(&save_script)
        .item(&run_script)
        .separator()
        .item(&switch_workspace);
    #[cfg(not(target_os = "macos"))]
    {
        file_builder = file_builder.separator().item(&settings);
    }
    let file_menu = file_builder
        .separator()
        .item(&close_window)
        .separator()
        .item(&quit)
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;

    let view_menu = SubmenuBuilder::new(app, "View")
        .item(&command_palette)
        .item(&toggle_inspector)
        .separator()
        .item(&view_scripts)
        .item(&view_queue)
        .item(&view_terminal)
        .item(&view_runs)
        .item(&view_insights)
        .item(&view_settings)
        .separator()
        .fullscreen()
        .build()?;

    let window_menu = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize()
        .build()?;

    let help_menu = SubmenuBuilder::new(app, "Help")
        .item(&documentation)
        .item(&report_issue)
        .separator()
        .item(&about)
        .build()?;

    let mut menu = MenuBuilder::new(app);

    #[cfg(target_os = "macos")]
    {
        let app_menu = SubmenuBuilder::new(app, "bashmanager")
            .about(Some(AboutMetadata {
                name: Some("bashmanager".into()),
                version: Some(env!("CARGO_PKG_VERSION").into()),
                comments: Some(
                    "A local-first desktop workspace for shell scripts and everyday commands."
                        .into(),
                ),
                copyright: Some("Copyright © 2026 siddu-k".into()),
                license: Some("MIT".into()),
                ..Default::default()
            }))
            .separator()
            .item(&settings)
            .separator()
            .services()
            .separator()
            .hide()
            .hide_others()
            .show_all()
            .separator()
            .item(&quit)
            .build()?;
        menu = menu.item(&app_menu);
    }

    menu = menu
        .item(&file_menu)
        .item(&edit_menu)
        .item(&view_menu)
        .item(&window_menu)
        .item(&help_menu);

    menu.build()
}

pub fn handle_menu_event<R: Runtime>(app: &AppHandle<R>, id: &str) {
    match id {
        "documentation" => open_url(DOCUMENTATION_URL),
        "report-issue" => open_url(ISSUES_URL),
        "about" => show_about(app),
        _ => {
            let _ = app.emit(MENU_EVENT, id);
        }
    }
}

fn show_about<R: Runtime>(app: &AppHandle<R>) {
    let message = format!(
        "bashmanager {}\n\nA local-first desktop workspace for shell scripts and everyday commands.\n\nMIT License\nCopyright © 2026 siddu-k",
        env!("CARGO_PKG_VERSION")
    );
    app.dialog()
        .message(message)
        .title("About bashmanager")
        .kind(MessageDialogKind::Info)
        .show(|_| {});
}

fn open_url(url: &str) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = Command::new("cmd")
            .args(["/C", "start", "", url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("open").arg(url).spawn();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = Command::new("xdg-open").arg(url).spawn();
    }
}
