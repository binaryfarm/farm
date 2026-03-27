import { tmpdir } from "node:os"
import { join } from "node:path"
import { mkdtemp, rm, writeFile } from "node:fs/promises"

export type ProcessResult = {
  stdout: string
  stderr: string
  exitCode: number
}

export type BootstrapResult = {
  verify: ProcessResult
  prepare: ProcessResult | null
  copy: ProcessResult | null
  script: ProcessResult | null
  launch: ProcessResult | null
}

export type SshHost = {
  id: string
  name: string
  ip: string
  sshKey: string | null
}

export type SshBootstrapOptions = {
  host: SshHost
  user?: string
  controlUrl?: string
  runnerToken?: string
  installDir?: string
  timeoutMs?: number
}

export type DockerSwarmInitResult = {
  swarmId: string | null
  workerToken: string
  managerToken: string
}

function isPrivateKeyMaterial(value: string) {
  return /-----BEGIN [^-]+PRIVATE KEY-----/u.test(value)
}

async function run(argv: string[], options: { timeoutMs?: number } = {}) {
  const proc = Bun.spawn(argv, {
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
    env: process.env,
  })

  const timeoutMs = options.timeoutMs ?? 30_000
  const timer = timeoutMs
    ? setTimeout(() => {
        try {
          proc.kill()
        } catch {
          // Ignore kill failures during timeout cleanup.
        }
      }, timeoutMs)
    : null

  try {
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])

    return {
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      exitCode,
    } satisfies ProcessResult
  } catch (error) {
    return {
      stdout: "",
      stderr: error instanceof Error ? error.message : "Command failed",
      exitCode: 1,
    } satisfies ProcessResult
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

async function prepareIdentityFile(sshKey: string) {
  const directory = await mkdtemp(join(tmpdir(), "binary-farm-ssh-"))
  const identityPath = join(directory, "id")
  const normalized = sshKey.endsWith("\n") ? sshKey : `${sshKey}\n`
  await writeFile(identityPath, normalized, { mode: 0o600 })
  return { directory, identityPath }
}

async function cleanupDirectory(directory: string) {
  await rm(directory, { recursive: true, force: true })
}

function sshBaseArgs(identityPath: string, user: string, hostIp: string) {
  return [
    "ssh",
    "-i",
    identityPath,
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=10",
    "-o",
    "PasswordAuthentication=no",
    "-o",
    "PreferredAuthentications=publickey",
    "-o",
    "StrictHostKeyChecking=accept-new",
    `${user}@${hostIp}`,
  ]
}

async function runSshCommand(
  identityPath: string,
  options: SshBootstrapOptions,
  command: string[],
  timeoutMs?: number
) {
  return await run(
    [...sshBaseArgs(identityPath, options.user ?? "root", options.host.ip), ...command],
    { timeoutMs: timeoutMs ?? options.timeoutMs ?? 30_000 }
  )
}

function normalizeInstallDir(value: string) {
  const trimmed = value.trim()
  if (!trimmed.startsWith("/")) {
    throw new Error("installDir must be an absolute path")
  }

  if (!/^[A-Za-z0-9_./-]+$/u.test(trimmed) || trimmed.includes("..")) {
    throw new Error("installDir contains unsafe characters")
  }

  return trimmed.replace(/\/+$/u, "") || "/opt/binary-farm"
}

export function assertBootstrapKeyMaterial(sshKey: string | null) {
  if (!sshKey?.trim()) {
    throw new Error("Host SSH key material is required for bootstrap")
  }

  if (!isPrivateKeyMaterial(sshKey)) {
    throw new Error(
      "Stored SSH key must be a private key to run non-interactive bootstrap"
    )
  }
}

export async function verifySshConnectivity(options: SshBootstrapOptions) {
  if (!options.host.sshKey) {
    throw new Error("Host SSH key material is required for bootstrap")
  }

  assertBootstrapKeyMaterial(options.host.sshKey)
  const { directory, identityPath } = await prepareIdentityFile(options.host.sshKey)

  try {
    const verify = await run(
      [
        ...sshBaseArgs(identityPath, options.user ?? "root", options.host.ip),
        "echo",
        "binary-farm-ssh-ok",
      ],
      { timeoutMs: options.timeoutMs ?? 20_000 }
    )

    return { verify, prepare: null, copy: null, script: null, launch: null }
  } finally {
    await cleanupDirectory(directory)
  }
}

export async function bootstrapHostRunner(options: SshBootstrapOptions) {
  if (!options.host.sshKey) {
    throw new Error("Host SSH key material is required for bootstrap")
  }

  assertBootstrapKeyMaterial(options.host.sshKey)
  const { directory, identityPath } = await prepareIdentityFile(options.host.sshKey)
  const installDir = options.installDir ?? "/opt/binary-farm"
  const controlUrl = options.controlUrl?.trim()
  const runnerToken = options.runnerToken?.trim()

  if (!controlUrl || !runnerToken) {
    throw new Error("controlUrl and runnerToken are required to bootstrap the runner")
  }

  const safeInstallDir = normalizeInstallDir(installDir)
  const remoteScriptPath = "/tmp/binary-farm-bootstrap.sh"
  const localScriptPath = join(directory, "binary-farm-bootstrap.sh")
  const bootstrapScript = `#!/bin/sh
set -eu

INSTALL_DIR="${safeInstallDir}"

if [ ! -f "$INSTALL_DIR/runner" ]; then
  echo "Binary Farm runner was not found at $INSTALL_DIR/runner" >&2
  exit 1
fi

chmod +x "$INSTALL_DIR/runner"
mkdir -p "$INSTALL_DIR/logs"
cd "$INSTALL_DIR"
nohup env CONTROL_URL="$CONTROL_URL" RUNNER_TOKEN="$RUNNER_TOKEN" ./runner > "$INSTALL_DIR/logs/runner.log" 2>&1 < /dev/null &
echo $!
`

  await writeFile(localScriptPath, bootstrapScript, { mode: 0o755 })

  try {
    const verify = await run(
      [
        ...sshBaseArgs(identityPath, options.user ?? "root", options.host.ip),
        "echo",
        "binary-farm-ssh-ok",
      ],
      { timeoutMs: options.timeoutMs ?? 20_000 }
    )

    if (verify.exitCode !== 0) {
      return { verify, prepare: null, copy: null, script: null, launch: null }
    }

  const prepare = await run(
      [
        ...sshBaseArgs(identityPath, options.user ?? "root", options.host.ip),
        "mkdir",
        "-p",
        `${safeInstallDir}/logs`,
      ],
      { timeoutMs: options.timeoutMs ?? 20_000 }
    )

    if (prepare.exitCode !== 0) {
      return { verify, prepare, copy: null, script: null, launch: null }
    }

    const copy = await run(
      [
        "scp",
        "-i",
        identityPath,
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=10",
        "-o",
        "PasswordAuthentication=no",
        "-o",
        "PreferredAuthentications=publickey",
        "-o",
        "StrictHostKeyChecking=accept-new",
        join(process.cwd(), "dist", "runner"),
        `${options.user ?? "root"}@${options.host.ip}:${safeInstallDir}/`,
      ],
      { timeoutMs: options.timeoutMs ?? 45_000 }
    )

    if (copy.exitCode !== 0) {
      return { verify, prepare, copy, script: null, launch: null }
    }

    const uploadScript = await run(
      [
        "scp",
        "-i",
        identityPath,
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=10",
        "-o",
        "PasswordAuthentication=no",
        "-o",
        "PreferredAuthentications=publickey",
        "-o",
        "StrictHostKeyChecking=accept-new",
        localScriptPath,
        `${options.user ?? "root"}@${options.host.ip}:${remoteScriptPath}`,
      ],
      { timeoutMs: options.timeoutMs ?? 45_000 }
    )

    if (uploadScript.exitCode !== 0) {
      return { verify, prepare, copy, script: uploadScript, launch: null }
    }

    const launch = await run(
      [
        ...sshBaseArgs(identityPath, options.user ?? "root", options.host.ip),
        "env",
        `CONTROL_URL=${controlUrl}`,
        `RUNNER_TOKEN=${runnerToken}`,
        "sh",
        remoteScriptPath,
      ],
      { timeoutMs: options.timeoutMs ?? 45_000 }
    )

    return { verify, prepare, copy, script: uploadScript, launch }
  } finally {
    await cleanupDirectory(directory)
  }
}

export async function initDockerSwarm(
  options: SshBootstrapOptions,
  advertiseAddr: string
): Promise<DockerSwarmInitResult> {
  if (!options.host.sshKey) {
    throw new Error("Host SSH key material is required for bootstrap")
  }

  assertBootstrapKeyMaterial(options.host.sshKey)
  const safeAdvertiseAddr = advertiseAddr.trim()
  if (!safeAdvertiseAddr) {
    throw new Error("advertiseAddr is required")
  }

  const { directory, identityPath } = await prepareIdentityFile(options.host.sshKey)

  try {
    const init = await runSshCommand(
      identityPath,
      options,
      ["docker", "swarm", "init", "--advertise-addr", safeAdvertiseAddr],
      options.timeoutMs ?? 30_000
    )

    if (init.exitCode !== 0) {
      throw new Error(init.stderr || init.stdout || "docker swarm init failed")
    }

    const [swarmInfo, workerToken, managerToken] = await Promise.all([
      runSshCommand(
        identityPath,
        options,
        ["docker", "info", "--format", "{{.Swarm.Cluster.ID}}"],
        options.timeoutMs ?? 15_000
      ),
      runSshCommand(
        identityPath,
        options,
        ["docker", "swarm", "join-token", "worker", "-q"],
        options.timeoutMs ?? 15_000
      ),
      runSshCommand(
        identityPath,
        options,
        ["docker", "swarm", "join-token", "manager", "-q"],
        options.timeoutMs ?? 15_000
      ),
    ])

    if (swarmInfo.exitCode !== 0) {
      throw new Error(
        swarmInfo.stderr || swarmInfo.stdout || "Unable to read swarm id"
      )
    }
    if (workerToken.exitCode !== 0) {
      throw new Error(
        workerToken.stderr || workerToken.stdout || "Unable to read worker token"
      )
    }
    if (managerToken.exitCode !== 0) {
      throw new Error(
        managerToken.stderr ||
          managerToken.stdout ||
          "Unable to read manager token"
      )
    }

    return {
      swarmId: swarmInfo.stdout.trim() || null,
      workerToken: workerToken.stdout.trim(),
      managerToken: managerToken.stdout.trim(),
    }
  } finally {
    await cleanupDirectory(directory)
  }
}
