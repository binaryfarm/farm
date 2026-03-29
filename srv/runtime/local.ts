import os from "node:os"

import { parseJson } from "../parse-json"
import type { DockerCommand, RuntimeInventory, RuntimeKind, TelemetrySnapshot } from "../docker"

type CommandResult = {
  stdout: string
  stderr: string
  exitCode: number
}

async function run(
  argv: string[],
  options: { stdin?: string; env?: Record<string, string> } = {}
): Promise<CommandResult> {
  try {
    const proc = Bun.spawn(argv, {
      stdin: options.stdin ? "pipe" : "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: options.env ? { ...process.env, ...options.env } : process.env,
    })

    if (options.stdin && proc.stdin) {
      proc.stdin.write(options.stdin)
      proc.stdin.end()
    }

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])

    return {
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      exitCode,
    }
  } catch (error) {
    return {
      stdout: "",
      stderr: error instanceof Error ? error.message : "Command failed",
      exitCode: 1,
    }
  }
}
// GR - WTF is this?
function parseJsonLines(stdout: string) {
  return stdout
    ? stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>)
    : []
}
// GR - WTF is this?
function assertOk(result: CommandResult, fallbackMessage: string) {
  if (result.exitCode !== 0) {
    throw new Error(result.stderr || fallbackMessage)
  }
}
// GR - WTF is this?
export async function detectLocalRuntime(): Promise<RuntimeKind> {
  const docker = await run(["docker", "version", "--format", "{{json .Server}}"])
  if (docker.exitCode === 0) {
    return "docker"
  }

  const nerdctl = await run(["nerdctl", "version", "--format", "{{json .Client}}"])
  if (nerdctl.exitCode === 0) {
    return "containerd"
  }

  return "unknown"
}
// GR - WTF is this?
function runtimeBinary(runtime: RuntimeKind) {
  if (runtime === "docker") {
    return "docker"
  }

  if (runtime === "containerd") {
    return "nerdctl"
  }

  throw new Error("No supported container runtime detected")
}
// GR - WTF is this?
async function listStacks(runtime: RuntimeKind) {
  if (runtime !== "docker") {
    return []
  }

  const result = await run(["docker", "compose", "ls", "--format", "json"])
  if (result.exitCode !== 0) {
    return []
  }

  const stacks = parseJson<Array<Record<string, unknown>>>(result.stdout, [])
  return stacks.map((stack) => ({
    name: String(stack.Name ?? stack.name ?? "unknown"),
    services: String(stack.Services ?? stack.services ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
  }))
}
// GR - WTF is this?
export async function collectLocalTelemetry(
  runtime: RuntimeKind
): Promise<TelemetrySnapshot> {
  return {
    cpuUsage: 0,
    memoryUsed: Math.max(os.totalmem() - os.freemem(), 0),
    memoryTotal: os.totalmem(),
    diskUsed: 0,
    diskTotal: 0,
    loadAverage: os.loadavg(),
    timestamp: Date.now(),
    runtime,
  }
}
// GR - WTF is this?
export async function collectLocalInventory(
  runtime: RuntimeKind
): Promise<RuntimeInventory> {
  if (runtime === "unknown") {
    return {
      runtime,
      containers: [],
      images: [],
      volumes: [],
      networks: [],
      stacks: [],
      timestamp: Date.now(),
    }
  }

  const bin = runtimeBinary(runtime)

  const [containers, images, volumes, networks, stacks] = await Promise.all([
    run([bin, "ps", "-a", "--format", "{{json .}}"]),
    run([bin, "images", "--format", "{{json .}}"]),
    run([bin, "volume", "ls", "--format", "{{json .}}"]),
    run([bin, "network", "ls", "--format", "{{json .}}"]),
    listStacks(runtime),
  ])

  return {
    runtime,
    containers: parseJsonLines(containers.stdout),
    images: parseJsonLines(images.stdout),
    volumes: parseJsonLines(volumes.stdout),
    networks: parseJsonLines(networks.stdout),
    stacks,
    timestamp: Date.now(),
  }
}
// GR - WTF is this?
export async function readLocalRuntimeSnapshot() {
  const runtime = await detectLocalRuntime()
  const [telemetry, inventory] = await Promise.all([
    collectLocalTelemetry(runtime),
    collectLocalInventory(runtime),
  ])

  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()}`,
    version: `bun ${Bun.version}`,
    telemetry,
    inventory,
  }
}
// GR - WTF is this? THIS IS THE WORST FUNC I HAVE EVER SEEN!!!!
export async function executeLocalDockerCommand(command: DockerCommand) {
  if (command.kind === "runtime.detect") {
    return { runtime: await detectLocalRuntime() }
  }

  const runtime = await detectLocalRuntime()

  if (command.kind === "inventory.snapshot") {
    return await collectLocalInventory(runtime)
  }

  if (runtime === "unknown") {
    throw new Error("No supported container runtime detected")
  }

  const bin = runtimeBinary(runtime)

  switch (command.kind) {
    case "containers.list": {
      const result = await run([
        bin,
        "ps",
        ...(command.all === false ? [] : ["-a"]),
        "--format",
        "{{json .}}",
      ])
      assertOk(result, "Failed to list containers")
      return parseJsonLines(result.stdout)
    }
    case "containers.inspect": {
      const result = await run([bin, "inspect", ...command.ids])
      assertOk(result, "Failed to inspect containers")
      return parseJson(result.stdout, [])
    }
    case "containers.logs": {
      const argv = [bin, "logs"]
      if (command.timestamps) {
        argv.push("--timestamps")
      }
      if (typeof command.tail === "number") {
        argv.push("--tail", String(command.tail))
      }
      if (command.since) {
        argv.push("--since", command.since)
      }
      argv.push(command.id)
      const result = await run(argv)
      assertOk(result, "Failed to fetch logs")
      return [result.stdout, result.stderr].filter(Boolean).join("\n")
    }
    case "containers.start": {
      const result = await run([bin, "start", command.id])
      assertOk(result, "Failed to start container")
      return result.stdout || command.id
    }
    case "containers.stop": {
      const argv = [bin, "stop"]
      if (typeof command.timeoutSeconds === "number") {
        argv.push("--time", String(command.timeoutSeconds))
      }
      argv.push(command.id)
      const result = await run(argv)
      assertOk(result, "Failed to stop container")
      return result.stdout || command.id
    }
    case "containers.kill": {
      const result = await run([bin, "kill", command.id])
      assertOk(result, "Failed to kill container")
      return result.stdout || command.id
    }
    case "containers.restart": {
      const argv = [bin, "restart"]
      if (typeof command.timeoutSeconds === "number") {
        argv.push("--time", String(command.timeoutSeconds))
      }
      argv.push(command.id)
      const result = await run(argv)
      assertOk(result, "Failed to restart container")
      return result.stdout || command.id
    }
    case "containers.remove": {
      const argv = [bin, "rm"]
      if (command.force) {
        argv.push("--force")
      }
      if (command.volumes) {
        argv.push("--volumes")
      }
      argv.push(command.id)
      const result = await run(argv)
      assertOk(result, "Failed to remove container")
      return result.stdout || command.id
    }
    case "containers.deploy": {
      const argv = [bin, "run"]
      if (command.spec.detach !== false) {
        argv.push("-d")
      }
      if (command.spec.name) {
        argv.push("--name", command.spec.name)
      }
      if (command.spec.gpus) {
        argv.push("--gpus", command.spec.gpus)
      }
      if (command.spec.ipc) {
        argv.push("--ipc", command.spec.ipc)
      }
      for (const [key, value] of Object.entries(command.spec.resolvedEnv ?? command.spec.env ?? {})) {
        argv.push("--env", `${key}=${value}`)
      }
      for (const binding of command.spec.ports ?? []) {
        const host = binding.host ? `${binding.host}:` : ""
        const protocol = binding.protocol ? `/${binding.protocol}` : ""
        argv.push("--publish", `${host}${binding.container}${protocol}`)
      }
      for (const binding of command.spec.volumes ?? []) {
        argv.push(
          "--volume",
          `${binding.source}:${binding.target}${binding.mode ? `:${binding.mode}` : ""}`
        )
      }
      for (const [key, value] of Object.entries(command.spec.labels ?? {})) {
        argv.push("--label", `${key}=${value}`)
      }
      if (command.spec.restart) {
        argv.push("--restart", command.spec.restart)
      }
      if (command.spec.network) {
        argv.push("--network", command.spec.network)
      }
      argv.push(command.spec.image)
      if (command.spec.command?.length) {
        argv.push(...command.spec.command)
      }
      const result = await run(argv)
      assertOk(result, "Failed to deploy container")
      return result.stdout
    }
    case "images.list": {
      const result = await run([bin, "images", "--format", "{{json .}}"])
      assertOk(result, "Failed to list images")
      return parseJsonLines(result.stdout)
    }
    case "images.inspect": {
      const result = await run([bin, "image", "inspect", ...command.refs])
      assertOk(result, "Failed to inspect images")
      return parseJson(result.stdout, [])
    }
    case "images.pull": {
      const result = await run([bin, "pull", command.image])
      assertOk(result, "Failed to pull image")
      return result.stdout || command.image
    }
    case "images.remove": {
      const argv = [bin, "image", "rm"]
      if (command.force) {
        argv.push("--force")
      }
      argv.push(command.ref)
      const result = await run(argv)
      assertOk(result, "Failed to remove image")
      return result.stdout || command.ref
    }
    case "volumes.list": {
      const result = await run([bin, "volume", "ls", "--format", "{{json .}}"])
      assertOk(result, "Failed to list volumes")
      return parseJsonLines(result.stdout)
    }
    case "volumes.inspect": {
      const result = await run([bin, "volume", "inspect", ...command.names])
      assertOk(result, "Failed to inspect volumes")
      return parseJson(result.stdout, [])
    }
    case "volumes.remove": {
      const argv = [bin, "volume", "rm"]
      if (command.force) {
        argv.push("--force")
      }
      argv.push(command.name)
      const result = await run(argv)
      assertOk(result, "Failed to remove volume")
      return result.stdout || command.name
    }
    case "networks.list": {
      const result = await run([bin, "network", "ls", "--format", "{{json .}}"])
      assertOk(result, "Failed to list networks")
      return parseJsonLines(result.stdout)
    }
    case "networks.inspect": {
      const result = await run([bin, "network", "inspect", ...command.names])
      assertOk(result, "Failed to inspect networks")
      return parseJson(result.stdout, [])
    }
    case "networks.remove": {
      const result = await run([bin, "network", "rm", command.name])
      assertOk(result, "Failed to remove network")
      return result.stdout || command.name
    }
    case "swarm.join": {
      if (runtime !== "docker") {
        throw new Error("Docker Swarm join is only supported on Docker")
      }
      const result = await run([
        "docker",
        "swarm",
        "join",
        "--token",
        command.token,
        command.managerAddr,
      ])
      assertOk(result, "Failed to join swarm")
      return result.stdout || "joined"
    }
    case "swarm.leave": {
      if (runtime !== "docker") {
        throw new Error("Docker Swarm leave is only supported on Docker")
      }
      const argv = ["docker", "swarm", "leave"]
      if (command.force) {
        argv.push("--force")
      }
      const result = await run(argv)
      assertOk(result, "Failed to leave swarm")
      return result.stdout || "left"
    }
    case "swarm.status": {
      if (runtime !== "docker") {
        throw new Error("Docker Swarm status is only supported on Docker")
      }
      const result = await run(["docker", "info", "--format", "{{json .Swarm}}"])
      assertOk(result, "Failed to inspect swarm status")
      return parseJson<Record<string, unknown> | null>(result.stdout, null)
    }
    case "stacks.list": {
      return await listStacks(runtime)
    }
    case "stacks.ps": {
      if (runtime !== "docker") {
        throw new Error("Compose stack inspection is only supported on Docker")
      }
      const result = await run(["docker", "compose", "-p", command.stack, "ps", "--format", "json"])
      assertOk(result, "Failed to inspect stack")
      return parseJson(result.stdout, [])
    }
    case "stacks.config": {
      if (runtime !== "docker") {
        throw new Error("Compose stack config is only supported on Docker")
      }
      const result = await run(["docker", "compose", "-f", "-", "config"], {
        stdin: command.composeYaml,
      })
      assertOk(result, "Failed to render compose config")
      return result.stdout
    }
    case "stacks.deploy": {
      if (runtime !== "docker") {
        throw new Error("Compose stack deploy is only supported on Docker")
      }
      const result = await run(
        ["docker", "compose", "-p", command.spec.stack, "-f", "-", "up", "-d"],
        {
          stdin: command.spec.composeYaml,
          env: command.spec.resolvedEnv ?? command.spec.env,
        }
      )
      assertOk(result, "Failed to deploy stack")
      return result.stdout
    }
    case "stacks.remove": {
      if (runtime !== "docker") {
        throw new Error("Compose stack removal is only supported on Docker")
      }
      const result = await run(["docker", "compose", "-p", command.stack, "down"])
      assertOk(result, "Failed to remove stack")
      return result.stdout
    }
  }
}
