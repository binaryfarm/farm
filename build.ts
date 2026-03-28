import tailwind from "bun-plugin-tailwind"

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

console.log("Built: dist/farm (server + UI) + dist/runner (linux x64)")
