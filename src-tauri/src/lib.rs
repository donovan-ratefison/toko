use std::{
    env, fs, io,
    path::{Path, PathBuf},
};

use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

pub mod agent_term;
pub mod backup;
pub mod clipboard;
pub mod herdr;
pub mod mobile;
pub mod mods;
pub mod secrets;

/// Identifier and database file of the app before its rename to Toko.
const LEGACY_IDENTIFIER: &str = "mg.bubblego.promptforger";
const LEGACY_DB: &str = "prompt-forger.db";
/// Same values as tauri.conf.json (identifier) and src/data/sqlite/db.ts (database).
const IDENTIFIER: &str = "mg.toko";
const DB: &str = "toko.db";

/// Copies the data of Prompt Forger to the Toko folders, once: the database with its -wal and -shm files,
/// and the webview data folder (local storage). Never moves or deletes: the old folders stay as a backup.
/// Returns false and does nothing when the Toko database already exists or when there is no old database.
pub fn copy_legacy_data(
    old_config: &Path,
    new_config: &Path,
    old_data: &Path,
    new_data: &Path,
) -> io::Result<bool> {
    let new_db = new_config.join(DB);
    if new_db.exists() || !old_config.join(LEGACY_DB).exists() {
        return Ok(false);
    }
    fs::create_dir_all(new_config)?;
    for suffix in ["", "-wal", "-shm"] {
        let from = old_config.join(format!("{LEGACY_DB}{suffix}"));
        if from.exists() {
            fs::copy(&from, new_config.join(format!("{DB}{suffix}")))?;
        }
    }
    if old_data.is_dir() && !new_data.exists() {
        copy_dir(old_data, new_data)?;
    }
    Ok(true)
}

/// Copies a folder tree: each file and each subfolder. Symbolic links are ignored.
pub(crate) fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            continue;
        }
        let target = to.join(entry.file_name());
        if file_type.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else if file_type.is_file() {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// Absolute base directory from an XDG variable, or `$HOME/<fallback>`. None without HOME.
#[cfg(target_os = "linux")]
fn base_dir(variable: &str, fallback: &str) -> Option<PathBuf> {
    if let Some(value) = env::var_os(variable) {
        let path = PathBuf::from(value);
        if path.is_absolute() {
            return Some(path);
        }
    }
    env::var_os("HOME").map(|home| PathBuf::from(home).join(fallback))
}

/// Limits glibc malloc to 2 arenas. Without a limit, glibc gives each thread its own arena (up to 8 per core),
/// and each arena keeps the memory that its thread freed. The IPC answers of a board load are megabytes, so each
/// Tokio and IPC thread kept its peak: 157 MB of heap after 20 board changes, 73 MB with 2 arenas.
/// True when glibc accepts the value. Call it before the first thread starts.
#[cfg(all(target_os = "linux", target_env = "gnu"))]
fn limit_malloc_arenas() -> bool {
    use std::os::raw::c_int;
    extern "C" {
        fn mallopt(param: c_int, value: c_int) -> c_int;
    }
    // M_ARENA_MAX in malloc.h.
    const M_ARENA_MAX: c_int = -8;
    // SAFETY: mallopt only sets a malloc parameter.
    unsafe { mallopt(M_ARENA_MAX, 2) == 1 }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    limit_malloc_arenas();
    // Wayland ignores "always on top" and the position of a window. The widget mode needs
    // the two, so the app runs on X11 (XWayland) unless the user sets GDK_BACKEND.
    #[cfg(target_os = "linux")]
    if std::env::var_os("GDK_BACKEND").is_none() {
        std::env::set_var("GDK_BACKEND", "x11");
    }
    #[cfg(target_os = "linux")]
    if let (Some(config), Some(data)) = (
        base_dir("XDG_CONFIG_HOME", ".config"),
        base_dir("XDG_DATA_HOME", ".local/share"),
    ) {
        if let Err(error) = copy_legacy_data(
            &config.join(LEGACY_IDENTIFIER),
            &config.join(IDENTIFIER),
            &data.join(LEGACY_IDENTIFIER),
            &data.join(IDENTIFIER),
        ) {
            eprintln!("Toko: the data of Prompt Forger could not be copied: {error}");
        }
    }

    let migrations = vec![
        Migration {
            version: 1,
            description: "init",
            sql: include_str!("../../src/data/migrations/0001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "mvp",
            sql: include_str!("../../src/data/migrations/0002_mvp.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "feedback",
            sql: include_str!("../../src/data/migrations/0003_feedback.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "board_order",
            sql: include_str!("../../src/data/migrations/0004_board_order.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "board_links",
            sql: include_str!("../../src/data/migrations/0005_board_links.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "card_images",
            sql: include_str!("../../src/data/migrations/0006_card_images.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "link_label_color",
            sql: include_str!("../../src/data/migrations/0007_link_label_color.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "robots",
            sql: include_str!("../../src/data/migrations/0008_robots.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "bot_params",
            sql: include_str!("../../src/data/migrations/0009_bot_params.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "board_background",
            sql: include_str!("../../src/data/migrations/0010_board_background.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "link_ai_status",
            sql: include_str!("../../src/data/migrations/0012_link_ai_status.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 13,
            description: "board_groups",
            sql: include_str!("../../src/data/migrations/0013_board_groups.sql"),
            kind: MigrationKind::Up,
        },
    Migration {
        version: 14,
        description: "card_rating",
        sql: include_str!("../../src/data/migrations/0014_card_rating.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 15,
        description: "bot_plan",
        sql: include_str!("../../src/data/migrations/0015_bot_plan.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 16,
        description: "card_reminder",
        sql: include_str!("../../src/data/migrations/0016_card_reminder.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 17,
        description: "notification",
        sql: include_str!("../../src/data/migrations/0017_notification.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 18,
        description: "timeblock",
        sql: include_str!("../../src/data/migrations/0018_timeblock.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 19,
        description: "timeblock_type_colors",
        sql: include_str!("../../src/data/migrations/0019_timeblock_type_colors.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 20,
        description: "label",
        sql: include_str!("../../src/data/migrations/0020_label.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 21,
        description: "label_text",
        sql: include_str!("../../src/data/migrations/0021_label_text.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 22,
        description: "label_pin",
        sql: include_str!("../../src/data/migrations/0022_label_pin.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 23,
        description: "saved_highlight",
        sql: include_str!("../../src/data/migrations/0023_saved_highlight.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 24,
        description: "ephemeral_rename",
        sql: include_str!("../../src/data/migrations/0024_ephemeral_rename.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 25,
        description: "board_image",
        sql: include_str!("../../src/data/migrations/0025_board_image.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 26,
        description: "board_rules",
        sql: include_str!("../../src/data/migrations/0026_board_rules.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 27,
        description: "library_robots",
        sql: include_str!("../../src/data/migrations/0027_library_robots.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 28,
        description: "board_pin",
        sql: include_str!("../../src/data/migrations/0028_board_pin.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 29,
        description: "card_send",
        sql: include_str!("../../src/data/migrations/0029_card_send.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 30,
        description: "card_send_schedule",
        sql: include_str!("../../src/data/migrations/0030_card_send_schedule.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 31,
        description: "card_origin",
        sql: include_str!("../../src/data/migrations/0031_card_origin.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 32,
        description: "card_send_queue",
        sql: include_str!("../../src/data/migrations/0032_card_send_queue.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 33,
        description: "agent_history",
        sql: include_str!("../../src/data/migrations/0033_agent_history.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 34,
        description: "card_send_reply_file",
        sql: include_str!("../../src/data/migrations/0034_card_send_reply_file.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 35,
        description: "tag_style",
        sql: include_str!("../../src/data/migrations/0035_tag_style.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 36,
        description: "tag_style_bot",
        sql: include_str!("../../src/data/migrations/0036_tag_style_bot.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 37,
        description: "card_tag_position",
        sql: include_str!("../../src/data/migrations/0037_card_tag_position.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 38,
        description: "card_send_clear_first",
        sql: include_str!("../../src/data/migrations/0038_card_send_clear_first.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 39,
        description: "card_send_trim_before",
        sql: include_str!("../../src/data/migrations/0039_card_send_trim_before.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 40,
        description: "card_time",
        sql: include_str!("../../src/data/migrations/0040_card_time.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 41,
        description: "card_stack",
        sql: include_str!("../../src/data/migrations/0041_card_stack.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 42,
        description: "card_send_delivered",
        sql: include_str!("../../src/data/migrations/0042_card_send_delivered.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 43,
        description: "card_send_notify_ntfy",
        sql: include_str!("../../src/data/migrations/0043_card_send_notify_ntfy.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 44,
        description: "shift_plan",
        sql: include_str!("../../src/data/migrations/0044_shift_plan.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 45,
        description: "card_send_attach_images",
        sql: include_str!("../../src/data/migrations/0045_card_send_attach_images.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 46,
        description: "card_send_launch_choices",
        sql: include_str!("../../src/data/migrations/0046_card_send_launch_choices.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 47,
        description: "card_send_direct_run",
        sql: include_str!("../../src/data/migrations/0047_card_send_direct_run.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 48,
        description: "default_board_name",
        sql: include_str!("../../src/data/migrations/0048_default_board_name.sql"),
        kind: MigrationKind::Up,
    },
    ];

    tauri::Builder::default()
        // First plugin: a second start (a toko:// link on Linux and Windows) gives its link to the deep-link plugin of
        // the first Toko, then stops. The window of the first Toko comes to the front.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:toko.db", migrations)
                .build(),
        )
        .setup(|_app| {
            // The packages declare the toko scheme, but the .desktop file of the deb has no %u: the link would not
            // reach Toko. register_all writes a handler file with %u (Linux) or the registry key (Windows) for this
            // executable. An AppImage or a copied executable also needs it.
            #[cfg(any(target_os = "linux", windows))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(error) = _app.deep_link().register_all() {
                    eprintln!("Toko: the toko:// links could not be registered: {error}");
                }
            }
            Ok(())
        })
        .manage(herdr::Jobs::default())
        .manage(mobile::MobileState::default())
        .register_asynchronous_uri_scheme_protocol("toko-mod", |context, request, responder| {
            mods::protocol(context.app_handle(), request.uri().path(), responder)
        })
        .invoke_handler(tauri::generate_handler![
            backup::backup_status,
            backup::backup_begin,
            backup::backup_end,
            clipboard::clipboard_image_png,
            herdr::herdr_exec,
            herdr::herdr_cancel,
            herdr::herdr_locate,
            herdr::herdr_locate_hc,
            herdr::herdr_locate_direct,
            herdr::herdr_install_hc,
            herdr::herdr_start_server,
            herdr::herdr_write_file,
            herdr::herdr_read_file,
            herdr::herdr_clean_cache,
            herdr::card_inbox_take,
            herdr::card_inbox_finish,
            herdr::local_hostname,
            agent_term::direct_open_terminal,
            agent_term::agent_session_read,
            mobile::mobile_start,
            mobile::mobile_stop,
            mobile::mobile_set_auth,
            mobile::mobile_reply,
            mobile::mobile_qr,
            mobile::mobile_default_address,
            mobile::mobile_set_mods,
            mobile::mobile_tailscale_address,
            mods::mods_list,
            mods::mods_stamp,
            mods::mods_examples,
            mods::mods_install,
            mods::mods_update,
            mods::mods_pack,
            mods::mods_unpack,
            mods::mods_inbox_take,
            mods::mods_read_bundle,
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_delete
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    #[test]
    fn glibc_accepts_the_arena_limit() {
        assert!(super::limit_malloc_arenas());
    }
}
