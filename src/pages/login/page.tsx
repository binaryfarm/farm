import type { FormEvent } from "react"
import { useState } from "react"
import { useNavigate } from "react-router-dom"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { loginOperator } from "@/lib/farm-api"

type FormSubmitEvent = FormEvent<HTMLFormElement>

export function LoginPage() {
  const navigate = useNavigate()
  const [username, setUsername] = useState("admin")
  const [password, setPassword] = useState("")
  const [loginError, setLoginError] = useState<string | null>(null)
  const [loginLoading, setLoginLoading] = useState(false)

  async function handleLogin(event: FormSubmitEvent) {
    event.preventDefault()
    setLoginLoading(true)
    setLoginError(null)

    try {
      await loginOperator(username.trim(), password)
      navigate("/", { replace: true })
    } catch (error) {
      setLoginError(
        error instanceof Error ? error.message : "Unable to sign in"
      )
    } finally {
      setLoginLoading(false)
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="relative grid min-h-screen lg:grid-cols-[1.15fr_0.85fr]">
        <section className="flex items-center justify-center p-6 lg:p-10">
          <Card className="w-full max-w-lg border-border">
            <CardHeader className="space-y-3 border-b border-border">
              <CardTitle className="text-xl tracking-tight">
                Binary Farm
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Sign in with your operator credentials.
              </p>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <form className="space-y-4" onSubmit={(e) => void handleLogin(e)}>
                <div className="space-y-2">
                  <Label htmlFor="username">Username</Label>
                  <Input
                    id="username"
                    autoComplete="username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="admin"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                  />
                </div>

                {loginError ? (
                  <p className="text-sm text-destructive">{loginError}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    The first operator account is bootstrapped by the backend
                    on first run.
                  </p>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={loginLoading}
                >
                  {loginLoading ? "Signing in..." : "Sign in"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  )
}
