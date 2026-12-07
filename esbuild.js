const esbuild = require("esbuild");

const watch = process.argv.includes("--watch");
const shared = {
  bundle: true,
  platform: "node",
  target: "node18",
  mainFields: ["module", "main"],
  sourcemap: true,
  external: ["vscode"]
};

async function build() {
  const contexts = await Promise.all([
    esbuild.context({
      ...shared,
      entryPoints: ["src/extension.ts"],
      outfile: "dist/extension.js"
    }),
    esbuild.context({
      ...shared,
      entryPoints: ["src/worker.ts"],
      outfile: "dist/worker.js"
    })
  ]);

  if (watch) {
    await Promise.all(contexts.map((context) => context.watch()));
    console.log("Watching extension and worker sources...");
    return;
  }

  await Promise.all(contexts.map((context) => context.rebuild()));
  await Promise.all(contexts.map((context) => context.dispose()));
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
