import {
  decryptValue,
  deleteState,
  encryptValue,
  getControlPlaneState,
  setControlPlaneState,
} from "../db/db"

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

export function emailMatchesOrgDomain(email: string | null | undefined) {
  const normalizedEmail = normalizeOperatorEmail(email)
  const domain = getOrgEmailDomain()
  if (!normalizedEmail || !domain) {
    return false
  }

  return normalizedEmail.endsWith(`@${domain}`)
}

export function getOrgEmailDomain() {
  return normalizeEmailDomain(getControlPlaneState("org_email_domain"))
}

export function getOidcSettings(): OidcSettings {
  const encryptedSecret = getControlPlaneState("oidc_client_secret_encrypted")
  let clientSecret: string | null = null
  if (encryptedSecret) {
    try {
      clientSecret = decryptValue(encryptedSecret)
    } catch {
      clientSecret = null
    }
  }

  return {
    enabled: getControlPlaneState("oidc_enabled") === "true",
    issuer: getControlPlaneState("oidc_issuer") || "",
    clientId: getControlPlaneState("oidc_client_id") || "",
    clientSecret,
    scopes: getControlPlaneState("oidc_scopes") || "openid profile email",
  }
}

export function getOidcSettingsSnapshot() {
  const settings = getOidcSettings()
  return {
    enabled: settings.enabled,
    issuer: settings.issuer,
    clientId: settings.clientId,
    clientSecretConfigured: Boolean(settings.clientSecret),
    scopes: settings.scopes,
  }
}

export function setOrgEmailDomain(domain: string | null) {
  const normalized = normalizeEmailDomain(domain)
  if (!normalized) {
    deleteState("org_email_domain")
    return null
  }

  setControlPlaneState("org_email_domain", normalized)
  return normalized
}

export function setOidcSettings(input: {
  enabled?: boolean
  issuer?: string
  clientId?: string
  clientSecret?: string | null
  scopes?: string
}) {
  if (input.enabled !== undefined) {
    setControlPlaneState("oidc_enabled", input.enabled ? "true" : "false")
  }

  if (input.issuer !== undefined) {
    const issuer = input.issuer.trim()
    if (issuer) {
      setControlPlaneState("oidc_issuer", issuer)
    } else {
      deleteState("oidc_issuer")
    }
  }

  if (input.clientId !== undefined) {
    const clientId = input.clientId.trim()
    if (clientId) {
      setControlPlaneState("oidc_client_id", clientId)
    } else {
      deleteState("oidc_client_id")
    }
  }

  if (input.scopes !== undefined) {
    const scopes = input.scopes.trim()
    if (scopes) {
      setControlPlaneState("oidc_scopes", scopes)
    } else {
      deleteState("oidc_scopes")
    }
  }

  if (input.clientSecret !== undefined) {
    const secret = input.clientSecret?.trim() || ""
    if (secret) {
      setControlPlaneState("oidc_client_secret_encrypted", encryptValue(secret))
    } else {
      deleteState("oidc_client_secret_encrypted")
    }
  }
}
