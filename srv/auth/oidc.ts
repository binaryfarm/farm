import { createPublicKey, randomUUID, verify as verifySignature } from "node:crypto"

import { decryptValue, encryptValue } from "../crypto"
import { getOidcSettings } from "./config"

export const OIDC_STATE_COOKIE_NAME = "bf_oidc_state"

type OidcDiscovery = {
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
  issuer: string
}

type OidcClaims = {
  iss?: string
  aud?: string | string[]
  exp?: number
  iat?: number
  nonce?: string
  sub?: string
  email?: string
  email_verified?: boolean
  preferred_username?: string
  name?: string
}

function base64UrlDecode(input: string) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/")
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4))
  return Buffer.from(`${normalized}${padding}`, "base64")
}

function readOidcCookiePayload(cookieValue: string | null | undefined) {
  if (!cookieValue) {
    return null
  }

  try {
    return JSON.parse(decryptValue(cookieValue)) as {
      state: string
      nonce: string
      createdAt: number
      redirectTo: string
    }
  } catch {
    return null
  }
}

async function fetchDiscovery(issuer: string): Promise<OidcDiscovery> {
  const normalizedIssuer = issuer.replace(/\/+$/u, "")
  const response = await fetch(
    `${normalizedIssuer}/.well-known/openid-configuration`
  )
  if (!response.ok) {
    throw new Error("Unable to load OIDC discovery document")
  }

  return (await response.json()) as OidcDiscovery
}

async function exchangeAuthorizationCode(input: {
  discovery: OidcDiscovery
  clientId: string
  clientSecret: string
  code: string
  redirectUri: string
}) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: input.clientId,
    client_secret: input.clientSecret,
  })
  const response = await fetch(input.discovery.token_endpoint, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  })

  const payload = (await response.json().catch(() => null)) as
    | {
      id_token?: string
      access_token?: string
      error?: string
      error_description?: string
    }
    | null

  if (!response.ok || !payload?.id_token) {
    throw new Error(
      payload?.error_description || payload?.error || "OIDC token exchange failed"
    )
  }

  return payload.id_token
}

async function fetchJwks(jwksUri: string) {
  const response = await fetch(jwksUri, {
    headers: { accept: "application/json" },
  })
  if (!response.ok) {
    throw new Error("Unable to load OIDC key set")
  }

  const payload = (await response.json()) as {
    keys?: Array<Record<string, string>>
  }
  return payload.keys ?? []
}

async function verifyIdToken(input: {
  idToken: string
  discovery: OidcDiscovery
  clientId: string
  expectedNonce: string
}) {
  const [encodedHeader, encodedPayload, encodedSignature] = input.idToken.split(".")
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    throw new Error("OIDC id_token was malformed")
  }

  const header = JSON.parse(base64UrlDecode(encodedHeader).toString("utf8")) as {
    alg?: string
    kid?: string
  }
  if (header.alg !== "RS256") {
    throw new Error("Only RS256 OIDC id_token signatures are supported right now")
  }

  const claims = JSON.parse(
    base64UrlDecode(encodedPayload).toString("utf8")
  ) as OidcClaims
  const jwks = await fetchJwks(input.discovery.jwks_uri)
  const jwk = jwks.find((candidate) => candidate.kid === header.kid)
  if (!jwk) {
    throw new Error("Unable to find matching OIDC signing key")
  }

  const verified = verifySignature(
    "RSA-SHA256",
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    createPublicKey({ key: jwk, format: "jwk" }),
    base64UrlDecode(encodedSignature)
  )
  if (!verified) {
    throw new Error("OIDC id_token signature verification failed")
  }

  const now = Math.floor(Date.now() / 1000)
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (claims.iss !== input.discovery.issuer) {
    throw new Error("OIDC issuer mismatch")
  }
  if (!audiences.includes(input.clientId)) {
    throw new Error("OIDC audience mismatch")
  }
  if (!claims.exp || claims.exp <= now) {
    throw new Error("OIDC id_token expired")
  }
  if (claims.nonce !== input.expectedNonce) {
    throw new Error("OIDC nonce mismatch")
  }

  return claims
}

export async function oidcConfigured() {
  const settings = await getOidcSettings()
  return Boolean(
    settings.enabled &&
    settings.issuer &&
    settings.clientId &&
    settings.clientSecret
  )
}

export async function buildOidcAuthorizationRedirect(request: Request) {
  const settings = await getOidcSettings()
  if (!settings.enabled || !settings.issuer || !settings.clientId || !settings.clientSecret) {
    throw new Error("OIDC is not fully configured")
  }

  const discovery = await fetchDiscovery(settings.issuer)
  const url = new URL(request.url)
  const state = randomUUID()
  const nonce = randomUUID()
  const redirectUri = `${url.origin}/api/auth/oidc/callback`
  const redirect = new URL(discovery.authorization_endpoint)
  redirect.searchParams.set("client_id", settings.clientId)
  redirect.searchParams.set("response_type", "code")
  redirect.searchParams.set("scope", settings.scopes)
  redirect.searchParams.set("redirect_uri", redirectUri)
  redirect.searchParams.set("state", state)
  redirect.searchParams.set("nonce", nonce)

  return {
    redirect: redirect.toString(),
    cookieValue: encryptValue(
      JSON.stringify({
        state,
        nonce,
        createdAt: Date.now(),
        redirectTo: "/",
      })
    ),
  }
}

export async function completeOidcAuthentication(input: {
  request: Request
  cookieValue: string | null | undefined
}) {
  const settings = await getOidcSettings()
  if (!settings.enabled || !settings.issuer || !settings.clientId || !settings.clientSecret) {
    throw new Error("OIDC is not fully configured")
  }

  const url = new URL(input.request.url)
  const code = url.searchParams.get("code")
  const state = url.searchParams.get("state")
  const saved = readOidcCookiePayload(input.cookieValue)

  if (!code || !state || !saved || saved.state !== state) {
    throw new Error("Invalid OIDC callback state")
  }

  const discovery = await fetchDiscovery(settings.issuer)
  const redirectUri = `${url.origin}/api/auth/oidc/callback`
  const idToken = await exchangeAuthorizationCode({
    discovery,
    clientId: settings.clientId,
    clientSecret: settings.clientSecret,
    code,
    redirectUri,
  })

  const claims = await verifyIdToken({
    idToken,
    discovery,
    clientId: settings.clientId,
    expectedNonce: saved.nonce,
  })

  return {
    sub: claims.sub?.trim() || "",
    email: claims.email?.trim().toLowerCase() || "",
    emailVerified: claims.email_verified !== false,
    preferredUsername: claims.preferred_username?.trim() || null,
    redirectTo: saved.redirectTo || "/",
  }
}

export function readOidcErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "OIDC sign-in failed"
}
