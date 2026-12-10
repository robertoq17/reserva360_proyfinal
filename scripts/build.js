"use strict";

const { readdirSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const sourceDirectories = [
  "scripts",
  "src",
  "qa-deliverables/02-integration",
  "qa-deliverables/03-contract",
  "qa-deliverables/04-ui-e2e"
];
const sourceFiles = sourceDirectories.flatMap(collectJavaScriptFiles);
sourceFiles.push("playwright.config.js");

let hasErrors = false;
for (const file of sourceFiles) {
  const result = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (result.error) {
    console.error(`Unable to validate ${file}: ${result.error.message}`);
    hasErrors = true;
  } else if (result.status !== 0) {
    hasErrors = true;
  }
}

if (hasErrors) {
  process.exitCode = 1;
} else {
  console.log(`JavaScript syntax validation passed for ${sourceFiles.length} files.`);
}

function collectJavaScriptFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectJavaScriptFiles(file);
    return entry.isFile() && path.extname(entry.name) === ".js" ? [file] : [];
  });
}
