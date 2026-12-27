// UMBA CODE Docker & Kubernetes lifecycle settings page (window half). It renders the
// controller state from the app half, previews allow-listed commands, asks for explicit
// confirmation (typed "production" for production targets) and shows output. No credential
// editing exists here: kubectl/helm read their own kubeconfig, and tokens never touch this UI.

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const docker = require("./docker");
const k8s = require("./k8s");
const guard = require("./guard");

const TEXT = Object.freeze({
    heading: Object.freeze({ size: 18, weight: "medium", lineHeight: 24, color: "text-strong" }),
    section: Object.freeze({ size: 14, weight: "medium", lineHeight: 20, color: "text-chrome" }),
    subheading: Object.freeze({ size: 13, weight: "medium", lineHeight: 18, color: "text-strong" }),
    body: Object.freeze({ size: 13, weight: "regular", lineHeight: 20, color: "text-base", wrap: true }),
    muted: Object.freeze({ size: 12, weight: "regular", lineHeight: 18, color: "text-muted", wrap: true }),
    error: Object.freeze({ size: 13, weight: "regular", lineHeight: 20, color: "status-danger", wrap: true }),
    notice: Object.freeze({ size: 13, weight: "regular", lineHeight: 20, color: "status-success", wrap: true }),
    badge: Object.freeze({ size: 12, weight: "medium", lineHeight: 18, noWrap: true }),
    mono: Object.freeze({
        size: 12,
        weight: "regular",
        lineHeight: 18,
        mono: true,
        wrap: true,
        selectable: true,
        color: "text-base",
    }),
});

const DOCKER_FIELDS = Object.freeze({
    version: [],
    "compose-version": [],
    info: [],
    ps: [],
    images: [],
    volumes: [],
    networks: [],
    inspect: ["dockerTarget"],
    "container-logs": ["dockerTarget", "lines"],
    "compose-config": ["composeFile"],
    "compose-ps": ["composeFile"],
    "compose-logs": ["composeFile", "service", "lines"],
    build: ["dockerfile", "context", "tag"],
    run: ["image", "containerName", "ports", "envFile"],
    "compose-build": ["composeFile", "service"],
    "compose-up": ["composeFile", "service"],
    stop: ["dockerTarget"],
    "compose-stop": ["composeFile", "service"],
    "compose-down": ["composeFile"],
    "remove-container": ["dockerTarget"],
    "remove-volume": ["dockerTarget"],
    "remove-network": ["dockerTarget"],
});

const KUBE_FIELDS = Object.freeze({
    "kubectl-version": [],
    "helm-version": [],
    "current-context": [],
    contexts: [],
    "cluster-info": [],
    namespaces: [],
    deployments: ["namespace"],
    pods: ["namespace"],
    services: ["namespace"],
    events: ["namespace"],
    logs: ["namespace", "pod", "lines"],
    "rollout-status": ["namespace", "deployment"],
    validate: ["namespace", "manifestPath"],
    "helm-lint": ["chartPath"],
    "helm-template": ["namespace", "chartPath", "releaseName"],
    scale: ["namespace", "deployment", "replicas"],
    rollback: ["namespace", "deployment", "revision"],
    apply: ["namespace", "manifestPath"],
    "helm-upgrade": ["namespace", "chartPath", "releaseName"],
});

module.exports = plugin.defineWindow((ctx) => {
    const I18n = ctx.GetService("I18n");
    const Layout = ctx.GetService("Layout");
    const Toast = ctx.GetService("Toast");
    const Dialog = ctx.GetService("Dialog");
    const Workspace = ctx.GetService("Workspace");
    const Contracts = ctx.GetService("Contracts");
    const live = Contracts.Use("umba-lifecycle");
    const rev = ctx.CreateSignal();

    let dockerAction = "version";
    let kubeAction = "kubectl-version";
    let environmentChoice = "development";
    let environmentDirty = false;
    let dockerPlan = null;
    let kubePlan = null;
    let lastSeenResult = 0;

    const editors = {
        projectDir: ctx.CreateEditor(""),
        kubeContext: ctx.CreateEditor(""),
        composeFile: ctx.CreateEditor("deploy/compose.yaml"),
        dockerfile: ctx.CreateEditor("Dockerfile"),
        context: ctx.CreateEditor("."),
        tag: ctx.CreateEditor("umba-code-app:dev"),
        image: ctx.CreateEditor("umba-code-app:dev"),
        containerName: ctx.CreateEditor("umba-code-app"),
        service: ctx.CreateEditor(""),
        dockerTarget: ctx.CreateEditor(""),
        lines: ctx.CreateEditor("100"),
        ports: ctx.CreateEditor(""),
        envFile: ctx.CreateEditor(""),
        namespace: ctx.CreateEditor("default"),
        deployment: ctx.CreateEditor(""),
        pod: ctx.CreateEditor(""),
        manifestPath: ctx.CreateEditor("deploy/k8s/umba-code.yaml"),
        replicas: ctx.CreateEditor("1"),
        revision: ctx.CreateEditor(""),
        releaseName: ctx.CreateEditor("umba-code"),
        chartPath: ctx.CreateEditor("deploy/charts/umba-code"),
        genName: ctx.CreateEditor("umba-code"),
        genImage: ctx.CreateEditor("your-registry.example.com/umba-code:latest"),
        genNamespace: ctx.CreateEditor("default"),
        genReplicas: ctx.CreateEditor("1"),
        genPort: ctx.CreateEditor("3000"),
    };

    const FIELD_META = Object.freeze({
        projectDir: { label: "field.projectDir", placeholder: "/path/to/your/project" },
        kubeContext: { label: "field.kubeContext", placeholder: "current context" },
        composeFile: { label: "field.composeFile", placeholder: "deploy/compose.yaml" },
        dockerfile: { label: "field.dockerfile", placeholder: "Dockerfile" },
        context: { label: "field.context", placeholder: "." },
        tag: { label: "field.tag", placeholder: "umba-code-app:dev" },
        image: { label: "field.image", placeholder: "image:tag" },
        containerName: { label: "field.containerName", placeholder: "umba-code-app" },
        service: { label: "field.service", placeholder: "optional service" },
        dockerTarget: { label: "field.target", placeholder: "name or id" },
        lines: { label: "field.lines", placeholder: "100" },
        ports: { label: "field.ports", placeholder: "8080:8080" },
        envFile: { label: "field.envFile", placeholder: "optional .env path" },
        namespace: { label: "field.namespace", placeholder: "default" },
        deployment: { label: "field.deployment", placeholder: "deployment name" },
        pod: { label: "field.pod", placeholder: "pod name" },
        manifestPath: { label: "field.manifestPath", placeholder: "deploy/k8s/umba-code.yaml" },
        replicas: { label: "field.replicas", placeholder: "1" },
        revision: { label: "field.revision", placeholder: "optional revision" },
        releaseName: { label: "field.releaseName", placeholder: "umba-code" },
        chartPath: { label: "field.chartPath", placeholder: "deploy/charts/umba-code" },
    });

    function api() {
        if (live.State() !== "active") return null;
        return live.Get();
    }

    function currentState() {
        const a = api();
        return a && a.state && typeof a.state === "object" ? a.state : null;
    }

    function currentSettings() {
        const state = currentState();
        if (state && state.settings && typeof state.settings === "object") {
            return state.settings;
        }
        return { projectDir: "", environment: "development", kubernetesContext: "" };
    }

    function syncSettings() {
        const settings = currentSettings();
        const projectDir = typeof settings.projectDir === "string" ? settings.projectDir : "";
        const context = typeof settings.kubernetesContext === "string" ? settings.kubernetesContext : "";
        if (!editors.projectDir.Focused() && editors.projectDir.Text() !== projectDir) {
            editors.projectDir.SetText(projectDir);
        }
        if (!editors.kubeContext.Focused() && editors.kubeContext.Text() !== context) {
            editors.kubeContext.SetText(context);
        }
        if (!environmentDirty) {
            environmentChoice = settings.environment === "production" ? "production" : "development";
        }
    }

    live.Changed.Connect(() => {
        syncSettings();
        const state = currentState();
        const result = state && state.lastResult;
        if (result && typeof result.id === "number" && result.id > lastSeenResult) {
            lastSeenResult = result.id;
            if (result.ok) {
                Toast.Success(I18n.T("toast.doneTitle"), result.title || result.action || "");
            } else {
                Toast.Error(
                    I18n.T("toast.failedTitle"),
                    result.error || (state && state.error) || (result.title || result.action || ""),
                );
            }
        }
        rev.Fire();
    });
    syncSettings();

    function fieldLabel(name, action) {
        if (name === "dockerTarget") {
            if (action === "remove-volume") return I18n.T("field.volume");
            if (action === "remove-network") return I18n.T("field.network");
            return I18n.T("field.container");
        }
        const meta = FIELD_META[name];
        return meta ? I18n.T(meta.label) : name;
    }

    function collectInputs(kind, action) {
        const names = kind === "docker" ? DOCKER_FIELDS[action] || [] : KUBE_FIELDS[action] || [];
        const inputs = {};
        for (const name of names) {
            const value = editors[name].Text().trim();
            if (name === "dockerTarget") inputs.target = value;
            else inputs[name] = value;
        }
        return inputs;
    }

    function previewAction(kind) {
        const a = api();
        if (!a) return;
        const action = kind === "docker" ? dockerAction : kubeAction;
        const plan = a.preview(kind, action, collectInputs(kind, action));
        if (kind === "docker") dockerPlan = plan;
        else kubePlan = plan;
        if (!plan.ok) {
            Toast.Error(I18n.T("toast.invalidTitle"), plan.error);
        }
        rev.Fire();
    }

    async function runAction(kind) {
        const a = api();
        if (!a) {
            Toast.Error(I18n.T("toast.inactiveTitle"), I18n.T("inactive"));
            return;
        }
        const action = kind === "docker" ? dockerAction : kubeAction;
        const inputs = collectInputs(kind, action);
        const plan = a.preview(kind, action, inputs);
        if (kind === "docker") dockerPlan = plan;
        else kubePlan = plan;
        rev.Fire();
        if (!plan.ok) {
            Toast.Error(I18n.T("toast.invalidTitle"), plan.error);
            return;
        }
        if (plan.confirmation === "none") {
            const started = a.start(kind, action, inputs, {});
            if (!started.ok) Toast.Error(I18n.T("toast.failedTitle"), started.error || "");
            rev.Fire();
            return;
        }
        const confirmed = await Dialog.ConfirmAsync({
            title: I18n.T("confirm.title"),
            body: guard.describePlan(plan),
            confirmLabel: plan.destructive ? I18n.T("confirm.remove") : I18n.T("confirm.run"),
            cancelLabel: I18n.T("common.cancel"),
        });
        if (!confirmed) return;
        let token = "";
        if (plan.confirmation === "production") {
            const typed = await Dialog.PromptAsync({
                title: I18n.T("confirm.productionTitle"),
                body: I18n.T("confirm.productionBody"),
                placeholder: "production",
                confirmLabel: I18n.T("confirm.run"),
                cancelLabel: I18n.T("common.cancel"),
            });
            if (typed == null) return;
            token = typed;
        }
        const started = a.start(kind, action, inputs, { confirmed: true, confirmationToken: token });
        if (!started.ok) {
            Toast.Error(I18n.T("toast.notStartedTitle"), started.error || "");
        }
        rev.Fire();
    }

    function saveSettings() {
        const a = api();
        if (!a) return;
        const saved = a.updateSettings({
            projectDir: editors.projectDir.Text(),
            environment: environmentChoice,
            kubernetesContext: editors.kubeContext.Text(),
        });
        if (!saved.ok) {
            Toast.Error(I18n.T("toast.settingsInvalidTitle"), saved.error || "");
            return;
        }
        environmentDirty = false;
        Toast.Success(I18n.T("toast.settingsSavedTitle"), I18n.T("toast.settingsSavedDescription"));
    }

    async function generateManifest() {
        const generated = k8s.generateManifest({
            name: editors.genName.Text(),
            image: editors.genImage.Text(),
            namespace: editors.genNamespace.Text(),
            replicas: editors.genReplicas.Text(),
            port: editors.genPort.Text(),
        });
        if (!generated.ok) {
            Toast.Error(I18n.T("toast.invalidTitle"), generated.error);
            return;
        }
        const saved = await Workspace.SaveDownloadAsync("umba-manifest.yaml", generated.yaml);
        if (saved && saved.error) {
            Toast.Error(I18n.T("toast.saveFailedTitle"), saved.error);
            return;
        }
        Toast.Success(
            I18n.T("toast.manifestSavedTitle"),
            I18n.T("toast.manifestSavedDescription", { path: (saved && saved.path) || "umba-manifest.yaml" }),
        );
    }

    function fieldPlaceholder(name) {
        switch (name) {
            case "projectDir":
                return "/path/to/your/project";
            case "kubeContext":
                return "current context";
            case "composeFile":
                return "deploy/compose.yaml";
            case "dockerfile":
                return "Dockerfile";
            case "context":
                return ".";
            case "tag":
                return "umba-code-app:dev";
            case "image":
                return "image:tag";
            case "containerName":
                return "umba-code-app";
            case "service":
                return "optional service";
            case "dockerTarget":
                return "name or id";
            case "lines":
                return "100";
            case "ports":
                return "8080:8080";
            case "envFile":
                return "optional .env path";
            case "namespace":
                return "default";
            case "deployment":
                return "deployment name";
            case "pod":
                return "pod name";
            case "manifestPath":
                return "deploy/k8s/umba-code.yaml";
            case "replicas":
                return "1";
            case "revision":
                return "optional revision";
            case "releaseName":
                return "umba-code";
            case "chartPath":
                return "deploy/charts/umba-code";
            default:
                return "";
        }
    }

    function editField(kind, name, action, disabled) {
        return ui.field({
            key: `umba-lifecycle-${kind}-${name}`,
            editor: editors[name],
            label: fieldLabel(name, action),
            placeholder: fieldPlaceholder(name),
            w: 240,
            size: "small",
            dir: "ltr",
            disabled,
        });
    }

    function planCard(kind, plan, action) {
        if (!plan) return null;
        if (!plan.ok) {
            return ui.text(plan.error || "", TEXT.error, { key: `umba-lifecycle-${kind}-plan-error` });
        }
        const tone = plan.confirmation === "none" ? "status-success" : plan.confirmation === "production" ? "status-danger" : "status-warning";
        return ui.col({ key: `umba-lifecycle-${kind}-plan`, w: "full", gap: 6 }, [
            ui.row({ key: `umba-lifecycle-${kind}-plan-head`, gap: 8, align: "center" }, [
                ui.text(I18n.T("plan.previewTitle"), TEXT.subheading, { key: `umba-lifecycle-${kind}-plan-title` }),
                ui.text(
                    I18n.T(`plan.mode.${plan.confirmation}`),
                    TEXT.badge,
                    { key: `umba-lifecycle-${kind}-plan-mode`, color: tone },
                ),
            ]),
            ui.text(guard.describePlan(plan), TEXT.mono, { key: `umba-lifecycle-${kind}-plan-text` }),
        ]);
    }

    function toolSection(kind, action, actions, plan) {
        const disabled = live.State() !== "active" || (currentState() !== null && currentState().busy === true);
        const titles = kind === "docker"
            ? { title: "section.docker", description: "section.dockerDescription" }
            : { title: "section.kubernetes", description: "section.kubernetesDescription" };
        const actionsForKind = kind === "docker" ? DOCKER_FIELDS : KUBE_FIELDS;
        const names = actionsForKind[action] || [];
        const options = actions.map((id) => ({ value: id, label: I18n.T(`${kind === "docker" ? "docker" : "kubernetes"}.action.${id}`) }));
        const children = [
            ui.text(I18n.T(titles.title), TEXT.section, { key: `umba-lifecycle-${kind}-heading` }),
            ui.text(I18n.T(titles.description), TEXT.muted, { key: `umba-lifecycle-${kind}-description` }),
            ui.row({ key: `umba-lifecycle-${kind}-controls`, w: "full", gap: 8, align: "center", wrap: true }, [
                ui.select({
                    key: `umba-lifecycle-${kind}-select`,
                    label: I18n.T("field.action"),
                    value: action,
                    options,
                    disabled,
                    minW: 220,
                    shrink: true,
                    onChange: (event) => {
                        if (event && typeof event.value === "string") {
                            if (kind === "docker") {
                                dockerAction = event.value;
                                dockerPlan = null;
                            } else {
                                kubeAction = event.value;
                                kubePlan = null;
                            }
                            rev.Fire();
                        }
                    },
                }),
                ui.button({
                    key: `umba-lifecycle-${kind}-preview-button`,
                    text: I18n.T("action.preview"),
                    variant: "neutral",
                    disabled,
                    onPress: () => previewAction(kind),
                }),
                ui.button({
                    key: `umba-lifecycle-${kind}-run-button`,
                    text: I18n.T("action.run"),
                    variant: plan && plan.ok && plan.confirmation !== "none" ? "outline" : "primary",
                    disabled,
                    loading: disabled && !!(currentState() && currentState().busy),
                    onPress: () => runAction(kind),
                }),
            ]),
        ];
        if (names.length > 0) {
            children.push(
                ui.col({ key: `umba-lifecycle-${kind}-fields`, w: "full", gap: 8 }, [
                    ui.row(
                        { key: `umba-lifecycle-${kind}-field-row`, w: "full", gap: 8, align: "end", wrap: true },
                        names.map((name) => editField(kind, name, action, disabled)),
                    ),
                ]),
            );
        }
        const card = planCard(kind, plan, action);
        if (card) children.push(card);
        return ui.col({ key: `umba-lifecycle-${kind}-section`, w: "full", gap: 8 }, children);
    }

    function resultCard(state) {
        const result = state && state.lastResult;
        if (!result) return null;
        const code = typeof result.code === "number" ? I18n.T("result.code", { code: result.code }) : I18n.T("result.noCode");
        return ui.col({ key: "umba-lifecycle-result", w: "full", gap: 6 }, [
            ui.row({ key: "umba-lifecycle-result-head", gap: 8, align: "center", wrap: true }, [
                ui.text(
                    result.ok ? I18n.T("result.success") : I18n.T("result.failed"),
                    TEXT.subheading,
                    { key: "umba-lifecycle-result-status", color: result.ok ? "status-success" : "status-danger" },
                ),
                ui.text(result.title || result.action || "", TEXT.badge, { key: "umba-lifecycle-result-title" }),
                ui.text(code, TEXT.badge, { key: "umba-lifecycle-result-code", color: "text-muted" }),
            ]),
            result.error
                ? ui.text(result.error, TEXT.error, { key: "umba-lifecycle-result-error" })
                : null,
            result.output
                ? ui.text(result.output, TEXT.mono, { key: "umba-lifecycle-result-output" })
                : ui.text(I18n.T("result.empty"), TEXT.muted, { key: "umba-lifecycle-result-empty" }),
        ]);
    }

    function page() {
        const state = currentState();
        const active = api() !== null;
        const busy = !!(state && state.busy);
        const disabled = busy || !active;
        const rows = [
            ui.settingsRow(
                {
                    id: "settings-umba-lifecycle-project",
                    title: I18n.T("settings.projectTitle"),
                    description: I18n.T("settings.projectDescription"),
                },
                ui.field({
                    key: "umba-lifecycle-project-dir",
                    editor: editors.projectDir,
                    label: I18n.T("field.projectDir"),
                    placeholder: fieldPlaceholder("projectDir"),
                    w: 360,
                    size: "small",
                    dir: "ltr",
                    disabled,
                }),
            ),
            ui.settingsRow(
                {
                    id: "settings-umba-lifecycle-environment",
                    title: I18n.T("settings.environmentTitle"),
                    description: I18n.T("settings.environmentDescription"),
                },
                ui.select({
                    key: "umba-lifecycle-environment",
                    label: I18n.T("field.environment"),
                    value: environmentChoice,
                    options: [
                        { value: "development", label: I18n.T("environment.development") },
                        { value: "production", label: I18n.T("environment.production") },
                    ],
                    disabled,
                    minW: 180,
                    shrink: true,
                    onChange: (event) => {
                        if (event && typeof event.value === "string") {
                            environmentChoice = event.value === "production" ? "production" : "development";
                            environmentDirty = true;
                            rev.Fire();
                        }
                    },
                }),
            ),
            ui.settingsRow(
                {
                    id: "settings-umba-lifecycle-context",
                    title: I18n.T("settings.contextTitle"),
                    description: I18n.T("settings.contextDescription"),
                },
                ui.field({
                    key: "umba-lifecycle-kube-context",
                    editor: editors.kubeContext,
                    label: I18n.T("field.kubeContext"),
                    placeholder: fieldPlaceholder("kubeContext"),
                    w: 300,
                    size: "small",
                    dir: "ltr",
                    disabled,
                }),
            ),
        ];
        const children = [
            ui.text(I18n.T("title"), TEXT.heading, { key: "umba-lifecycle-title" }),
            ui.text(I18n.T("description"), TEXT.muted, { key: "umba-lifecycle-description" }),
        ];
        if (!active) {
            children.push(ui.text(I18n.T("inactive"), TEXT.error, { key: "umba-lifecycle-inactive" }));
        }
        children.push(
            ui.settingsList({ key: "umba-lifecycle-settings", title: I18n.T("section.settings") }, rows),
            ui.row({ key: "umba-lifecycle-save-row", w: "full", gap: 8, align: "center" }, [
                ui.button({
                    key: "umba-lifecycle-save-settings",
                    text: I18n.T("settings.save"),
                    variant: "primary",
                    disabled,
                    onPress: saveSettings,
                }),
                ui.text(I18n.T("settings.saveHint"), TEXT.muted, { key: "umba-lifecycle-save-hint" }),
            ]),
        );
        if (state && state.error) {
            children.push(ui.text(state.error, TEXT.error, { key: "umba-lifecycle-error" }));
        }
        if (state && state.notice) {
            children.push(ui.text(state.notice, TEXT.notice, { key: "umba-lifecycle-notice" }));
        }
        if (busy) {
            children.push(ui.text(I18n.T("busy"), TEXT.body, { key: "umba-lifecycle-busy" }));
        }
        children.push(
            toolSection("docker", dockerAction, docker.ACTIONS, dockerPlan),
            toolSection("kubernetes", kubeAction, k8s.ACTIONS, kubePlan),
            ui.col({ key: "umba-lifecycle-generate", w: "full", gap: 8 }, [
                ui.text(I18n.T("generate.title"), TEXT.section, { key: "umba-lifecycle-generate-title" }),
                ui.text(I18n.T("generate.description"), TEXT.muted, { key: "umba-lifecycle-generate-description" }),
                ui.row({ key: "umba-lifecycle-generate-fields", w: "full", gap: 8, align: "end", wrap: true }, [
                    ui.field({
                        key: "umba-lifecycle-gen-name",
                        editor: editors.genName,
                        label: I18n.T("generate.name"),
                        placeholder: "umba-code",
                        w: 180,
                        size: "small",
                        dir: "ltr",
                        disabled,
                    }),
                    ui.field({
                        key: "umba-lifecycle-gen-image",
                        editor: editors.genImage,
                        label: I18n.T("field.image"),
                        placeholder: "registry.example.com/app:tag",
                        w: 280,
                        size: "small",
                        dir: "ltr",
                        disabled,
                    }),
                    ui.field({
                        key: "umba-lifecycle-gen-namespace",
                        editor: editors.genNamespace,
                        label: I18n.T("field.namespace"),
                        placeholder: "default",
                        w: 140,
                        size: "small",
                        dir: "ltr",
                        disabled,
                    }),
                    ui.field({
                        key: "umba-lifecycle-gen-replicas",
                        editor: editors.genReplicas,
                        label: I18n.T("field.replicas"),
                        placeholder: "1",
                        w: 100,
                        size: "small",
                        dir: "ltr",
                        disabled,
                    }),
                    ui.field({
                        key: "umba-lifecycle-gen-port",
                        editor: editors.genPort,
                        label: I18n.T("generate.port"),
                        placeholder: "3000",
                        w: 100,
                        size: "small",
                        dir: "ltr",
                        disabled,
                    }),
                ]),
                ui.row({ key: "umba-lifecycle-generate-actions", w: "full", gap: 8, align: "center" }, [
                    ui.button({
                        key: "umba-lifecycle-generate-save",
                        text: I18n.T("generate.save"),
                        variant: "neutral",
                        disabled,
                        onPress: generateManifest,
                    }),
                    ui.text(I18n.T("generate.hint"), TEXT.muted, { key: "umba-lifecycle-generate-hint" }),
                ]),
            ]),
            resultCard(state),
            ui.text(I18n.T("security.note"), TEXT.muted, { key: "umba-lifecycle-security" }),
        );
        return ui.col(
            { key: "umba-lifecycle-page", w: "full", gap: 16, scrollY: true },
            children,
        );
    }

    function version() {
        return [
            live.Generation(),
            live.State(),
            rev.Version(),
            I18n.Locale().id,
            editors.projectDir.Version(),
            editors.kubeContext.Version(),
            editors.genName.Version(),
            editors.genImage.Version(),
            editors.genNamespace.Version(),
            editors.genReplicas.Version(),
            editors.genPort.Version(),
        ].join("|");
    }

    ctx.AddSettingsPage({
        id: "umba-lifecycle",
        icon: "terminal",
        title: I18n.T("title"),
        description: I18n.T("description"),
        entries: [
            {
                id: "settings-umba-lifecycle-project",
                title: I18n.T("settings.projectTitle"),
                description: I18n.T("settings.projectDescription"),
                keywords: "docker kubernetes project folder cwd",
            },
            {
                id: "settings-umba-lifecycle-environment",
                title: I18n.T("settings.environmentTitle"),
                description: I18n.T("settings.environmentDescription"),
                keywords: "environment development production confirmation",
            },
            {
                id: "settings-umba-lifecycle-context",
                title: I18n.T("settings.contextTitle"),
                description: I18n.T("settings.contextDescription"),
                keywords: "kubectl context kubeconfig kubernetes",
            },
            {
                id: "settings-umba-lifecycle-docker",
                title: I18n.T("docker.searchTitle"),
                description: I18n.T("docker.searchDescription"),
                keywords: "docker compose build run logs stop cleanup volumes networks registry",
            },
            {
                id: "settings-umba-lifecycle-kubernetes",
                title: I18n.T("kubernetes.searchTitle"),
                description: I18n.T("kubernetes.searchDescription"),
                keywords: "kubectl helm pods deployments services scale rollback apply",
            },
        ],
        render: (v) => v.Memo("page", version(), () => page()),
    });

    ctx.AddCommand({
        id: "lifecycle",
        title: I18n.T("command.title"),
        description: I18n.T("command.description"),
        keywords: "umba docker compose kubernetes kubectl helm deploy logs rollback scale",
        group: I18n.T("command.group"),
        run: () => {
            Layout.OpenSettings("umba-lifecycle");
        },
    });
});
