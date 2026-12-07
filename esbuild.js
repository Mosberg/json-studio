const esbuild = require("esbuild");
const fs = require("node:fs");
const path = require("node:path");
const { updateProgress } = require("./scripts/update-progress");

const watch = process.argv.includes("--watch");
const ignoredWatchPaths = new Set([
  ".git",
  "dist",
  "node_modules",
  ".vscode-test",
  "PLAN.md",
  "TODO.md",
  "MISSING.md"
]);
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
    }),
    esbuild.context({
      ...shared,
      entryPoints: ["src/jsonl.ts"],
      outfile: "dist/jsonl.js"
    }),
    esbuild.context({
      ...shared,
      entryPoints: ["src/jsonl-index.ts"],
      outfile: "dist/jsonl-index.js"
    }),
    esbuild.context({
      ...shared,
      entryPoints: ["src/size-limit.ts"],
      outfile: "dist/size-limit.js"
    })
  ]);

  if (watch) {
    updateProgress();
    await Promise.all(contexts.map((context) => context.watch()));
    let updateTimer;
    const watcher = fs.watch(process.cwd(), { recursive: true }, (_event, fileName) => {
      const changedPath = fileName ? fileName.toString() : "";
      if (changedPath.split(/[\\/]/).some((part) => ignoredWatchPaths.has(part))) {
        return;
      }

      clearTimeout(updateTimer);
      updateTimer = setTimeout(() => {
        try {
          updateProgress();
        } catch (error) {
          console.error("Failed to refresh project progress documents:", error);
          process.exitCode = 1;
        }
      }, 250);
    });
    watcher.on("error", (error) => {
      console.error("Project progress file watcher failed:", error);
      process.exitCode = 1;
    });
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
