import {
  canAttemptLogin,
  clearFailedLogins,
  loginThrottleKey,
  recordFailedLogin,
} from "../auth/login-throttle"
import { getOidcSettingsSnapshot, getOrgEmailDomain } from "../auth/config"
import { completeOidcAuthentication, OIDC_STATE_COOKIE_NAME, oidcConfigured, buildOidcAuthorizationRedirect, readOidcErrorMessage } from "../auth/oidc"
import { ensureOperator, operatorContext } from "../auth/session"
import {
  operatorRepository,
  sessionRepository,
} from "../db/users"

import {
  CSRF_COOKIE_NAME,
  generateToken,
  hashSecret,
  issueSessionToken,
  readBearerToken,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
  verifyOperatorCredentials,
  verifySessionToken,
  verifySecret,
} from "../security"
import type { AppContext, RouteMap } from "./types"
import { FORBIDDEN, UNAUTHORIZED } from "srv/auth/response"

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

function authSuccessResponse(
  request: Request,
  ctx: AppContext,
  sessionPayload: Awaited<ReturnType<typeof issueSessionToken>>,
  redirectTo?: string
) {
  const csrfToken = generateToken(24)
  const headers = new Headers()
  const secure = ctx.requestIsSecure(request)
  headers.append(
    "set-cookie",
    ctx.serializeCookie(SESSION_COOKIE_NAME, sessionPayload.token, {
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
  headers.append(
    "set-cookie",
    ctx.serializeCookie(OIDC_STATE_COOKIE_NAME, "", {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      maxAge: 0,
    })
  )

  if (redirectTo) {
    headers.set("location", redirectTo)
    return new Response(null, { status: 302, headers })
  }

  return Response.json(
    {
      ok: true,
      user: sessionPayload.user,
      csrfToken,
      session: {
        id: sessionPayload.session.id,
        expiresAt: sessionPayload.session.expiresAt,
        username: sessionPayload.user.username,
        email: sessionPayload.user.email,
        role: sessionPayload.user.role,
        mustChangePassword: sessionPayload.user.mustChangePassword,
      },
    },
    { headers }
  )
}

function validateNewPassword(password: string) {
  return password.trim().length >= 10
}

export function registerAuthRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/auth/options"] = {
    GET: async () =>
      Response.json({
        local: { enabled: true },
        oidc: await getOidcSettingsSnapshot(),
        orgEmailDomain: await getOrgEmailDomain(),
      }),
  }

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
          return Response.json(
            { ok: false, error: "Missing username or password" },
            { status: 400 }
          )
        }

        const throttleKey = loginThrottleKey(request, username)
        const gate = canAttemptLogin(throttleKey)
        if (!gate.allowed) {
          return Response.json(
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

        const operator = await verifyOperatorCredentials(username, password)
        if (!operator) {
          recordFailedLogin(throttleKey)
          return FORBIDDEN("Invalid username or password")
        }

        clearFailedLogins(throttleKey)
        return authSuccessResponse(
          request,
          ctx,
          await issueSessionToken(operator.id)
        )
      } catch (error) {
        return Response.json(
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

  app["/api/auth/me"] = async (request: Request) => {
    const auth = await operatorContext(request)
    if (!auth) {
      return UNAUTHORIZED()
    }

    return Response.json({
      ok: true,
      user: auth.user,
      session: {
        id: auth.session.id,
        expiresAt: auth.session.expiresAt,
        username: auth.user.username,
        email: auth.user.email,
        role: auth.user.role,
        mustChangePassword: auth.user.mustChangePassword,
      },
    })
  }

  app["/api/auth/password"] = {
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const auth = await verifySessionToken(readBearerToken(request))
      if (!auth) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as {
          currentPassword?: string
          newPassword?: string
        }
        const currentPassword = body.currentPassword ?? ""
        const newPassword = body.newPassword ?? ""

        if (!currentPassword || !newPassword) {
          return Response.json(
            { ok: false, error: "currentPassword and newPassword are required" },
            { status: 400 }
          )
        }

        if (!validateNewPassword(newPassword)) {
          return Response.json(
            {
              ok: false,
              error: "New password must be at least 10 characters long",
            },
            { status: 400 }
          )
        }

        const operator = await operatorRepository.getAuth(auth.user.id)
        if (!operator || !operator.localAuthEnabled) {
          return FORBIDDEN("Local login not enabled, please contact your administrator")
        }

        if (!verifySecret(currentPassword, operator.passwordHash)) {
          return FORBIDDEN("Incorrect password")
        }

        await operatorRepository.updatePassword(
          auth.user.id,
          hashSecret(newPassword),
          false,
          Date.now()
        )
        await sessionRepository.deleteByUser(auth.user.id)

        return authSuccessResponse(
          request,
          ctx,
          await issueSessionToken(auth.user.id)
        )
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to update password",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/auth/oidc/login"] = {
    GET: async (request: Request) => {
      try {
        const { redirect, cookieValue } = await buildOidcAuthorizationRedirect(request)
        const headers = new Headers({
          location: redirect,
        })
        headers.append(
          "set-cookie",
          ctx.serializeCookie(OIDC_STATE_COOKIE_NAME, cookieValue, {
            httpOnly: true,
            secure: ctx.requestIsSecure(request),
            sameSite: "Lax",
            maxAge: 60 * 10,
          })
        )
        return new Response(null, { status: 302, headers })
      } catch (error) {
        return Response.json(
          { ok: false, error: readOidcErrorMessage(error) },
          { status: 400 }
        )
      }
    },
  }

  app["/api/auth/oidc/callback"] = {
    GET: async (request: Request) => {
      try {
        if (!(await oidcConfigured())) {
          return Response.json({ ok: false, error: "OIDC is not configured" }, { status: 400 })
        }

        const result = await completeOidcAuthentication({
          request,
          cookieValue: readCookie(request, OIDC_STATE_COOKIE_NAME),
        })

        if (!result.email || !result.emailVerified) {
          return Response.json({ ok: false, error: "OIDC identity must include a verified email" }, { status: 403 })
        }

        const user = await operatorRepository.findByEmail(result.email)
        if (!user) {
          return Response.json({ ok: false, error: "Account not found" }, { status: 403 })
        }

        if (user.oidcSubject && user.oidcSubject !== result.sub) {
          return Response.json({ ok: false, error: "Invalid OIDC Subject" }, { status: 403 })
        }

        await operatorRepository.updateOidcSubject(user.id, result.sub, Date.now())
        return authSuccessResponse(
          request,
          ctx,
          await issueSessionToken(user.id),
          result.redirectTo
        )
      } catch (error) {
        const message = encodeURIComponent(readOidcErrorMessage(error))
        return Response.redirect(`/login?error=${message}`, 302)
      }
    },
  }

  app["/api/auth/logout"] = {
    POST: async (request: Request) => {
      const token = readBearerToken(request)
      if (!token) {
        return UNAUTHORIZED()
      }

      await revokeSessionToken(token)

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
      headers.append(
        "set-cookie",
        ctx.serializeCookie(OIDC_STATE_COOKIE_NAME, "", {
          httpOnly: true,
          secure,
          sameSite: "Lax",
          maxAge: 0,
        })
      )

      return Response.json({ ok: true }, { headers })
    },
  }

  async function logoutAndRedirect(request: Request) {
    const token = readBearerToken(request) || readCookie(request, SESSION_COOKIE_NAME)
    if (token) {
      await revokeSessionToken(token)
    }

    const secure = ctx.requestIsSecure(request)
    const headers = new Headers()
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
    headers.append(
      "set-cookie",
      ctx.serializeCookie(OIDC_STATE_COOKIE_NAME, "", {
        httpOnly: true,
        secure,
        sameSite: "Lax",
        maxAge: 0,
      })
    )
    headers.set("location", "/login")
    return new Response(null, { status: 302, headers })
  }

  app["/logout"] = {
    GET: logoutAndRedirect,
    POST: logoutAndRedirect,
    DELETE: logoutAndRedirect,
  }
}
