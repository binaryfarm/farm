const LOGIN_WINDOW_MS = 1000 * 60 * 10
const LOGIN_MAX_ATTEMPTS = 8

const loginAttempts = new Map<
  string,
  { count: number; firstAttemptAt: number; blockedUntil: number }
>()

function requestClientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  const realIp = request.headers.get("x-real-ip")?.trim()
  const origin = request.headers.get("origin")?.trim()
  return forwarded || realIp || origin || "unknown"
}

export function loginThrottleKey(request: Request, username: string) {
  return `${requestClientKey(request)}:${username.toLowerCase()}`
}

export function canAttemptLogin(key: string) {
  const now = Date.now()
  const entry = loginAttempts.get(key)

  if (!entry) {
    return { allowed: true, retryAfterMs: 0 }
  }

  if (entry.blockedUntil > now) {
    return { allowed: false, retryAfterMs: entry.blockedUntil - now }
  }

  if (now - entry.firstAttemptAt > LOGIN_WINDOW_MS) {
    loginAttempts.delete(key)
  }

  return { allowed: true, retryAfterMs: 0 }
}

export function recordFailedLogin(key: string) {
  const now = Date.now()
  const current = loginAttempts.get(key)

  if (!current || now - current.firstAttemptAt > LOGIN_WINDOW_MS) {
    loginAttempts.set(key, {
      count: 1,
      firstAttemptAt: now,
      blockedUntil: 0,
    })
    return
  }

  const count = current.count + 1
  loginAttempts.set(key, {
    count,
    firstAttemptAt: current.firstAttemptAt,
    blockedUntil: count >= LOGIN_MAX_ATTEMPTS ? now + LOGIN_WINDOW_MS : 0,
  })
}

export function clearFailedLogins(key: string) {
  loginAttempts.delete(key)
}
