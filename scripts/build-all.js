#!/usr/bin/env node
"use strict";

const { spawnSync } = require("child_process");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");

function run(scriptName) {
  const scriptPath = path.join(__dirname, scriptName);
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: rootDir,
    stdio: "inherit"
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run("sanitize-innerhtml.js");
run("build-chrome.js");
run("build-firefox.js");
run("build-amni.js");

console.log("All browser builds completed.");
