import { describe, expect, test } from "bun:test"
import { chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const ROOT = path.resolve(import.meta.dir, "../..")
const read = (relative: string) => Bun.file(path.join(ROOT, relative)).text()
const exists = (relative: string) => Bun.file(path.join(ROOT, relative)).exists()
const parseYaml = (source: string): unknown => Bun.YAML.parse(source)

function field(value: unknown, ...keys: (string | number)[]): unknown {
  let current = value
  for (const key of keys) {
    if (Array.isArray(current)) current = current[Number(key)]
    else if (current && typeof current === "object") current = (current as Record<string, unknown>)[String(key)]
    else return undefined
  }
  return current
}

interface ComposeService {
  build?: { context?: string; dockerfile?: string; args?: Record<string, string> }
  profiles?: string[]
  ports?: string[]
  expose?: string[]
  volumes?: unknown[]
  environment?: Record<string, string>
  command?: string[]
  restart?: string
  depends_on?: Record<string, { condition?: string }>
  healthcheck?: { test?: string[]; interval?: string; timeout?: string; retries?: number; start_period?: string }
  read_only?: boolean
  tmpfs?: string[]
  security_opt?: string[]
  cap_drop?: string[]
  cap_add?: string[]
  logging?: { driver?: string; options?: Record<string, string> }
  extra_hosts?: string[]
  image?: string
  working_dir?: string
}

interface ComposeFile {
  services: Record<string, ComposeService>
  volumes?: Record<string, unknown>
}

const excludedServices = ["minio", "litellm", "agentfield", "dashboard", "supportdesk-agent"]
const gatewayCaps = ["CHOWN", "DAC_OVERRIDE", "FOWNER", "KILL", "SETGID", "SETUID"]

describe("Docker Compose deployment profiles", () => {
  test("base overlay selects only the minimal stack and excludes the rest", async () => {
    const source = await read("deploy/compose.yaml")
    const compose = parseYaml(source) as ComposeFile
    expect(Object.keys(compose.services)).toEqual(expect.arrayContaining(["postgres", "runtime", "customer-app", "gateway", ...excludedServices]))
    for (const name of excludedServices) {
      expect(compose.services[name].profiles).toEqual(["umba-excluded"])
      expect(compose.services[name].ports ?? []).toEqual([])
    }
    for (const name of ["minio", "litellm"]) {
      expect(compose.services[name].volumes ?? []).toEqual([])
    }
    const active = Object.entries(compose.services)
      .filter(([, service]) => !service.profiles?.includes("umba-excluded"))
      .map(([name]) => name)
      .sort()
    expect(active).toEqual(["customer-app", "gateway", "postgres", "runtime"])

    const postgres = compose.services.postgres
    expect(postgres.ports).toEqual([])
    expect(postgres.restart).toBe("unless-stopped")

    const runtime = compose.services.runtime
    expect(runtime.ports).toEqual([])
    expect(runtime.volumes).toEqual([])
    expect(runtime.environment).toEqual(
      expect.objectContaining({
        AF_STACK_MODE: "saas",
        AF_STACK_MODULE_MULTI_TENANCY: "true",
        AF_STACK_MODULE_BILLING: "true",
        AF_STACK_SANDBOX_ADAPTER: "e2b",
        AF_STACK_LLM_GATEWAY_ADAPTER: "${UMBA_LLM_ADAPTER:-remote}",
        AF_STACK_LLM_REMOTE_URL: "${UMBA_LLM_REMOTE_URL:-}",
        AF_STACK_LLM_REMOTE_TOKEN: "${UMBA_LLM_REMOTE_TOKEN:-}",
      }),
    )
    expect(Object.keys(runtime.depends_on ?? {})).toEqual(["postgres"])
    expect(runtime.depends_on?.postgres.condition).toBe("service_healthy")

    const customerApp = compose.services["customer-app"]
    expect(customerApp.ports).toEqual([])
    expect(customerApp.environment?.BETTER_AUTH_URL).toBe("${UMBA_PUBLIC_URL:-http://localhost:8088}")
    expect(customerApp.environment?.BETTER_AUTH_TRUSTED_ORIGINS).toContain("http://localhost:8088")
    expect(Object.keys(customerApp.depends_on ?? {}).sort()).toEqual(["postgres", "runtime"])

    const gateway = compose.services.gateway
    expect(gateway.build?.context).toBe("${UMBA_REPO_ROOT:-.}")
    expect(gateway.build?.dockerfile).toBe("deploy/Dockerfile.gateway")
    expect(gateway.environment?.UMBA_HOST).toBe("0.0.0.0")
    expect(String(gateway.environment?.UMBA_PORT)).toBe("8088")
    expect(gateway.environment?.BACKAI_RUNTIME_URL).toBe("http://runtime:8080")
    expect(gateway.environment?.BACKAI_CUSTOMER_APP_URL).toBe("http://customer-app:3000")
    expect(gateway.environment?.UMBA_PROVIDER_ENCRYPTION_KEY).toBe("${UMBA_PROVIDER_ENCRYPTION_KEY:-}")
    expect(gateway.environment?.UMBA_DESKTOP_CLIENT_ID).toBe("${UMBA_DESKTOP_CLIENT_ID:-umba-code-desktop}")
    expect(gateway.environment?.UMBA_DESKTOP_REDIRECT_URI).toBe("${UMBA_DESKTOP_REDIRECT_URI:-}")
    expect(gateway.environment?.UMBA_TRUST_PROXY).toBe("${UMBA_TRUST_PROXY:-false}")
    expect(gateway.ports).toEqual(["${UMBA_BIND_ADDR:-127.0.0.1}:${UMBA_PORT:-8088}:8088"])
    expect(gateway.volumes).toEqual(["umba-data:/data"])
    expect(gateway.healthcheck?.test).toEqual(["CMD", "curl", "-fsS", "http://127.0.0.1:8088/api/umba/health"])
    expect(Object.keys(compose.volumes ?? {})).toEqual(["umba-data"])

    expect(JSON.stringify(compose)).not.toContain("docker.sock")
    for (const file of [
      "deploy/compose.yaml",
      "deploy/compose.dev.yaml",
      "deploy/compose.prod.yaml",
      "deploy/.env.example",
    ]) {
      expect(await read(file)).not.toMatch(/\/var\/run\/docker\.sock/)
    }
  })

  test("dev overlay mounts source read-only, publishes loopback ports and adds mock LLM", async () => {
    const dev = parseYaml(await read("deploy/compose.dev.yaml")) as ComposeFile
    const gateway = dev.services.gateway
    expect(gateway.command).toEqual(["bun", "--watch", "run", "src/server.ts"])
    expect(gateway.volumes).toHaveLength(4)
    for (const volume of gateway.volumes ?? []) {
      expect(String(volume)).toMatch(/:ro$/)
    }
    expect(gateway.volumes).toEqual(
      expect.arrayContaining([
        "${UMBA_REPO_ROOT:-.}/umba/gateway/src:/app/umba/gateway/src:ro",
        "${UMBA_REPO_ROOT:-.}/umba/gateway/console:/app/umba/gateway/console:ro",
        "${UMBA_REPO_ROOT:-.}/umba/gateway/package.json:/app/umba/gateway/package.json:ro",
        "${UMBA_REPO_ROOT:-.}/umba/gateway/tsconfig.json:/app/umba/gateway/tsconfig.json:ro",
      ]),
    )

    const runtime = dev.services.runtime
    expect(runtime.environment).toEqual(
      expect.objectContaining({
        AF_STACK_LLM_GATEWAY_ADAPTER: "remote",
        AF_STACK_LLM_REMOTE_URL: "http://mock-llm:4320",
        AF_STACK_LLM_REMOTE_TOKEN: "",
      }),
    )
    expect(runtime.depends_on).toEqual({ postgres: { condition: "service_healthy" }, "mock-llm": { condition: "service_started" } })
    expect(runtime.ports).toEqual(["127.0.0.1:${UMBA_DEV_RUNTIME_PORT:-18080}:8080"])
    expect(dev.services["customer-app"].ports).toEqual(["127.0.0.1:${UMBA_DEV_CUSTOMER_APP_PORT:-13400}:3000"])
    expect(dev.services.postgres.ports).toEqual(["127.0.0.1:${UMBA_DEV_POSTGRES_PORT:-15433}:5432"])

    const mock = dev.services["mock-llm"]
    expect(mock.image).toBe("oven/bun:1.4")
    expect(mock.command).toEqual(["bun", "/app/mock-llm.ts"])
    expect(mock.working_dir).toBe("/app")
    expect(mock.read_only).toBe(true)
    expect(mock.tmpfs).toEqual(["/tmp"])
    expect(mock.security_opt).toContain("no-new-privileges:true")
    expect(mock.cap_drop).toEqual(["ALL"])
    expect(mock.expose).toEqual(["4320"])
    expect(mock.ports).toBeUndefined()
    expect(mock.healthcheck?.test?.slice(0, 2)).toEqual(["CMD", "bun"])
    expect(mock.restart).toBe("unless-stopped")
  })

  test("prod overlay requires HTTPS and hardens the gateway container", async () => {
    const prod = parseYaml(await read("deploy/compose.prod.yaml")) as ComposeFile
    const gateway = prod.services.gateway
    expect(gateway.environment?.UMBA_ENV).toBe("production")
    expect(gateway.environment?.UMBA_PUBLIC_URL).toContain("${UMBA_PUBLIC_URL:?")
    expect(gateway.environment?.UMBA_PROVIDER_ENCRYPTION_KEY).toContain("${UMBA_PROVIDER_ENCRYPTION_KEY:?")
    expect(gateway.read_only).toBe(true)
    expect(gateway.tmpfs).toEqual(["/tmp"])
    expect(gateway.security_opt).toContain("no-new-privileges:true")
    expect(gateway.cap_drop).toEqual(["ALL"])
    expect(gateway.cap_add).toEqual(gatewayCaps)
    expect(gateway.logging).toEqual({ driver: "json-file", options: { "max-size": "10m", "max-file": "5" } })
    for (const name of ["postgres", "runtime", "customer-app"]) {
      expect(prod.services[name].logging).toEqual({ driver: "json-file", options: { "max-size": "10m", "max-file": "5" } })
    }

    const envExample = await read("deploy/.env.example")
    for (const key of [
      "UMBA_PUBLIC_URL=",
      "UMBA_DEPLOY_PROFILE=",
      "UMBA_PROVIDER_ENCRYPTION_KEY=",
      "UMBA_DESKTOP_CLIENT_ID=umba-code-desktop",
      "UMBA_DESKTOP_REDIRECT_URI=",
      "UMBA_DEV_RUNTIME_PORT=18080",
      "UMBA_LLM_ADAPTER=remote",
      "UMBA_TRUST_PROXY=false",
    ]) {
      expect(envExample).toContain(key)
    }
    expect(envExample).toContain("UMBA_PROVIDER_ENCRYPTION_KEY=\n")
    expect(envExample).not.toContain("docker.sock")
  })
})

async function createFakeRepo() {
  const temp = await mkdtemp(path.join(os.tmpdir(), "umba-deploy-"))
  await mkdir(path.join(temp, "umba/scripts"), { recursive: true })
  await mkdir(path.join(temp, "deploy"), { recursive: true })
  await mkdir(path.join(temp, ".umba/backai"), { recursive: true })
  await mkdir(path.join(temp, "bin"), { recursive: true })
  await copyFile(path.join(ROOT, "umba/scripts/deploy.sh"), path.join(temp, "umba/scripts/deploy.sh"))
  await chmod(path.join(temp, "umba/scripts/deploy.sh"), 0o755)
  await copyFile(path.join(ROOT, "deploy/.env.example"), path.join(temp, "deploy/.env.example"))
  await writeFile(path.join(temp, ".umba/backai/docker-compose.yml"), "services: {}\n")
  return temp
}

const posixOnly = process.platform === "win32" ? test.skip : test

describe("deploy.sh wrapper", () => {
  posixOnly("selects base, dev and prod profiles and validates HTTPS", async () => {
    const temp = await createFakeRepo()
    try {
      const logPath = path.join(temp, "docker.log")
      const dockerStub = path.join(temp, "bin/docker")
      await writeFile(
        dockerStub,
        [
          "#!/usr/bin/env bash",
          'printf "ROOT=%s\\n" "${UMBA_REPO_ROOT:-}" > "$UMBA_TEST_LOG"',
          'printf "%s\\n" "$@" >> "$UMBA_TEST_LOG"',
          "",
        ].join("\n"),
      )
      await chmod(dockerStub, 0o755)
      const script = path.join(temp, "umba/scripts/deploy.sh")

      const run = async (args: string[], env: Record<string, string>) => {
        await rm(logPath, { force: true })
        const result = Bun.spawnSync({
          cmd: ["bash", script, ...args],
          cwd: temp,
          env: {
            ...process.env,
            PATH: `${path.join(temp, "bin")}:${process.env.PATH ?? ""}`,
            UMBA_TEST_LOG: logPath,
            UMBA_DEPLOY_PROFILE: "",
            UMBA_COMPOSE_PROJECT: "",
            UMBA_PUBLIC_URL: "",
            ...env,
          },
          stdout: "pipe",
          stderr: "pipe",
        })
        let lines: string[] | null = null
        try {
          lines = (await readFile(logPath, "utf8")).trimEnd().split("\n")
        } catch {
          lines = null
        }
        return { code: result.exitCode, stdout: result.stdout.toString(), stderr: result.stderr.toString(), lines }
      }

      const base = await run(["config", "--quiet"], {})
      expect(base.code).toBe(0)
      expect(base.stderr).toContain("Created deploy/.env from deploy/.env.example")
      expect(await realpath((base.lines?.[0] ?? "").replace(/^ROOT=/, ""))).toBe(await realpath(temp))
      expect(base.lines?.slice(1)).toEqual([
        "compose",
        "-p",
        "umba",
        "--env-file",
        "deploy/.env",
        "--env-file",
        ".umba/backai/.env",
        "-f",
        ".umba/backai/docker-compose.yml",
        "-f",
        "deploy/compose.yaml",
        "config",
        "--quiet",
      ])

      const dev = await run(["up", "-d"], { UMBA_DEPLOY_PROFILE: "dev", UMBA_COMPOSE_PROJECT: "custom" })
      expect(dev.code).toBe(0)
      expect(dev.stderr).not.toContain("Created deploy/.env")
      expect(dev.lines?.slice(1)).toEqual([
        "compose",
        "-p",
        "custom",
        "--env-file",
        "deploy/.env",
        "--env-file",
        ".umba/backai/.env",
        "-f",
        ".umba/backai/docker-compose.yml",
        "-f",
        "deploy/compose.yaml",
        "-f",
        "deploy/compose.dev.yaml",
        "up",
        "-d",
      ])

      const prodKey = Buffer.alloc(32, 5).toString("base64")
      const prodInsecure = await run(["up", "-d"], { UMBA_DEPLOY_PROFILE: "prod", UMBA_PROVIDER_ENCRYPTION_KEY: prodKey })
      expect(prodInsecure.code).toBe(1)
      expect(prodInsecure.stderr).toContain(
        "The prod profile requires UMBA_PUBLIC_URL to be an https:// origin (set it in deploy/.env or the environment).",
      )
      expect(prodInsecure.lines).toBeNull()

      const prodHttp = await run(["up", "-d"], {
        UMBA_DEPLOY_PROFILE: "prod",
        UMBA_PUBLIC_URL: "http://code.example.com",
        UMBA_PROVIDER_ENCRYPTION_KEY: prodKey,
      })
      expect(prodHttp.code).toBe(1)
      expect(prodHttp.stderr).toContain("requires UMBA_PUBLIC_URL to be an https:// origin")

      const prodNoKey = await run(["up", "-d"], {
        UMBA_DEPLOY_PROFILE: "prod",
        UMBA_PUBLIC_URL: "https://code.example.com",
      })
      expect(prodNoKey.code).toBe(1)
      expect(prodNoKey.stderr).toContain(
        "The prod profile requires UMBA_PROVIDER_ENCRYPTION_KEY to be a base64-encoded 32-byte key",
      )

      const prodBadKey = await run(["up", "-d"], {
        UMBA_DEPLOY_PROFILE: "prod",
        UMBA_PUBLIC_URL: "https://code.example.com",
        UMBA_PROVIDER_ENCRYPTION_KEY: "not-a-key",
      })
      expect(prodBadKey.code).toBe(1)
      expect(prodBadKey.stderr).toContain("UMBA_PROVIDER_ENCRYPTION_KEY to be a base64-encoded 32-byte key")

      const prodHttps = await run(["up", "-d"], {
        UMBA_DEPLOY_PROFILE: "prod",
        UMBA_PUBLIC_URL: "https://code.example.com",
        UMBA_PROVIDER_ENCRYPTION_KEY: prodKey,
      })
      expect(prodHttps.code).toBe(0)
      expect(prodHttps.lines?.slice(1)).toEqual([
        "compose",
        "-p",
        "umba",
        "--env-file",
        "deploy/.env",
        "--env-file",
        ".umba/backai/.env",
        "-f",
        ".umba/backai/docker-compose.yml",
        "-f",
        "deploy/compose.yaml",
        "-f",
        "deploy/compose.prod.yaml",
        "up",
        "-d",
      ])

      const unknown = await run(["config"], { UMBA_DEPLOY_PROFILE: "staging" })
      expect(unknown.code).toBe(1)
      expect(unknown.stderr).toContain("Unknown UMBA_DEPLOY_PROFILE='staging' (use base, dev, or prod)")
      expect(unknown.lines).toBeNull()

      await rm(path.join(temp, ".umba/backai/docker-compose.yml"))
      const missing = await run(["config"], {})
      expect(missing.code).toBe(1)
      expect(missing.stderr).toContain("BackAI source missing; run umba/scripts/fetch-backai.sh first")
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })

  posixOnly("shell scripts parse cleanly", async () => {
    for (const script of [
      "umba/scripts/deploy.sh",
      "packages/desktop/apps/desktop/scripts/build-app.sh",
      "packages/desktop/apps/desktop/scripts/validate-app.sh",
      "packages/desktop/apps/desktop/scripts/package-linux.sh",
    ]) {
      const result = Bun.spawnSync({ cmd: ["bash", "-n", path.join(ROOT, script)], stdout: "pipe", stderr: "pipe" })
      expect({ script, code: result.exitCode, stderr: result.stderr.toString() }).toEqual({ script, code: 0, stderr: "" })
    }
  })
})

interface K8sDoc {
  apiVersion: string
  kind: string
  metadata: { name: string; labels?: Record<string, string> }
  automountServiceAccountToken?: boolean
  data?: Record<string, string>
  spec?: Record<string, unknown>
}

function k8sDocs(source: string): K8sDoc[] {
  return source
    .split(/\n---\n/)
    .map((doc) => parseYaml(doc) as K8sDoc)
    .filter(Boolean)
}

describe("Kubernetes manifest", () => {
  test("defines hardened single-instance resources with probes and no inline secrets", async () => {
    const source = await read("deploy/k8s/umba-code.yaml")
    const docs = k8sDocs(source)
    expect(docs.map((doc) => `${doc.kind}/${doc.metadata.name}`)).toEqual([
      "ServiceAccount/umba-code",
      "ConfigMap/umba-code-config",
      "PersistentVolumeClaim/umba-code-data",
      "Deployment/umba-code",
      "Service/umba-code",
    ])
    const [serviceAccount, configMap, pvc, deployment, service] = docs
    expect(serviceAccount.automountServiceAccountToken).toBe(false)

    expect(configMap.data?.UMBA_ENV).toBe("production")
    expect(configMap.data?.UMBA_PUBLIC_URL).toBe("https://code.example.com")
    expect(configMap.data?.UMBA_DESKTOP_CLIENT_ID).toBe("umba-code-desktop")
    expect(configMap.data?.UMBA_TRUST_PROXY).toBe("false")
    expect(configMap.data?.BACKAI_RUNTIME_URL).toBe("http://runtime:8080")
    expect(configMap.data?.BACKAI_CUSTOMER_APP_URL).toBe("http://customer-app:3000")
    expect(configMap.data?.UMBA_PROVIDER_ENCRYPTION_KEY).toBeUndefined()
    expect(source).not.toContain("docker.sock")

    expect(field(pvc, "spec", "accessModes")).toEqual(["ReadWriteOnce"])
    expect(field(pvc, "spec", "resources", "requests", "storage")).toBe("20Gi")

    expect(field(deployment, "spec", "replicas")).toBe(1)
    expect(field(deployment, "spec", "strategy", "type")).toBe("Recreate")
    expect(field(deployment, "spec", "template", "spec", "serviceAccountName")).toBe("umba-code")
    expect(field(deployment, "spec", "template", "spec", "automountServiceAccountToken")).toBe(false)
    expect(field(deployment, "spec", "template", "spec", "securityContext", "seccompProfile", "type")).toBe("RuntimeDefault")

    const container = (field(deployment, "spec", "template", "spec", "containers") as Array<Record<string, unknown>>)[0]
    expect(container.name).toBe("gateway")
    expect(container.image).toBe("umba-gateway:latest")
    expect(field(container, "ports", 0, "containerPort")).toBe(8088)
    expect(field(container, "securityContext", "readOnlyRootFilesystem")).toBe(true)
    expect(field(container, "securityContext", "privileged")).toBe(false)
    expect(field(container, "securityContext", "allowPrivilegeEscalation")).toBe(false)
    expect(field(container, "securityContext", "capabilities", "drop")).toEqual(["ALL"])
    expect(field(container, "securityContext", "capabilities", "add")).toEqual(gatewayCaps)
    expect(field(container, "envFrom")).toEqual([
      { configMapRef: { name: "umba-code-config" } },
      { secretRef: { name: "umba-code-secrets", optional: true } },
    ])
    const env = container.env as Array<{ name: string; value?: string }>
    expect(env.map((entry) => entry.name)).toEqual(["UMBA_HOST", "UMBA_PORT", "UMBA_DATA_DIR", "UMBA_BIN"])
    expect(env.find((entry) => entry.name === "UMBA_HOST")?.value).toBe("0.0.0.0")
    expect(env.some((entry) => entry.name.includes("PROVIDER_ENCRYPTION_KEY"))).toBe(false)

    expect(field(container, "startupProbe", "tcpSocket", "port")).toBe("http")
    expect(field(container, "readinessProbe", "httpGet", "path")).toBe("/readyz")
    expect(field(container, "readinessProbe", "httpGet", "port")).toBe("http")
    expect(field(container, "livenessProbe", "httpGet", "path")).toBe("/healthz")
    expect(field(container, "livenessProbe", "httpGet", "port")).toBe("http")
    expect(field(container, "volumeMounts")).toEqual([
      { name: "data", mountPath: "/data" },
      { name: "tmp", mountPath: "/tmp" },
    ])
    expect(field(deployment, "spec", "template", "spec", "volumes")).toEqual([
      { name: "data", persistentVolumeClaim: { claimName: "umba-code-data" } },
      { name: "tmp", emptyDir: {} },
    ])

    expect(field(service, "spec", "type")).toBe("ClusterIP")
    expect(field(service, "spec", "ports")).toEqual([{ name: "http", port: 80, targetPort: "http", protocol: "TCP" }])
    expect(field(service, "spec", "selector")).toEqual({
      "app.kubernetes.io/name": "umba-code",
      "app.kubernetes.io/component": "gateway",
    })
  })
})

interface HelmValues {
  image: { repository: string; tag: string; pullPolicy: string }
  serviceAccount: { create: boolean; name: string }
  config: Record<string, string>
  existingSecret: string
  service: { type: string; port: number }
  ingress: { enabled: boolean; hosts: Array<{ host: string; paths: Array<{ path: string; pathType: string }> }>; tls: unknown[] }
  persistence: { enabled: boolean; existingClaim: string; accessModes: string[]; size: string }
  podSecurityContext: { seccompProfile: { type: string } }
  containerSecurityContext: {
    runAsNonRoot: boolean
    allowPrivilegeEscalation: boolean
    privileged: boolean
    readOnlyRootFilesystem: boolean
    capabilities: { drop: string[]; add: string[] }
  }
}

describe("Helm chart", () => {
  test("defaults describe the single-instance, secret-external gateway chart", async () => {
    const chart = parseYaml(await read("deploy/charts/umba-code/Chart.yaml")) as Record<string, unknown>
    expect(chart.apiVersion).toBe("v2")
    expect(chart.name).toBe("umba-code")
    expect(chart.type).toBe("application")
    expect(String(chart.kubeVersion)).toContain(">=1.25.0-0")

    const valuesSource = await read("deploy/charts/umba-code/values.yaml")
    const values = parseYaml(valuesSource) as HelmValues
    expect(values.image.repository).toBe("umba-gateway")
    expect(values.serviceAccount.create).toBe(true)
    expect(values.service.type).toBe("ClusterIP")
    expect(values.service.port).toBe(80)
    expect(values.config.environment).toBe("production")
    expect(values.config.publicUrl).toMatch(/^https:\/\//)
    expect(values.config.backaiRuntimeUrl).toBe("http://runtime:8080")
    expect(values.config.backaiCustomerAppUrl).toBe("http://customer-app:3000")
    expect(values.config.desktopClientId).toBe("umba-code-desktop")
    expect(values.config.trustProxy).toBe("false")
    expect(values.config.engineUidBase).toBe("20000")
    expect(values.existingSecret).toBe("")
    expect(values.ingress.enabled).toBe(false)
    expect(values.ingress.hosts[0].host).toBe("code.example.com")
    expect(values.persistence).toEqual({
      enabled: true,
      existingClaim: "",
      storageClass: "",
      accessModes: ["ReadWriteOnce"],
      size: "20Gi",
      annotations: {},
    })
    expect(values.podSecurityContext.seccompProfile.type).toBe("RuntimeDefault")
    expect(values.containerSecurityContext).toEqual({
      runAsNonRoot: false,
      allowPrivilegeEscalation: false,
      privileged: false,
      readOnlyRootFilesystem: true,
      capabilities: { drop: ["ALL"], add: gatewayCaps },
    })
    expect(valuesSource).not.toMatch(/UMBA_PROVIDER_ENCRYPTION_KEY:/)
    expect(valuesSource).not.toContain("docker.sock")
  })

  test("templates enforce single replica, Recreate, probes, secret refs and optional ingress/PVC", async () => {
    const deployment = await read("deploy/charts/umba-code/templates/deployment.yaml")
    expect(deployment).toContain("replicas: 1")
    expect(deployment).toContain("type: Recreate")
    expect(deployment).toContain("automountServiceAccountToken: false")
    expect(deployment).toContain(".Values.containerSecurityContext")
    expect(deployment).toContain("path: /readyz")
    expect(deployment).toContain("path: /healthz")
    expect(deployment).toContain("tcpSocket:")
    expect(deployment).toContain("secretRef:")
    expect(deployment).toContain("optional: true")
    expect(deployment).toContain('.Values.persistence.enabled')
    expect(deployment).toContain("emptyDir: {}")

    const serviceAccount = await read("deploy/charts/umba-code/templates/serviceaccount.yaml")
    expect(serviceAccount).toContain(".Values.serviceAccount.create")
    expect(serviceAccount).toContain("automountServiceAccountToken: false")

    const configMap = await read("deploy/charts/umba-code/templates/configmap.yaml")
    for (const key of [
      "UMBA_ENV",
      "UMBA_PUBLIC_URL",
      "BACKAI_RUNTIME_URL",
      "BACKAI_CUSTOMER_APP_URL",
      "UMBA_DESKTOP_CLIENT_ID",
      "UMBA_TRUST_PROXY",
      "UMBA_DESKTOP_REDIRECT_URI",
      "UMBA_MAX_PROMPT_CHARS",
      "UMBA_ENGINE_UID_BASE",
      "UMBA_DEFAULT_MODEL",
      "UMBA_EXTRA_MODELS",
    ]) {
      expect(configMap).toContain(key)
    }
    expect(configMap).not.toContain("UMBA_PROVIDER_ENCRYPTION_KEY")

    const service = await read("deploy/charts/umba-code/templates/service.yaml")
    expect(service).toContain("type: {{ .Values.service.type }}")
    expect(service).toContain("targetPort: http")

    const pvc = await read("deploy/charts/umba-code/templates/pvc.yaml")
    expect(pvc).toContain("and .Values.persistence.enabled (not .Values.persistence.existingClaim)")
    expect(pvc).toContain(".Values.persistence.accessModes")
    expect(pvc).toContain(".Values.persistence.size")

    const ingress = await read("deploy/charts/umba-code/templates/ingress.yaml")
    expect(ingress).toContain("if .Values.ingress.enabled")
    expect(ingress).toContain(".Values.ingress.tls")
    expect(ingress).toContain(".Values.service.port")

    const helpers = await read("deploy/charts/umba-code/templates/_helpers.tpl")
    expect(helpers).toContain('define "umba-code.fullname"')
    expect(helpers).toContain('define "umba-code.secretName"')
    expect(helpers).toContain('define "umba-code.pvcName"')

    const notes = await read("deploy/charts/umba-code/templates/NOTES.txt")
    expect(notes).toContain("config.publicUrl")
    expect(notes).toContain("exactly one gateway replica")
  })
})

describe("lifecycle plugin deployment defaults", () => {
  test("default Compose, manifest and chart paths resolve to shipped deploy files", async () => {
    for (const file of [
      "deploy/compose.yaml",
      "deploy/k8s/umba-code.yaml",
      "deploy/charts/umba-code/Chart.yaml",
      "deploy/charts/umba-code/values.yaml",
    ]) {
      expect(await exists(file)).toBe(true)
      expect((await stat(path.join(ROOT, file))).size).toBeGreaterThan(0)
    }
    const init = await read("packages/desktop/plugins/umba-lifecycle/init.js")
    expect(init).toContain('ctx.CreateEditor("deploy/compose.yaml")')
    expect(init).toContain('ctx.CreateEditor("deploy/k8s/umba-code.yaml")')
    expect(init).toContain('ctx.CreateEditor("deploy/charts/umba-code")')
    expect(init).toContain('return "deploy/compose.yaml";')
    expect(init).toContain('return "deploy/k8s/umba-code.yaml";')
    expect(init).toContain('return "deploy/charts/umba-code";')
    const docker = await read("packages/desktop/plugins/umba-lifecycle/docker.js")
    expect(docker).toContain('options.composeFile || "deploy/compose.yaml"')
  })
})
