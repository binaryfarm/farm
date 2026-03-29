import tailwind from "bun-plugin-tailwind"

type VersionManifest = {
  farm: { semver: string }
  runner: { semver: string }
  installer: { semver: string }
}

function parseVersionsYaml(input: string): VersionManifest {
  const parsed: Record<string, { semver?: string }> = {}
  let section: string | null = null

  for (const rawLine of input.split(/\r?\n/u)) {
    const line = rawLine.replace(/#.*$/u, "").trimEnd()
    if (!line.trim()) {
      continue
    }

    const sectionMatch = line.match(/^([A-Za-z0-9_-]+):\s*$/u)
    if (sectionMatch) {
      section = sectionMatch[1]
      parsed[section] = parsed[section] ?? {}
      continue
    }

    const valueMatch = line.match(/^\s+semver:\s*([0-9A-Za-z.+-]+)\s*$/u)
    if (valueMatch && section) {
      parsed[section] = {
        ...(parsed[section] ?? {}),
        semver: valueMatch[1],
      }
    }
  }

  const farm = parsed.farm?.semver?.trim()
  const runner = parsed.runner?.semver?.trim()
  const installer = parsed.installer?.semver?.trim()
  if (!farm || !runner || !installer) {
    throw new Error("VERSIONS.yml must define farm.semver, runner.semver, and installer.semver")
  }

  return {
    farm: { semver: farm },
    runner: { semver: runner },
    installer: { semver: installer },
  }
}

async function readVersionsManifest() {
  const file = Bun.file("./VERSIONS.yml")
  return parseVersionsYaml(await file.text())
}

async function syncPackageVersion(version: string) {
  const packageFile = Bun.file("./package.json")
  const packageJson = await packageFile.json() as Record<string, unknown>
  if (packageJson.version === version) {
    return
  }

  packageJson.version = version
  await Bun.write(
    packageFile,
    `${JSON.stringify(packageJson, null, 2)}\n`
  )
}

async function readGitHash() {
  const result = await Bun.$`git rev-parse --short HEAD`.quiet()
  return result.exitCode === 0 ? result.text().trim() : "unknown"
}

async function writeGeneratedVersionModule(
  manifest: VersionManifest,
  gitHash: string
) {
  const source = `export const FARM_VERSION = ${JSON.stringify(manifest.farm.semver)}
export const RUNNER_VERSION = ${JSON.stringify(manifest.runner.semver)}
export const INSTALLER_VERSION = ${JSON.stringify(manifest.installer.semver)}
export const BUILD_GIT_HASH = ${JSON.stringify(gitHash)}
export const BUILD_VERSION = {
  farm: FARM_VERSION,
  runner: RUNNER_VERSION,
  installer: INSTALLER_VERSION,
  gitHash: BUILD_GIT_HASH,
} as const
`

  await Bun.write("./srv/generated-version.ts", source)
}

const manifest = await readVersionsManifest()
const gitHash = await readGitHash()

await syncPackageVersion(manifest.farm.semver)
await writeGeneratedVersionModule(manifest, gitHash)

await Bun.$`rm -rf dist`

const app = await Bun.build({
  entrypoints: ["./srv/app.ts"],
  compile: { outfile: "./dist/farm" },
  minify: true,
  plugins: [tailwind],
})

if (!app.success) {
  for (const log of app.logs) console.error(log)
  process.exit(1)
}

const runner = await Bun.$`bun build --compile --target=bun-linux-x64 --outfile=./dist/runner ./srv/runner.ts`
if (runner.exitCode !== 0) {
  process.exit(runner.exitCode)
}

console.log(
  `Built: dist/farm (${manifest.farm.semver}) + dist/runner (${manifest.runner.semver}, linux x64) @ ${gitHash}`
)
