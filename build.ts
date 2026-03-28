export {};

await Bun.$`rm -rf dist`;

const result = await Bun.$`bun build --compile --outfile=./dist/runner ./srv/runner.ts`
if (result.exitCode !== 0) {
  process.exit(result.exitCode)
}

console.log(`Built runner binary into ./dist`);
