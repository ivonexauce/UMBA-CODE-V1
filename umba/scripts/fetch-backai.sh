#!/usr/bin/env bash
# Clone the pinned BackAI source and prepare .umba/backai/.env for the UMBA
# CODE minimal stack. Idempotent: existing clones and generated secrets are
# kept. Requires git and openssl.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKAI_REPO="${BACKAI_REPO:-https://github.com/Agent-Field/BackAI.git}"
BACKAI_PIN="eca3e4f3824f9ebc25d1c0897a8550ff4fe10503"
BACKAI_DIR="${BACKAI_DIR:-$ROOT/.umba/backai}"

command -v git >/dev/null || { echo "git is required" >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }

if [ ! -d "$BACKAI_DIR/.git" ]; then
  mkdir -p "$(dirname "$BACKAI_DIR")"
  git clone "$BACKAI_REPO" "$BACKAI_DIR"
fi

current="$(git -C "$BACKAI_DIR" rev-parse HEAD)"
if [ "$current" != "$BACKAI_PIN" ]; then
  git -C "$BACKAI_DIR" fetch --depth=200 origin "$BACKAI_PIN" 2>/dev/null || git -C "$BACKAI_DIR" fetch origin
  git -C "$BACKAI_DIR" checkout --detach "$BACKAI_PIN"
fi
echo "BackAI source: $BACKAI_DIR @ $BACKAI_PIN"

ENV_FILE="$BACKAI_DIR/.env"
if [ ! -f "$ENV_FILE" ]; then
  cp "$BACKAI_DIR/.env.example" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

set_env() {
  local key="$1" value="$2" file="$3"
  local tmp
  tmp="$(mktemp "$file.XXXXXX")"
  awk -v k="$key" -v v="$value" '
    BEGIN { done = 0 }
    $0 ~ "^#?[[:space:]]*" k "=" { if (!done) { print k "=" v; done = 1 }; next }
    { print }
    END { if (!done) print k "=" v }
  ' "$file" > "$tmp"
  mv "$tmp" "$file"
  chmod 600 "$file"
}

current_value() {
  local key="$1" file="$2"
  awk -F= -v k="$key" '$1 == k { sub(/^[^=]*=/, ""); print; exit }' "$file"
}

set_env AF_STACK_MODE saas "$ENV_FILE"
set_env AF_STACK_MODULE_MULTI_TENANCY true "$ENV_FILE"
set_env AF_STACK_MODULE_BILLING true "$ENV_FILE"

for secret_key in AF_STACK_AUTH_SECRET AF_STACK_KMS_KEY; do
  value="$(current_value "$secret_key" "$ENV_FILE" || true)"
  if [ -z "$value" ] || [ "$value" = "change-me-to-a-real-secret" ] || [ "$value" = "dev-secret-change-me" ] || [ "$value" = "dev-secret-change-me-in-prod" ]; then
    set_env "$secret_key" "$(openssl rand -hex 32)" "$ENV_FILE"
  fi
done

app_db_password="$(current_value AF_STACK_APP_DB_PASSWORD "$ENV_FILE" || true)"
if [ -z "$app_db_password" ] || [ "$app_db_password" = "afstack_app" ] || [ "$app_db_password" = "replace-with-app-role-password" ]; then
  set_env AF_STACK_APP_DB_PASSWORD "$(openssl rand -hex 24)" "$ENV_FILE"
fi

echo "BackAI env prepared: $ENV_FILE (mode 600)"
echo "Next: umba/scripts/deploy.sh config"
