// Shared validation, confirmation and result handling for the UMBA CODE lifecycle
// plugin. Every Docker/Kubernetes command is assembled as an argv array and run without
// a shell; this module owns the guardrails that keep actions allow-listed and explicit.

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const IMAGE_REF = /^[A-Za-z0-9][A-Za-z0-9._/:@-]{0,255}$/;
const RELATIVE_PATH = /^[A-Za-z0-9._/-]{1,300}$/;
const DNS_LABEL = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;
const DNS_SUBDOMAIN = /^[a-z0-9]([-a-z0-9.]{0,251}[a-z0-9])?$/;
const KUBE_CONTEXT = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,127}$/;
const HELM_RELEASE = /^[a-z0-9]([-a-z0-9]{0,52}[a-z0-9])?$/;
const PORT_MAPPING = /^(\d{1,5}):(\d{1,5})(?:\/(tcp|udp))?$/;
const ENVIRONMENT_WORD = "production";

function fail(error) {
    return { ok: false, error };
}

function checkName(value, label) {
    if (typeof value !== "string" || !SAFE_NAME.test(value.trim())) {
        return fail(`${label} must start with a letter or digit and use only letters, digits, '.', '_' and '-' (max 128).`);
    }
    return { ok: true, value: value.trim() };
}

function checkImage(value, label) {
    if (typeof value !== "string") return fail(`${label} is required.`);
    const trimmed = value.trim();
    if (!IMAGE_REF.test(trimmed) || trimmed.includes("..") || trimmed.endsWith(":")) {
        return fail(`${label} must be a valid image reference without spaces or option prefixes.`);
    }
    return { ok: true, value: trimmed };
}

function checkRelativePath(value, label, allowDot) {
    if (typeof value !== "string") return fail(`${label} is required.`);
    const trimmed = value.trim();
    if (allowDot && trimmed === ".") return { ok: true, value: "." };
    if (!trimmed || !RELATIVE_PATH.test(trimmed) || trimmed.startsWith("/") || trimmed.startsWith("-")) {
        return fail(`${label} must be a path relative to the project folder.`);
    }
    const parts = trimmed.split("/");
    if (parts.some((part) => part === ".." || part === "" || part === ".")) {
        return fail(`${label} must not contain empty, '.' or '..' path segments.`);
    }
    return { ok: true, value: trimmed };
}

function checkProjectDir(value) {
    if (value == null || value === "") return { ok: true, value: "" };
    if (typeof value !== "string") return fail("Project folder must be a path.");
    const trimmed = value.trim();
    if (!trimmed) return { ok: true, value: "" };
    if (trimmed.length > 500 || /[\u0000-\u001f]/.test(trimmed)) {
        return fail("Project folder contains invalid characters.");
    }
    const absolute = trimmed.startsWith("/") || /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\");
    if (!absolute) {
        return fail("Project folder must be an absolute path to a folder on this computer.");
    }
    return { ok: true, value: trimmed };
}

function checkNamespace(value, fallbackDefault) {
    if ((value == null || value === "") && fallbackDefault) return { ok: true, value: "default" };
    if (typeof value !== "string" || !DNS_LABEL.test(value.trim())) {
        return fail("Namespace must be a lowercase DNS label (a-z, 0-9 and '-', up to 63 characters).");
    }
    return { ok: true, value: value.trim() };
}

function checkWorkloadName(value, label) {
    if (typeof value !== "string") return fail(`${label} is required.`);
    const trimmed = value.trim();
    if (!DNS_SUBDOMAIN.test(trimmed)) {
        return fail(`${label} must be a lowercase Kubernetes name using a-z, 0-9, '-' and '.'.`);
    }
    return { ok: true, value: trimmed };
}

function checkContext(value) {
    if (value == null || value === "") return { ok: true, value: "" };
    if (typeof value !== "string") return fail("Kubernetes context must be a name.");
    const trimmed = value.trim();
    if (!KUBE_CONTEXT.test(trimmed) || trimmed.startsWith("-")) {
        return fail("Kubernetes context looks invalid. Enter the context name from kubectl config get-contexts.");
    }
    return { ok: true, value: trimmed };
}

function checkTail(value) {
    if (value == null || value === "") return { ok: true, value: "100" };
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 5000) {
        return fail("Log lines must be a whole number between 1 and 5000.");
    }
    return { ok: true, value: String(n) };
}

function checkReplicas(value) {
    if (value == null || value === "") return fail("Replicas is required.");
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 100) {
        return fail("Replicas must be a whole number between 0 and 100.");
    }
    return { ok: true, value: String(n) };
}

function checkRevision(value) {
    if (value == null || value === "") return { ok: true, value: "" };
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 100000) {
        return fail("Revision must be a positive whole number.");
    }
    return { ok: true, value: String(n) };
}

function checkRelease(value) {
    if (typeof value !== "string" || !HELM_RELEASE.test(value.trim())) {
        return fail("Helm release must be a lowercase name (a-z, 0-9 and '-', up to 53 characters).");
    }
    return { ok: true, value: value.trim() };
}

function checkPorts(value) {
    if (value == null || value === "") return { ok: true, value: "" };
    if (typeof value !== "string") return fail("Ports must be a host:container mapping.");
    const trimmed = value.trim();
    const match = PORT_MAPPING.exec(trimmed);
    if (!match) return fail("Ports must look like 8080:8080 (optional /tcp or /udp).");
    const host = Number(match[1]);
    const container = Number(match[2]);
    if (host < 1 || host > 65535 || container < 1 || container > 65535) {
        return fail("Ports must be between 1 and 65535.");
    }
    return { ok: true, value: trimmed };
}

function checkEnvironment(value) {
    if (value === "development" || value === "production") return { ok: true, value };
    return fail("Environment must be development or production.");
}

function looksProduction(context, namespace) {
    return /(^|[-_./])prod(uction)?([-_./]|$)/i.test(String(context || "")) ||
        /(^|[-_./])prod(uction)?([-_./]|$)/i.test(String(namespace || ""));
}

/**
 * Finish a command plan. Read-only actions never need confirmation; every mutating or
 * destructive action does, and production-plausible targets require the typed
 * confirmation token so nothing modifies them silently.
 */
function makePlan(spec) {
    const environment = spec.environment === "production" ? "production" : "development";
    const mutating = spec.mutating === true;
    const destructive = spec.destructive === true;
    const requiresConfirmation = mutating || destructive;
    const productionHint = Boolean(spec.productionHint) || environment === "production";
    const productionSensitive = requiresConfirmation && (productionHint || looksProduction(spec.context, spec.namespace));
    const confirmation = !requiresConfirmation ? "none" : productionSensitive ? "production" : "confirm";
    const warning = !requiresConfirmation
        ? ""
        : productionSensitive
          ? 'Production target: confirm explicitly and type "production". Never run this unless you intend to change a live environment.'
          : destructive
            ? "Destructive: this removes or stops resources. The target will be changed only after you confirm."
            : "This changes local or development resources after you confirm.";
    return {
        ok: true,
        kind: spec.kind,
        action: spec.action,
        title: spec.title,
        argv: spec.argv.slice(),
        cwd: spec.cwd || "",
        timeout: spec.timeout || 60,
        explanation: spec.explanation,
        environment,
        mutating,
        destructive,
        requiresConfirmation,
        productionSensitive,
        confirmation,
        warning,
    };
}

function quoteArgument(argument) {
    const text = String(argument);
    if (text.length > 0 && /^[A-Za-z0-9_./:@=+-]+$/.test(text)) return text;
    return JSON.stringify(text);
}

/** Human-readable command shown before execution. It is for display only, never parsed. */
function commandLine(plan) {
    if (!plan || !plan.ok || !Array.isArray(plan.argv)) return "";
    return plan.argv.map(quoteArgument).join(" ");
}

function describePlan(plan) {
    if (!plan || !plan.ok) return "";
    const lines = [plan.explanation, `Command: ${commandLine(plan)}`];
    if (plan.warning) lines.push(plan.warning);
    return lines.join("\n");
}

/**
 * Gate executed before any process starts. Pure and deterministic so the caller cannot
 * bypass confirmation by passing inputs straight to the runner.
 */
function authorizePlan(plan, confirmation) {
    if (!plan || plan.ok !== true) return fail("No valid action plan was prepared.");
    const token = confirmation || {};
    if (plan.confirmation === "none") return { ok: true };
    if (token.confirmed !== true) {
        return fail("Confirmation is required before running this action.");
    }
    if (plan.confirmation === "production") {
        if (typeof token.confirmationToken !== "string" || token.confirmationToken.trim().toLowerCase() !== ENVIRONMENT_WORD) {
            return fail('This targets production. Type "production" to confirm.');
        }
    }
    return { ok: true };
}

const OUTPUT_LIMIT = 6000;

/** Normalize Process.RunAsync output for display without ever claiming unverified success. */
function summarizeResult(result, title) {
    const source = result && typeof result === "object" ? result : {};
    const stdout = typeof source.stdout === "string" ? source.stdout : "";
    const stderr = typeof source.stderr === "string" ? source.stderr : "";
    const timedOut = source.timedOut === true;
    const started = typeof source.error !== "string" || source.error === "";
    const code = Number.isInteger(source.code) ? source.code : source.ok === true ? 0 : undefined;
    const ok = source.ok === true && code === 0 && !timedOut;
    const joined = [stdout, stderr].filter((part) => part.trim() !== "").join("\n").trim();
    const truncated = joined.length > OUTPUT_LIMIT;
    const output = truncated ? `${joined.slice(0, OUTPUT_LIMIT)}\n… output truncated` : joined;
    return {
        title: typeof title === "string" ? title : "",
        ok,
        code: code == null ? null : code,
        timedOut,
        error: started ? "" : String(source.error).slice(0, 300),
        output,
        truncated,
    };
}

function required(result) {
    if (!result.ok) throw new Error(result.error);
    return result.value;
}

module.exports = {
    SAFE_NAME,
    IMAGE_REF,
    DNS_LABEL,
    DNS_SUBDOMAIN,
    KUBE_CONTEXT,
    HELM_RELEASE,
    ENVIRONMENT_WORD,
    fail,
    checkName,
    checkImage,
    checkRelativePath,
    checkProjectDir,
    checkNamespace,
    checkWorkloadName,
    checkContext,
    checkTail,
    checkReplicas,
    checkRevision,
    checkRelease,
    checkPorts,
    checkEnvironment,
    looksProduction,
    makePlan,
    commandLine,
    describePlan,
    authorizePlan,
    summarizeResult,
    required,
};
