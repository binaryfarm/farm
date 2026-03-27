import { useEffect, useState } from "react"

import { loadFarmDataset, type FarmApiOptions } from "@/lib/farm-api"
import type { FarmDataset, FarmSection } from "@/lib/farm-types"
import {
  buildFarmViewModel,
  buildSectionViewModel,
  type FarmViewModel,
} from "@/lib/farm-models"

export type FarmDataState = {
  status: "idle" | "loading" | "ready" | "error"
  dataset: FarmDataset | null
  viewModel: FarmViewModel | null
  error: Error | null
  refresh: () => void
}

export function useFarmData(options: FarmApiOptions = {}): FarmDataState {
  const [status, setStatus] = useState<FarmDataState["status"]>("idle")
  const [dataset, setDataset] = useState<FarmDataset | null>(null)
  const [viewModel, setViewModel] = useState<FarmViewModel | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let active = true

    async function run() {
      setStatus("loading")
      setError(null)
      try {
        const loaded = await loadFarmDataset(options)
        if (!active) {
          return
        }
        setDataset(loaded)
        setViewModel(buildFarmViewModel(loaded))
        setStatus("ready")
      } catch (nextError) {
        if (!active) {
          return
        }
        setDataset(null)
        setViewModel(null)
        setError(
          nextError instanceof Error
            ? nextError
            : new Error("Unable to load farm data")
        )
        setStatus("error")
      }
    }

    void run()

    return () => {
      active = false
    }
  }, [options.baseUrl, options.fetchImpl, options.token, nonce])

  return {
    status,
    dataset,
    viewModel,
    error,
    refresh: () => setNonce((value) => value + 1),
  }
}

export function useFarmSectionData(
  section: FarmSection,
  options: FarmApiOptions = {}
) {
  const state = useFarmData(options)

  return {
    ...state,
    sectionData: state.dataset
      ? buildSectionViewModel(section, state.dataset)
      : null,
  }
}
