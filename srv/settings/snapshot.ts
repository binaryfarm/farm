import { getControlPlaneState } from "../db/db"
import { getOidcSettingsSnapshot, getOrgEmailDomain } from "../auth/config"

export function buildSettingsSnapshot(origin: string, localHostId: string) {
  return {
    environment: process.env.ENVIRONMENT || "local",
    managementPlaneUrl: getControlPlaneState("management_plane_url") || origin,
    runnerSecretKeyConfigured: Boolean(getControlPlaneState("control_plane_key")),
    clusterName: getControlPlaneState("cluster_name") || "Binary Farm",
    orgEmailDomain: getOrgEmailDomain(),
    oidc: getOidcSettingsSnapshot(),
    localHostId,
  }
}

export function summarizeBootstrapFailure(result: {
  verify?: { stderr: string; exitCode: number }
  prepare?: { stderr: string; exitCode: number } | null
  copy?: { stderr: string; exitCode: number } | null
  script?: { stderr: string; exitCode: number } | null
  launch?: { stderr: string; exitCode: number } | null
}) {
  return (
    result.launch?.stderr ||
    result.script?.stderr ||
    result.copy?.stderr ||
    result.prepare?.stderr ||
    result.verify?.stderr ||
    "Unable to bootstrap host over SSH"
  )
}
