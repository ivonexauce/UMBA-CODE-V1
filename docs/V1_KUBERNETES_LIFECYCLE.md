# UMBA CODE V1 Kubernetes Lifecycle

## Status and positioning

Kubernetes is an **optional advanced deployment target**, not the required architecture for the desktop application. The primary V1 stack remains single-host Docker Compose (`docs/V1_DOCKER_LIFECYCLE.md`). Kubernetes artifacts cover the UMBA CODE gateway only; BackAI runtime/customer-app (and Postgres/LLM gateway) must be provided separately and reachable from the gateway pod (in-cluster service URLs or HTTPS URLs configured in the ConfigMap/Values).

Both the manifest and Helm chart preserve the gateway's single-instance design: the registry is a local SQLite database and workspace engines are child processes on the same pod with a ReadWriteOnce data volume. There are no multi-replica, HPA, PDB, or shared-storage claims.

## Kubernetes manifest — `deploy/k8s/umba-code.yaml`

Single multi-document manifest with no embedded credentials:

| Resource | Configuration |
| --- | --- |
| `ServiceAccount` `umba-code` | `automountServiceAccountToken: false` on the ServiceAccount and pod spec. |
| `ConfigMap` `umba-code-config` | Placeholder non-secret config: `UMBA_PUBLIC_URL=https://code.example.com` (must be replaced), `BACKAI_RUNTIME_URL=http://runtime:8080`, `BACKAI_CUSTOMER_APP_URL=http://customer-app:3000`, `UMBA_DESKTOP_CLIENT_ID=umba-code-desktop`, empty `UMBA_DESKTOP_REDIRECT_URI`, `UMBA_MAX_PROMPT_CHARS=100000`, `UMBA_ENGINE_UID_BASE=20000`, empty default/extra model settings. |
| `PersistentVolumeClaim` `umba-code-data` | `ReadWriteOnce`, request `20Gi`; cluster default storage class. |
| `Deployment` `umba-code` | `replicas: 1`, `strategy: Recreate` (avoids RWO volume races), pod `seccompProfile: RuntimeDefault`, `terminationGracePeriodSeconds: 30`, container port `http` 8088, env `UMBA_HOST=0.0.0.0`, `UMBA_PORT=8088`, `UMBA_DATA_DIR=/data`, `UMBA_BIN=/usr/local/bin/umba`; `envFrom` ConfigMap and optional Secret `umba-code-secrets` (must be created to supply `UMBA_PROVIDER_ENCRYPTION_KEY` and other secret env values). Probes: startup TCP (5 s period, 3 s timeout, 24 failures), readiness HTTP GET `/api/umba/health` (10 s, 3 s timeout, failure threshold 3, success 1), liveness TCP (20 s, 3 s timeout, 3 failures). Resources requests `100m` CPU / `128Mi` memory, limits `2` CPU / `2Gi` memory. Container securityContext: `runAsNonRoot: false` (root needed only to `chown`/`setpriv` workspace engines to unique UID), `allowPrivilegeEscalation: false`, `privileged: false`, `readOnlyRootFilesystem: true`, capabilities drop `ALL`, add only `CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `KILL`, `SETGID`, `SETUID`; mounts PVC at `/data` and `emptyDir` at `/tmp`. |
| `Service` `umba-code` | `ClusterIP` port 80 → targetPort `http` (8088). No ingress/TLS in the raw manifest. |

Header comments document the apply order: build/push image, edit ConfigMap `UMBA_PUBLIC_URL`, optionally create secret `umba-code-secrets`, create namespace `umba-code`, then `kubectl -n umba-code apply -f deploy/k8s/umba-code.yaml`.

### Manual validation (2026-12-18)

```text
$ kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml
serviceaccount/umba-code created (dry run)
configmap/umba-code-config created (dry run)
persistentvolumeclaim/umba-code-data created (dry run)
deployment.apps/umba-code created (dry run)
service/umba-code created (dry run)
```

No resources were applied to the running `kind-umba-code` cluster; it only contains its control-plane defaults (`coredns`, `local-path-provisioner`, `kubernetes` service). No image was pushed to a registry, no PVC was bound, and no Deployment rollout was executed.

## Helm chart — `deploy/charts/umba-code`

Chart metadata (`Chart.yaml`): `apiVersion: v2`, name `umba-code`, description "UMBA CODE gateway (BackAI-authenticated control plane and workspace engine proxy)", `type: application`, `version: 0.1.0`, `appVersion: "1.0.0"`, `kubeVersion: ">=1.25.0-0"`.

Templates: `_helpers.tpl`, `configmap.yaml`, `deployment.yaml`, `ingress.yaml`, `pvc.yaml`, `service.yaml`, `serviceaccount.yaml`, `NOTES.txt`.

`values.yaml` defaults:

- **image**: repository `umba-gateway`, tag `latest`, pullPolicy `IfNotPresent`; `imagePullSecrets: []`.
- **serviceAccount**: create true, empty name, no annotations.
- **config**: same placeholder public URL/BackAI URLs/desktop-auth settings said above (`publicUrl: https://code.example.com`, `desktopRedirectUri: ""`, etc.).
- **existingSecret**: `""` by default; template references `<fullname>-secrets` as an optional secret ref when empty. Secrets are never placed in values; NOTES instructs creating the secret with `UMBA_PROVIDER_ENCRYPTION_KEY` before enabling provider secrets in production.
- **service**: `ClusterIP`, port 80.
- **ingress**: disabled by default (`enabled: false`, empty className/annotations, example host `code.example.com` path Prefix, empty TLS list).
- **persistence**: enabled, `existingClaim: ""`, empty storageClass, accessModes `[ReadWriteOnce]`, size `20Gi`, annotations `{}`.
- **resources / security**: same requests/limits and hardened container securityContext as the raw manifest (read-only rootfs, drop ALL + six minimal caps, `allowPrivilegeEscalation: false`, `privileged: false`, `runAsNonRoot: false`); pod seccomp `RuntimeDefault`.
- **scheduling**: `nodeSelector: {}`, `tolerations: []`, `affinity: {}`.

`deployment.yaml` enforces `replicas: 1` and `strategy: Recreate`, mounts the PVC (`existingClaim`/created PVC) or `emptyDir` when persistence disabled, mounts `/tmp` emptyDir, and references the configmap and secret. `NOTES.txt` repeats: confirm HTTPS public URL and BackAI URLs, create optional secret, run exactly one replica, terminate TLS at ingress/reverse proxy.

### Manual validation (2026-12-18)

```text
$ helm lint deploy/charts/umba-code
==> Linting deploy/charts/umba-code
[INFO] Chart.yaml: icon is recommended
1 chart(s) linted, 0 chart(s) failed

$ helm template umba-code deploy/charts/umba-code >/dev/null
helm template ok  (exit 0)
```

`deploy/charts/umba-code` was not installed into any cluster. No ingress controller/TLS certificate, external DNS, storage provisioner behavior, `existingSecret` lookup, rollout, or rollback was live-tested.

## Desktop plugin Kubernetes lifecycle (`packages/desktop/plugins/umba-lifecycle`)

The same optional `umba-lifecycle` plugin provides allow-listed `kubectl`/`helm` actions. Settings include project folder, lifecycle environment (`development`/`production`) and an optional Kubernetes context name (validated; passed as `kubectl --context <name>` / `helm --kube-context <name>`). The plugin **never reads, writes, or displays kubeconfig contents or credentials**; `kubectl`/`helm` use the user's own configuration. There are no fields for tokens, kubeconfigs, or arbitrary flags.

### Allowed actions

| Read-only / local (no confirmation) | Mutating (explicit confirmation) |
| --- | --- |
| `kubectl-version` (`kubectl version --client`), `helm-version` (`helm version --short`), `current-context` (`kubectl config current-context`), `contexts` (`kubectl config get-contexts -o name`), `cluster-info` (`kubectl cluster-info --request-timeout=5s`, 15 s plan timeout), `namespaces`, `deployments -n <ns> -o wide`, `pods -n <ns> -o wide`, `services -n <ns>`, `events -n <ns> --sort-by=.lastTimestamp`, `logs -n <ns> <pod> --tail=<n>`, `rollout-status -n <ns> deployment/<name> --timeout=60s`, `validate` (`kubectl -n <ns> apply --dry-run=client -f <manifest>`; explanation notes kubectl may contact API for schema discovery), `helm-lint` (`helm lint <chart>` local), `helm-template` (`helm template <release> <chart> --namespace <ns>` local) | `scale -n <ns> deployment/<name> --replicas=<n>`, `rollback -n <ns> rollout undo deployment/<name> [--to-revision=<rev>]`, `apply -n <ns> apply -f <manifest>`, `helm-upgrade -n <ns> upgrade --install <release> <chart> --namespace <ns>` (plan timeout 600 s). |

All mutating actions require explicit confirmation through the UI dialog. If lifecycle environment is `production`, or the context/namespace name looks production-like (prod/production pattern), the plan is marked `productionSensitive` and the user must type `production` exactly (`authorizePlan` rejects any other/omitted token). Read-only actions have `confirmation: "none"`. The controller enforces single in-flight action, project-directory scope, timeout, output truncation to 6000 characters, strict success criteria (`ok === true`, exit code 0, not timedOut), and blocks new starts after dispose. All action inputs are validated (namespace DNS label fallback `default`, workload/pod names, relative manifest/chart paths with no traversal, replica integer, revision integer, release name, port, image/name patterns).

### Generation helpers

`k8s.generateManifest(spec)` validates a DNS-label application name, namespace, image, replicas (default 1), port (default 3000) and emits a minimal **credential-free** Deployment + Service YAML with TCP readiness/liveness probes and requests `50m`/`64Mi`, limits `500m`/`512Mi`; it includes a comment to supply secrets separately. `generateHelmValues(spec)` emits a small values scaffold with placeholder registry image, `replicaCount: 1`, ClusterIP service port 3000, and a "never put secrets here" comment. Unit tests verify these helpers produce credential-free output and default plugin paths resolve to shipped files (`deploy/k8s/umba-code.yaml`, `deploy/charts/umba-code`).

### Plugin verification

- `umba/tests/desktop-lifecycle-plugin.test.ts` (21 tests across Docker and Kubernetes): read-only detection/context/connectivity commands; namespaced reads for deployments/pods/services/events/logs/rollout status; local validation and Helm rendering; mutating actions require confirmation and flag production-like targets; unknown actions/credential-shaped inputs/unsafe names rejected; `authorizePlan` gates confirmation and typed production approval; `describePlan` shows safe command/explanation; `summarizeResult` strict success; manifest generation free of credentials; controller preview/authorize/typed-production/failure/dispose flows; settings normalization; I18n keys/labels complete.
- `umba/tests/desktop-deploy.test.ts` validates raw manifest and Helm chart defaults/templates (security context, probes, single replica/Recreate, secret external reference, optional ingress/PVC, default deploy paths). Combined `cd umba && bun test`: 131 pass, 0 fail.

## Not verified / limitations

- **Live cluster deployment verified then cleaned up**: `kubectl apply` against `kind-umba-code` was run in namespace `umba-code` using a locally derived gateway image containing current Phase 2 source/console; reached deployment 1/1 Ready, bound 20Gi RWO PVC, Service ClusterIP, in-pod health 200 `{"status":"ok","backai":true}`, invalid bearer `401 INVALID_TOKEN`, read-only rootfs (`/etc` write fails, `/tmp` works), no service-account token mounted, `CapEff=0xeb` (six caps), `NoNewPrivs=1`, and Service port-forward returned health 200 with security headers and `authorize` missing-state 400. Manifest/secret/namespace were removed after recording evidence; no ingress/TLS, PVC across replicas, rollback/scale test, or BackAI in-cluster deployment was performed. Evidence: `docs/evidence/v1-phase2/kubernetes/live-deployment.txt`.
- **Gateway-only artifacts**: BackAI runtime/customer-app/Postgres, LLM gateway, ingress controller/cert manager and DNS are external prerequisites, not bundled in the manifest/chart. Values config placeholders (`https://code.example.com`, `http://runtime:8080`, `http://customer-app:3000`) must be replaced.
- **Single replica only**: no HA or multiple replicas; ReadWriteOnce volume; engines run in the gateway pod with per-workspace `setpriv` UIDs requiring the listed root capabilities. A restricted Pod Security standard that forbids these capabilities/root would need redesign.
- **No NetworkPolicy, PodDisruptionBudget, ServiceMonitor, backup/restore jobs, or image signing/registry automation** included. Supply secrets via your own Secret mechanism (e.g. External Secrets) and test backup/restore separately.
- **Plugin Kubernetes actions** were not executed in a built desktop app; unit tests use fake runners. `kubectl`/`helm` on the audit host: kubectl context `kind-umba-code`, Helm v4.3.0, kind cluster `umba-code` running.
- **Helm lint informational warning**: `Chart.yaml: icon is recommended`; not a failure. Chart version `0.1.0` is an initial scaffold, not a published release artifact.
