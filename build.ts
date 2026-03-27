import tailwind from "bun-plugin-tailwind";
await Bun.$`rm -rf dist`;

const result = await Bun.build({
  entrypoints: ["./index.html"],
  outdir: "./dist",
  target: "bun",
  minify: true,
  publicPath: "/",
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

const indexPath = "./dist/index.html"
let html = await Bun.file(indexPath).text()

if (!html.includes('<base href="/"')) {
  html = html.replace(
    '<meta charset="UTF-8" />',
    '<meta charset="UTF-8" />\n  <base href="/" />'
  )
}

html = html.replace(/(href|src)="\.\/([^"]+)"/g, '$1="/$2"')
await Bun.write(indexPath, html)

const result2 = await Bun.$`bun build --compile --outfile=./dist/runner ./srv/runner.ts`
if (result2.exitCode !== 0) {
  process.exit(result2.exitCode)
}

console.log(`Built ${result.outputs.length} frontend files + runner binary into ./dist`);
