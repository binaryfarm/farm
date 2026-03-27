import type { ActivityRecord, HostRecord, RunnerRecord, SecretRecord } from "@/lib/app-types"

export type { RunnerRecord }

export type HealthRecord = {
  ok: boolean
  hosts: number
  runnersOnline: number
  managedApps?: number
  managedStacks?: number
}

export type HostListResponse = {
  hosts: HostRecord[]
}

export type SecretListResponse = {
  secrets: SecretRecord[]
}

export type RunnerListResponse = {
  runners: RunnerRecord[]
}

export type ActivityListResponse = {
  activity: ActivityRecord[]
}

export type FarmDataset = {
  health: HealthRecord
  hosts: HostRecord[]
  secrets: SecretRecord[]
  runners: RunnerRecord[]
  activity: ActivityRecord[]
}

export type FarmSection =
  | "dashboard"
  | "hosts"
  | "agents"
  | "apps"
  | "stacks"
  | "images"
  | "secrets"
  | "network"
  | "volumes"
  | "settings"
