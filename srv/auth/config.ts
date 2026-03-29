import { decryptValue, encryptValue } from "../crypto"
import { controlPlaneStateRepository } from "../db/system"

export type OidcSettings = {
  enabled: boolean
  issuer: string
  clientId: string
  clientSecret: string | null
  scopes: string
}

export function normalizeEmailDomain(domain: string | null | undefined) {
  const normalized = domain?.trim().toLowerCase().replace(/^@+/u, "") || ""
  return normalized || null
}

export function normalizeOperatorEmail(email: string | null | undefined) {
  const normalized = email?.trim().toLowerCase() || ""
  return normalized || null
}

export async function emailMatchesOrgDomain(email: string | null | undefined) {
  const normalizedEmail = normalizeOperatorEmail(email)
  const domain = await getOrgEmailDomain()
  if (!normalizedEmail || !domain) {
    return false
  }

  return normalizedEmail.endsWith(`@${domain}`)
}

export async function getOrgEmailDomain() {
  return normalizeEmailDomain(await controlPlaneStateRepository.get("org_email_domain"))
}

export async function getOidcSettings(): Promise<OidcSettings> {
  const encryptedSecret = await controlPlaneStateRepository.get("oidc_client_secret_encrypted")
  let clientSecret: string | null = null
  if (encryptedSecret) {
    try {
      clientSecret = decryptValue(encryptedSecret)
    } catch {
      clientSecret = null
    }
  }

  return {
    enabled: await controlPlaneStateRepository.get("oidc_enabled") === "true",
    issuer: await controlPlaneStateRepository.get("oidc_issuer") || "",
    clientId: await controlPlaneStateRepository.get("oidc_client_id") || "",
    clientSecret,
    scopes: await controlPlaneStateRepository.get("oidc_scopes") || "openid profile email",
  }
}

export async function getOidcSettingsSnapshot() {
  const settings = await getOidcSettings()
  return {
    enabled: settings.enabled,
    issuer: settings.issuer,
    clientId: settings.clientId,
    clientSecretConfigured: Boolean(settings.clientSecret),
    scopes: settings.scopes,
  }
}

export async function setOrgEmailDomain(domain: string | null) {
  const normalized = normalizeEmailDomain(domain)
  if (!normalized) {
    await controlPlaneStateRepository.remove("org_email_domain")
    return null
  }

  await controlPlaneStateRepository.set("org_email_domain", normalized)
  return normalized
}

export async function setOidcSettings(input: {
  enabled?: boolean
  issuer?: string
  clientId?: string
  clientSecret?: string | null
  scopes?: string
}) {
  if (input.enabled !== undefined) {
    await controlPlaneStateRepository.set("oidc_enabled", input.enabled ? "true" : "false")
  }

  if (input.issuer !== undefined) {
    const issuer = input.issuer.trim()
    if (issuer) {
      await controlPlaneStateRepository.set("oidc_issuer", issuer)
    } else {
      await controlPlaneStateRepository.remove("oidc_issuer")
    }
  }

  if (input.clientId !== undefined) {
    const clientId = input.clientId.trim()
    if (clientId) {
      await controlPlaneStateRepository.set("oidc_client_id", clientId)
    } else {
      await controlPlaneStateRepository.remove("oidc_client_id")
    }
  }

  if (input.scopes !== undefined) {
    const scopes = input.scopes.trim()
    if (scopes) {
      await controlPlaneStateRepository.set("oidc_scopes", scopes)
    } else {
      await controlPlaneStateRepository.remove("oidc_scopes")
    }
  }

  if (input.clientSecret !== undefined) {
    const secret = input.clientSecret?.trim() || ""
    if (secret) {
      await controlPlaneStateRepository.set("oidc_client_secret_encrypted", encryptValue(secret))
    } else {
      await controlPlaneStateRepository.remove("oidc_client_secret_encrypted")
    }
  }
}
