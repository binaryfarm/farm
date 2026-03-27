import {
  canAttemptLogin,
  clearFailedLogins,
  loginThrottleKey,
  recordFailedLogin,
} from "../auth/login-throttle"
import { json, unauthorized } from "../http/response"
import {
  CSRF_COOKIE_NAME,
  generateToken,
  issueSessionToken,
  readBearerToken,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
  verifyOperatorCredentials,
  verifySessionToken,
} from "../security"
import type { AppContext, RouteMap } from "./types"

export function registerAuthRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/auth/login"] = {
    POST: async (request: Request) => {
      try {
        const body = (await request.json()) as {
          username?: string
          password?: string
        }
        const username = body.username?.trim() || ""
        const password = body.password ?? ""
        if (!username || !password) {
          return json(
            { ok: false, error: "Missing username or password" },
            { status: 400 }
          )
        }

        const throttleKey = loginThrottleKey(request, username)
        const gate = canAttemptLogin(throttleKey)
        if (!gate.allowed) {
          return json(
            {
              ok: false,
              error: "Too many failed sign-in attempts. Try again shortly.",
            },
            {
              status: 429,
              headers: {
                "retry-after": String(
                  Math.max(1, Math.ceil(gate.retryAfterMs / 1000))
                ),
              },
            }
          )
        }

        const operator = verifyOperatorCredentials(username, password)
        if (!operator) {
          recordFailedLogin(throttleKey)
          return unauthorized("Invalid username or password")
        }

        clearFailedLogins(throttleKey)
        const session = issueSessionToken(operator.id)
        const csrfToken = generateToken(24)
        const headers = new Headers()
        const secure = ctx.requestIsSecure(request)
        headers.append(
          "set-cookie",
          ctx.serializeCookie(SESSION_COOKIE_NAME, session.token, {
            httpOnly: true,
            secure,
            sameSite: "Strict",
            maxAge: 60 * 60 * 24 * 7,
          })
        )
        headers.append(
          "set-cookie",
          ctx.serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
            secure,
            sameSite: "Strict",
            maxAge: 60 * 60 * 24 * 7,
          })
        )
        return json(
          {
            ok: true,
            user: {
              username: operator.username,
            },
            csrfToken,
            session: {
              username: operator.username,
            },
          },
          { headers }
        )
      } catch (error) {
        return json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to sign in",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/auth/me"] = (request: Request) => {
    const token = readBearerToken(request)
    const auth = verifySessionToken(token)
    if (!auth) {
      return unauthorized()
    }

    return json({
      ok: true,
      user: {
        id: auth.user.id,
        username: auth.user.username,
      },
      session: {
        id: auth.session.id,
        expiresAt: auth.session.expiresAt,
      },
    })
  }

  app["/api/auth/logout"] = {
    POST: (request: Request) => {
      const token = readBearerToken(request)
      if (!token) {
        return unauthorized()
      }

      revokeSessionToken(token)

      const headers = new Headers()
      const secure = ctx.requestIsSecure(request)
      headers.append(
        "set-cookie",
        ctx.serializeCookie(SESSION_COOKIE_NAME, "", {
          httpOnly: true,
          secure,
          sameSite: "Strict",
          maxAge: 0,
        })
      )
      headers.append(
        "set-cookie",
        ctx.serializeCookie(CSRF_COOKIE_NAME, "", {
          secure,
          sameSite: "Strict",
          maxAge: 0,
        })
      )

      return json({ ok: true }, { headers })
    },
  }
}
