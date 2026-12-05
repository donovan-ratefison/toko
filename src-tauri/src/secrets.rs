//! The secrets of Toko in the system keyring: Secret Service on Linux, Credential Manager on Windows.
//! Only the names of `NAMES` are accepted. An error text never contains the secret value.

use keyring::{Entry, Error};

const SERVICE: &str = "mg.toko";
const NAMES: &[&str] = &["openrouter.api_key"];

fn entry(name: &str) -> Result<Entry, String> {
    if !NAMES.contains(&name) {
        return Err(format!("Unknown secret name: {name}"));
    }
    Entry::new(SERVICE, name).map_err(message)
}

/// The keyring error texts name the store and the attributes, never the value.
fn message(error: Error) -> String {
    format!("System keyring error: {error}")
}

/// The secret, or None when the keyring has no entry. Err when the keyring does not work.
#[tauri::command(async)]
pub fn secret_get(name: String) -> Result<Option<String>, String> {
    match entry(&name)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(Error::NoEntry) => Ok(None),
        Err(error) => Err(message(error)),
    }
}

#[tauri::command(async)]
pub fn secret_set(name: String, value: String) -> Result<(), String> {
    entry(&name)?.set_password(&value).map_err(message)
}

/// No entry is not an error.
#[tauri::command(async)]
pub fn secret_delete(name: String) -> Result<(), String> {
    match entry(&name)?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(error) => Err(message(error)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_a_name_out_of_the_list() {
        assert!(secret_get("other".into()).unwrap_err().contains("Unknown secret name"));
        assert!(secret_set("other".into(), "x".into()).is_err());
        assert!(secret_delete("other".into()).is_err());
    }

    /// Uses the real keyring of the machine: cargo test -- --ignored keyring_round_trip
    #[test]
    #[ignore]
    fn keyring_round_trip() {
        let entry = Entry::new(SERVICE, "toko-test").unwrap();
        entry.set_password("toko-test-value").unwrap();
        assert_eq!(entry.get_password().unwrap(), "toko-test-value");
        entry.delete_credential().unwrap();
        assert!(matches!(entry.get_password(), Err(Error::NoEntry)));
    }
}
