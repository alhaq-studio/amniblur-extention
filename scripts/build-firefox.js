#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "build", "firefox");

const includeDirs = [
  "assets",
  "css",
  "data",
  "dist",
  "images",
  "netRequestRules",
  "services",
  "src",
  "tfjs"
];

const includeFiles = [
  "background.html",
  "LICENSE"
];

function resetDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyIfExists(relativePath) {
  const source = path.join(rootDir, relativePath);
  if (!fs.existsSync(source)) return;
  const target = path.join(outDir, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, {
    recursive: true,
    force: true,
    filter: (src) => !src.endsWith('.zip') && !src.endsWith('.xpi') && !src.endsWith('.tar') && !src.endsWith('.tgz') && !src.includes('buymeacoffee.min.js')
  });
}

resetDir(outDir);
includeDirs.forEach(copyIfExists);
includeFiles.forEach(copyIfExists);

// Dynamically generate manifest.json for Firefox from standard manifest.json
const chromeManifestPath = path.join(rootDir, "manifest.json");
if (fs.existsSync(chromeManifestPath)) {
  const chromeManifest = JSON.parse(fs.readFileSync(chromeManifestPath, "utf8"));
  
  const firefoxManifest = { ...chromeManifest };
  
  // 1. Configure background.page for Firefox MV3
  // Using background.html with <script type="module"> isolates background.js and offscreen.js
  // scopes from each other, preventing variable collision while granting full DOM/canvas/WebGL access.
  if (firefoxManifest.background) {
    delete firefoxManifest.background.service_worker;
    delete firefoxManifest.background.scripts;
    delete firefoxManifest.background.type;
    firefoxManifest.background.page = "dist/background.html";
  }
  
  // 2. Add browser_specific_settings and data_collection_permissions for Firefox
  firefoxManifest.browser_specific_settings = {
    gecko: {
      id: "amngaze@alhaq.studio",
      strict_min_version: "140.0",
      data_collection_permissions: {
        required: ["none"]
      }
    },
    gecko_android: {
      strict_min_version: "142.0"
    }
  };
  
  // 3. Remove Chrome-specific properties and incompatible options
  delete firefoxManifest.update_url;
  delete firefoxManifest.minimum_chrome_version;
  delete firefoxManifest.incognito; // incognito: split is not supported in Firefox
  
  // 4. Remove offscreen permission since Firefox does not support/need it
  if (Array.isArray(firefoxManifest.permissions)) {
    firefoxManifest.permissions = firefoxManifest.permissions.filter(p => p !== "offscreen");
  }
  
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(firefoxManifest, null, 2), "utf8");
  console.log("Firefox manifest.json generated successfully.");
} else {
  console.error("Error: manifest.json not found in root.");
  process.exit(1);
}

// 5. Sanitize JavaScript for Firefox to satisfy Mozilla static linter
function walkAndSanitize(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkAndSanitize(fullPath);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      let code = fs.readFileSync(fullPath, 'utf8');
      let changed = false;

      // Stub Chrome offscreen API calls (Firefox uses background.html instead)
      if (code.includes('offscreen.createDocument') || code.includes('offscreen.hasDocument') || code.includes('offscreen.closeDocument') || code.includes('offscreen')) {
        code = code.replace(/chrome\.offscreen\.createDocument/g, '(async()=>({}))')
                   .replace(/chrome\.offscreen\.hasDocument/g, '(async()=>false)')
                   .replace(/chrome\.offscreen\.closeDocument/g, '(async()=>({}))')
                   .replace(/chrome\?\.offscreen/g, 'null');
        changed = true;
      }

      // Stub chrome.identity.getAuthToken
      if (code.includes('identity.getAuthToken')) {
        code = code.replace(/chrome\.identity\.getAuthToken/g, '(async()=>({}))')
                   .replace(/identity\.getAuthToken/g, '(()=>({}))');
        changed = true;
      }

      if (changed) {
        fs.writeFileSync(fullPath, code, 'utf8');
      }
    }
  }
}

walkAndSanitize(outDir);

console.log(`Firefox build created at ${outDir}`);
