// Testable account controller for the UMBA CODE desktop plugin. It owns the browser
// handoff, PKCE exchange, refresh/revocation lifecycle and the contract that tokens live
// only in OS secure storage (`Secrets`). The Rune UI half wires host services into this.

const auth = require("./auth");

const CLIENT_ID = "umba-code-desktop";
const ACCESS_SECRET = "session.access_token";
const REFRESH_SECRET = "session.refresh_token";
const POLL_INTERVAL_SECONDS = 1.5;
const FLOW_TTL_MS = 10 * 60 * 1000;
const POLL_FAILURE_LIMIT = 5;
const REFRESH_SKEW_MS = 60 * 1000;

function errorMessageFrom(body, fallback) {
    if (body && typeof body === "object") {
        if (typeof body.message === "string" && body.message) return body.message.slice(0, 300);
        if (body.error && typeof body.error === "object" && typeof body.error.message === "string") {
            return body.error.message.slice(0, 300);
        }
        if (typeof body.error === "string" && body.error) return body.error.slice(0, 300);
    }
    return fallback;
}

function bodyFrom(response) {
    if (!response) return undefined;
    if (response.json !== undefined) return response.json;
    if (typeof response.text === "string" && response.text) {
        try {
            return JSON.parse(response.text);
        } catch {
            return undefined;
        }
    }
    return undefined;
}

function createAccountController(deps) {
    const http = deps.http;
    const secrets = deps.secrets;
    const openExternal = deps.openExternal;
    const randomId = deps.randomId;
    const wait = deps.wait || ((seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000)));
    const now = deps.now || Date.now;
    const onChange = deps.onChange || (() => {});
    const clientId = deps.clientId || CLIENT_ID;
    const secretAccess = deps.accessSecret || ACCESS_SECRET;
    const secretRefresh = deps.refreshSecret || REFRESH_SECRET;

    let disposed = false;
    let generation = 0;
    let version = 0;
    let refreshPromise = null;
    let state = {
        status: "signed_out", // signed_out | signing_in | signed_in | unverified
        gatewayUrl: deps.gatewayUrl || "http://localhost:8088",
        account: null,
        accessExpiresAt: null,
        pendingExpiresAt: null,
        busy: false,
        secretsAvailable: true,
        error: "",
        notice: "",
    };

    function snapshot() {
        return {
            ...state,
            account: state.account ? { ...state.account } : null,
            version,
        };
    }

    function update(patch) {
        state = { ...state, ...patch };
        version += 1;
        if (!disposed) onChange(snapshot());
    }

    function safeMessage(error, fallback) {
        if (error && typeof error.message === "string" && error.message) return error.message.slice(0, 300);
        return fallback;
    }

    async function safeAvailable() {
        try {
            return (await secrets.Available()) === true;
        } catch {
            return false;
        }
    }

    async function requestAbsolute(method, url, options) {
        const opts = options || {};
        const headers = { accept: "application/json", ...(opts.headers || {}) };
        const request = { url, method, headers, timeout: opts.timeout || 15 };
        if (opts.json !== undefined) {
            headers["content-type"] = "application/json";
            request.json = opts.json;
        }
        try {
            const response = await http(request);
            const status = Number(response && response.status) || 0;
            const body = bodyFrom(response);
            const network = !response || status === 0;
            const ok = Boolean(response && response.ok && status >= 200 && status < 300);
            const fallback = network
                ? typeof (response && response.error) === "string" && response.error
                    ? response.error.slice(0, 300)
                    : "Could not reach the UMBA gateway."
                : `The UMBA gateway returned HTTP ${status}.`;
            return {
                ok,
                status,
                network,
                body,
                error: ok ? "" : errorMessageFrom(body, fallback),
            };
        } catch (error) {
            return {
                ok: false,
                status: 0,
                network: true,
                body: undefined,
                error: safeMessage(error, "Could not reach the UMBA gateway."),
            };
        }
    }

    function requestGateway(method, path, options) {
        return requestAbsolute(method, `${state.gatewayUrl}${path}`, options);
    }

    async function readStoredTokens() {
        try {
            const values = await Promise.all([
                secrets.GetAsync(secretAccess),
                secrets.GetAsync(secretRefresh),
            ]);
            return {
                access: typeof values[0] === "string" ? values[0] : "",
                refresh: typeof values[1] === "string" ? values[1] : "",
            };
        } catch {
            return { access: "", refresh: "" };
        }
    }

    async function clearSecrets() {
        try {
            await secrets.DeleteAsync(secretAccess);
        } catch {
            // The OS keyring may be locked or unavailable; nothing else to clear.
        }
        try {
            await secrets.DeleteAsync(secretRefresh);
        } catch {
            // Best effort.
        }
    }

    async function writeTokens(tokens) {
        try {
            if (!(await safeAvailable())) {
                throw new Error("OS secure credential storage is unavailable on this system.");
            }
            if (!(await secrets.SetAsync(secretAccess, tokens.accessToken))) {
                throw new Error("OS secure credential storage refused the access token.");
            }
            if (!(await secrets.SetAsync(secretRefresh, tokens.refreshToken))) {
                await clearSecrets();
                throw new Error("OS secure credential storage refused the refresh token.");
            }
            return true;
        } catch (error) {
            await clearSecrets();
            throw error;
        }
    }

    async function revokeRemote(accessToken, refreshToken) {
        if (!accessToken && !refreshToken) return false;
        const headers = accessToken ? { authorization: `Bearer ${accessToken}` } : {};
        const response = await requestGateway("POST", "/api/desktop-auth/logout", {
            headers,
            json: { refresh_token: refreshToken || undefined },
            timeout: 10,
        });
        return response.ok;
    }

    async function refreshInternal(refreshToken, gen) {
        const response = await requestGateway("POST", "/api/desktop-auth/token", {
            json: {
                grant_type: "refresh_token",
                refresh_token: refreshToken,
                client_id: clientId,
            },
        });
        if (gen !== generation) return { ok: false, reason: "cancelled", error: "Sign-in was cancelled." };
        if (response.ok) {
            let tokens;
            try {
                tokens = auth.parseTokenResponse(response.body, now());
            } catch (error) {
                return { ok: false, reason: "invalid", error: safeMessage(error, "Invalid refresh response.") };
            }
            try {
                await writeTokens(tokens);
            } catch (error) {
                await revokeRemote(tokens.accessToken, tokens.refreshToken);
                return { ok: false, reason: "storage", error: safeMessage(error, "Could not store refreshed credentials.") };
            }
            return { ok: true, tokens };
        }
        if (response.network) return { ok: false, reason: "network", error: response.error };
        if (response.status === 400 || response.status === 401 || response.status === 403) {
            return { ok: false, reason: "invalid", error: response.error };
        }
        return { ok: false, reason: "server", error: response.error };
    }

    function applyRefreshed(tokens) {
        update({
            status: "signed_in",
            account: tokens.account,
            accessExpiresAt: tokens.expiresAt,
            pendingExpiresAt: null,
            busy: false,
            error: "",
            notice: "",
        });
    }

    async function verifyStoredSession(tokens, gen) {
        if (tokens.access) {
            const session = await requestGateway("GET", "/api/desktop-auth/session", {
                headers: { authorization: `Bearer ${tokens.access}` },
            });
            if (gen !== generation || disposed) return;
            if (session.ok) {
                const body = session.body;
                const account = auth.safeAccount(body && body.account);
                const expiresAt = body && Number(body.expiresAt);
                if (account && Number.isFinite(expiresAt) && expiresAt > 0) {
                    update({
                        status: "signed_in",
                        account,
                        accessExpiresAt: expiresAt,
                        busy: false,
                        error: "",
                    });
                    return;
                }
                await clearSecrets();
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    busy: false,
                    error: "The stored session response was invalid. Sign in again.",
                });
                return;
            }
            if (session.network || (session.status >= 500 && session.status <= 599)) {
                update({
                    status: "unverified",
                    account: null,
                    accessExpiresAt: null,
                    busy: false,
                    error: "Could not reach the UMBA gateway to verify the stored session.",
                });
                return;
            }
        }
        if (!tokens.refresh) {
            await clearSecrets();
            update({
                status: "signed_out",
                account: null,
                accessExpiresAt: null,
                busy: false,
                error: "Session expired. Sign in again.",
            });
            return;
        }
        const refreshed = await refreshInternal(tokens.refresh, gen);
        if (gen !== generation || disposed) return;
        if (refreshed.ok) {
            applyRefreshed(refreshed.tokens);
            return;
        }
        if (refreshed.reason === "invalid" || refreshed.reason === "storage") {
            await clearSecrets();
            update({
                status: "signed_out",
                account: null,
                accessExpiresAt: null,
                busy: false,
                error:
                    refreshed.reason === "storage"
                        ? refreshed.error
                        : "Session expired or was revoked. Sign in again.",
            });
            return;
        }
        update({
            status: "unverified",
            account: null,
            accessExpiresAt: null,
            busy: false,
            error: refreshed.error || "Could not refresh the stored session.",
        });
    }

    async function restore() {
        if (disposed || state.status !== "signed_out") return snapshot();
        const gen = generation;
        update({ busy: true, error: "", notice: "" });
        const available = await safeAvailable();
        if (disposed || gen !== generation) return snapshot();
        if (!available) {
            update({
                status: "signed_out",
                busy: false,
                secretsAvailable: false,
                account: null,
                accessExpiresAt: null,
                error: "OS secure credential storage is unavailable. UMBA CODE will not store credentials in plaintext.",
            });
            return snapshot();
        }
        const tokens = await readStoredTokens();
        if (disposed || gen !== generation) return snapshot();
        if (!tokens.access && !tokens.refresh) {
            update({
                status: "signed_out",
                busy: false,
                secretsAvailable: true,
                account: null,
                accessExpiresAt: null,
                error: "",
            });
            return snapshot();
        }
        await verifyStoredSession(tokens, gen);
        return snapshot();
    }

    async function exchangeCode(flow, code, gen) {
        const response = await requestGateway("POST", "/api/desktop-auth/token", {
            json: {
                grant_type: "authorization_code",
                code,
                code_verifier: flow.verifier,
                client_id: clientId,
                redirect_uri: auth.redirectUriFor(flow.gatewayUrl),
            },
            timeout: 20,
        });
        if (disposed || gen !== generation) return { ok: false, error: "Sign-in was cancelled." };
        if (!response.ok) {
            return {
                ok: false,
                error: response.network
                    ? "Could not reach the UMBA gateway to finish sign-in."
                    : response.status === 400
                      ? "The sign-in code was rejected or expired. Start again."
                      : response.error,
            };
        }
        let tokens;
        try {
            tokens = auth.parseTokenResponse(response.body, now());
        } catch (error) {
            return { ok: false, error: safeMessage(error, "The gateway returned an invalid token response.") };
        }
        try {
            await writeTokens(tokens);
        } catch (error) {
            await revokeRemote(tokens.accessToken, tokens.refreshToken);
            return { ok: false, error: safeMessage(error, "Could not store the session in OS secure storage.") };
        }
        if (disposed || gen !== generation) {
            await revokeRemote(tokens.accessToken, tokens.refreshToken);
            await clearSecrets();
            return { ok: false, error: "Sign-in was cancelled." };
        }
        applyRefreshed(tokens);
        return { ok: true };
    }

    async function pollFlow(flow, gen) {
        let failures = 0;
        while (!disposed && gen === generation) {
            if (now() >= flow.expiresAt) {
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    pendingExpiresAt: null,
                    busy: false,
                    error: "Sign-in timed out. Start again.",
                });
                return;
            }
            const response = await requestGateway(
                "GET",
                `/api/desktop-auth/poll?state=${encodeURIComponent(flow.state)}`,
            );
            if (disposed || gen !== generation) return;
            if (response.network) {
                failures += 1;
                if (failures >= POLL_FAILURE_LIMIT) {
                    update({
                        status: "signed_out",
                        account: null,
                        accessExpiresAt: null,
                        pendingExpiresAt: null,
                        busy: false,
                        error: "Could not reach the UMBA gateway while waiting for sign-in.",
                    });
                    return;
                }
                await wait(2);
                continue;
            }
            failures = 0;
            if (!response.ok) {
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    pendingExpiresAt: null,
                    busy: false,
                    error: response.error || "Could not check sign-in status.",
                });
                return;
            }
            const data = response.body;
            const status = data && typeof data === "object" ? data.status : "";
            if (status === "pending") {
                await wait(POLL_INTERVAL_SECONDS);
                continue;
            }
            if (status === "approved" && typeof data.code === "string" && data.code) {
                const exchanged = await exchangeCode(flow, data.code, gen);
                if (exchanged.ok) return;
                if (disposed || gen !== generation) return;
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    pendingExpiresAt: null,
                    busy: false,
                    error: exchanged.error,
                });
                return;
            }
            if (status === "denied") {
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    pendingExpiresAt: null,
                    busy: false,
                    error: "Sign-in was denied in the browser.",
                });
                return;
            }
            if (status === "consumed") {
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    pendingExpiresAt: null,
                    busy: false,
                    error: "This sign-in request was already completed. Start again.",
                });
                return;
            }
            update({
                status: "signed_out",
                account: null,
                accessExpiresAt: null,
                pendingExpiresAt: null,
                busy: false,
                error: "The sign-in request expired or is invalid. Start again.",
            });
            return;
        }
    }

    async function signIn() {
        if (disposed || state.busy) return snapshot();
        if (state.status !== "signed_out") return snapshot();
        const available = await safeAvailable();
        if (disposed) return snapshot();
        if (!available) {
            update({
                status: "signed_out",
                busy: false,
                secretsAvailable: false,
                error: "OS secure credential storage is unavailable. UMBA CODE will not store credentials in plaintext.",
            });
            return snapshot();
        }
        const normalized = auth.normalizeGatewayUrl(state.gatewayUrl);
        if (!normalized.ok) {
            update({ status: "signed_out", error: normalized.error });
            return snapshot();
        }
        let flowSecrets;
        try {
            flowSecrets = auth.createFlowSecrets(randomId);
        } catch (error) {
            update({ status: "signed_out", error: safeMessage(error, "Could not create a secure sign-in request.") });
            return snapshot();
        }
        const gen = ++generation;
        const flow = {
            ...flowSecrets,
            gatewayUrl: normalized.url,
            expiresAt: now() + FLOW_TTL_MS,
        };
        const authorizeUrl = auth.buildAuthorizeUrl({
            gatewayUrl: normalized.url,
            clientId,
            state: flow.state,
            codeChallenge: flow.codeChallenge,
        });
        update({
            status: "signing_in",
            gatewayUrl: normalized.url,
            account: null,
            accessExpiresAt: null,
            pendingExpiresAt: flow.expiresAt,
            busy: false,
            secretsAvailable: true,
            error: "",
            notice: "",
        });
        try {
            openExternal(authorizeUrl);
        } catch {
            update({
                status: "signed_out",
                pendingExpiresAt: null,
                error: "Could not open your system browser. Check the default browser and try again.",
            });
            return snapshot();
        }
        await pollFlow(flow, gen);
        return snapshot();
    }

    function cancelSignIn() {
        if (disposed || state.status !== "signing_in") return snapshot();
        generation += 1;
        update({
            status: "signed_out",
            account: null,
            accessExpiresAt: null,
            pendingExpiresAt: null,
            busy: false,
            error: "",
            notice: "Sign-in cancelled. You can start again.",
        });
        return snapshot();
    }

    async function refreshSession() {
        if (disposed) return { ok: false, error: "Disposed" };
        if (state.status !== "signed_in" && state.status !== "unverified") {
            return { ok: false, error: "Not signed in." };
        }
        if (refreshPromise) return refreshPromise;
        const gen = generation;
        refreshPromise = (async () => {
            update({ busy: true, error: "" });
            const tokens = await readStoredTokens();
            if (disposed || gen !== generation) return { ok: false, error: "Cancelled" };
            if (!tokens.refresh) {
                await clearSecrets();
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    busy: false,
                    error: "Session cannot be refreshed. Sign in again.",
                });
                return { ok: false, error: "Missing refresh token." };
            }
            const refreshed = await refreshInternal(tokens.refresh, gen);
            if (disposed || gen !== generation) return { ok: false, error: "Cancelled" };
            if (refreshed.ok) {
                applyRefreshed(refreshed.tokens);
                return { ok: true };
            }
            if (refreshed.reason === "invalid" || refreshed.reason === "storage") {
                await clearSecrets();
                update({
                    status: "signed_out",
                    account: null,
                    accessExpiresAt: null,
                    busy: false,
                    error:
                        refreshed.reason === "storage"
                            ? refreshed.error
                            : "Session expired or was revoked. Sign in again.",
                });
                return { ok: false, error: refreshed.error };
            }
            const accessStillValid = state.accessExpiresAt != null && state.accessExpiresAt > now() + 5000;
            update({
                status: accessStillValid ? "signed_in" : "unverified",
                busy: false,
                error: refreshed.error || "Could not refresh the session. Try again.",
            });
            return { ok: false, error: refreshed.error };
        })();
        try {
            return await refreshPromise;
        } finally {
            refreshPromise = null;
        }
    }

    async function signOut() {
        if (disposed || state.busy) return snapshot();
        const logoutGeneration = ++generation;
        const tokens = await readStoredTokens();
        update({ busy: true, error: "", notice: "" });
        const revoked = await revokeRemote(tokens.access, tokens.refresh);
        await clearSecrets();
        if (disposed) return snapshot();
        if (logoutGeneration !== generation) return snapshot();
        update({
            status: "signed_out",
            account: null,
            accessExpiresAt: null,
            pendingExpiresAt: null,
            busy: false,
            error: "",
            notice: revoked
                ? "Signed out and revoked this desktop session."
                : "Signed out on this device. Server revocation could not be confirmed.",
        });
        return snapshot();
    }

    function setGatewayUrl(input) {
        if (state.status !== "signed_out" || state.busy || state.status === "signing_in") {
            return { ok: false, error: "Sign out before changing the gateway URL." };
        }
        if (state.status === "unverified") {
            return { ok: false, error: "Sign out before changing the gateway URL." };
        }
        const normalized = auth.normalizeGatewayUrl(input);
        if (!normalized.ok) {
            update({ error: normalized.error });
            return normalized;
        }
        if (normalized.url !== state.gatewayUrl) {
            update({ gatewayUrl: normalized.url, error: "", notice: "" });
        }
        return normalized;
    }

    function refreshDelayMs() {
        if (state.status !== "signed_in" || state.accessExpiresAt == null) return null;
        return Math.max(5000, state.accessExpiresAt - now() - REFRESH_SKEW_MS);
    }

    function dispose() {
        disposed = true;
        generation += 1;
    }

    return {
        restore,
        signIn,
        cancelSignIn,
        refreshSession,
        signOut,
        revoke: signOut,
        setGatewayUrl,
        refreshDelayMs,
        dispose,
        getState: snapshot,
    };
}

module.exports = {
    createAccountController,
    ACCESS_SECRET,
    REFRESH_SECRET,
    POLL_INTERVAL_SECONDS,
    FLOW_TTL_MS,
};
