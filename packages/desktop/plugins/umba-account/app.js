// UMBA CODE account lifecycle (app half). One controller runs per app process so browser
// handoff, one-time code exchange, refresh rotation and OS keychain access never race across
// windows. Window halves only see the published contract and never receive token material.

const plugin = require("@opencode/plugin");
const auth = require("./auth");
const flow = require("./flow");

const CONTRACT = "umba-account";
const DEFAULT_GATEWAY = "http://localhost:8088";

function initialGateway(options) {
    const candidate = options && typeof options.gatewayUrl === "string" ? options.gatewayUrl.trim() : "";
    if (!candidate) {
        return DEFAULT_GATEWAY;
    }
    const normalized = auth.normalizeGatewayUrl(candidate);
    return normalized.ok ? normalized.url : DEFAULT_GATEWAY;
}

function accountLabel(account) {
    if (!account) {
        return "";
    }
    if (account.name && account.email) {
        return `${account.name} (${account.email})`;
    }
    return account.email || account.name || account.userId || "";
}

module.exports = plugin.defineApp((ctx) => {
    const Http = ctx.GetService("Http");
    const Secrets = ctx.GetService("Secrets");
    const System = ctx.GetService("System");
    const Store = ctx.GetService("Store");
    const Toast = ctx.GetService("Toast");
    const I18n = ctx.GetService("I18n");
    const Console = ctx.GetService("Console");
    const Contracts = ctx.GetService("Contracts");

    const gatewayStore = Store.Value("gatewayUrl", initialGateway(ctx.options));
    const storedGateway = auth.normalizeGatewayUrl(gatewayStore.Get());
    const gatewayUrl = storedGateway.ok ? storedGateway.url : initialGateway(ctx.options);

    // Bridge host services explicitly so the controller stays independent of Rune's service map.
    const secrets = {
        Available() {
            return Secrets.Available() === true;
        },
        GetAsync(key) {
            return Secrets.GetAsync(key);
        },
        SetAsync(key, value) {
            return Secrets.SetAsync(key, value);
        },
        DeleteAsync(key) {
            return Secrets.DeleteAsync(key);
        },
    };

    let provided = null;
    let controller = null;
    let refreshTimer = null;
    let previousStatus = "signed_out";

    function notify(kind, title, description) {
        try {
            if (kind === "success") {
                Toast.Success(title, description);
            } else if (kind === "error") {
                Toast.Error(title, description);
            } else {
                Toast.Info(title, description);
            }
        } catch (error) {
            // A toast is best-effort feedback and must never interrupt session state handling.
            Console.Warn(`[umba-account] toast failed: ${error}`);
        }
    }

    function cancelRefreshTimer() {
        if (refreshTimer == null) {
            return;
        }
        const handle = refreshTimer;
        refreshTimer = null;
        try {
            task.cancel(handle);
        } catch {
            // The timer already fired or is running.
        }
    }

    function scheduleRefresh() {
        cancelRefreshTimer();
        const state = controller.getState();
        if (state.status !== "signed_in" || state.busy) {
            return;
        }
        const delay = controller.refreshDelayMs();
        if (delay == null) {
            return;
        }
        const seconds = Math.max(1, Math.ceil(delay / 1000));
        refreshTimer = task.delay(seconds, () => {
            refreshTimer = null;
            task.spawn(async () => {
                await controller.refreshSession();
                scheduleRefresh();
            });
        });
    }

    function saveGatewayUrl(input) {
        const result = controller.setGatewayUrl(input);
        if (result.ok) {
            gatewayStore.Set(result.url);
        }
        return { ok: result.ok === true, url: result.url || "", error: result.error || "" };
    }

    function publish() {
        const snapshot = controller.getState();
        provided = Contracts.Provide(CONTRACT, {
            state: snapshot,
            signIn() {
                task.spawn(() => controller.signIn());
            },
            cancelSignIn() {
                controller.cancelSignIn();
            },
            refresh() {
                task.spawn(() => controller.refreshSession());
            },
            signOut() {
                task.spawn(() => controller.signOut());
            },
            setGatewayUrl(input) {
                return saveGatewayUrl(input);
            },
        });
    }

    function onChange(snapshot) {
        publish();
        scheduleRefresh();
        if (snapshot.status === "signed_in" && previousStatus === "signing_in") {
            notify(
                "success",
                I18n.T("toast.signedInTitle"),
                I18n.T("toast.signedInDescription", { account: accountLabel(snapshot.account) }),
            );
        } else if (snapshot.status === "signed_out" && previousStatus === "signing_in" && snapshot.error) {
            notify("error", I18n.T("toast.signInFailedTitle"), snapshot.error);
        } else if (snapshot.status === "signed_out" && previousStatus === "signed_in" && snapshot.error) {
            notify("error", I18n.T("toast.sessionEndedTitle"), snapshot.error);
        }
        previousStatus = snapshot.status;
    }

    controller = flow.createAccountController({
        http: (request) => Http.FetchAsync(request),
        secrets,
        openExternal: (url) => System.OpenExternal(url),
        randomId: () => System.RandomId(),
        wait: (seconds) => task.wait(seconds),
        now: () => System.Now(),
        gatewayUrl,
        onChange,
    });

    publish();
    task.spawn(() => controller.restore());

    ctx.Disposing.Connect(() => {
        cancelRefreshTimer();
        controller.dispose();
        if (provided) {
            provided.Withdraw();
            provided = null;
        }
    });
});
