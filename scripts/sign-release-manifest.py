#!/usr/bin/env python3
"""Sign a UMBA CODE update release manifest with an Ed25519 private key.

Usage:
    python3 scripts/sign-release-manifest.py \
        --manifest deploy/updater/release-manifest.json \
        --private-key <path-to-ed25519-pkcs8-pem> \
        --output deploy/updater/release-manifest.signed.json

The private key is read from a file path or the UMBA_UPDATE_SIGNING_KEY_PATH env var.
It is NEVER logged or embedded in the output. The signed manifest is written to --output.

This script is used by the release pipeline to produce signed manifests consumed by
the UMBA CODE desktop updater. Production builds verify manifests against the
compile-time Ed25519 public keys (UMBA_UPDATE_ED25519_PUBLIC_KEYS) and fail closed
when no valid signature is present.
"""

import argparse
import base64
import json
import os
import sys
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import load_pem_private_key


def canonical_manifest(manifest: dict) -> str:
    """Canonical JSON without the signature field, for deterministic signing."""
    unsigned = {k: v for k, v in manifest.items() if k != "signature"}
    return json.dumps(unsigned, sort_keys=True, separators=(",", ":"))


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Sign a UMBA CODE update release manifest with Ed25519"
    )
    parser.add_argument(
        "--manifest",
        required=True,
        help="Path to the unsigned release manifest JSON",
    )
    parser.add_argument(
        "--private-key",
        default=os.environ.get("UMBA_UPDATE_SIGNING_KEY_PATH"),
        help="Path to Ed25519 PKCS#8 PEM private key (or set UMBA_UPDATE_SIGNING_KEY_PATH)",
    )
    parser.add_argument(
        "--output",
        required=True,
        help="Path to write the signed manifest JSON",
    )
    args = parser.parse_args()

    if not args.private_key:
        print("error: --private-key or UMBA_UPDATE_SIGNING_KEY_PATH is required", file=sys.stderr)
        return 2

    manifest_path = Path(args.manifest)
    if not manifest_path.is_file():
        print(f"error: manifest not found: {manifest_path}", file=sys.stderr)
        return 2

    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    with open(args.private_key, "rb") as f:
        private_key = load_pem_private_key(f.read(), password=None)

    if not isinstance(private_key, Ed25519PrivateKey):
        print("error: private key is not an Ed25519 key", file=sys.stderr)
        return 2

    canonical = canonical_manifest(manifest)
    signature = private_key.sign(canonical.encode("utf-8"))
    manifest["signature"] = base64.b64encode(signature).decode("ascii")

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")

    print(f"signed manifest written to {output_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
