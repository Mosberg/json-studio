const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const statusPath = path.join(__dirname, "progress-status.json");
const markerStart = "<!-- AUTO-PROGRESS:START -->";
const markerEnd = "<!-- AUTO-PROGRESS:END -->";
const generatedDocuments = ["PLAN.md", "TODO.md", "MISSING.md"];
const excludedPaths = new Set([
  ...generatedDocuments,
  "scripts/progress-status.json",
  "scripts/update-progress.js"
]);

function getChangedPaths() {
  const output = execFileSync(
    "git",
    ["-c", "core.quotepath=false", "status", "--short", "--untracked-files=all"],
    { cwd: root, encoding: "utf8" }
  );
  return output
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/\\/g, "/"))
    .filter((filePath) => !excludedPaths.has(filePath))
    .sort();
}

function progressBlock(milestones, changedPaths) {
  const completed = milestones.filter((milestone) => milestone.status === "complete").length;
  const inProgress = milestones.filter((milestone) => milestone.status === "in-progress").length;
  const percent = Math.round((completed / milestones.length) * 100);
  const filled = Math.round(percent / 10);
  const changedList = changedPaths.length
    ? changedPaths.map((filePath) => `  - \`${filePath}\``).join("\n")
    : "  - No source changes detected since the latest commit.";

  return [
    markerStart,
    `**Roadmap progress:** [${"#".repeat(filled)}${"-".repeat(10 - filled)}] ${percent}% (${completed}/${milestones.length} complete${inProgress ? `; ${inProgress} in progress` : ""}).`,
    `**Updated:** ${new Date().toISOString().replace("T", " ").slice(0, 16)} UTC`,
    "**Workspace changes since the latest commit:**",
    changedList,
    "",
    "This section refreshes during `npm run watch` and before `npm run compile`.",
    markerEnd
  ].join("\n");
}

function updateProgress() {
  const { milestones } = JSON.parse(fs.readFileSync(statusPath, "utf8"));
  if (
    !Array.isArray(milestones) ||
    milestones.length === 0 ||
    milestones.some(
      (milestone) =>
        typeof milestone.title !== "string" ||
        !["complete", "in-progress", "planned"].includes(milestone.status)
    )
  ) {
    throw new Error("scripts/progress-status.json has an invalid milestone list.");
  }

  const block = progressBlock(milestones, getChangedPaths());
  for (const documentName of generatedDocuments) {
    const documentPath = path.join(root, documentName);
    const document = fs.readFileSync(documentPath, "utf8");
    const start = document.indexOf(markerStart);
    const end = document.indexOf(markerEnd);
    if (start < 0 || end < start) {
      throw new Error(`${documentName} is missing the generated progress markers.`);
    }

    const updated =
      document.slice(0, start) + block + document.slice(end + markerEnd.length);
    if (updated !== document) {
      fs.writeFileSync(documentPath, updated);
    }
  }
}

if (require.main === module) {
  try {
    updateProgress();
  } catch (error) {
    console.error("Unable to update project progress documents:", error);
    process.exitCode = 1;
  }
}

module.exports = { updateProgress };
