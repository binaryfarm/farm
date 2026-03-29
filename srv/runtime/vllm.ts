import { docker, type ContainerRunSpec } from "../docker"

type DispatchContext = {
  dispatchCommand: (hostId: string, command: ReturnType<typeof docker.containers.deploy>) => Promise<unknown>
}

export type VllmDType = "auto" | "bfloat16" | "float" | "float16" | "float32" | "half"
export const VLLM_DEFAULT_HOST = "0.0.0.0"
export const VLLM_DEFAULT_PORT = 8000

export type VllmRuntimeOptions = {
  image?: string
  model: string
  name?: string
  host?: string | null
  port?: number | null
  uds?: string | null
  apiKey?: string | null
  dtype?: VllmDType | null
  revision?: string | null
  tokenizer?: string | null
  maxModelLen?: number | string | null
  gpuMemoryUtilization?: number | null
  tensorParallelSize?: number | null
  quantization?: string | null
  trustRemoteCode?: boolean
  servedModelName?: string | null
  hfTokenEnv?: string | null
  extraArgs?: string[]
  env?: Record<string, string>
  ports?: ContainerRunSpec["ports"]
  volumes?: ContainerRunSpec["volumes"]
  labels?: Record<string, string>
  restart?: string
  network?: string | null
}

function normalizeText(value?: string | null) {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

function normalizePositiveInt(value?: number | null) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : null
}

function normalizeGpuFraction(value?: number | null) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1
    ? value
    : null
}

function normalizePort(value?: number | null) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 65535
    ? Math.trunc(value)
    : null
}

// The official Docker image already starts the OpenAI-compatible server, so
// `docker run vllm/vllm-openai:latest ...` should receive serve arguments
// after the image tag instead of a full `vllm serve ...` shell command.
export class VllmServeArgsBuilder {
  private readonly args: string[] = []

  constructor(model: string) {
    const normalizedModel = normalizeText(model)
    if (!normalizedModel) {
      throw new Error("vLLM model is required")
    }

    this.args.push(normalizedModel)
  }

  withHost(host?: string | null) {
    const normalized = normalizeText(host)
    if (normalized) {
      this.args.push("--host", normalized)
    }
    return this
  }

  withPort(port?: number | null) {
    const normalized = normalizePort(port)
    if (normalized !== null) {
      this.args.push("--port", String(normalized))
    }
    return this
  }

  withUds(uds?: string | null) {
    const normalized = normalizeText(uds)
    if (normalized) {
      this.args.push("--uds", normalized)
    }
    return this
  }

  withApiKey(apiKey?: string | null) {
    const normalized = normalizeText(apiKey)
    if (normalized) {
      this.args.push("--api-key", normalized)
    }
    return this
  }

  withDType(dtype?: VllmDType | null) {
    const normalized = normalizeText(dtype)
    if (normalized) {
      this.args.push("--dtype", normalized)
    }
    return this
  }

  withRevision(revision?: string | null) {
    const normalized = normalizeText(revision)
    if (normalized) {
      this.args.push("--revision", normalized)
    }
    return this
  }

  withTokenizer(tokenizer?: string | null) {
    const normalized = normalizeText(tokenizer)
    if (normalized) {
      this.args.push("--tokenizer", normalized)
    }
    return this
  }

  withMaxModelLen(maxModelLen?: number | string | null) {
    if (typeof maxModelLen === "number" && Number.isFinite(maxModelLen) && maxModelLen > 0) {
      this.args.push("--max-model-len", String(Math.trunc(maxModelLen)))
      return this
    }

    const normalized = normalizeText(
      typeof maxModelLen === "string" ? maxModelLen : null
    )
    if (normalized) {
      this.args.push("--max-model-len", normalized)
    }
    return this
  }

  withGpuMemoryUtilization(value?: number | null) {
    const normalized = normalizeGpuFraction(value)
    if (normalized !== null) {
      this.args.push("--gpu-memory-utilization", String(normalized))
    }
    return this
  }

  withTensorParallelSize(size?: number | null) {
    const normalized = normalizePositiveInt(size)
    if (normalized !== null) {
      this.args.push("--tensor-parallel-size", String(normalized))
    }
    return this
  }

  withQuantization(quantization?: string | null) {
    const normalized = normalizeText(quantization)
    if (normalized) {
      this.args.push("--quantization", normalized)
    }
    return this
  }

  withTrustRemoteCode(enabled?: boolean) {
    if (enabled) {
      this.args.push("--trust-remote-code")
    }
    return this
  }

  withServedModelName(servedModelName?: string | null) {
    const normalized = normalizeText(servedModelName)
    if (normalized) {
      this.args.push("--served-model-name", normalized)
    }
    return this
  }

  withExtraArgs(extraArgs?: string[]) {
    for (const entry of extraArgs ?? []) {
      const normalized = normalizeText(entry)
      if (normalized) {
        this.args.push(normalized)
      }
    }
    return this
  }

  build() {
    return [...this.args]
  }
}

export function buildVllmServeArgs(options: VllmRuntimeOptions) {
  const model = normalizeText(options.model)
  if (!model) {
    throw new Error("vLLM model is required")
  }

  const uds = normalizeText(options.uds)
  const host = uds ? null : normalizeText(options.host) ?? VLLM_DEFAULT_HOST
  const port = uds ? null : normalizePort(options.port) ?? VLLM_DEFAULT_PORT

  return new VllmServeArgsBuilder(model)
    .withHost(host)
    .withPort(port)
    .withUds(uds)
    .withApiKey(options.apiKey)
    .withDType(options.dtype)
    .withRevision(options.revision)
    .withTokenizer(options.tokenizer)
    .withMaxModelLen(options.maxModelLen)
    .withGpuMemoryUtilization(options.gpuMemoryUtilization)
    .withTensorParallelSize(options.tensorParallelSize)
    .withQuantization(options.quantization)
    .withTrustRemoteCode(options.trustRemoteCode)
    .withServedModelName(options.servedModelName)
    .withExtraArgs(options.extraArgs)
    .build()
}

export function buildVllmContainerSpec(options: VllmRuntimeOptions): ContainerRunSpec {
  const model = normalizeText(options.model)
  if (!model) {
    throw new Error("vLLM model is required")
  }

  const args = buildVllmServeArgs(options)

  const env = {
    ...(options.env ?? {}),
    ...(normalizeText(options.hfTokenEnv)
      ? { HF_TOKEN: normalizeText(options.hfTokenEnv)! }
      : {}),
  }

  return {
    name: normalizeText(options.name) ?? undefined,
    image: normalizeText(options.image) ?? "vllm/vllm-openai:latest",
    command: args,
    gpus: "all",
    ipc: "host",
    env,
    ports: options.ports ?? [{ container: String(VLLM_DEFAULT_PORT) }],
    volumes: options.volumes ?? [],
    labels: options.labels ?? {},
    restart: normalizeText(options.restart) ?? "unless-stopped",
    network: normalizeText(options.network) ?? undefined,
    detach: true,
  }
}

export async function runModelOnRuntime(
  ctx: DispatchContext,
  hostId: string,
  options: VllmRuntimeOptions
) {
  return await ctx.dispatchCommand(
    hostId,
    docker.containers.deploy(buildVllmContainerSpec(options))
  )
}
