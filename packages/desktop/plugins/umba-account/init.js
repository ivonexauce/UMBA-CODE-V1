// UMBA CODE account settings page (window half). It renders the session state published by
// the app half and forwards user actions back through the contract. Tokens stay in the OS
// credential store and never enter this half.

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

const ALERT = Object.freeze({
    size: 13,
    weight: "regular",
    lineHeight: 20,
    color: "status-danger",
    role: "alert",
    wrap: true,
});
const NOTICE = Object.freeze({
    size: 13,
    weight: "regular",
    lineHeight: 20,
    color: "status-success",
    role: "status",
    wrap: true,
});
const MUTED = Object.freeze({
    size: 12,
    weight: "regular",
    lineHeight: 18,
    color: "text-muted",
    wrap: true,
});
const STATUS_STYLE = Object.freeze({
    size: 12,
    weight: "medium",
    lineHeight: 18,
    noWrap: true,
});

function labelFor(account) {
    if (!account) {
        return "";
    }
    if (account.name && account.email) {
        return `${account.name} (${account.email})`;
    }
    return account.email || account.name || account.userId || "";
}

module.exports = plugin.defineWindow((ctx) => {
    const I18n = ctx.GetService("I18n");
    const Layout = ctx.GetService("Layout");
    const Toast = ctx.GetService("Toast");
    const Contracts = ctx.GetService("Contracts");
    const live = Contracts.Use("umba-account");
    const rev = ctx.CreateSignal();
    const gatewayEditor = ctx.CreateEditor("");
    let syncingEditor = false;

    function api() {
        if (live.State() !== "active") {
            return null;
        }
        return live.Get();
    }

    function currentState() {
        const a = api();
        return a && a.state && typeof a.state === "object" ? a.state : null;
    }

    function canEditGateway(state) {
        return Boolean(state && state.status === "signed_out" && !state.busy);
    }

    function syncEditor(state) {
        if (!canEditGateway(state) || gatewayEditor.Focused()) {
            return;
        }
        if (gatewayEditor.Text() === state.gatewayUrl) {
            return;
        }
        syncingEditor = true;
        gatewayEditor.SetText(state.gatewayUrl);
        syncingEditor = false;
    }

    gatewayEditor.Changed.Connect(() => {
        if (!syncingEditor) {
            rev.Fire();
        }
    });

    live.Changed.Connect(() => {
        syncEditor(currentState());
        rev.Fire();
    });

    syncEditor(currentState());

    function version() {
        return `${live.Generation()}|${live.State()}|${rev.Version()}|${gatewayEditor.Version()}|${I18n.Locale().id}`;
    }

    function signIn() {
        const a = api();
        if (a) {
            a.signIn();
        }
    }

    function cancelSignIn() {
        const a = api();
        if (a) {
            a.cancelSignIn();
        }
    }

    function refresh() {
        const a = api();
        if (a) {
            a.refresh();
        }
    }

    function signOut() {
        const a = api();
        if (a) {
            a.signOut();
        }
    }

    function saveGateway() {
        const a = api();
        const state = currentState();
        if (!a || !canEditGateway(state)) {
            return;
        }
        const result = a.setGatewayUrl(gatewayEditor.Text());
        if (result && result.ok) {
            if (gatewayEditor.Text() !== result.url) {
                syncingEditor = true;
                gatewayEditor.SetText(result.url);
                syncingEditor = false;
            }
            Toast.Success(
                I18n.T("toast.gatewaySavedTitle"),
                I18n.T("toast.gatewaySavedDescription", { url: result.url }),
            );
        }
    }

    function accountTitle(state) {
        if (!state) {
            return I18n.T("title");
        }
        if (state.status === "signed_in" && state.account) {
            return I18n.T("signedIn.title", { account: labelFor(state.account) });
        }
        if (state.status === "signing_in") {
            return I18n.T("signingIn.title");
        }
        if (state.status === "unverified") {
            return I18n.T("unverified.title");
        }
        return I18n.T("signedOut.title");
    }

    function accountDescription(state) {
        if (!state) {
            return I18n.T("loading.description");
        }
        if (state.status === "signed_in") {
            return I18n.T("signedIn.description", { tenant: state.account ? state.account.tenantId : "" });
        }
        if (state.status === "signing_in") {
            return I18n.T("signingIn.description");
        }
        if (state.status === "unverified") {
            return I18n.T("unverified.description");
        }
        return I18n.T("signedOut.description");
    }

    function statusLabel(state) {
        if (!state) {
            return I18n.T("status.loading");
        }
        if (state.status === "signed_in") {
            return I18n.T("status.signedIn");
        }
        if (state.status === "signing_in") {
            return I18n.T("status.signingIn");
        }
        if (state.status === "unverified") {
            return I18n.T("status.unverified");
        }
        return I18n.T("status.signedOut");
    }

    function statusColor(state) {
        if (!state) {
            return "text-muted";
        }
        if (state.status === "signed_in") {
            return "status-success";
        }
        if (state.status === "signing_in") {
            return "accent";
        }
        if (state.status === "unverified") {
            return "status-warning";
        }
        return "text-muted";
    }

    function accountControl(state) {
        if (!state) {
            return ui.button({
                key: "umba-account-loading",
                text: I18n.T("action.loading"),
                variant: "neutral",
                disabled: true,
            });
        }
        if (state.status === "signing_in") {
            return ui.button({
                key: "umba-account-cancel",
                text: I18n.T("action.cancelSignIn"),
                variant: "neutral",
                onPress: cancelSignIn,
            });
        }
        if (state.status === "signed_in") {
            return ui.row({ key: "umba-account-actions", gap: 8, align: "center" }, [
                ui.button({
                    key: "umba-account-refresh",
                    text: I18n.T("action.refresh"),
                    variant: "ghost",
                    disabled: state.busy,
                    onPress: refresh,
                }),
                ui.button({
                    key: "umba-account-sign-out",
                    text: I18n.T("action.signOut"),
                    variant: "neutral",
                    loading: state.busy,
                    disabled: state.busy,
                    onPress: signOut,
                }),
            ]);
        }
        if (state.status === "unverified") {
            return ui.row({ key: "umba-account-recovery", gap: 8, align: "center" }, [
                ui.button({
                    key: "umba-account-retry",
                    text: I18n.T("action.retry"),
                    variant: "primary",
                    loading: state.busy,
                    disabled: state.busy,
                    onPress: refresh,
                }),
                ui.button({
                    key: "umba-account-clear",
                    text: I18n.T("action.signOut"),
                    variant: "ghost",
                    disabled: state.busy,
                    onPress: signOut,
                }),
            ]);
        }
        return ui.button({
            key: "umba-account-sign-in",
            text: I18n.T("action.signIn"),
            variant: "primary",
            loading: state.busy,
            disabled: state.busy || state.secretsAvailable === false,
            onPress: signIn,
        });
    }

    function gatewayControl(state) {
        const editable = canEditGateway(state);
        return ui.row({ key: "umba-account-gateway-control", gap: 8, align: "center", wrap: true }, [
            ui.field({
                key: "umba-account-gateway-input",
                editor: gatewayEditor,
                label: I18n.T("gateway.label"),
                placeholder: I18n.T("gateway.placeholder"),
                w: 280,
                size: "small",
                dir: "ltr",
                disabled: !editable,
                onSubmit: saveGateway,
            }),
            ui.button({
                key: "umba-account-gateway-save",
                text: I18n.T("gateway.save"),
                variant: "neutral",
                disabled: !editable,
                onPress: saveGateway,
            }),
        ]);
    }

    function page() {
        const state = currentState();
        const rows = [
            ui.settingsRow(
                {
                    id: "settings-umba-account",
                    title: accountTitle(state),
                    description: accountDescription(state),
                },
                accountControl(state),
            ),
            ui.settingsRow(
                {
                    id: "settings-umba-account-session",
                    title: I18n.T("session.title"),
                    description: I18n.T("session.description"),
                },
                ui.text(statusLabel(state), STATUS_STYLE, {
                    key: "umba-account-status",
                    color: statusColor(state),
                }),
            ),
            ui.settingsRow(
                {
                    id: "settings-umba-account-gateway",
                    title: I18n.T("gateway.title"),
                    description: canEditGateway(state)
                        ? I18n.T("gateway.descriptionEditable")
                        : I18n.T("gateway.descriptionLocked"),
                },
                gatewayControl(state),
            ),
        ];
        const children = [
            ui.settingsList({ key: "umba-account-list", title: I18n.T("section.account") }, rows),
        ];
        if (state && state.error) {
            children.push(ui.text(state.error, ALERT, { key: "umba-account-error" }));
        }
        if (state && state.notice) {
            children.push(ui.text(state.notice, NOTICE, { key: "umba-account-notice" }));
        }
        if (state && state.status === "signing_in") {
            children.push(ui.text(I18n.T("signingIn.hint"), MUTED, { key: "umba-account-hint" }));
        }
        if (state && state.secretsAvailable === false) {
            children.push(ui.text(I18n.T("secrets.unavailable"), ALERT, { key: "umba-account-secrets" }));
        }
        children.push(ui.text(I18n.T("security.note"), MUTED, { key: "umba-account-security-note" }));
        return ui.col({ key: "umba-account-page", w: "full", gap: 16 }, children);
    }

    ctx.AddSettingsPage({
        id: "umba-account",
        icon: "lock",
        title: I18n.T("title"),
        description: I18n.T("description"),
        entries: [
            {
                id: "settings-umba-account",
                title: I18n.T("title"),
                description: I18n.T("signedOut.description"),
                keywords: "umba account sign in login logout backai authentication session",
            },
            {
                id: "settings-umba-account-session",
                title: I18n.T("session.title"),
                description: I18n.T("session.description"),
                keywords: "keychain credentials refresh revoke session",
            },
            {
                id: "settings-umba-account-gateway",
                title: I18n.T("gateway.title"),
                description: I18n.T("gateway.descriptionEditable"),
                keywords: "gateway server url endpoint",
            },
        ],
        render: (v) => v.Memo("page", version(), () => page()),
    });

    ctx.AddCommand({
        id: "account",
        title: I18n.T("command.title"),
        description: I18n.T("command.description"),
        keywords: "umba account sign in login logout backai session",
        group: I18n.T("command.group"),
        run: () => {
            Layout.OpenSettings("umba-account");
        },
    });
});
