// Account-independent lifecycle controller (Docker and Kubernetes). Planning is pure;
// execution goes through deps.run (Process.RunAsync), one action at a time, and only after
// guard.authorizePlan accepts the caller's explicit confirmation.

const guard = require("./guard");
const docker = require("./docker");
const k8s = require("./k8s");

const DEFAULT_SETTINGS = Object.freeze({
    projectDir: "",
    environment: "development",
    kubernetesContext: "",
});

function normalizeSettings(input) {
    const source = input && typeof input === "object" ? input : {};
    const projectDir = guard.checkProjectDir(source.projectDir == null ? "" : source.projectDir);
    if (!projectDir.ok) return projectDir;
    const environment = guard.checkEnvironment(source.environment == null ? "development" : source.environment);
    if (!environment.ok) return environment;
    const kubernetesContext = guard.checkContext(source.kubernetesContext == null ? "" : source.kubernetesContext);
    if (!kubernetesContext.ok) return kubernetesContext;
    return {
        ok: true,
        settings: {
            projectDir: projectDir.value,
            environment: environment.value,
            kubernetesContext: kubernetesContext.value,
        },
    };
}

function createLifecycleController(deps) {
    const run = deps.run;
    const spawn = deps.spawn || ((task) => Promise.resolve().then(task));
    const saveSettings = deps.saveSettings || (() => {});
    const onChange = deps.onChange || (() => {});

    const initial = normalizeSettings(deps.settings || DEFAULT_SETTINGS);
    let disposed = false;
    let generation = 0;
    let resultId = 0;
    let version = 0;
    let state = {
        settings: initial.ok ? { ...initial.settings } : { ...DEFAULT_SETTINGS },
        busy: false,
        lastResult: null,
        error: initial.ok ? "" : initial.error,
        notice: "",
    };

    function snapshot() {
        return {
            settings: { ...state.settings },
            busy: state.busy,
            lastResult: state.lastResult ? { ...state.lastResult } : null,
            error: state.error,
            notice: state.notice,
            version,
        };
    }

    function update(patch) {
        state = { ...state, ...patch };
        version += 1;
        if (!disposed) onChange(snapshot());
    }

    function planFor(kind, action, inputs) {
        const source = inputs && typeof inputs === "object" ? inputs : {};
        const merged = {
            ...source,
            projectDir: state.settings.projectDir,
            environment: state.settings.environment,
            kubernetesContext: state.settings.kubernetesContext,
        };
        if (kind === "docker") return docker.planDocker(action, merged);
        if (kind === "kubernetes") return k8s.planKubernetes(action, merged);
        return guard.fail("Unknown lifecycle tool.");
    }

    function preview(kind, action, inputs) {
        if (disposed) return guard.fail("The lifecycle plugin is not active.");
        return planFor(kind, action, inputs);
    }

    async function execute(plan, gen) {
        let raw;
        try {
            raw = await run({
                program: plan.argv[0],
                args: plan.argv.slice(1),
                cwd: plan.cwd || undefined,
                timeout: plan.timeout,
            });
        } catch (error) {
            raw = {
                ok: false,
                code: undefined,
                timedOut: false,
                error: error && typeof error.message === "string" ? error.message : "The process could not start.",
                stdout: "",
                stderr: "",
            };
        }
        if (disposed || gen !== generation) return;
        resultId += 1;
        const summary = guard.summarizeResult(raw, plan.title);
        summary.id = resultId;
        summary.action = plan.action;
        summary.kind = plan.kind;
        summary.confirmation = plan.confirmation;
        summary.command = guard.commandLine(plan);
        update({
            busy: false,
            lastResult: summary,
            error: summary.ok ? "" : summary.timedOut
                ? "The process timed out and was stopped."
                : summary.error || `The command exited with code ${summary.code == null ? "unknown" : summary.code}.`,
            notice: summary.ok ? `${plan.title} completed.` : "",
        });
    }

    function start(kind, action, inputs, confirmation) {
        if (disposed) return guard.fail("The lifecycle plugin is not active.");
        if (state.busy) return guard.fail("Another lifecycle action is still running. Wait for it to finish.");
        const plan = planFor(kind, action, inputs);
        if (!plan.ok) return plan;
        const authorized = guard.authorizePlan(plan, confirmation);
        if (!authorized.ok) return authorized;
        const gen = generation;
        update({ busy: true, error: "", notice: "" });
        spawn(() => execute(plan, gen));
        return { ok: true, plan };
    }

    function updateSettings(patch) {
        if (disposed) return guard.fail("The lifecycle plugin is not active.");
        if (state.busy) return guard.fail("Wait for the running action to finish before changing settings.");
        const next = normalizeSettings({ ...state.settings, ...(patch && typeof patch === "object" ? patch : {}) });
        if (!next.ok) return next;
        state = { ...state, settings: next.settings };
        saveSettings(next.settings);
        update({ error: "", notice: "" });
        return { ok: true, settings: { ...next.settings } };
    }

    function dispose() {
        disposed = true;
        generation += 1;
    }

    return {
        preview,
        start,
        updateSettings,
        dispose,
        getState: snapshot,
    };
}

module.exports = {
    createLifecycleController,
    normalizeSettings,
    DEFAULT_SETTINGS,
    ACTIONS: { docker: docker.ACTIONS, kubernetes: k8s.ACTIONS },
};
