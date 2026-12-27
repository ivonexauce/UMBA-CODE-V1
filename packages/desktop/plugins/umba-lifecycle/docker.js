// Docker command planner for the UMBA CODE lifecycle plugin. It only builds allow-listed
// argv arrays for local docker/compose commands. It never requests or mounts the Docker
// socket, never adds --privileged, never uses a shell, and marks every mutating or
// destructive action for explicit confirmation.

const guard = require("./guard");

const ACTIONS = [
    "version",
    "compose-version",
    "info",
    "ps",
    "images",
    "volumes",
    "networks",
    "inspect",
    "container-logs",
    "compose-config",
    "compose-ps",
    "compose-logs",
    "build",
    "run",
    "compose-build",
    "compose-up",
    "stop",
    "compose-stop",
    "compose-down",
    "remove-container",
    "remove-volume",
    "remove-network",
];

const READ_ONLY = new Set([
    "version",
    "compose-version",
    "info",
    "ps",
    "images",
    "volumes",
    "networks",
    "inspect",
    "container-logs",
    "compose-config",
    "compose-ps",
    "compose-logs",
]);

function composePrefix(file) {
    return ["compose", "-f", file];
}

/**
 * Plan one Docker or Compose action. `input` fields are all optional strings; each action
 * validates only what it needs and rejects anything outside the allow-list.
 */
function planDocker(action, input) {
    if (typeof action !== "string" || !ACTIONS.includes(action)) {
        return guard.fail("Unknown Docker action.");
    }
    const options = input && typeof input === "object" ? input : {};
    const environment = guard.checkEnvironment(options.environment || "development");
    if (!environment.ok) return environment;
    const project = guard.checkProjectDir(options.projectDir);
    if (!project.ok) return project;
    const cwd = project.value;
    const base = {
        kind: "docker",
        action,
        environment: environment.value,
        cwd,
        timeout: 60,
    };
    const readOnly = READ_ONLY.has(action);
    const plan = (spec) =>
        guard.makePlan({
            ...base,
            ...spec,
            mutating: readOnly ? false : spec.mutating !== false,
            destructive: spec.destructive === true,
        });

    if (action === "version") {
        return plan({
            title: "Check Docker",
            argv: ["docker", "--version"],
            explanation: "Detects the installed Docker CLI version. Read-only; no containers are changed.",
        });
    }
    if (action === "compose-version") {
        return plan({
            title: "Check Docker Compose",
            argv: ["docker", "compose", "version"],
            explanation: "Detects the installed Docker Compose plugin version. Read-only.",
        });
    }
    if (action === "info") {
        return plan({
            title: "Docker server info",
            argv: ["docker", "info", "--format", "{{.ServerVersion}}"],
            explanation: "Reads the Docker Engine server version to confirm the daemon is reachable. Read-only.",
        });
    }
    if (action === "ps") {
        return plan({
            title: "List running containers",
            argv: ["docker", "ps", "--format", "{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"],
            explanation: "Lists running containers. Read-only.",
        });
    }
    if (action === "images") {
        return plan({
            title: "List local images",
            argv: ["docker", "images", "--format", "{{.Repository}}:{{.Tag}}\t{{.ID}}\t{{.Size}}"],
            explanation: "Lists local images for registry and build diagnostics. Read-only.",
        });
    }
    if (action === "volumes") {
        return plan({
            title: "List Docker volumes",
            argv: ["docker", "volume", "ls"],
            explanation: "Lists Docker volumes so persistent data can be inspected before cleanup. Read-only.",
        });
    }
    if (action === "networks") {
        return plan({
            title: "List Docker networks",
            argv: ["docker", "network", "ls"],
            explanation: "Lists Docker networks. Read-only.",
        });
    }
    if (action === "inspect") {
        const target = guard.checkName(options.target, "Container");
        if (!target.ok) return target;
        return plan({
            title: "Inspect container",
            argv: ["docker", "inspect", target.value],
            explanation: "Shows the container's configuration and state. Read-only; mounts and environment are visible in the output.",
        });
    }
    if (action === "container-logs") {
        const target = guard.checkName(options.target, "Container");
        if (!target.ok) return target;
        const tail = guard.checkTail(options.lines);
        if (!tail.ok) return tail;
        return plan({
            title: "Container logs",
            argv: ["docker", "logs", "--tail", tail.value, target.value],
            explanation: "Reads recent logs from the named container. Read-only.",
        });
    }
    if (action === "compose-config") {
        const file = guard.checkRelativePath(options.composeFile || "deploy/compose.yaml", "Compose file", false);
        if (!file.ok) return file;
        return plan({
            title: "Validate Compose file",
            argv: ["docker", ...composePrefix(file.value), "config", "--quiet"],
            explanation: "Validates the Compose file and interpolation without starting anything. Read-only.",
        });
    }
    if (action === "compose-ps") {
        const file = guard.checkRelativePath(options.composeFile || "deploy/compose.yaml", "Compose file", false);
        if (!file.ok) return file;
        return plan({
            title: "Compose services",
            argv: ["docker", ...composePrefix(file.value), "ps"],
            explanation: "Lists the containers of the Compose project. Read-only.",
        });
    }
    if (action === "compose-logs") {
        const file = guard.checkRelativePath(options.composeFile || "deploy/compose.yaml", "Compose file", false);
        if (!file.ok) return file;
        const tail = guard.checkTail(options.lines);
        if (!tail.ok) return tail;
        const args = ["docker", ...composePrefix(file.value), "logs", "--tail", tail.value];
        if (typeof options.service === "string" && options.service.trim() !== "") {
            const service = guard.checkName(options.service, "Service");
            if (!service.ok) return service;
            args.push(service.value);
        }
        return plan({
            title: "Compose logs",
            argv: args,
            explanation: "Reads recent logs from the Compose services. Read-only.",
        });
    }
    if (action === "build") {
        const dockerfile = guard.checkRelativePath(options.dockerfile || "Dockerfile", "Dockerfile", false);
        if (!dockerfile.ok) return dockerfile;
        const context = guard.checkRelativePath(options.context || ".", "Build context", true);
        if (!context.ok) return context;
        const tag = guard.checkImage(options.tag, "Image tag");
        if (!tag.ok) return tag;
        return plan({
            title: "Build image",
            argv: ["docker", "build", "-f", dockerfile.value, "-t", tag.value, context.value],
            explanation: "Builds a local image from the Dockerfile and build context. The image is only tagged locally; nothing is pushed.",
            timeout: 600,
        });
    }
    if (action === "run") {
        const image = guard.checkImage(options.image, "Image");
        if (!image.ok) return image;
        const name = guard.checkName(options.containerName, "Container name");
        if (!name.ok) return name;
        const ports = guard.checkPorts(options.ports);
        if (!ports.ok) return ports;
        const args = ["docker", "run", "--rm", "-d", "--name", name.value];
        if (ports.value) args.push("-p", ports.value);
        if (typeof options.envFile === "string" && options.envFile.trim() !== "") {
            const envFile = guard.checkRelativePath(options.envFile, "Env file", false);
            if (!envFile.ok) return envFile;
            args.push("--env-file", envFile.value);
        }
        args.push(image.value);
        return plan({
            title: "Run container",
            argv: args,
            explanation: "Runs the image as a detached container that is removed when it exits. No Docker socket mount, privileged mode or host network flag is added.",
            timeout: 120,
        });
    }
    if (action === "compose-build") {
        const file = guard.checkRelativePath(options.composeFile || "deploy/compose.yaml", "Compose file", false);
        if (!file.ok) return file;
        const args = ["docker", ...composePrefix(file.value), "build"];
        if (typeof options.service === "string" && options.service.trim() !== "") {
            const service = guard.checkName(options.service, "Service");
            if (!service.ok) return service;
            args.push(service.value);
        }
        return plan({
            title: "Build Compose services",
            argv: args,
            explanation: "Builds images for the selected Compose services. Mutating: local images and build cache are updated.",
            timeout: 900,
        });
    }
    if (action === "compose-up") {
        const file = guard.checkRelativePath(options.composeFile || "deploy/compose.yaml", "Compose file", false);
        if (!file.ok) return file;
        const args = ["docker", ...composePrefix(file.value), "up", "-d"];
        if (typeof options.service === "string" && options.service.trim() !== "") {
            const service = guard.checkName(options.service, "Service");
            if (!service.ok) return service;
            args.push(service.value);
        }
        return plan({
            title: "Start Compose services",
            argv: args,
            explanation: "Starts the Compose services in the background. Mutating: containers and networks are created or recreated.",
            timeout: 600,
        });
    }
    if (action === "stop") {
        const target = guard.checkName(options.target, "Container");
        if (!target.ok) return target;
        return plan({
            title: "Stop container",
            argv: ["docker", "stop", target.value],
            explanation: "Stops the named container. Mutating; running work in that container is interrupted.",
            timeout: 120,
        });
    }
    if (action === "compose-stop") {
        const file = guard.checkRelativePath(options.composeFile || "deploy/compose.yaml", "Compose file", false);
        if (!file.ok) return file;
        const args = ["docker", ...composePrefix(file.value), "stop"];
        if (typeof options.service === "string" && options.service.trim() !== "") {
            const service = guard.checkName(options.service, "Service");
            if (!service.ok) return service;
            args.push(service.value);
        }
        return plan({
            title: "Stop Compose services",
            argv: args,
            explanation: "Stops the Compose service containers without deleting them. Mutating.",
            timeout: 120,
        });
    }
    if (action === "compose-down") {
        const file = guard.checkRelativePath(options.composeFile || "deploy/compose.yaml", "Compose file", false);
        if (!file.ok) return file;
        return plan({
            title: "Remove Compose containers and networks",
            argv: ["docker", ...composePrefix(file.value), "down"],
            explanation: "Stops and removes the Compose containers and default network. Named volumes are kept so persistent data is not deleted.",
            destructive: true,
            timeout: 180,
        });
    }
    if (action === "remove-container") {
        const target = guard.checkName(options.target, "Container");
        if (!target.ok) return target;
        return plan({
            title: "Remove container",
            argv: ["docker", "rm", target.value],
            explanation: "Deletes the stopped container. Destructive; the container must already be stopped and its writable layer is lost.",
            destructive: true,
            timeout: 120,
        });
    }
    if (action === "remove-volume") {
        const target = guard.checkName(options.target, "Volume");
        if (!target.ok) return target;
        return plan({
            title: "Remove volume",
            argv: ["docker", "volume", "rm", target.value],
            explanation: "Deletes the named volume and the data it holds. Destructive and cannot be undone.",
            destructive: true,
            timeout: 120,
        });
    }
    if (action === "remove-network") {
        const target = guard.checkName(options.target, "Network");
        if (!target.ok) return target;
        return plan({
            title: "Remove network",
            argv: ["docker", "network", "rm", target.value],
            explanation: "Deletes the named Docker network when no containers are attached. Destructive.",
            destructive: true,
            timeout: 120,
        });
    }
    return guard.fail("Unknown Docker action.");
}

module.exports = { ACTIONS, READ_ONLY, planDocker };
