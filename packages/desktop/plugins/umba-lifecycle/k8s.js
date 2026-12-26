// Kubernetes and Helm planner for the UMBA CODE lifecycle plugin. Commands are fixed
// argv arrays; contexts are names only and credentials stay wherever kubectl/helm already
// read them (never copied into plugin stores, logs, or generated files). Every mutating
// action needs explicit confirmation, and production-plausible targets require the typed
// production token.

const guard = require("./guard");

const ACTIONS = [
    "kubectl-version",
    "helm-version",
    "current-context",
    "contexts",
    "cluster-info",
    "namespaces",
    "deployments",
    "pods",
    "services",
    "events",
    "logs",
    "rollout-status",
    "validate",
    "helm-lint",
    "helm-template",
    "scale",
    "rollback",
    "apply",
    "helm-upgrade",
];

const READ_ONLY = new Set([
    "kubectl-version",
    "helm-version",
    "current-context",
    "contexts",
    "cluster-info",
    "namespaces",
    "deployments",
    "pods",
    "services",
    "events",
    "logs",
    "rollout-status",
    "validate",
    "helm-lint",
    "helm-template",
]);

function kubePrefix(context) {
    return context ? ["kubectl", "--context", context] : ["kubectl"];
}

function helmPrefix(context) {
    return context ? ["helm", "--kube-context", context] : ["helm"];
}

/**
 * Plan one Kubernetes/Helm action. Only allow-listed verbs are reachable; there is no
 * free-form kubectl/helm argument or shell input.
 */
function planKubernetes(action, input) {
    if (typeof action !== "string" || !ACTIONS.includes(action)) {
        return guard.fail("Unknown Kubernetes action.");
    }
    const options = input && typeof input === "object" ? input : {};
    const environment = guard.checkEnvironment(options.environment || "development");
    if (!environment.ok) return environment;
    const project = guard.checkProjectDir(options.projectDir);
    if (!project.ok) return project;
    const context = guard.checkContext(options.kubernetesContext);
    if (!context.ok) return context;
    const base = {
        kind: "kubernetes",
        action,
        environment: environment.value,
        context: context.value,
        cwd: project.value,
        timeout: 60,
    };
    const readOnly = READ_ONLY.has(action);
    const plan = (spec) =>
        guard.makePlan({
            ...base,
            ...spec,
            mutating: readOnly ? false : spec.mutating !== false,
            destructive: spec.destructive === true,
            namespace: spec.namespace || "",
        });

    if (action === "kubectl-version") {
        return plan({
            title: "Check kubectl",
            argv: ["kubectl", "version", "--client"],
            explanation: "Detects the installed kubectl client version. Read-only.",
        });
    }
    if (action === "helm-version") {
        return plan({
            title: "Check Helm",
            argv: ["helm", "version", "--short"],
            explanation: "Detects the installed Helm version. Read-only.",
        });
    }
    if (action === "current-context") {
        return plan({
            title: "Current Kubernetes context",
            argv: ["kubectl", "config", "current-context"],
            explanation: "Shows the current kubectl context name. Read-only; credentials are not read or displayed.",
        });
    }
    if (action === "contexts") {
        return plan({
            title: "Kubernetes contexts",
            argv: ["kubectl", "config", "get-contexts", "-o", "name"],
            explanation: "Lists configured context names. Read-only; no credentials or kubeconfig contents are shown.",
        });
    }
    if (action === "cluster-info") {
        return plan({
            title: "Check cluster connectivity",
            argv: [...kubePrefix(context.value), "cluster-info", "--request-timeout=5s"],
            explanation: "Asks the cluster API for its endpoint to confirm connectivity. Read-only and short timeout.",
            timeout: 15,
        });
    }
    if (action === "namespaces") {
        return plan({
            title: "List namespaces",
            argv: [...kubePrefix(context.value), "get", "namespaces", "-o", "name"],
            explanation: "Lists namespaces in the selected context. Read-only.",
        });
    }
    if (action === "deployments") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        return plan({
            title: "List deployments",
            namespace: namespace.value,
            argv: [...kubePrefix(context.value), "-n", namespace.value, "get", "deployments", "-o", "wide"],
            explanation: `Lists deployments in namespace ${namespace.value}. Read-only.`,
        });
    }
    if (action === "pods") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        return plan({
            title: "List pods",
            namespace: namespace.value,
            argv: [...kubePrefix(context.value), "-n", namespace.value, "get", "pods", "-o", "wide"],
            explanation: `Lists pods in namespace ${namespace.value}. Read-only.`,
        });
    }
    if (action === "services") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        return plan({
            title: "List services",
            namespace: namespace.value,
            argv: [...kubePrefix(context.value), "-n", namespace.value, "get", "services"],
            explanation: `Lists services in namespace ${namespace.value}. Read-only.`,
        });
    }
    if (action === "events") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        return plan({
            title: "Recent events",
            namespace: namespace.value,
            argv: [...kubePrefix(context.value), "-n", namespace.value, "get", "events", "--sort-by=.lastTimestamp"],
            explanation: `Shows recent events in namespace ${namespace.value} for diagnosis. Read-only.`,
        });
    }
    if (action === "logs") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const pod = guard.checkWorkloadName(options.pod, "Pod");
        if (!pod.ok) return pod;
        const tail = guard.checkTail(options.lines);
        if (!tail.ok) return tail;
        return plan({
            title: "Pod logs",
            namespace: namespace.value,
            argv: [...kubePrefix(context.value), "-n", namespace.value, "logs", pod.value, `--tail=${tail.value}`],
            explanation: `Reads recent logs from pod ${pod.value} in namespace ${namespace.value}. Read-only.`,
        });
    }
    if (action === "rollout-status") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const deployment = guard.checkWorkloadName(options.deployment, "Deployment");
        if (!deployment.ok) return deployment;
        return plan({
            title: "Deployment rollout status",
            namespace: namespace.value,
            argv: [
                ...kubePrefix(context.value),
                "-n",
                namespace.value,
                "rollout",
                "status",
                `deployment/${deployment.value}`,
                "--timeout=60s",
            ],
            explanation: `Reports rollout status for deployment ${deployment.value} in namespace ${namespace.value}. Read-only.`,
            timeout: 75,
        });
    }
    if (action === "validate") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const manifest = guard.checkRelativePath(options.manifestPath, "Manifest file", false);
        if (!manifest.ok) return manifest;
        return plan({
            title: "Validate manifest",
            namespace: namespace.value,
            argv: [
                ...kubePrefix(context.value),
                "-n",
                namespace.value,
                "apply",
                "--dry-run=client",
                "-f",
                manifest.value,
            ],
            explanation: "Runs a client-side dry run of the manifest. It does not change cluster resources, though kubectl may contact the API for schema discovery.",
            timeout: 60,
        });
    }
    if (action === "helm-lint") {
        const chart = guard.checkRelativePath(options.chartPath, "Chart folder", false);
        if (!chart.ok) return chart;
        return plan({
            title: "Lint Helm chart",
            argv: ["helm", "lint", chart.value],
            explanation: "Lints the chart locally without contacting the cluster. Read-only.",
        });
    }
    if (action === "helm-template") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const chart = guard.checkRelativePath(options.chartPath, "Chart folder", false);
        if (!chart.ok) return chart;
        const release = guard.checkRelease(options.releaseName);
        if (!release.ok) return release;
        return plan({
            title: "Render Helm templates",
            namespace: namespace.value,
            argv: [
                ...helmPrefix(context.value),
                "template",
                release.value,
                chart.value,
                "--namespace",
                namespace.value,
            ],
            explanation: "Renders the chart locally without applying anything to the cluster. Read-only.",
        });
    }
    if (action === "scale") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const deployment = guard.checkWorkloadName(options.deployment, "Deployment");
        if (!deployment.ok) return deployment;
        const replicas = guard.checkReplicas(options.replicas);
        if (!replicas.ok) return replicas;
        return plan({
            title: "Scale deployment",
            namespace: namespace.value,
            argv: [
                ...kubePrefix(context.value),
                "-n",
                namespace.value,
                "scale",
                `deployment/${deployment.value}`,
                `--replicas=${replicas.value}`,
            ],
            explanation: `Scales deployment ${deployment.value} in namespace ${namespace.value} to ${replicas.value} replica(s). Mutating; pods may be created or stopped.`,
            timeout: 120,
        });
    }
    if (action === "rollback") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const deployment = guard.checkWorkloadName(options.deployment, "Deployment");
        if (!deployment.ok) return deployment;
        const revision = guard.checkRevision(options.revision);
        if (!revision.ok) return revision;
        const args = [
            ...kubePrefix(context.value),
            "-n",
            namespace.value,
            "rollout",
            "undo",
            `deployment/${deployment.value}`,
        ];
        if (revision.value) args.push(`--to-revision=${revision.value}`);
        return plan({
            title: "Roll back deployment",
            namespace: namespace.value,
            argv: args,
            explanation: revision.value
                ? `Rolls deployment ${deployment.value} in namespace ${namespace.value} back to revision ${revision.value}. Mutating; workload behavior changes.`
                : `Rolls deployment ${deployment.value} in namespace ${namespace.value} back to the previous revision. Mutating; workload behavior changes.`,
            timeout: 120,
        });
    }
    if (action === "apply") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const manifest = guard.checkRelativePath(options.manifestPath, "Manifest file", false);
        if (!manifest.ok) return manifest;
        return plan({
            title: "Apply manifest",
            namespace: namespace.value,
            argv: [...kubePrefix(context.value), "-n", namespace.value, "apply", "-f", manifest.value],
            explanation: `Applies the manifest to namespace ${namespace.value}. Mutating: cluster resources are created or updated. No Kubernetes credentials are read by this plugin.`,
            timeout: 120,
        });
    }
    if (action === "helm-upgrade") {
        const namespace = guard.checkNamespace(options.namespace, true);
        if (!namespace.ok) return namespace;
        const chart = guard.checkRelativePath(options.chartPath, "Chart folder", false);
        if (!chart.ok) return chart;
        const release = guard.checkRelease(options.releaseName);
        if (!release.ok) return release;
        return plan({
            title: "Install or upgrade Helm release",
            namespace: namespace.value,
            argv: [
                ...helmPrefix(context.value),
                "upgrade",
                "--install",
                release.value,
                chart.value,
                "--namespace",
                namespace.value,
            ],
            explanation: `Installs or upgrades Helm release ${release.value} from the local chart in namespace ${namespace.value}. Mutating: cluster resources are created or updated. Credentials stay in Helm's own configuration.`,
            timeout: 600,
        });
    }
    return guard.fail("Unknown Kubernetes action.");
}

function yamlScalar(value) {
    return String(value);
}

/**
 * Generate a minimal, credential-free Deployment + Service manifest. Inputs are validated
 * with the same rules as CLI planning; values are never interpolated without validation.
 */
function generateManifest(spec) {
    const input = spec && typeof spec === "object" ? spec : {};
    const name = guard.checkName(input.name, "Application name");
    if (!name.ok) return name;
    if (!/^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(name.value)) {
        return guard.fail("Application name must be a lowercase DNS label for Kubernetes labels.");
    }
    const namespace = guard.checkNamespace(input.namespace, true);
    if (!namespace.ok) return namespace;
    const image = guard.checkImage(input.image, "Image");
    if (!image.ok) return image;
    const replicas = guard.checkReplicas(input.replicas == null || input.replicas === "" ? "1" : input.replicas);
    if (!replicas.ok) return replicas;
    const portNumber = Number(input.port == null || input.port === "" ? 3000 : input.port);
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
        return guard.fail("Port must be a whole number between 1 and 65535.");
    }
    const app = name.value;
    const lines = [
        "# Generated by UMBA CODE. Contains no credentials; provide secrets with your own Secret objects.",
        "apiVersion: apps/v1",
        "kind: Deployment",
        "metadata:",
        `  name: ${yamlScalar(app)}`,
        `  namespace: ${yamlScalar(namespace.value)}`,
        "  labels:",
        `    app.kubernetes.io/name: ${yamlScalar(app)}`,
        "    app.kubernetes.io/managed-by: umba-code",
        "spec:",
        `  replicas: ${replicas.value}`,
        "  selector:",
        "    matchLabels:",
        `      app.kubernetes.io/name: ${yamlScalar(app)}`,
        "  template:",
        "    metadata:",
        "      labels:",
        `        app.kubernetes.io/name: ${yamlScalar(app)}`,
        "    spec:",
        "      containers:",
        `        - name: ${yamlScalar(app)}`,
        `          image: ${yamlScalar(image.value)}`,
        "          ports:",
        `            - name: http`,
        `              containerPort: ${portNumber}`,
        "          readinessProbe:",
        "            tcpSocket:",
        "              port: http",
        "          livenessProbe:",
        "            tcpSocket:",
        "              port: http",
        "          resources:",
        "            requests:",
        "              cpu: 50m",
        "              memory: 64Mi",
        "            limits:",
        "              cpu: 500m",
        "              memory: 512Mi",
        "---",
        "apiVersion: v1",
        "kind: Service",
        "metadata:",
        `  name: ${yamlScalar(app)}`,
        `  namespace: ${yamlScalar(namespace.value)}`,
        "  labels:",
        `    app.kubernetes.io/name: ${yamlScalar(app)}`,
        "    app.kubernetes.io/managed-by: umba-code",
        "spec:",
        "  selector:",
        `    app.kubernetes.io/name: ${yamlScalar(app)}`,
        "  ports:",
        "    - name: http",
        `      port: ${portNumber}`,
        "      targetPort: http",
        "",
    ];
    return { ok: true, yaml: lines.join("\n"), name: app, namespace: namespace.value };
}

function generateHelmValues(spec) {
    const manifest = generateManifest(spec);
    if (!manifest.ok) return manifest;
    const lines = [
        "# Generated by UMBA CODE. Update image.tag for releases; never put secrets here.",
        `nameOverride: ${manifest.name}`,
        "replicaCount: 1",
        "image:",
        "  repository: your-registry.example.com/your-app",
        "  tag: latest",
        "  pullPolicy: IfNotPresent",
        "service:",
        "  type: ClusterIP",
        "  port: 3000",
        "",
    ];
    return { ok: true, values: lines.join("\n") };
}

module.exports = { ACTIONS, READ_ONLY, planKubernetes, generateManifest, generateHelmValues };
