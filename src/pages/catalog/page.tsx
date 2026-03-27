import { useMemo, useState } from "react"
import { useLoaderData, useRevalidator } from "react-router-dom"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  createManagedStackRecord,
  deployManagedStackRecord,
  fetchCatalogEntryYaml,
  type CatalogPageData,
} from "@/lib/section-data"

type DeployState = {
  status: "idle" | "deploying" | "done" | "error"
  message: string | null
}

export function CatalogPage() {
  const data = useLoaderData<CatalogPageData>()
  const { revalidate } = useRevalidator()
  const [deployState, setDeployState] = useState<Record<string, DeployState>>({})

  const entries = useMemo(() => data.entries, [data.entries])

  async function handleDeploy(entryName: string, stackName: string) {
    setDeployState((state) => ({
      ...state,
      [entryName]: { status: "deploying", message: null },
    }))

    try {
      const composeYaml = await fetchCatalogEntryYaml(entryName)
      const created = await createManagedStackRecord({
        name: stackName,
        composeYaml,
        desiredStatus: "running",
      })

      const stackId =
        created.stack &&
          typeof created.stack === "object" &&
          "id" in created.stack &&
          typeof created.stack.id === "string"
          ? created.stack.id
          : null

      if (!stackId) {
        throw new Error("Catalog deploy did not return a stack id")
      }

      await deployManagedStackRecord(stackId)
      setDeployState((state) => ({
        ...state,
        [entryName]: {
          status: "done",
          message: `Deployed ${stackName} using best-fit placement.`,
        },
      }))
      revalidate()
    } catch (error) {
      setDeployState((state) => ({
        ...state,
        [entryName]: {
          status: "error",
          message:
            error instanceof Error ? error.message : "Unable to deploy catalog entry",
        },
      }))
    }
  }

  return (
    <PageShell eyebrow="Catalog" title="Catalog">
      {entries.length === 0 ? (
        <div className="rounded-none border border-dashed border-border p-6 text-sm text-muted-foreground">
          No catalog entries found.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {entries.map((entry) => {
            const entryName = entry.name ?? "unnamed"
            const entryFile = entry.file ?? ""
            const deployKey = entryName
            const deploy = deployState[deployKey] ?? {
              status: "idle",
              message: null,
            }
            const stackName =
              typeof entry.stack === "string" && entry.stack.trim()
                ? entry.stack.trim()
                : entryName.toLowerCase().replace(/\s+/g, "-")

            return (
              <Card
                key={deployKey}
                className="rounded-none border-border bg-card"
              >
                <CardHeader className="gap-3 border-b border-border">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <CardTitle>{entryName}</CardTitle>
                      <p className="text-sm text-muted-foreground">
                        {entry.description || "No description"}
                      </p>
                    </div>
                    <Badge variant="outline" className="rounded-none">
                      {[entry.image, entry.version].filter(Boolean).join(":")}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="flex flex-wrap gap-2">
                    {entry.tags.length > 0 ? (
                      entry.tags.map((tag) => (
                        <Badge
                          key={`${deployKey}-${tag}`}
                          variant="secondary"
                          className="rounded-none"
                        >
                          {tag}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        No tags
                      </span>
                    )}
                  </div>

                  {deploy.message ? (
                    <p
                      className={
                        deploy.status === "error"
                          ? "text-sm text-destructive"
                          : "text-sm text-muted-foreground"
                      }
                    >
                      {deploy.message}
                    </p>
                  ) : null}
                </CardContent>
                <CardFooter className="border-t border-border">
                  <Button
                    className="rounded-none"
                    onClick={() => void handleDeploy(entryFile, stackName)}
                    disabled={deploy.status === "deploying"}
                  >
                    {deploy.status === "deploying" ? "Deploying..." : "Deploy"}
                  </Button>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}
    </PageShell>
  )
}
