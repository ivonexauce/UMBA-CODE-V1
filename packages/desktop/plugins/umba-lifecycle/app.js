// UMBA CODE Docker and Kubernetes lifecycle plugin (app half). It owns the single
// controller per app process, keeps only non-secret settings in the plugin store, and
// publishes plan/run methods to window halves. Credentials never pass through this plugin.

const plugin = require("@opencode/plugin");
const flow = require("./flow");

const CONTRACT = "umba-lifecycle";

module.exports = plugin.defineApp((ctx) => {
    const Contracts = ctx.GetService("Contracts");
    const Process = ctx.GetService("Process");
    const Store = ctx.GetService("Store");
    const Console = ctx.GetService("Console");

    const projectDirStore = Store.Value("projectDir", "");
    const environmentStore = Store.Value("environment", "development");
    const contextStore = Store.Value("kubernetesContext", "");

    let provided = null;
    let controller = null;

    function saveSettings(settings) {
        if (projectDirStore.Get() !== settings.projectDir) projectDirStore.Set(settings.projectDir);
        if (environmentStore.Get() !== settings.environment) environmentStore.Set(settings.environment);
        if (contextStore.Get() !== settings.kubernetesContext) contextStore.Set(settings.kubernetesContext);
    }

    function publish() {
        const snapshot = controller.getState();
        provided = Contracts.Provide(CONTRACT, {
            state: snapshot,
            preview(kind, action, inputs) {
                return controller.preview(kind, action, inputs);
            },
            start(kind, action, inputs, confirmation) {
                return controller.start(kind, action, inputs, confirmation);
            },
            updateSettings(patch) {
                return controller.updateSettings(patch);
            },
        });
    }

    controller = flow.createLifecycleController({
        settings: {
            projectDir: projectDirStore.Get(),
            environment: environmentStore.Get(),
            kubernetesContext: contextStore.Get(),
        },
        run: (spec) => Process.RunAsync(spec),
        spawn: (fn) => task.spawn(fn),
        saveSettings,
        onChange: () => publish(),
    });

    publish();

    ctx.Disposing.Connect(() => {
        controller.dispose();
        if (provided) {
            provided.Withdraw();
            provided = null;
        }
        Console.Log("[umba-lifecycle] controller disposed");
    });
});
