use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;

use crate::error::{AppError, AppResult};

pub fn hash_password(password: &str) -> AppResult<String> {
    if password.trim().len() < 3 {
        return Err(AppError::msg(
            "Password must be at least 3 characters long",
        ));
    }
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    argon2
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|e| AppError::msg(format!("Could not hash password: {e}")))
}

pub fn verify_password(password_hash: &str, password: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(password_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_and_verifies_passwords() {
        let hash = hash_password("correct horse").unwrap();
        assert_ne!(hash, "correct horse");
        assert!(verify_password(&hash, "correct horse"));
        assert!(!verify_password(&hash, "wrong horse"));
        assert!(!verify_password("not-a-hash", "correct horse"));
    }

    #[test]
    fn rejects_short_passwords() {
        assert!(hash_password("ab").is_err());
        assert!(hash_password("  ab  ").is_err());
    }

    #[test]
    fn salts_each_hash_differently() {
        let first = hash_password("same-secret").unwrap();
        let second = hash_password("same-secret").unwrap();
        assert_ne!(first, second);
        assert!(verify_password(&first, "same-secret"));
        assert!(verify_password(&second, "same-secret"));
    }
}
