import { describe, expect, test } from "bun:test"
import { createRequire } from "node:module"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

const require = createRequire(import.meta.url)
const pluginDir = path.join(import.meta.dir, "../../packages/desktop/plugins/umba-lifecycle")
const accountDir = path.join(import.meta.dir, "../../packages/desktop/plugins/umba-account")
const guard = require(path.join(pluginDir, "guard.js"))
const docker = require(path.join(pluginDir, "docker.js"))
const k8s = require(path.join(pluginDir, "k8s.js"))
const flow = require(path.join(pluginDir, "flow.js"))

const ENV_DEV = { environment: "development", projectDir: "" }

function expectPlan(plan: any) {
  expect(plan.ok).toBe(true)
  return plan
}

function collectLiteralKeys(dir: string, locale: Record<string, string>) {
  const missing: string[] = []
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".js"))) {
    const source = readFileSync(path.join(dir, file), "utf8")
    for (const match of source.matchAll(/I18n\.T\(\s*"([^"]+)"/g)) {
      const key = match[1]
      if (!(key in locale)) missing.push(`${file}: ${key}`)
    }
  }
  return missing
}

describe("umba-lifecycle Docker planner", () => {
  test("read-only diagnostics build exact argv and need no confirmation", () => {
    const version = expectPlan(docker.planDocker("version", ENV_DEV))
    expect(version.argv).toEqual(["docker", "--version"])
    expect(version.requiresConfirmation).toBe(false)
    expect(version.confirmation).toBe("none")

    const compose = expectPlan(docker.planDocker("compose-version", ENV_DEV))
    expect(compose.argv).toEqual(["docker", "compose", "version"])

    const volumes = expectPlan(docker.planDocker("volumes", ENV_DEV))
    expect(volumes.argv).toEqual(["docker", "volume", "ls"])
    expect(volumes.mutating).toBe(false)

    const logs = expectPlan(
      docker.planDocker("container-logs", { ...ENV_DEV, target: "api-1", lines: "250" }),
    )
    expect(logs.argv).toEqual(["docker", "logs", "--tail", "250", "api-1"])
    expect(logs.confirmation).toBe("none")

    const inspect = expectPlan(docker.planDocker("inspect", { ...ENV_DEV, target: "api-1" }))
    expect(inspect.argv).toEqual(["docker", "inspect", "api-1"])
  })

  test("build and run use allow-listed flags without shell or socket exposure", () => {
    const build = expectPlan(
      docker.planDocker("build", {
        ...ENV_DEV,
        dockerfile: "docker/Dockerfile",
        context: ".",
        tag: "umba/app:dev",
      }),
    )
    expect(build.argv).toEqual(["docker", "build", "-f", "docker/Dockerfile", "-t", "umba/app:dev", "."])
    expect(build.requiresConfirmation).toBe(true)
    expect(build.confirmation).toBe("confirm")
    expect(build.mutating).toBe(true)

    const run = expectPlan(
      docker.planDocker("run", {
        ...ENV_DEV,
        image: "registry.example.com:5000/umba/app:dev",
        containerName: "umba-app",
        ports: "8088:8088",
        envFile: "deploy/.env",
      }),
    )
    expect(run.argv).toEqual([
      "docker",
      "run",
      "--rm",
      "-d",
      "--name",
      "umba-app",
      "-p",
      "8088:8088",
      "--env-file",
      "deploy/.env",
      "registry.example.com:5000/umba/app:dev",
    ])
    expect(run.argv).not.toContain("--privileged")
    expect(run.argv.join(" ")).not.toContain("docker.sock")
    expect(run.requiresConfirmation).toBe(true)

    const minimal = expectPlan(
      docker.planDocker("run", { ...ENV_DEV, image: "umba/app:dev", containerName: "app" }),
    )
    expect(minimal.argv).toEqual(["docker", "run", "--rm", "-d", "--name", "app", "umba/app:dev"])
  })

  test("compose lifecycle commands validate the file and optional service", () => {
    const config = expectPlan(
      docker.planDocker("compose-config", { ...ENV_DEV, projectDir: "/srv/umba", composeFile: "deploy/compose.yaml" }),
    )
    expect(config.argv).toEqual(["docker", "compose", "-f", "deploy/compose.yaml", "config", "--quiet"])
    expect(config.cwd).toBe("/srv/umba")
    expect(config.confirmation).toBe("none")

    const up = expectPlan(
      docker.planDocker("compose-up", { ...ENV_DEV, composeFile: "deploy/compose.yaml", service: "gateway" }),
    )
    expect(up.argv).toEqual(["docker", "compose", "-f", "deploy/compose.yaml", "up", "-d", "gateway"])
    expect(up.confirmation).toBe("confirm")

    const composeLogs = expectPlan(
      docker.planDocker("compose-logs", { ...ENV_DEV, composeFile: "deploy/compose.yaml", lines: "50" }),
    )
    expect(composeLogs.argv).toEqual([
      "docker",
      "compose",
      "-f",
      "deploy/compose.yaml",
      "logs",
      "--tail",
      "50",
    ])
    expect(composeLogs.confirmation).toBe("none")
  })

  test("destructive cleanup keeps named volumes and requires confirmation", () => {
    const down = expectPlan(docker.planDocker("compose-down", { ...ENV_DEV, composeFile: "deploy/compose.yaml" }))
    expect(down.argv).toEqual(["docker", "compose", "-f", "deploy/compose.yaml", "down"])
    expect(down.argv).not.toContain("--volumes")
    expect(down.destructive).toBe(true)
    expect(down.requiresConfirmation).toBe(true)
    expect(down.confirmation).toBe("confirm")

    const removeVolume = expectPlan(
      docker.planDocker("remove-volume", { ...ENV_DEV, target: "umba-data" }),
    )
    expect(removeVolume.argv).toEqual(["docker", "volume", "rm", "umba-data"])
    expect(removeVolume.destructive).toBe(true)
    expect(removeVolume.confirmation).toBe("confirm")

    const stop = expectPlan(docker.planDocker("stop", { ...ENV_DEV, target: "api-1" }))
    expect(stop.argv).toEqual(["docker", "stop", "api-1"])
    expect(stop.mutating).toBe(true)
    expect(stop.destructive).toBe(false)
  })

  test("rejects unknown actions and unsafe or malformed input", () => {
    const invalid: Array<[string, Record<string, unknown>]> = [
      ["prune", {}],
      ["inspect", { target: "--format" }],
      ["inspect", { target: "api 1" }],
      ["container-logs", { target: "api-1", lines: "0" }],
      ["container-logs", { target: "api-1", lines: "9999" }],
      ["build", { tag: "--privileged", dockerfile: "Dockerfile", context: "." }],
      ["build", { tag: "app:tag", dockerfile: "../Dockerfile", context: "." }],
      ["build", { tag: "app:tag", dockerfile: "/etc/passwd", context: "." }],
      ["build", { tag: "app:tag", dockerfile: "Dockerfile", context: "../host" }],
      ["run", { image: "app:tag", containerName: "app", ports: "99999:80" }],
      ["run", { image: "app:tag", containerName: "app", ports: "80-80:80" }],
      ["run", { image: "app:tag", containerName: "app", envFile: "../secret.env" }],
      ["run", { image: "app:tag", containerName: "-bad" }],
      ["compose-up", { composeFile: "/tmp/compose.yaml" }],
      ["compose-up", { composeFile: "deploy/../compose.yaml" }],
      ["compose-up", { composeFile: "deploy/compose.yaml", service: "bad service" }],
      ["remove-volume", { target: "./data" }],
      ["stop", { target: "app;rm -rf /" }],
    ]
    for (const [action, input] of invalid) {
      expect(docker.planDocker(action, { ...ENV_DEV, ...input }).ok).toBe(false)
    }
    expect(docker.planDocker("version", { ...ENV_DEV, projectDir: "relative/path" }).ok).toBe(false)
    expect(docker.planDocker("version", { ...ENV_DEV, projectDir: "/srv/bad\npath" }).ok).toBe(false)
    expect(docker.planDocker("version", { environment: "staging" }).ok).toBe(false)
  })
})

describe("umba-lifecycle Kubernetes planner", () => {
  test("detection, contexts and connectivity are read-only", () => {
    const version = expectPlan(k8s.planKubernetes("kubectl-version", ENV_DEV))
    expect(version.argv).toEqual(["kubectl", "version", "--client"])
    expect(version.confirmation).toBe("none")

    const helm = expectPlan(k8s.planKubernetes("helm-version", ENV_DEV))
    expect(helm.argv).toEqual(["helm", "version", "--short"])

    const contexts = expectPlan(
      k8s.planKubernetes("contexts", { ...ENV_DEV, kubernetesContext: "kind-umba-code" }),
    )
    expect(contexts.argv).toEqual(["kubectl", "config", "get-contexts", "-o", "name"])
    expect(contexts.cwd).toBe("")

    const cluster = expectPlan(
      k8s.planKubernetes("cluster-info", { ...ENV_DEV, kubernetesContext: "kind-umba-code" }),
    )
    expect(cluster.argv).toEqual([
      "kubectl",
      "--context",
      "kind-umba-code",
      "cluster-info",
      "--request-timeout=5s",
    ])
    expect(cluster.confirmation).toBe("none")
  })

  test("namespaced reads cover deployments, pods, services, events, logs and rollout status", () => {
    const base = { ...ENV_DEV, namespace: "umba" }
    expect(expectPlan(k8s.planKubernetes("namespaces", ENV_DEV)).argv).toEqual([
      "kubectl",
      "get",
      "namespaces",
      "-o",
      "name",
    ])
    expect(expectPlan(k8s.planKubernetes("deployments", base)).argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "get",
      "deployments",
      "-o",
      "wide",
    ])
    expect(expectPlan(k8s.planKubernetes("pods", base)).argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "get",
      "pods",
      "-o",
      "wide",
    ])
    expect(expectPlan(k8s.planKubernetes("services", base)).argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "get",
      "services",
    ])
    expect(expectPlan(k8s.planKubernetes("events", base)).argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "get",
      "events",
      "--sort-by=.lastTimestamp",
    ])
    const logs = expectPlan(k8s.planKubernetes("logs", { ...base, pod: "gateway-abc", lines: "40" }))
    expect(logs.argv).toEqual(["kubectl", "-n", "umba", "logs", "gateway-abc", "--tail=40"])
    const status = expectPlan(k8s.planKubernetes("rollout-status", { ...base, deployment: "gateway" }))
    expect(status.argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "rollout",
      "status",
      "deployment/gateway",
      "--timeout=60s",
    ])
    expect(status.confirmation).toBe("none")

    const defaults = expectPlan(k8s.planKubernetes("pods", { ...ENV_DEV, namespace: "" }))
    expect(defaults.argv).toEqual(["kubectl", "-n", "default", "get", "pods", "-o", "wide"])
  })

  test("validation and Helm rendering are local and read-only", () => {
    const validate = expectPlan(
      k8s.planKubernetes("validate", {
        ...ENV_DEV,
        namespace: "umba",
        manifestPath: "deploy/k8s/umba-code.yaml",
      }),
    )
    expect(validate.argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "apply",
      "--dry-run=client",
      "-f",
      "deploy/k8s/umba-code.yaml",
    ])
    expect(validate.confirmation).toBe("none")

    const lint = expectPlan(k8s.planKubernetes("helm-lint", { ...ENV_DEV, chartPath: "deploy/charts/umba-code" }))
    expect(lint.argv).toEqual(["helm", "lint", "deploy/charts/umba-code"])

    const template = expectPlan(
      k8s.planKubernetes("helm-template", {
        ...ENV_DEV,
        namespace: "umba",
        releaseName: "umba-code",
        chartPath: "deploy/charts/umba-code",
        kubernetesContext: "kind-umba-code",
      }),
    )
    expect(template.argv).toEqual([
      "helm",
      "--kube-context",
      "kind-umba-code",
      "template",
      "umba-code",
      "deploy/charts/umba-code",
      "--namespace",
      "umba",
    ])
    expect(template.confirmation).toBe("none")
  })

  test("mutating actions require confirmation and flag production-like targets", () => {
    const scaleDev = expectPlan(
      k8s.planKubernetes("scale", {
        ...ENV_DEV,
        namespace: "umba",
        deployment: "gateway",
        replicas: "3",
      }),
    )
    expect(scaleDev.argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "scale",
      "deployment/gateway",
      "--replicas=3",
    ])
    expect(scaleDev.mutating).toBe(true)
    expect(scaleDev.confirmation).toBe("confirm")
    expect(scaleDev.productionSensitive).toBe(false)

    const scaleProdEnv = expectPlan(
      k8s.planKubernetes("scale", {
        environment: "production",
        namespace: "umba",
        deployment: "gateway",
        replicas: "1",
      }),
    )
    expect(scaleProdEnv.confirmation).toBe("production")
    expect(scaleProdEnv.productionSensitive).toBe(true)

    const scaleProdContext = expectPlan(
      k8s.planKubernetes("scale", {
        ...ENV_DEV,
        kubernetesContext: "prod-eu",
        namespace: "umba",
        deployment: "gateway",
        replicas: "1",
      }),
    )
    expect(scaleProdContext.confirmation).toBe("production")

    const scaleProdNamespace = expectPlan(
      k8s.planKubernetes("scale", {
        ...ENV_DEV,
        namespace: "production",
        deployment: "gateway",
        replicas: "1",
      }),
    )
    expect(scaleProdNamespace.confirmation).toBe("production")

    const rollback = expectPlan(
      k8s.planKubernetes("rollback", {
        ...ENV_DEV,
        namespace: "umba",
        deployment: "gateway",
        revision: "4",
      }),
    )
    expect(rollback.argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "rollout",
      "undo",
      "deployment/gateway",
      "--to-revision=4",
    ])
    expect(rollback.confirmation).toBe("confirm")

    const rollbackPrev = expectPlan(
      k8s.planKubernetes("rollback", { ...ENV_DEV, namespace: "umba", deployment: "gateway" }),
    )
    expect(rollbackPrev.argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "rollout",
      "undo",
      "deployment/gateway",
    ])

    const apply = expectPlan(
      k8s.planKubernetes("apply", {
        ...ENV_DEV,
        namespace: "umba",
        manifestPath: "deploy/k8s/umba-code.yaml",
      }),
    )
    expect(apply.argv).toEqual([
      "kubectl",
      "-n",
      "umba",
      "apply",
      "-f",
      "deploy/k8s/umba-code.yaml",
    ])
    expect(apply.confirmation).toBe("confirm")

    const upgrade = expectPlan(
      k8s.planKubernetes("helm-upgrade", {
        ...ENV_DEV,
        namespace: "umba",
        releaseName: "umba-code",
        chartPath: "deploy/charts/umba-code",
      }),
    )
    expect(upgrade.argv).toEqual([
      "helm",
      "upgrade",
      "--install",
      "umba-code",
      "deploy/charts/umba-code",
      "--namespace",
      "umba",
    ])
    expect(upgrade.confirmation).toBe("confirm")
    expect(upgrade.mutating).toBe(true)
  })

  test("rejects unknown actions, credentials-shaped inputs and unsafe names", () => {
    const invalid: Array<[string, Record<string, unknown>]> = [
      ["exec", { namespace: "umba", pod: "gateway-abc" }],
      ["delete", { namespace: "umba" }],
      ["pods", { namespace: "Bad_Namespace" }],
      ["logs", { namespace: "umba", pod: "--all-pods" }],
      ["logs", { namespace: "umba", pod: "gateway-abc", lines: "100000" }],
      ["scale", { namespace: "umba", deployment: "gateway", replicas: "-1" }],
      ["scale", { namespace: "umba", deployment: "gateway", replicas: "101" }],
      ["scale", { namespace: "umba", deployment: "gateway", replicas: "1.5" }],
      ["scale", { namespace: "umba", deployment: "Bad_Name", replicas: "1" }],
      ["rollback", { namespace: "umba", deployment: "gateway", revision: "0" }],
      ["apply", { namespace: "umba", manifestPath: "../outside.yaml" }],
      ["apply", { namespace: "umba", manifestPath: "/etc/kubernetes/admin.conf" }],
      ["helm-lint", { chartPath: "-n" }],
      ["helm-upgrade", { namespace: "umba", releaseName: "Bad_Release", chartPath: "deploy/charts/x" }],
      ["helm-template", { namespace: "umba", releaseName: "umba-code", chartPath: "../chart" }],
      ["current-context", { kubernetesContext: "ctx --kubeconfig /tmp/steal" }],
      ["current-context", { kubernetesContext: "-bad" }],
    ]
    for (const [action, input] of invalid) {
      expect(k8s.planKubernetes(action, { ...ENV_DEV, ...input }).ok).toBe(false)
    }
    expect(k8s.planKubernetes("pods", { ...ENV_DEV, projectDir: "relative" }).ok).toBe(false)
  })
})

describe("umba-lifecycle guardrails", () => {
  test("authorizePlan gates confirmation and typed production approval", () => {
    const read = expectPlan(docker.planDocker("ps", ENV_DEV))
    expect(guard.authorizePlan(read, {})).toEqual({ ok: true })
    expect(guard.authorizePlan(read, undefined)).toEqual({ ok: true })

    const build = expectPlan(docker.planDocker("build", { ...ENV_DEV, tag: "app:dev" }))
    expect(guard.authorizePlan(build, {}).ok).toBe(false)
    expect(guard.authorizePlan(build, { confirmed: "yes" }).ok).toBe(false)
    expect(guard.authorizePlan(build, { confirmed: true })).toEqual({ ok: true })

    const scale = expectPlan(
      k8s.planKubernetes("scale", {
        environment: "production",
        namespace: "umba",
        deployment: "gateway",
        replicas: "2",
      }),
    )
    expect(guard.authorizePlan(scale, { confirmed: true }).ok).toBe(false)
    expect(guard.authorizePlan(scale, { confirmed: true, confirmationToken: "prod" }).ok).toBe(false)
    expect(guard.authorizePlan(scale, { confirmed: true, confirmationToken: " production " })).toEqual({ ok: true })
    expect(guard.authorizePlan({ ok: false, error: "bad" }, { confirmed: true }).ok).toBe(false)
    expect(guard.authorizePlan(null, {}).ok).toBe(false)
  })

  test("describePlan explains the action and shows a safe display command", () => {
    const plan = expectPlan(
      docker.planDocker("compose-up", { ...ENV_DEV, composeFile: "deploy/compose.yaml", service: "gateway" }),
    )
    const text = guard.describePlan(plan)
    expect(text).toContain(plan.explanation)
    expect(text).toContain("Command: docker compose -f deploy/compose.yaml up -d gateway")
    expect(text).toContain(plan.warning)
    expect(guard.commandLine(plan)).toBe("docker compose -f deploy/compose.yaml up -d gateway")
    const quoted = docker.planDocker("run", {
      ...ENV_DEV,
      image: "app:dev",
      containerName: "app",
      envFile: "deploy/my env",
    })
    expect(quoted.ok).toBe(false)
    expect(guard.commandLine(expectPlan(docker.planDocker("inspect", { ...ENV_DEV, target: "api-1" })))).toBe(
      "docker inspect api-1",
    )
  })

  test("summarizeResult never reports success without ok, zero code and no timeout", () => {
    expect(guard.summarizeResult({ ok: true, code: 0, stdout: "ok", stderr: "", timedOut: false }, "Check")).toEqual({
      title: "Check",
      ok: true,
      code: 0,
      timedOut: false,
      error: "",
      output: "ok",
      truncated: false,
    })
    expect(guard.summarizeResult({ ok: true, code: 2, stdout: "", stderr: "err", timedOut: false }, "x").ok).toBe(false)
    expect(guard.summarizeResult({ ok: false, code: 0, stdout: "", stderr: "", timedOut: false }, "x").ok).toBe(false)
    expect(guard.summarizeResult({ ok: true, code: 0, stdout: "partial", stderr: "", timedOut: true }, "x").ok).toBe(false)
    const missing = guard.summarizeResult({ ok: false, stdout: "", stderr: "", error: "ENOENT", timedOut: false }, "x")
    expect(missing.ok).toBe(false)
    expect(missing.error).toBe("ENOENT")
    const huge = guard.summarizeResult(
      { ok: true, code: 0, stdout: "a".repeat(9000), stderr: "", timedOut: false },
      "x",
    )
    expect(huge.truncated).toBe(true)
    expect(huge.output.length).toBeLessThan(6200)
    expect(huge.output).toContain("output truncated")
  })

  test("generateManifest produces credential-free Deployment and Service YAML", () => {
    const generated = k8s.generateManifest({
      name: "umba-demo",
      namespace: "umba",
      image: "registry.example.com/umba/demo:1.2.3",
      replicas: "2",
      port: "8080",
    })
    expect(generated.ok).toBe(true)
    const yaml = generated.yaml
    expect(yaml).toContain("kind: Deployment")
    expect(yaml).toContain("kind: Service")
    expect(yaml).toContain("name: umba-demo")
    expect(yaml).toContain("namespace: umba")
    expect(yaml).toContain("replicas: 2")
    expect(yaml).toContain("image: registry.example.com/umba/demo:1.2.3")
    expect(yaml).toContain("containerPort: 8080")
    expect(yaml).toContain("app.kubernetes.io/managed-by: umba-code")
    expect(yaml.toLowerCase()).not.toContain("password")
    expect(yaml.toLowerCase()).not.toContain("token")

    for (const spec of [
      { name: "Bad_Name", image: "app:1" },
      { name: "app", image: "--privileged" },
      { name: "app", image: "app:1", port: "70000" },
      { name: "app", image: "app:1", replicas: "-1" },
      { name: "app", image: "app:1", namespace: "Bad Namespace" },
    ]) {
      expect(k8s.generateManifest(spec).ok).toBe(false)
    }
    const values = k8s.generateHelmValues({ name: "app", image: "app:1" })
    expect(values.ok).toBe(true)
    expect(values.values).toContain("replicaCount: 1")
    expect(values.values).not.toContain("password")
  })

  test("controller previews merge saved settings and starts only authorized actions", async () => {
    const calls: any[] = []
    const changes: any[] = []
    const saves: any[] = []
    let taskPromise: Promise<void> | null = null
    const controller = flow.createLifecycleController({
      settings: { projectDir: "/srv/umba", environment: "development", kubernetesContext: "kind-umba-code" },
      run: (spec: any) => {
        calls.push(spec)
        return Promise.resolve({ ok: true, code: 0, stdout: "done", stderr: "", timedOut: false })
      },
      spawn: (fn: () => Promise<void>) => {
        taskPromise = fn()
      },
      saveSettings: (settings: any) => saves.push(settings),
      onChange: (state: any) => changes.push(state),
    })

    const preview = controller.preview("docker", "compose-config", { composeFile: "deploy/compose.yaml" })
    expect(preview.ok).toBe(true)
    expect(preview.cwd).toBe("/srv/umba")

    const refused = controller.start("docker", "compose-up", { composeFile: "deploy/compose.yaml" }, {})
    expect(refused.ok).toBe(false)
    expect(refused.error).toContain("Confirmation is required")
    expect(calls).toHaveLength(0)
    expect(controller.getState().busy).toBe(false)

    const started = controller.start(
      "docker",
      "compose-up",
      { composeFile: "deploy/compose.yaml" },
      { confirmed: true },
    )
    expect(started.ok).toBe(true)
    expect(controller.getState().busy).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toEqual({
      program: "docker",
      args: ["compose", "-f", "deploy/compose.yaml", "up", "-d"],
      cwd: "/srv/umba",
      timeout: 600,
    })
    const busyAgain = controller.start("docker", "ps", {}, {})
    expect(busyAgain.ok).toBe(false)
    expect(busyAgain.error).toContain("still running")

    await taskPromise
    await Promise.resolve()
    const state = controller.getState()
    expect(state.busy).toBe(false)
    expect(state.lastResult.ok).toBe(true)
    expect(state.lastResult.action).toBe("compose-up")
    expect(state.lastResult.output).toBe("done")
    expect(state.error).toBe("")
    expect(state.notice).toContain("completed")
    expect(state.lastResult.id).toBe(1)
    expect(changes.length).toBeGreaterThan(0)
    expect(JSON.stringify(state)).not.toContain("password")
  })

  test("controller enforces typed production confirmation and records failures", async () => {
    const calls: any[] = []
    let release: ((value: any) => void) | null = null
    let ready: Promise<any> | null = null
    const controller = flow.createLifecycleController({
      settings: { projectDir: "", environment: "production", kubernetesContext: "" },
      run: (spec: any) => {
        calls.push(spec)
        ready = new Promise((resolve) => {
          release = resolve
        })
        return ready
      },
      spawn: (fn: () => Promise<void>) => {
        ready = fn()
      },
    })
    const input = { namespace: "umba", deployment: "gateway", replicas: "2" }
    expect(controller.start("kubernetes", "scale", input, { confirmed: true }).ok).toBe(false)
    expect(calls).toHaveLength(0)
    const started = controller.start(
      "kubernetes",
      "scale",
      input,
      { confirmed: true, confirmationToken: "production" },
    )
    expect(started.ok).toBe(true)
    expect(calls[0].args).toEqual([
      "-n",
      "umba",
      "scale",
      "deployment/gateway",
      "--replicas=2",
    ])
    release({ ok: false, code: 1, stdout: "", stderr: "denied", timedOut: false })
    await ready
    await Promise.resolve()
    const state = controller.getState()
    expect(state.lastResult.ok).toBe(false)
    expect(state.error).toContain("exited with code 1")
    expect(state.notice).toBe("")

    const throwing = flow.createLifecycleController({
      settings: { projectDir: "", environment: "development", kubernetesContext: "" },
      run: () => {
        throw new Error("cannot start kubectl")
      },
      spawn: (fn: () => Promise<void>) => {
        pendingTask = fn()
      },
    })
    let pendingTask: Promise<void> | null = null
    const startedThrow = throwing.start("kubernetes", "kubectl-version", {}, {})
    expect(startedThrow.ok).toBe(true)
    await pendingTask
    await Promise.resolve()
    expect(throwing.getState().lastResult.ok).toBe(false)
    expect(throwing.getState().lastResult.error).toBe("cannot start kubectl")
    expect(throwing.getState().error).toContain("cannot start kubectl")
  })

  test("controller validates settings, saves them and blocks execution after dispose", () => {
    const saves: any[] = []
    const controller = flow.createLifecycleController({
      settings: { projectDir: "", environment: "development", kubernetesContext: "" },
      run: () => Promise.resolve({ ok: true, code: 0, stdout: "", stderr: "", timedOut: false }),
      spawn: (fn: () => Promise<void>) => {
        fn()
      },
      saveSettings: (settings: any) => saves.push(settings),
    })
    expect(controller.updateSettings({ projectDir: "relative" }).ok).toBe(false)
    expect(controller.updateSettings({ environment: "staging" }).ok).toBe(false)
    expect(controller.updateSettings({ kubernetesContext: "-bad" }).ok).toBe(false)
    expect(saves).toHaveLength(0)
    const saved = controller.updateSettings({
      projectDir: "/srv/umba",
      environment: "production",
      kubernetesContext: "kind-umba-code",
    })
    expect(saved.ok).toBe(true)
    expect(saves).toEqual([
      { projectDir: "/srv/umba", environment: "production", kubernetesContext: "kind-umba-code" },
    ])
    expect(controller.getState().settings).toEqual({
      projectDir: "/srv/umba",
      environment: "production",
      kubernetesContext: "kind-umba-code",
    })
    const preview = controller.preview("kubernetes", "scale", {
      namespace: "umba",
      deployment: "gateway",
      replicas: "1",
    })
    expect(preview.confirmation).toBe("production")
    controller.dispose()
    expect(controller.start("docker", "ps", {}, {}).ok).toBe(false)
    expect(controller.updateSettings({ environment: "development" }).ok).toBe(false)
    expect(controller.preview("docker", "ps", {}).ok).toBe(false)
  })

  test("normalizeSettings accepts defaults and validated overrides", () => {
    expect(flow.normalizeSettings({})).toEqual({ ok: true, settings: flow.DEFAULT_SETTINGS })
    expect(
      flow.normalizeSettings({
        projectDir: " /srv/umba ",
        environment: "production",
        kubernetesContext: " kind-umba-code ",
      }),
    ).toEqual({
      ok: true,
      settings: { projectDir: "/srv/umba", environment: "production", kubernetesContext: "kind-umba-code" },
    })
    expect(flow.normalizeSettings({ projectDir: "/srv/bad\npath" }).ok).toBe(false)
  })
})

describe("umba lifecycle and account locale coverage", () => {
  test("every literal I18n key used by the lifecycle plugin exists in en.json", () => {
    const locale = JSON.parse(readFileSync(path.join(pluginDir, "locales/en.json"), "utf8"))
    expect(collectLiteralKeys(pluginDir, locale)).toEqual([])
  })

  test("every planned action has a label in en.json", () => {
    const locale = JSON.parse(readFileSync(path.join(pluginDir, "locales/en.json"), "utf8"))
    for (const action of docker.ACTIONS) {
      expect(`docker.action.${action}` in locale).toBe(true)
    }
    for (const action of k8s.ACTIONS) {
      expect(`kubernetes.action.${action}` in locale).toBe(true)
    }
    for (const key of ["plan.mode.none", "plan.mode.confirm", "plan.mode.production"]) {
      expect(key in locale).toBe(true)
    }
  })

  test("every literal I18n key used by the account plugin exists in en.json", () => {
    const locale = JSON.parse(readFileSync(path.join(accountDir, "locales/en.json"), "utf8"))
    expect(collectLiteralKeys(accountDir, locale)).toEqual([])
  })
})
