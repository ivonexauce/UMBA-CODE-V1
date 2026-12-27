# Kubernetes Deployment

The repository ships a raw manifest (`deploy/k8s/umba-code.yaml`) and a Helm chart
(`deploy/charts/umba-code`). Full manifest/chart details, hardened settings and prior kind
verification are in [`V1_KUBERNETES_LIFECYCLE.md`](V1_KUBERNETES_LIFECYCLE.md).

## Validation

```bash
helm lint deploy/charts/umba-code
helm template umba-code deploy/charts/umba-code >/dev/null
kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml
```

## What the manifests enforce

- Single-replica `Recreate` Deployment with a ReadWriteOnce PVC (SQLite gateway storage).
- `automountServiceAccountToken: false`; pod `seccompProfile: RuntimeDefault`.
- Container `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, `privileged: false`,
  `capabilities.drop: [ALL]` plus only the minimal capabilities needed for workspace ownership
  and UID switching (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `KILL`, `SETGID`, `SETUID`), `/tmp` emptyDir.
- Startup TCP, readiness HTTP `/readyz` (fails when BackAI is unreachable), and liveness HTTP
  `/healthz` (process-only, avoids restart loops during BackAI outages) probes.
- ConfigMap carries rate-limit settings and `/data/audit.jsonl`; keep `UMBA_METRICS_TOKEN` in the
  `existingSecret` (never in `values.yaml`/ConfigMap) and keep the audit log/PVC on persistent storage.
- Secrets referenced through an external/`existingSecret` (never placed in values or manifest);
  ingress disabled by default; BackAI hosted separately or via Compose.

## Production requirements

- Provide production `UMBA_PUBLIC_URL` (HTTPS via Ingress/reverse proxy), a valid
  `UMBA_PROVIDER_ENCRYPTION_KEY`, BackAI endpoints/credentials and a backing Postgres.
- Since the gateway runs as root only for workspace `chown`/`setpriv`, ensure the container
  security context matches the manifest when using the Docker image.
- TLS Ingress, backups/PVC snapshots, monitoring, multi-replica/high availability and disaster
  recovery were not verified end-to-end in this environment (single-replica SQLite design).
