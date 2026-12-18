// Pure helpers for the UMBA CODE desktop account plugin. No host APIs are used here so
// these functions can be exercised by the repository's Bun tests.

const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const HEX_INITIAL = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

function rotr(value, bits) {
    return (value >>> bits) | (value << (32 - bits));
}

function sha256(bytes) {
    const bitLength = bytes.length * 8;
    const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
    const message = new Uint8Array(paddedLength);
    message.set(bytes);
    message[bytes.length] = 0x80;
    const high = Math.floor(bitLength / 0x100000000);
    const low = bitLength >>> 0;
    message[paddedLength - 8] = (high >>> 24) & 0xff;
    message[paddedLength - 7] = (high >>> 16) & 0xff;
    message[paddedLength - 6] = (high >>> 8) & 0xff;
    message[paddedLength - 5] = high & 0xff;
    message[paddedLength - 4] = (low >>> 24) & 0xff;
    message[paddedLength - 3] = (low >>> 16) & 0xff;
    message[paddedLength - 2] = (low >>> 8) & 0xff;
    message[paddedLength - 1] = low & 0xff;

    const state = new Uint32Array(HEX_INITIAL);
    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLength; offset += 64) {
        for (let i = 0; i < 16; i++) {
            const j = offset + i * 4;
            w[i] = ((message[j] << 24) | (message[j + 1] << 16) | (message[j + 2] << 8) | message[j + 3]) >>> 0;
        }
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let a = state[0];
        let b = state[1];
        let c = state[2];
        let d = state[3];
        let e = state[4];
        let f = state[5];
        let g = state[6];
        let h = state[7];
        for (let i = 0; i < 64; i++) {
            const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
            const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (s0 + maj) >>> 0;
            h = g;
            g = f;
            f = e;
            e = (d + temp1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) >>> 0;
        }
        state[0] = (state[0] + a) >>> 0;
        state[1] = (state[1] + b) >>> 0;
        state[2] = (state[2] + c) >>> 0;
        state[3] = (state[3] + d) >>> 0;
        state[4] = (state[4] + e) >>> 0;
        state[5] = (state[5] + f) >>> 0;
        state[6] = (state[6] + g) >>> 0;
        state[7] = (state[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
        out[i * 4] = (state[i] >>> 24) & 0xff;
        out[i * 4 + 1] = (state[i] >>> 16) & 0xff;
        out[i * 4 + 2] = (state[i] >>> 8) & 0xff;
        out[i * 4 + 3] = state[i] & 0xff;
    }
    return out;
}

const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function base64url(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += BASE64URL[b0 >>> 2];
        out += BASE64URL[((b0 & 3) << 4) | (b1 >>> 4)];
        if (i + 1 < bytes.length) {
            out += BASE64URL[((b1 & 15) << 2) | (b2 >>> 6)];
        }
        if (i + 2 < bytes.length) {
            out += BASE64URL[b2 & 63];
        }
    }
    return out;
}

const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;
const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const STATE_PATTERN = /^[A-Za-z0-9._~-]{16,256}$/;

function asciiBytes(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
        bytes[i] = text.charCodeAt(i) & 0xff;
    }
    return bytes;
}

/** RFC 7636 S256 code challenge for a PKCE code verifier. */
function pkceChallenge(verifier) {
    if (typeof verifier !== "string" || !VERIFIER_PATTERN.test(verifier)) {
        throw new Error("PKCE code_verifier must be 43 to 128 unreserved characters");
    }
    return base64url(sha256(asciiBytes(verifier)));
}

function hexOf(value) {
    return String(value || "").replace(/[^0-9a-f]/gi, "").toLowerCase();
}

/** Build a verifier and state from two host-generated UUIDs each. */
function createFlowSecrets(randomId) {
    const verifier = hexOf(randomId()) + hexOf(randomId());
    const state = hexOf(randomId()) + hexOf(randomId());
    if (verifier.length < 43 || state.length < 16) {
        throw new Error("The host random source did not return enough entropy");
    }
    const boundedVerifier = verifier.slice(0, 128);
    const boundedState = state.slice(0, 128);
    return {
        verifier: boundedVerifier,
        state: boundedState,
        codeChallenge: pkceChallenge(boundedVerifier),
    };
}

function validHost(host) {
    if (host.startsWith("[") || host.endsWith("]")) {
        return /^\[[0-9a-fA-F:.]+\]$/.test(host) && host.includes(":");
    }
    if (host.length === 0 || host.length > 253) {
        return false;
    }
    const labels = host.split(".");
    if (labels.some((label) => !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))) {
        return false;
    }
    if (labels.length === 4 && labels.every((label) => /^\d+$/.test(label))) {
        return labels.every((label) => Number(label) <= 255);
    }
    return true;
}

/**
 * Validate and normalize the gateway origin. Plain HTTP is only accepted for loopback hosts
 * because a desktop bearer/refresh token is sent to this origin.
 */
function normalizeGatewayUrl(input) {
    if (typeof input !== "string") {
        return { ok: false, error: "Enter a gateway URL." };
    }
    const raw = input.trim();
    if (!raw) {
        return { ok: false, error: "Enter a gateway URL." };
    }
    if (raw.length > 500) {
        return { ok: false, error: "The gateway URL is too long." };
    }
    const match = /^(https?):\/\/([^/?#\s]+)(\/[^\s?#]*)?$/i.exec(raw);
    if (!match) {
        return { ok: false, error: "Enter an http(s) gateway URL without a query or fragment." };
    }
    const scheme = match[1].toLowerCase();
    const authority = match[2];
    if (authority.indexOf("@") !== -1) {
        return { ok: false, error: "The gateway URL must not contain credentials." };
    }
    if (authority.endsWith(":")) {
        return { ok: false, error: "The gateway URL has an invalid port." };
    }
    const portMatch = /^(.*):(\d{1,5})$/.exec(authority);
    let host = authority;
    let port = "";
    if (portMatch) {
        host = portMatch[1];
        const portNumber = Number(portMatch[2]);
        if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
            return { ok: false, error: "The gateway URL has an invalid port." };
        }
        port = `:${portNumber}`;
    }
    if (!validHost(host)) {
        return { ok: false, error: "The gateway URL has an invalid host." };
    }
    const lowerHost = host.toLowerCase();
    const loopback = lowerHost === "localhost" || lowerHost === "127.0.0.1" || lowerHost === "[::1]";
    if (scheme === "http" && !loopback) {
        return { ok: false, error: "Use https:// for a remote gateway. Plain http is only allowed for localhost." };
    }
    let path = match[3] || "";
    if (path !== "" && path !== "/") {
        path = path.replace(/\/+$/, "");
        if (!path.startsWith("/") || path.split("/").some((part) => part === "." || part === "..")) {
            return { ok: false, error: "The gateway URL has an invalid path." };
        }
    } else {
        path = "";
    }
    return { ok: true, url: `${scheme}://${lowerHost}${port}${path}` };
}

function redirectUriFor(gatewayUrl) {
    return `${gatewayUrl}/desktop-auth/callback`;
}

function buildAuthorizeUrl(input) {
    const gateway = normalizeGatewayUrl(input.gatewayUrl);
    if (!gateway.ok) throw new Error(gateway.error);
    if (!STATE_PATTERN.test(input.state)) throw new Error("Invalid state");
    if (!CHALLENGE_PATTERN.test(input.codeChallenge)) throw new Error("Invalid PKCE code_challenge");
    const clientId = input.clientId || "umba-code-desktop";
    const query = [
        ["client_id", clientId],
        ["redirect_uri", redirectUriFor(gateway.url)],
        ["code_challenge", input.codeChallenge],
        ["code_challenge_method", "S256"],
        ["state", input.state],
    ]
        .map((pair) => `${pair[0]}=${encodeURIComponent(pair[1])}`)
        .join("&");
    return `${gateway.url}/desktop-auth/authorize?${query}`;
}

function safeAccount(account) {
    if (!account || typeof account !== "object") return null;
    const tenantId = typeof account.tenantId === "string" ? account.tenantId.slice(0, 128) : "";
    const userId = typeof account.userId === "string" ? account.userId.slice(0, 128) : "";
    if (!tenantId || !userId) return null;
    const out = { tenantId, userId };
    if (typeof account.email === "string" && account.email) out.email = account.email.slice(0, 254);
    if (typeof account.name === "string" && account.name) out.name = account.name.slice(0, 200);
    return out;
}

/** Validate a token endpoint answer before any token is persisted. */
function parseTokenResponse(body, nowMs) {
    if (!body || typeof body !== "object") throw new Error("The gateway returned an invalid token response");
    const accessToken = typeof body.access_token === "string" ? body.access_token : "";
    const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token : "";
    const account = safeAccount(body.account);
    const expiresIn = Number(body.expires_in);
    if (!accessToken.startsWith("umba_at_") || !refreshToken.startsWith("umba_rt_") || !account) {
        throw new Error("The gateway returned an incomplete token response");
    }
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
        throw new Error("The gateway returned an invalid token lifetime");
    }
    return {
        accessToken,
        refreshToken,
        account,
        expiresAt: nowMs + Math.trunc(expiresIn * 1000),
    };
}

function pickDefaultGateway(options) {
    if (options && typeof options.gatewayUrl === "string" && options.gatewayUrl.trim()) {
        return options.gatewayUrl.trim();
    }
    return "http://localhost:8088";
}

module.exports = {
    base64url,
    sha256,
    pkceChallenge,
    createFlowSecrets,
    normalizeGatewayUrl,
    redirectUriFor,
    buildAuthorizeUrl,
    parseTokenResponse,
    safeAccount,
    pickDefaultGateway,
};
