# Model Providers

UMBA CODE supports two layers of model configuration: the platform model catalog managed by
BackAI and per-workspace "bring your own key" providers stored encrypted by the gateway.

## Platform models (BackAI catalog)

- The gateway reads the catalog from BackAI (`GET /api/v1/llm/models`).
- Session creation and `POST .../sessions/:sid/model` require the requested model ID to exist in
  the catalog (otherwise `400 MODEL_NOT_ALLOWED`).
- Each engine is configured with a single `backai` provider containing the catalog models and
  the workspace's scoped tenant key (`umba-engine-<workspaceId>` with `llm:read`, `llm:write`).
- `UMBA_DEFAULT_MODEL` selects an initial default when allowed; `UMBA_EXTRA_MODELS` can add
  operator-defined entries. `UMBA_DISABLE_MODELS_FETCH` defaults to `true` so the engine does not
  fetch upstream OpenCode model metadata.
- LLM calls go through BackAI's gateway (`/api/v1/llm`) with workspace key attribution. The
  default adapter is `remote`: BackAI forwards to the operator's gateway speaking BackAI's
  `llm-chat-v1` protocol (`UMBA_LLM_REMOTE_URL`, optional `UMBA_LLM_REMOTE_TOKEN`). The `litellm`
  adapter is an upstream alternative; `umba/dev/mock-llm.ts` is deterministic and dev/test only.

## Workspace providers (BYOK)

Routes: `GET/POST /api/umba/workspaces/:ws/providers`, `GET/PATCH/DELETE .../providers/:providerId`.

- Validated fields: `provider_id`, `package`, `name`, `settings` (baseURL, apiKey, etc.), `models`.
- API keys/secret settings are encrypted at rest in gateway SQLite (`settings_enc`, AES-256-GCM
  with HKDF per-record key from `UMBA_PROVIDER_ENCRYPTION_KEY`), never logged, and returned
  masked (`***<last4>`). Masked placeholders are preserved on PATCH.
- Workspace CRUD stops the workspace engine so config is regenerated on next start.
- Provider IDs toggled off (`is_active: false`) or outside workspace scope are not exposed.

## Workspace engine credentials

- `workspaces.engine_key` and `workspaces.engine_password` are generated/minted by the gateway
  and stored encrypted with the `enc:v1:` prefix (Phase 4). Legacy plaintext rows are migrated
  on startup; responses never include these secrets.
- Engine HTTP calls use the per-engine random Basic Auth password over loopback.

## Free/open-weight models and limitations

The website's Free AI and Models pages document free-tier and local-model options honestly as an
editorial reference, not a guarantee of availability. Real provider API keys, real local model
servers, and live upstream calls were not exercised in this environment. See
[`V1_BACKAI_AUTHENTICATION.md`](V1_BACKAI_AUTHENTICATION.md) and
[`KNOWN_LIMITATIONS.md`](KNOWN_LIMITATIONS.md).
