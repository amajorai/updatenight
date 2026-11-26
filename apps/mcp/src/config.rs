use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct Config {
    pub access_token: Option<String>,
}

fn config_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("updatenight")
        .join("mcp-config.json")
}

pub fn load() -> Config {
    load_from(&config_path())
}

fn load_from(path: &Path) -> Config {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save(config: &Config) -> anyhow::Result<()> {
    save_to(&config_path(), config)
}

fn save_to(path: &Path, config: &Config) -> anyhow::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(config)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

        let mut options = OpenOptions::new();
        options.write(true).create(true).truncate(true).mode(0o600);
        let mut file = options.open(path)?;
        file.set_permissions(fs::Permissions::from_mode(0o600))?;
        file.write_all(json.as_bytes())?;
    }
    #[cfg(not(unix))]
    {
        let mut file = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(path)?;
        file.write_all(json.as_bytes())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{load_from, save_to, Config};
    use std::fs;

    #[test]
    fn token_config_round_trips_and_is_private_on_unix() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let path = directory.path().join("updatenight/mcp-config.json");
        let config = Config {
            access_token: Some("test-access-token".to_string()),
        };

        save_to(&path, &config).expect("config is saved");
        assert_eq!(load_from(&path), config);

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;

            let permissions = fs::metadata(path)
                .expect("config metadata")
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(permissions, 0o600);
        }
    }

    #[test]
    fn config_save_reports_filesystem_failures() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let blocked_parent = directory.path().join("not-a-directory");
        fs::write(&blocked_parent, "file").expect("blocking file is created");

        let result = save_to(
            &blocked_parent.join("mcp-config.json"),
            &Config {
                access_token: Some("test-access-token".to_string()),
            },
        );
        assert!(
            result.is_err(),
            "a failed token write must be visible to login"
        );
    }
}
