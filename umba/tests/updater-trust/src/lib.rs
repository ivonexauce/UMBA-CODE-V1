//! Standalone verification crate for UMBA CODE's updater trust policy assumptions.
//! The desktop updater (`packages/desktop/features/updater`) has no tests by upstream
//! convention; this crate exercises the pinned `rune-update` Ed25519 signature and
//! monotonic-sequence verification used by its production trust policy.
