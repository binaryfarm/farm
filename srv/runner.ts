import os from "node:os";
import { dirname, join } from "node:path";
import { parseJson } from "./parse-json";
import type { RunnerToHostMessage, DockerCommand, HostToRunnerMessage, RuntimeInventory, RuntimeKind, TelemetrySnapshot } from "./docker";
import { RUNNER_VERSION } from "./generated-version";

const controlUrl = process.env.CONTROL_URL || "ws://localhost:3000/ws/runners";
const runnerToken = process.env.RUNNER_TOKEN || "";
const runnerVersion = RUNNER_VERSION;
const runnerServiceName = process.env.RUNNER_SERVICE_NAME || "binary-farm-runner";

type CommandResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
};

async function run(argv: string[], options: { stdin?: string; env?: Record<string, string> } = {}): Promise<CommandResult> {
  try {
    const proc = Bun.spawn(argv, {
      stdin: options.stdin ? "pipe" : "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: options.env ? { ...process.env, ...options.env } : process.env,
    });

    if (options.stdin && proc.stdin) {
      proc.stdin.write(options.stdin);
      proc.stdin.end();
    }

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    return {
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      exitCode,
    };
  } catch (error) {
    return {
      stdout: "",
      stderr: error instanceof Error ? error.message : "Command failed",
      exitCode: 1,
    };
  }
}

function shellEscape(value: string) {
  return `'${value.replace(/'/gu, `'\"'\"'`)}'`;
}

async function scheduleRunnerUpdate(command: Extract<DockerCommand, { kind: "runner.update" }>) {
  const downloadUrl = command.url.trim();
  if (!downloadUrl) {
    throw new Error("Runner update URL is required");
  }

  if (!runnerToken) {
    throw new Error("RUNNER_TOKEN is required for runner self-update");
  }

  const currentBinary = process.execPath;
  const currentPid = process.pid;
  const scriptPath = join(dirname(currentBinary), `.binary-farm-runner-update-${crypto.randomUUID()}.sh`);
  const tempBinaryPath = `${currentBinary}.next`;
  const logPath = join(dirname(currentBinary), "runner-update.log");
  const restartFallbackLogPath = join(dirname(currentBinary), "runner-restart.log");

  const script = `#!/bin/sh
set -eu
while kill -0 ${currentPid} 2>/dev/null; do
  sleep 1
done
curl -fsSL -H "x-binary-farm-runner-token: ${runnerToken}" ${shellEscape(downloadUrl)} -o ${shellEscape(tempBinaryPath)}
chmod +x ${shellEscape(tempBinaryPath)}
mv ${shellEscape(tempBinaryPath)} ${shellEscape(currentBinary)}
rm -f ${shellEscape(scriptPath)}
if command -v systemctl >/dev/null 2>&1; then
  systemctl restart ${shellEscape(runnerServiceName)}
else
  nohup ${shellEscape(currentBinary)} >> ${shellEscape(restartFallbackLogPath)} 2>&1 < /dev/null &
fi
`;

  const launcher = `cat <<'BF_RUNNER_UPDATE' > ${shellEscape(scriptPath)}
${script}BF_RUNNER_UPDATE
chmod +x ${shellEscape(scriptPath)}
nohup /bin/sh ${shellEscape(scriptPath)} >> ${shellEscape(logPath)} 2>&1 < /dev/null &
`;

  const result = await run(["/bin/sh", "-lc", launcher]);
  assertOk(result, "Failed to schedule runner update");

  return {
    scheduled: true,
    url: downloadUrl,
    scriptPath,
    currentBinary,
    service: runnerServiceName,
  };
}

function parseJsonLines(stdout: string) {
  return stdout
    ? stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>)
    : [];
}

async function detectRuntime(): Promise<RuntimeKind> {
  const docker = await run(["docker", "version", "--format", "{{json .Server}}"]);
  if (docker.exitCode === 0) {
    return "docker";
  }

  const nerdctl = await run(["nerdctl", "version", "--format", "{{json .Client}}"]);
  if (nerdctl.exitCode === 0) {
    return "containerd";
  }

  return "unknown";
}

function runtimeBinary(runtime: RuntimeKind) {
  if (runtime === "docker") {
    return "docker";
  }

  if (runtime === "containerd") {
    return "nerdctl";
  }

  throw new Error("No supported container runtime detected");
}

async function listStacks(runtime: RuntimeKind) {
  if (runtime !== "docker") {
    return [];
  }

  const result = await run(["docker", "compose", "ls", "--format", "json"]);
  if (result.exitCode !== 0) {
    return [];
  }

  const stacks = parseJson<Array<Record<string, unknown>>>(result.stdout, []);
  return stacks.map((stack) => ({
    name: String(stack.Name ?? stack.name ?? "unknown"),
    services: String(stack.Services ?? stack.services ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
  }));
}

async function collectTelemetry(runtime: RuntimeKind): Promise<TelemetrySnapshot> {
  return {
    cpuUsage: 0,
    memoryUsed: Math.max(os.totalmem() - os.freemem(), 0),
    memoryTotal: os.totalmem(),
    diskUsed: 0,
    diskTotal: 0,
    loadAverage: os.loadavg(),
    timestamp: Date.now(),
    runtime,
  };
}

async function collectInventory(runtime: RuntimeKind): Promise<RuntimeInventory> {
  if (runtime === "unknown") {
    return {
      runtime,
      containers: [],
      images: [],
      volumes: [],
      networks: [],
      stacks: [],
      timestamp: Date.now(),
    };
  }

  const bin = runtimeBinary(runtime);

  const [containers, images, volumes, networks, stacks] = await Promise.all([
    run([bin, "ps", "-a", "--format", "{{json .}}"]),
    run([bin, "images", "--format", "{{json .}}"]),
    run([bin, "volume", "ls", "--format", "{{json .}}"]),
    run([bin, "network", "ls", "--format", "{{json .}}"]),
    listStacks(runtime),
  ]);

  return {
    runtime,
    containers: parseJsonLines(containers.stdout),
    images: parseJsonLines(images.stdout),
    volumes: parseJsonLines(volumes.stdout),
    networks: parseJsonLines(networks.stdout),
    stacks,
    timestamp: Date.now(),
  };
}

function assertOk(result: CommandResult, fallbackMessage: string) {
  if (result.exitCode !== 0) {
    throw new Error(result.stderr || fallbackMessage);
  }
}

async function readLogStream(
  stream: ReadableStream<Uint8Array> | null | undefined,
  onChunk: (chunk: string) => void
) {
  if (!stream) {
    return;
  }

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      const text = decoder.decode(value, { stream: true });
      if (text) {
        onChunk(text);
      }
    }

    const trailing = decoder.decode();
    if (trailing) {
      onChunk(trailing);
    }
  } finally {
    reader.releaseLock();
  }
}

async function startContainerLogStream(
  command: Extract<DockerCommand, { kind: "containers.logs.follow" }>,
  socket: WebSocket
) {
  const runtime = await detectRuntime();
  if (runtime === "unknown") {
    throw new Error("No supported container runtime detected");
  }

  const bin = runtimeBinary(runtime);
  const argv = [bin, "logs", "-f"];
  if (command.timestamps) {
    argv.push("--timestamps");
  }
  if (typeof command.tail === "number") {
    argv.push("--tail", String(command.tail));
  }
  if (command.since) {
    argv.push("--since", command.since);
  }
  argv.push(command.id);

  const proc = Bun.spawn(argv, {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: process.env,
  });

  void readLogStream(proc.stdout, (chunk) => {
    send(socket, {
      type: "log-chunk",
      payload: {
        sessionId: command.sessionId,
        chunk,
        stream: "stdout",
      },
    });
  });

  void readLogStream(proc.stderr, (chunk) => {
    send(socket, {
      type: "log-chunk",
      payload: {
        sessionId: command.sessionId,
        chunk,
        stream: "stderr",
      },
    });
  });

  void proc.exited.then((exitCode) => {
    send(socket, {
      type: "log-end",
      payload: {
        sessionId: command.sessionId,
        exitCode,
      },
    });
  });

  return {
    sessionId: command.sessionId,
    started: true,
  };
}

async function executeDockerCommand(command: DockerCommand): Promise<unknown> {
  if (command.kind === "runtime.detect") {
    return { runtime: await detectRuntime() };
  }

  if (command.kind === "runner.update") {
    return await scheduleRunnerUpdate(command);
  }

  const runtime = await detectRuntime();

  if (command.kind === "inventory.snapshot") {
    return await collectInventory(runtime);
  }

  if (runtime === "unknown") {
    throw new Error("No supported container runtime detected");
  }

  const bin = runtimeBinary(runtime);

  switch (command.kind) {
    case "containers.list": {
      const result = await run([bin, "ps", ...(command.all === false ? [] : ["-a"]), "--format", "{{json .}}"]);
      assertOk(result, "Failed to list containers");
      return parseJsonLines(result.stdout);
    }
    case "containers.inspect": {
      const result = await run([bin, "inspect", ...command.ids]);
      assertOk(result, "Failed to inspect containers");
      return parseJson(result.stdout, []);
    }
    case "containers.logs": {
      const argv = [bin, "logs"];
      if (command.timestamps) {
        argv.push("--timestamps");
      }
      if (typeof command.tail === "number") {
        argv.push("--tail", String(command.tail));
      }
      if (command.since) {
        argv.push("--since", command.since);
      }
      argv.push(command.id);
      const result = await run(argv);
      assertOk(result, "Failed to fetch logs");
      return [result.stdout, result.stderr].filter(Boolean).join("\n");
    }
    case "containers.start": {
      const result = await run([bin, "start", command.id]);
      assertOk(result, "Failed to start container");
      return result.stdout || command.id;
    }
    case "containers.stop": {
      const argv = [bin, "stop"];
      if (typeof command.timeoutSeconds === "number") {
        argv.push("--time", String(command.timeoutSeconds));
      }
      argv.push(command.id);
      const result = await run(argv);
      assertOk(result, "Failed to stop container");
      return result.stdout || command.id;
    }
    case "containers.kill": {
      const result = await run([bin, "kill", command.id]);
      assertOk(result, "Failed to kill container");
      return result.stdout || command.id;
    }
    case "containers.restart": {
      const argv = [bin, "restart"];
      if (typeof command.timeoutSeconds === "number") {
        argv.push("--time", String(command.timeoutSeconds));
      }
      argv.push(command.id);
      const result = await run(argv);
      assertOk(result, "Failed to restart container");
      return result.stdout || command.id;
    }
    case "containers.remove": {
      const argv = [bin, "rm"];
      if (command.force) {
        argv.push("--force");
      }
      if (command.volumes) {
        argv.push("--volumes");
      }
      argv.push(command.id);
      const result = await run(argv);
      assertOk(result, "Failed to remove container");
      return result.stdout || command.id;
    }
    case "containers.deploy": {
      const argv = [bin, "run"];
      if (command.spec.detach !== false) {
        argv.push("-d");
      }
      if (command.spec.name) {
        argv.push("--name", command.spec.name);
      }
      if (command.spec.gpus) {
        argv.push("--gpus", command.spec.gpus);
      }
      if (command.spec.ipc) {
        argv.push("--ipc", command.spec.ipc);
      }
      if (command.spec.restart) {
        argv.push("--restart", command.spec.restart);
      }
      if (command.spec.network) {
        argv.push("--network", command.spec.network);
      }

      for (const [key, value] of Object.entries({
        ...(command.spec.env ?? {}),
        ...(command.spec.resolvedEnv ?? {}),
      })) {
        argv.push("-e", `${key}=${value}`);
      }

      for (const port of command.spec.ports ?? []) {
        const host = port.host ? `${port.host}:` : "";
        const protocol = port.protocol ? `/${port.protocol}` : "";
        argv.push("-p", `${host}${port.container}${protocol}`);
      }

      for (const volume of command.spec.volumes ?? []) {
        const mode = volume.mode ? `:${volume.mode}` : "";
        argv.push("-v", `${volume.source}:${volume.target}${mode}`);
      }

      for (const [key, value] of Object.entries(command.spec.labels ?? {})) {
        argv.push("--label", `${key}=${value}`);
      }

      argv.push(command.spec.image, ...(command.spec.command ?? []));
      const result = await run(argv);
      assertOk(result, "Failed to deploy container");
      return result.stdout;
    }
    case "images.list": {
      const result = await run([bin, "images", "--format", "{{json .}}"]);
      assertOk(result, "Failed to list images");
      return parseJsonLines(result.stdout);
    }
    case "images.inspect": {
      const result = await run([bin, "image", "inspect", ...command.refs]);
      assertOk(result, "Failed to inspect images");
      return parseJson(result.stdout, []);
    }
    case "images.pull": {
      const result = await run([bin, "pull", command.image]);
      assertOk(result, "Failed to pull image");
      return result.stdout;
    }
    case "images.remove": {
      const argv = [bin, "image", "rm"];
      if (command.force) {
        argv.push("--force");
      }
      argv.push(command.ref);
      const result = await run(argv);
      assertOk(result, "Failed to remove image");
      return result.stdout;
    }
    case "volumes.list": {
      const result = await run([bin, "volume", "ls", "--format", "{{json .}}"]);
      assertOk(result, "Failed to list volumes");
      return parseJsonLines(result.stdout);
    }
    case "volumes.inspect": {
      const result = await run([bin, "volume", "inspect", ...command.names]);
      assertOk(result, "Failed to inspect volumes");
      return parseJson(result.stdout, []);
    }
    case "volumes.remove": {
      const argv = [bin, "volume", "rm"];
      if (command.force) {
        argv.push("--force");
      }
      argv.push(command.name);
      const result = await run(argv);
      assertOk(result, "Failed to remove volume");
      return result.stdout;
    }
    case "networks.list": {
      const result = await run([bin, "network", "ls", "--format", "{{json .}}"]);
      assertOk(result, "Failed to list networks");
      return parseJsonLines(result.stdout);
    }
    case "networks.inspect": {
      const result = await run([bin, "network", "inspect", ...command.names]);
      assertOk(result, "Failed to inspect networks");
      return parseJson(result.stdout, []);
    }
    case "networks.remove": {
      const result = await run([bin, "network", "rm", command.name]);
      assertOk(result, "Failed to remove network");
      return result.stdout;
    }
    case "swarm.join": {
      if (runtime !== "docker") {
        throw new Error("Docker Swarm join is only supported on Docker");
      }
      const result = await run([
        "docker",
        "swarm",
        "join",
        "--token",
        command.token,
        command.managerAddr,
      ]);
      assertOk(result, "Failed to join swarm");
      return result.stdout || "joined";
    }
    case "swarm.leave": {
      if (runtime !== "docker") {
        throw new Error("Docker Swarm leave is only supported on Docker");
      }
      const argv = ["docker", "swarm", "leave"];
      if (command.force) {
        argv.push("--force");
      }
      const result = await run(argv);
      assertOk(result, "Failed to leave swarm");
      return result.stdout || "left";
    }
    case "swarm.status": {
      if (runtime !== "docker") {
        throw new Error("Docker Swarm status is only supported on Docker");
      }
      const result = await run(["docker", "info", "--format", "{{json .Swarm}}"]);
      assertOk(result, "Failed to inspect swarm status");
      return parseJson<Record<string, unknown> | null>(result.stdout, null);
    }
    case "stacks.list": {
      return await listStacks(runtime);
    }
    case "stacks.ps": {
      if (runtime !== "docker") {
        return [];
      }
      const result = await run(["docker", "compose", "-p", command.stack, "ps", "--format", "json"]);
      assertOk(result, "Failed to list stack instances");
      return parseJson(result.stdout, []);
    }
    case "stacks.config": {
      if (runtime !== "docker") {
        throw new Error("Compose stack config is only supported on Docker in this agent");
      }
      const result = await run(["docker", "compose", "-f", "-", "config"], { stdin: command.composeYaml });
      assertOk(result, "Compose config validation failed");
      return result.stdout;
    }
    case "stacks.deploy": {
      if (runtime !== "docker") {
        throw new Error("Compose stack deploy is only supported on Docker in this agent");
      }
      const result = await run(["docker", "compose", "-p", command.spec.stack, "-f", "-", "up", "-d"], {
        stdin: command.spec.composeYaml,
        env: {
          ...(command.spec.env ?? {}),
          ...(command.spec.resolvedEnv ?? {}),
        },
      });
      assertOk(result, "Failed to deploy compose stack");
      return result.stdout;
    }
    case "stacks.remove": {
      if (runtime !== "docker") {
        throw new Error("Compose stack removal is only supported on Docker in this agent");
      }
      const result = await run(["docker", "compose", "-p", command.stack, "down"]);
      assertOk(result, "Failed to remove compose stack");
      return result.stdout;
    }
  }
}

function send(socket: WebSocket, message: RunnerToHostMessage) {
  socket.send(JSON.stringify(message));
}

async function publishTelemetry(socket: WebSocket) {
  const runtime = await detectRuntime();
  send(socket, {
    type: "telemetry",
    payload: {
      telemetry: await collectTelemetry(runtime),
    },
  });
}

async function publishInventory(socket: WebSocket) {
  const runtime = await detectRuntime();
  send(socket, {
    type: "inventory",
    payload: {
      inventory: await collectInventory(runtime),
    },
  });
}

function connect() {
  if (!runnerToken) {
    throw new Error("Missing RUNNER_TOKEN environment variable");
  }

  const socket = new WebSocket(controlUrl);

  socket.addEventListener("open", async () => {
    send(socket, {
      type: "hello",
      payload: {
        token: runnerToken,
        hostname: os.hostname(),
        platform: `${os.platform()}-${os.arch()}`,
        version: runnerVersion,
      },
    });

    await publishTelemetry(socket);
    await publishInventory(socket);
  });

  socket.addEventListener("message", async (event) => {
    const message = JSON.parse(String(event.data)) as HostToRunnerMessage;
    if (message.type !== "command") {
      return;
    }

    try {
      const output =
        message.payload.command.kind === "containers.logs.follow"
          ? await startContainerLogStream(message.payload.command, socket)
          : await executeDockerCommand(message.payload.command);
      send(socket, {
        type: "command-result",
        payload: {
          requestId: message.payload.requestId,
          ok: true,
          output,
        },
      });
      if (message.payload.command.kind === "runner.update") {
        socket.close(1000, "runner updating");
        setTimeout(() => {
          process.exit(0);
        }, 100);
      }
    } catch (error) {
      send(socket, {
        type: "command-result",
        payload: {
          requestId: message.payload.requestId,
          ok: false,
          error: error instanceof Error ? error.message : "Unknown error",
        },
      });
    }
  });

  const heartbeat = setInterval(async () => {
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    send(socket, {
      type: "heartbeat",
      payload: {
        timestamp: Date.now(),
      },
    });

    await publishTelemetry(socket);
  }, 5000);

  const inventoryRefresh = setInterval(async () => {
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    await publishInventory(socket);
  }, 15000);

  socket.addEventListener("close", () => {
    clearInterval(heartbeat);
    clearInterval(inventoryRefresh);
    setTimeout(connect, 3000);
  });
}

connect();
