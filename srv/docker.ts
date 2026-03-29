export type RuntimeKind = "docker" | "containerd" | "unknown";

export type TelemetrySnapshot = {
  cpuUsage: number;
  memoryUsed: number;
  memoryTotal: number;
  diskUsed: number;
  diskTotal: number;
  loadAverage: number[];
  timestamp: number;
  runtime?: RuntimeKind;
};

export type ContainerSummary = Record<string, unknown>;
export type ImageSummary = Record<string, unknown>;
export type VolumeSummary = Record<string, unknown>;
export type NetworkSummary = Record<string, unknown>;
export type StackSummary = {
  name: string;
  services: string[];
};

export type RuntimeInventory = {
  runtime: RuntimeKind;
  containers: ContainerSummary[];
  images: ImageSummary[];
  volumes: VolumeSummary[];
  networks: NetworkSummary[];
  stacks: StackSummary[];
  timestamp: number;
};

export type SecretEnvBinding = {
  secretId: string;
  env: string;
};

export type ContainerRunPortBinding = {
  host?: string;
  container: string;
  protocol?: "tcp" | "udp";
};

export type ContainerRunVolumeBinding = {
  source: string;
  target: string;
  mode?: "ro" | "rw";
};

export type ContainerRunSpec = {
  name?: string;
  image: string;
  command?: string[];
  gpus?: string;
  ipc?: string;
  env?: Record<string, string>;
  secretEnv?: SecretEnvBinding[];
  resolvedEnv?: Record<string, string>;
  ports?: ContainerRunPortBinding[];
  volumes?: ContainerRunVolumeBinding[];
  labels?: Record<string, string>;
  restart?: string;
  network?: string;
  detach?: boolean;
};

export type ComposeDeploySpec = {
  stack: string;
  composeYaml: string;
  workdir?: string;
  env?: Record<string, string>;
  secretEnv?: SecretEnvBinding[];
  resolvedEnv?: Record<string, string>;
};

export type DockerCommand =
  | { kind: "runtime.detect" }
  | { kind: "runner.update"; url: string }
  | { kind: "inventory.snapshot" }
  | { kind: "containers.list"; all?: boolean }
  | { kind: "containers.inspect"; ids: string[] }
  | { kind: "containers.logs"; id: string; tail?: number; since?: string; timestamps?: boolean }
  | { kind: "containers.logs.follow"; id: string; sessionId: string; tail?: number; since?: string; timestamps?: boolean }
  | { kind: "containers.start"; id: string }
  | { kind: "containers.stop"; id: string; timeoutSeconds?: number }
  | { kind: "containers.kill"; id: string }
  | { kind: "containers.restart"; id: string; timeoutSeconds?: number }
  | { kind: "containers.remove"; id: string; force?: boolean; volumes?: boolean }
  | { kind: "containers.deploy"; spec: ContainerRunSpec }
  | { kind: "images.list" }
  | { kind: "images.inspect"; refs: string[] }
  | { kind: "images.pull"; image: string }
  | { kind: "images.remove"; ref: string; force?: boolean }
  | { kind: "volumes.list" }
  | { kind: "volumes.inspect"; names: string[] }
  | { kind: "volumes.remove"; name: string; force?: boolean }
  | { kind: "networks.list" }
  | { kind: "networks.inspect"; names: string[] }
  | { kind: "networks.remove"; name: string }
  | { kind: "swarm.join"; token: string; managerAddr: string }
  | { kind: "swarm.leave"; force?: boolean }
  | { kind: "swarm.status" }
  | { kind: "stacks.list" }
  | { kind: "stacks.ps"; stack: string }
  | { kind: "stacks.config"; composeYaml: string }
  | { kind: "stacks.deploy"; spec: ComposeDeploySpec }
  | { kind: "stacks.remove"; stack: string };

export type RunnerHelloPayload = {
  token: string;
  hostname: string;
  platform: string;
  version: string;
  swarmId?: string;
  swarmRole?: "manager" | "worker";
};

export type RunnerToHostMessage =
  | { type: "hello"; payload: RunnerHelloPayload }
  | { type: "heartbeat"; payload: { timestamp: number } }
  | { type: "telemetry"; payload: { telemetry: TelemetrySnapshot } }
  | { type: "inventory"; payload: { inventory: RuntimeInventory } }
  | { type: "command-result"; payload: { requestId: string; ok: boolean; output?: unknown; error?: string } }
  | { type: "log-chunk"; payload: { sessionId: string; chunk: string; stream: "stdout" | "stderr" } }
  | { type: "log-end"; payload: { sessionId: string; exitCode: number } };

export type HostToRunnerMessage = {
  type: "command";
  payload: {
    requestId: string;
    command: DockerCommand;
  };
};

export const docker = {
  runtime: {
    detect: (): DockerCommand => ({ kind: "runtime.detect" }),
  },
  runner: {
    update: (url: string): DockerCommand => ({ kind: "runner.update", url }),
  },
  inventory: {
    snapshot: (): DockerCommand => ({ kind: "inventory.snapshot" }),
  },
  containers: {
    list: (all = true): DockerCommand => ({ kind: "containers.list", all }),
    inspect: (...ids: string[]): DockerCommand => ({ kind: "containers.inspect", ids }),
    logs: (id: string, options: Omit<Extract<DockerCommand, { kind: "containers.logs" }>, "kind" | "id"> = {}): DockerCommand => ({
      kind: "containers.logs",
      id,
      ...options,
    }),
    followLogs: (
      id: string,
      sessionId: string,
      options: Omit<Extract<DockerCommand, { kind: "containers.logs.follow" }>, "kind" | "id" | "sessionId"> = {}
    ): DockerCommand => ({
      kind: "containers.logs.follow",
      id,
      sessionId,
      ...options,
    }),
    start: (id: string): DockerCommand => ({ kind: "containers.start", id }),
    stop: (id: string, timeoutSeconds?: number): DockerCommand => ({ kind: "containers.stop", id, timeoutSeconds }),
    kill: (id: string): DockerCommand => ({ kind: "containers.kill", id }),
    restart: (id: string, timeoutSeconds?: number): DockerCommand => ({
      kind: "containers.restart",
      id,
      timeoutSeconds,
    }),
    remove: (id: string, options: Omit<Extract<DockerCommand, { kind: "containers.remove" }>, "kind" | "id"> = {}): DockerCommand => ({
      kind: "containers.remove",
      id,
      ...options,
    }),
    deploy: (spec: ContainerRunSpec): DockerCommand => ({ kind: "containers.deploy", spec }),
  },
  images: {
    list: (): DockerCommand => ({ kind: "images.list" }),
    inspect: (...refs: string[]): DockerCommand => ({ kind: "images.inspect", refs }),
    pull: (image: string): DockerCommand => ({ kind: "images.pull", image }),
    remove: (ref: string, force = false): DockerCommand => ({ kind: "images.remove", ref, force }),
  },
  volumes: {
    list: (): DockerCommand => ({ kind: "volumes.list" }),
    inspect: (...names: string[]): DockerCommand => ({ kind: "volumes.inspect", names }),
    remove: (name: string, force = false): DockerCommand => ({ kind: "volumes.remove", name, force }),
  },
  networks: {
    list: (): DockerCommand => ({ kind: "networks.list" }),
    inspect: (...names: string[]): DockerCommand => ({ kind: "networks.inspect", names }),
    remove: (name: string): DockerCommand => ({ kind: "networks.remove", name }),
  },
  swarm: {
    join: (token: string, managerAddr: string): DockerCommand => ({
      kind: "swarm.join",
      token,
      managerAddr,
    }),
    leave: (force = false): DockerCommand => ({ kind: "swarm.leave", force }),
    status: (): DockerCommand => ({ kind: "swarm.status" }),
  },
  stacks: {
    list: (): DockerCommand => ({ kind: "stacks.list" }),
    ps: (stack: string): DockerCommand => ({ kind: "stacks.ps", stack }),
    config: (composeYaml: string): DockerCommand => ({ kind: "stacks.config", composeYaml }),
    deploy: (spec: ComposeDeploySpec): DockerCommand => ({ kind: "stacks.deploy", spec }),
    remove: (stack: string): DockerCommand => ({ kind: "stacks.remove", stack }),
  },
} as const;
