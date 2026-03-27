import {
  CSRF_COOKIE_NAME,
  readBearerToken,
  verifySessionToken,
} from "../security"

function readCookie(request: Request, name: string) {
  const cookieHeader = request.headers.get("cookie") || ""
  const cookies = cookieHeader.split(/;\s*/u)
  for (const entry of cookies) {
    const [cookieName, ...rest] = entry.split("=")
    if (cookieName?.trim() !== name) {
      continue
    }

    const value = rest.join("=").trim()
    return value ? decodeURIComponent(value) : null
  }

  return null
}

function isSafeMethod(method: string) {
  return method === "GET" || method === "HEAD" || method === "OPTIONS"
}

function hasValidCsrf(request: Request) {
  const cookieToken = readCookie(request, CSRF_COOKIE_NAME)
  const headerToken =
    request.headers.get("x-binary-farm-csrf") ||
    request.headers.get("x-csrf-token")

  return Boolean(cookieToken && headerToken && cookieToken === headerToken)
}

export function ensureOperator(request: Request) {
  const token = readBearerToken(request)
  const auth = verifySessionToken(token)
  if (!auth) {
    return false
  }

  if (isSafeMethod(request.method)) {
    return true
  }

  return hasValidCsrf(request)
}

export function operatorContext(request: Request) {
  const token = readBearerToken(request)
  return verifySessionToken(token)
}

export function operatorUsername(request: Request) {
  return operatorContext(request)?.user.username ?? null
}

export function operatorRole(request: Request) {
  return operatorContext(request)?.user.role ?? null
}
