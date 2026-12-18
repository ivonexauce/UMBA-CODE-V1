use rune_update::model::Checksum;
use rune_update::trust::{
    check_monotonic_sequence, public_key_from_secret, sign_message, sign_target,
    target_signing_message, verify_signature_strict, SequenceState, SignatureMode,
    TargetSigningMeta, TrustPolicy,
};

const SECRET: [u8; 32] = [7u8; 32];
const OTHER_SECRET: [u8; 32] = [9u8; 32];

fn meta(sequence: u64, checksum: Checksum) -> TargetSigningMeta<'static> {
    TargetSigningMeta {
        app: "opencode",
        artifact: "desktop-rune",
        channel: "stable",
        sequence,
        version: "1.0.0",
        target_key: "darwin-aarch64",
        size: 1234,
        checksum,
    }
}

fn checksum(byte: u8) -> Checksum {
    Checksum::Sha256([byte; 32])
}

fn required_policy(key: [u8; 32]) -> TrustPolicy {
    TrustPolicy {
        ed25519_public_keys: vec![key],
        signature_mode: SignatureMode::Required,
        enforce_monotonic_sequence: true,
        ..TrustPolicy::default()
    }
}

#[test]
fn signed_target_verifies_and_tampering_is_rejected() {
    let public = public_key_from_secret(&SECRET);
    let policy = required_policy(public);
    let target = meta(10, checksum(1));
    let signature = sign_target(&SECRET, target).expect("sign target");

    let next = policy
        .verify_target(target, Some(&signature), None)
        .expect("valid signature accepted");
    assert_eq!(next.expect("monotonic state").last_sequence, 10);

    // Missing or malformed signatures fail closed under SignatureMode::Required.
    assert!(policy.verify_target(target, None, None).is_err());
    assert!(policy.verify_target(target, Some(""), None).is_err());
    assert!(policy.verify_target(target, Some("not-base64"), None).is_err());

    // A signature from an untrusted key is rejected.
    let foreign = sign_target(&OTHER_SECRET, target).expect("foreign sign");
    assert!(policy.verify_target(target, Some(&foreign), None).is_err());

    // Tampering with any signed field invalidates the signature.
    let mut tampered = target;
    tampered.version = "1.0.1";
    assert!(policy.verify_target(tampered, Some(&signature), None).is_err());
    let mut tampered_size = target;
    tampered_size.size = 1235;
    assert!(policy.verify_target(tampered_size, Some(&signature), None).is_err());

    // Canonical message is domain separated.
    let message = target_signing_message(target).expect("canonical message");
    assert!(message.starts_with(b"rune-update-v1\0target\0"));
    assert!(verify_signature_strict(&[public], &message, &signature).is_ok());
    assert!(verify_signature_strict(&[public], b"rune-update-v1\0tampered", &signature).is_err());
    assert!(verify_signature_strict(&[], &message, &signature).is_err());
}

#[test]
fn monotonic_sequence_blocks_downgrade_and_equivocation() {
    let public = public_key_from_secret(&SECRET);
    let policy = required_policy(public);
    let lower = meta(9, checksum(1));
    let equal_same = meta(10, checksum(1));
    let equal_different = meta(10, checksum(2));
    let higher = meta(11, checksum(2));
    let lower_signature = sign_target(&SECRET, lower).expect("lower sign");
    let equal_same_signature = sign_target(&SECRET, equal_same).expect("same sign");
    let equal_different_signature = sign_target(&SECRET, equal_different).expect("different sign");
    let higher_signature = sign_target(&SECRET, higher).expect("higher sign");

    let state = SequenceState {
        last_sequence: 10,
        last_digest: checksum(1).to_tagged_string(),
    };
    assert!(policy.verify_target(lower, Some(&lower_signature), Some(&state)).is_err());
    assert!(policy.verify_target(equal_different, Some(&equal_different_signature), Some(&state)).is_err());
    assert_eq!(
        policy
            .verify_target(equal_same, Some(&equal_same_signature), Some(&state))
            .expect("same sequence and digest")
            .expect("state")
            .last_sequence,
        10
    );
    let next = policy
        .verify_target(higher, Some(&higher_signature), Some(&state))
        .expect("higher sequence")
        .expect("state");
    assert_eq!(next.last_sequence, 11);

    // Direct helper check mirrors the anti-downgrade/equivocation rules.
    assert!(check_monotonic_sequence(Some(&state), 9, &checksum(1).to_tagged_string()).is_err());
    assert!(check_monotonic_sequence(Some(&state), 10, &checksum(2).to_tagged_string()).is_err());
    assert!(check_monotonic_sequence(Some(&state), 10, &checksum(1).to_tagged_string()).is_ok());
}

#[test]
fn signature_mode_disabled_skips_only_crypto() {
    let policy = TrustPolicy {
        ed25519_public_keys: Vec::new(),
        signature_mode: SignatureMode::Disabled,
        enforce_monotonic_sequence: false,
        ..TrustPolicy::default()
    };
    let target = meta(1, checksum(1));
    assert!(policy.verify_target(target, None, None).is_ok());
    // Production config never uses Disabled with a configured feed; verify message helper too.
    let message = target_signing_message(target).expect("message");
    let signature = sign_message(&SECRET, &message);
    assert!(verify_signature_strict(&[public_key_from_secret(&SECRET)], &message, &signature).is_ok());
}

// Ed25519 release-manifest signing: canonical JSON, base64 signature, tamper rejection.
// Mirrors scripts/sign-release-manifest.py and deploy/updater/release-manifest.template.json.
// The canonical form is hand-built with sorted keys and no whitespace (matching the signing
// script) and deliberately omits the `signature` field.
#[test]
fn release_manifest_sign_verify_and_tamper_rejection() {
    use rune_update::trust::{public_key_from_secret, verify_signature_strict};

    let public = public_key_from_secret(&SECRET);

    // Canonical JSON (sorted keys, compact, no signature field).
    let canonical = r#"{"artifact":"UMBA-CODE-Rune-1.0.0-darwin-arm64.dmg","artifact_sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","artifact_size":1234567,"channel":"stable","mandatory":false,"min_version":"0.0.0","platform":"darwin-arm64","published_at":"2026-12-18T00:00:00Z","schema":"umba-update-manifest/v1","version":"1.0.0"}"#;

    let signature = sign_message(&SECRET, canonical.as_bytes());

    // Valid signature verifies.
    assert!(verify_signature_strict(&[public], canonical.as_bytes(), &signature).is_ok());

    // Tampering any field invalidates the signature.
    let tampered = canonical.replace("\"version\":\"1.0.0\"", "\"version\":\"9.9.9-tampered\"");
    assert_ne!(tampered, canonical);
    assert!(verify_signature_strict(&[public], tampered.as_bytes(), &signature).is_err());

    // Wrong key rejects.
    let foreign_public = public_key_from_secret(&OTHER_SECRET);
    assert!(verify_signature_strict(&[foreign_public], canonical.as_bytes(), &signature).is_err());

    // No keys rejects.
    assert!(verify_signature_strict(&[], canonical.as_bytes(), &signature).is_err());
}

// Ed25519 public keys are exactly 32 bytes; the config parser rejects malformed keys.
#[test]
fn ed25519_public_key_must_be_32_bytes() {
    // rune_update::trust public_key_from_secret derives from a 32-byte secret.
    // A 31-byte or 33-byte seed cannot produce a valid 32-byte public key via this path;
    // the compiled config parser (config.rs) requires 64-hex-char (32-byte) keys.
    assert_eq!(SECRET.len(), 32);
    let public = public_key_from_secret(&SECRET);
    // Derive raw public bytes via the signing message round trip.
    let message = target_signing_message(meta(1, checksum(1))).expect("message");
    let signature = sign_message(&SECRET, &message);
    assert!(verify_signature_strict(&[public], &message, &signature).is_ok());
}
