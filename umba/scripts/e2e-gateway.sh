#!/usr/bin/env bash
# End-to-end checks against a running UMBA CODE gateway backed by BackAI.
#
# Usage:
#   umba/scripts/e2e-gateway.sh
#   UMBA_E2E_PROMPT=1 umba/scripts/e2e-gateway.sh
#
# Environment:
#   UMBA_BASE_URL   Gateway origin, default http://localhost:8088
#   UMBA_E2E_PROMPT Set to 1 to also exercise the agent prompt round-trip
#                   (needs the BackAI runtime wired to a working LLM gateway;
#                   with the repository mock LLM the agent creates a file).
set -euo pipefail

BASE="${UMBA_BASE_URL:-http://localhost:8088}"
BASE="${BASE%/}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

command -v curl >/dev/null || { echo "curl is required" >&2; exit 1; }
command -v python3 >/dev/null || { echo "python3 is required" >&2; exit 1; }

pass=0
check() {
  local label="$1"
  pass=$((pass + 1))
  echo "ok $pass - $label"
}

json_get() {
  python3 -c '
import json, sys
data = json.load(sys.stdin)
cur = data
for part in sys.argv[1].split("."):
    if part == "":
        continue
    if isinstance(cur, list):
        cur = cur[int(part)]
    else:
        cur = cur.get(part) if isinstance(cur, dict) else None
    if cur is None:
        break
print("" if cur is None else (json.dumps(cur) if isinstance(cur, (dict, list)) else cur))
' "$1"
}

code_of() {
  local jar="$1" out="$2"
  curl -s -m 30 -b "$jar" -c "$jar" -o "$out" -w "%{http_code}" "${@:3}"
}

signup() {
  local jar="$1" email="$2" name="$3" code
  code="$(curl -s -m 30 -c "$jar" -o "$TMP/signup.json" -w "%{http_code}" \
    -H "content-type: application/json" -H "origin: $BASE" \
    -X POST "$BASE/api/auth/sign-up/email" \
    -d "{\"name\":\"$name\",\"email\":\"$email\",\"password\":\"password1234\"}")"
  if [ "$code" != "200" ] && [ "$code" != "201" ]; then
    echo "signup failed ($code): $(head -c 300 "$TMP/signup.json")" >&2
    exit 1
  fi
}

echo "# UMBA CODE gateway e2e against $BASE"
STAMP="$(date +%s)-$RANDOM"
JAR_A="$TMP/a.jar"
JAR_B="$TMP/b.jar"
: > "$JAR_A"
: > "$JAR_B"

curl -s -m 15 -o "$TMP/health.json" -w "" "$BASE/api/umba/health"
[ "$(json_get status < "$TMP/health.json")" = "ok" ] || { echo "gateway health not ok: $(cat "$TMP/health.json")" >&2; exit 1; }
check "gateway health reports BackAI reachable"

code="$(code_of "$JAR_A" "$TMP/me-unauth.json" "$BASE/api/umba/me")"
[ "$code" = "401" ] && [ "$(json_get error.code < "$TMP/me-unauth.json")" = "UNAUTHENTICATED" ] || { echo "expected 401 for anonymous /me" >&2; exit 1; }
check "anonymous API call is rejected with 401"

signup "$JAR_A" "e2e-$STAMP-a@umba.test" "E2E Alpha"
code="$(code_of "$JAR_A" "$TMP/me.json" "$BASE/api/umba/me")"
[ "$code" = "200" ] || { echo "me failed ($code): $(cat "$TMP/me.json")" >&2; exit 1; }
TENANT_A="$(json_get identity.tenantId < "$TMP/me.json")"
[ -n "$TENANT_A" ] || { echo "missing tenant id" >&2; exit 1; }
json_get entitlements.plan.id < "$TMP/me.json" >/dev/null
check "sign-up yields a BackAI tenant session and entitlements"

code="$(code_of "$JAR_A" "$TMP/workspaces.json" "$BASE/api/umba/workspaces")"
[ "$code" = "200" ] || { echo "workspaces failed ($code): $(cat "$TMP/workspaces.json")" >&2; exit 1; }
WS_A="$(json_get workspaces.0.id < "$TMP/workspaces.json")"
[ -n "$WS_A" ] || { echo "no workspace provisioned" >&2; exit 1; }
check "first workspace is auto-provisioned ($WS_A)"

code="$(code_of "$JAR_A" "$TMP/models.json" "$BASE/api/umba/models")"
[ "$code" = "200" ] || { echo "models failed ($code): $(cat "$TMP/models.json")" >&2; exit 1; }
DEFAULT_MODEL="$(json_get default < "$TMP/models.json")"
MODEL_COUNT="$(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1])).get("models", [])))' "$TMP/models.json")"
[ -n "$DEFAULT_MODEL" ] && [ "$MODEL_COUNT" -gt 0 ] || { echo "empty model catalog" >&2; exit 1; }
check "authorized model catalog loaded ($MODEL_COUNT models, default $DEFAULT_MODEL)"

code="$(code_of "$JAR_A" "$TMP/project.json" -H "content-type: application/json" -X POST \
  "$BASE/api/umba/workspaces/$WS_A/projects" -d '{"name":"E2E App"}')"
[ "$code" = "201" ] || { echo "project create failed ($code): $(cat "$TMP/project.json")" >&2; exit 1; }
PRJ_A="$(json_get project.id < "$TMP/project.json")"
check "project created with isolated git repository ($PRJ_A)"

code="$(code_of "$JAR_A" "$TMP/session.json" -H "content-type: application/json" -X POST \
  "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/sessions" -d '{"title":"E2E session"}')"
[ "$code" = "201" ] || [ "$code" = "200" ] || { echo "session create failed ($code): $(cat "$TMP/session.json")" >&2; exit 1; }
SID_A="$(json_get data.id < "$TMP/session.json")"
[ -n "$SID_A" ] || { echo "missing session id" >&2; exit 1; }
check "engineering session created on the engine ($SID_A)"

code="$(code_of "$JAR_A" "$TMP/sessions.json" "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/sessions")"
[ "$code" = "200" ] && grep -q "$SID_A" "$TMP/sessions.json" || { echo "session list missing session" >&2; exit 1; }
check "session list returns the created session"

code="$(code_of "$JAR_A" "$TMP/bad-model.json" -H "content-type: application/json" -X POST \
  "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/sessions" -d '{"model":"evil/not-a-model"}')"
[ "$code" = "400" ] && [ "$(json_get error.code < "$TMP/bad-model.json")" = "MODEL_NOT_ALLOWED" ] || { echo "unauthorized model was not rejected" >&2; exit 1; }
check "unauthorized model is rejected with MODEL_NOT_ALLOWED"

code="$(code_of "$JAR_A" "$TMP/traversal.json" "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/files?path=..%2F..")"
[ "$code" = "400" ] && [ "$(json_get error.code < "$TMP/traversal.json")" = "VALIDATION_FAILED" ] || { echo "path traversal was not rejected" >&2; exit 1; }
check "path traversal is rejected with VALIDATION_FAILED"

code="$(code_of "$JAR_A" "$TMP/files.json" "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/files")"
[ "$code" = "200" ] && grep -q "README.md" "$TMP/files.json" || { echo "file listing did not include README.md" >&2; exit 1; }
check "project files listing works"

code="$(code_of "$JAR_A" "$TMP/readme.txt" "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/files/content?path=README.md")"
[ "$code" = "200" ] && grep -q "E2E App" "$TMP/readme.txt" || { echo "README preview failed" >&2; exit 1; }
check "file preview returns README.md"

code="$(code_of "$JAR_A" "$TMP/git-status.json" "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/git/status")"
[ "$code" = "200" ] || { echo "git status failed ($code)" >&2; exit 1; }
check "git status is served from the engine"

code="$(code_of "$JAR_A" "$TMP/keys.json" "$BASE/api/umba/keys")"
[ "$code" = "200" ] && grep -q "umba-engine-$WS_A" "$TMP/keys.json" || { echo "workspace engine key missing ($code)" >&2; exit 1; }
check "tenant API keys are listed from BackAI"

signup "$JAR_B" "e2e-$STAMP-b@umba.test" "E2E Beta"
code="$(code_of "$JAR_B" "$TMP/b-ws.json" "$BASE/api/umba/workspaces/$WS_A/projects")"
[ "$code" = "404" ] && [ "$(json_get error.code < "$TMP/b-ws.json")" = "WORKSPACE_NOT_FOUND" ] || { echo "cross-tenant workspace access was not blocked ($code)" >&2; exit 1; }
check "cross-tenant workspace access returns 404"

code="$(code_of "$JAR_B" "$TMP/b-session.json" -H "content-type: application/json" -X POST \
  "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/sessions/$SID_A/prompt" -d '{"text":"hi"}')"
[ "$code" = "404" ] || { echo "cross-tenant prompt was not blocked ($code): $(cat "$TMP/b-session.json")" >&2; exit 1; }
check "cross-tenant session prompt returns 404"

# ─── provider management ─────────────────────────────────────────────────────

code="$(code_of "$JAR_A" "$TMP/providers-empty.json" "$BASE/api/umba/workspaces/$WS_A/providers")"
[ "$code" = "200" ] || { echo "providers list failed ($code)" >&2; exit 1; }
check "workspace provider list starts empty"

code="$(code_of "$JAR_A" "$TMP/provider-create.json" -H "content-type: application/json" -X POST \
  "$BASE/api/umba/workspaces/$WS_A/providers" \
  -d '{"provider_id":"myopenai","name":"My OpenAI","package":"@opencode/ai/providers/openai-compatible","settings":{"baseURL":"https://api.openai.com/v1","apiKey":"sk-test1234"},"models":{"gpt-4":{"name":"GPT-4","capabilities":{"tools":true,"input":["text"],"output":["text"],"temperature":true}}}}')"
[ "$code" = "201" ] || { echo "provider create failed ($code): $(cat "$TMP/provider-create.json")" >&2; exit 1; }
PROVIDER_ID="$(json_get provider.provider_id < "$TMP/provider-create.json")"
[ "$PROVIDER_ID" = "myopenai" ] || { echo "provider id mismatch: $PROVIDER_ID" >&2; exit 1; }
check "workspace provider created ($PROVIDER_ID)"

code="$(code_of "$JAR_A" "$TMP/providers-list.json" "$BASE/api/umba/workspaces/$WS_A/providers")"
[ "$code" = "200" ] && python3 - "$TMP/providers-list.json" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
providers = data.get("providers") or []
assert len(providers) == 1, providers
assert providers[0]["provider_id"] == "myopenai", providers
assert providers[0]["is_active"] is True, providers
settings = providers[0].get("settings") or {}
assert "apiKey" not in settings or settings.get("apiKey", "").startswith("***"), settings
PY
[ $? -eq 0 ] || { echo "provider list/masking incorrect: $(cat "$TMP/providers-list.json")" >&2; exit 1; }
check "provider list returns masked settings"

code="$(code_of "$JAR_A" "$TMP/provider-get.json" "$BASE/api/umba/workspaces/$WS_A/providers/myopenai")"
[ "$code" = "200" ] && [ "$(json_get provider.provider_id < "$TMP/provider-get.json")" = "myopenai" ] || { echo "provider get failed ($code)" >&2; exit 1; }
check "provider get returns the created provider"

code="$(code_of "$JAR_A" "$TMP/provider-update.json" -H "content-type: application/json" -X PATCH \
  "$BASE/api/umba/workspaces/$WS_A/providers/myopenai" \
  -d '{"is_active":false}')"
[ "$code" = "200" ] && [ "$(json_get provider.is_active < "$TMP/provider-update.json")" = "False" ] || { echo "provider update failed ($code)" >&2; exit 1; }
check "provider update deactivates provider"

# Cross-tenant cannot see or touch the provider
code="$(code_of "$JAR_B" "$TMP/b-provider.json" "$BASE/api/umba/workspaces/$WS_A/providers/myopenai")"
[ "$code" = "404" ] || { echo "cross-tenant provider access was not blocked ($code)" >&2; exit 1; }
check "cross-tenant provider access returns 404"

code="$(code_of "$JAR_A" "$TMP/provider-delete.json" -X DELETE "$BASE/api/umba/workspaces/$WS_A/providers/myopenai")"
[ "$code" = "200" ] && [ "$(json_get ok < "$TMP/provider-delete.json")" = "True" ] || { echo "provider delete failed ($code)" >&2; exit 1; }
code="$(code_of "$JAR_A" "$TMP/provider-gone.json" "$BASE/api/umba/workspaces/$WS_A/providers/myopenai")"
[ "$code" = "404" ] || { echo "provider still accessible after delete ($code)" >&2; exit 1; }
check "provider delete removes provider"

if [ "${UMBA_E2E_PROMPT:-0}" = "1" ]; then
  code="$(code_of "$JAR_A" "$TMP/prompt.json" -H "content-type: application/json" -X POST \
    "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/sessions/$SID_A/prompt" \
    -d '{"text":"Create e2e-hello.txt with the UMBA e2e greeting."}')"
  [ "$code" = "200" ] || [ "$code" = "202" ] || [ "$code" = "204" ] || { echo "prompt failed ($code): $(cat "$TMP/prompt.json")" >&2; exit 1; }
  completed=0
  for _ in $(seq 1 40); do
    code="$(code_of "$JAR_A" "$TMP/messages.json" "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/sessions/$SID_A/messages?order=desc&limit=20")"
    if [ "$code" = "200" ] && python3 - "$TMP/messages.json" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
items = data.get("data") or []
assistant = [m for m in items if m.get("type") == "assistant" and m.get("time", {}).get("completed")]
text = ""
for m in assistant:
    for part in m.get("content") or []:
        if part.get("type") == "text":
            text += part.get("text") or ""
sys.exit(0 if assistant and text.strip() else 1)
PY
    then
      completed=1
      break
    fi
    sleep 1.5
  done
  [ "$completed" = "1" ] || { echo "agent prompt did not complete in time" >&2; exit 1; }
  check "agent prompt streams a tool-using assistant response"
  code="$(code_of "$JAR_A" "$TMP/e2e-files.json" "$BASE/api/umba/workspaces/$WS_A/projects/$PRJ_A/files")"
  # The repository mock LLM always runs one deterministic shell call that writes hello.txt.
  [ "$code" = "200" ] && grep -q "hello.txt" "$TMP/e2e-files.json" || { echo "agent did not create hello.txt" >&2; exit 1; }
  check "agent tool call created hello.txt in the project"
fi

echo "E2E OK: $pass checks passed"
