
export const BADREQUEST = (message: string = "Bad Request") => Response.json({ ok: false, error: message }, { status: 400 })
export const UNAUTHORIZED = (message: string = "Unauthorized") => Response.json({ ok: false, error: message }, { status: 401 })
export const FORBIDDEN = (message: string = "Forbidden") => Response.json({ ok: false, error: message }, { status: 403 })
