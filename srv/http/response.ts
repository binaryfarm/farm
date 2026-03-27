// GR - WTF is this?  Bun handles mime type conversion automatically....!!
export function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("cache-control", "no-store, private")
  headers.set("pragma", "no-cache")
  headers.set("x-content-type-options", "nosniff")
  headers.set("x-frame-options", "DENY")
  headers.set("referrer-policy", "same-origin")
  headers.set(
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  )
  headers.set("cross-origin-resource-policy", "same-origin")
  headers.set("vary", "authorization")
  return Response.json(data, {
    ...init,
    headers,
  })
}

// GR - WTF is this?  Bun handles mime type conversion automatically....!!
export function html(file: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("content-type", "text/html; charset=utf-8")
  headers.set("cache-control", "no-store")
  headers.set("x-content-type-options", "nosniff")
  headers.set("x-frame-options", "DENY")
  headers.set("referrer-policy", "same-origin")
  headers.set(
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  )
  headers.set("cross-origin-resource-policy", "same-origin")
  return new Response(file as BodyInit, {
    ...init,
    headers,
  })
}

// GR - Not in the right domain
export function unauthorized(message = "Unauthorized") {
  return json({ ok: false, error: message }, { status: 401 })
}
// GR - Not in the right domain
export function forbidden(message = "Forbidden") {
  return json({ ok: false, error: message }, { status: 403 })
}
