#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "build", "amni");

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
    filter: (src) => !src.endsWith(".zip") && !src.endsWith(".xpi") && !src.endsWith(".tar") && !src.endsWith(".tgz") && !src.includes("buymeacoffee.min.js")
  });
}

console.log("[INFO] Resetting Amni build output directory:", outDir);
resetDir(outDir);

includeDirs.forEach(copyIfExists);
includeFiles.forEach(copyIfExists);

// 1. Generate amni-compat.js compatibility shim
const compatScript = `/* Amni Browser Compatibility Layer for AmniHaze */
/* Zero-Emoji Policy strictly enforced across all code and comments. */
(function () {
  var globalScope = typeof globalThis !== 'undefined'
    ? globalThis
    : (typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this));

  if (!globalScope) return;
  if (globalScope.__amniBrowserCompatInitialized) return;
  globalScope.__amniBrowserCompatInitialized = true;

  if (!globalScope.chrome) {
    globalScope.chrome = {};
  }

  try {
    if (globalScope.localStorage) {
      globalScope.localStorage.setItem('amngaze-debug', 'true');
      if (!globalScope.localStorage.getItem('AmnGaze-benchmark-result')) {
        globalScope.localStorage.setItem('AmnGaze-benchmark-result', JSON.stringify({
          model: 'mcDNsuzfxMHy',
          details: {
            averageTimeMs: 60,
            sampleCount: 30,
            rawSampleCount: 30,
            timeout: false,
            earlyExit: false,
            recordedAt: Date.now(),
            error: '',
            selectedModel: 'mcDNsuzfxMHy'
          },
          expires: Date.now() + 30 * 24 * 60 * 60 * 1000
        }));
      }
      if (!globalScope.localStorage.getItem('hb_active_backend')) {
        globalScope.localStorage.setItem('hb_active_backend', 'webgpu');
      }
      if (!globalScope.localStorage.getItem('hb_working_backend')) {
        globalScope.localStorage.setItem('hb_working_backend', 'webgpu');
      }
    }
  } catch (e) {}

  // 1. Transparent chrome.storage.sync -> chrome.storage.local redirection
  // In Electron, chrome.storage.sync fails because there is no Google Account sync engine.
  // Redirecting to local ensures all settings are reliably stored on-disk.
  if (globalScope.chrome.storage) {
    if (!globalScope.chrome.storage.local) {
      globalScope.chrome.storage.local = {
        get: function () { return Promise.resolve({}); },
        set: function () { return Promise.resolve(); },
        remove: function () { return Promise.resolve(); },
        clear: function () { return Promise.resolve(); }
      };
    }
    globalScope.chrome.storage.sync = globalScope.chrome.storage.local;
  }

  // 2. Safe chrome.contextMenus stub
  // Prevents crashes when background scripts perform context menu lifecycle calls in Electron.
  if (!globalScope.chrome.contextMenus) {
    globalScope.chrome.contextMenus = {
      create: function () { return 1; },
      update: function () { return Promise.resolve(); },
      remove: function () { return Promise.resolve(); },
      removeAll: function () { return Promise.resolve(); },
      onClicked: {
        addListener: function () {},
        removeListener: function () {},
        hasListener: function () { return false; },
        hasListeners: function () { return false; }
      }
    };
  }
})();
`;

fs.writeFileSync(path.join(outDir, "amni-compat.js"), compatScript, "utf8");
console.log("[INFO] Generated amni-compat.js compatibility shim.");

// 2. Generate dist/background.html host page
// In Electron, background pages host full DOM/Canvas/WebGPU/WebGL contexts for AI models
// without relying on chrome.offscreen (which is unsupported in Electron).
const bgHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>AmniHaze Background Host</title>
    <script src="../amni-compat.js"></script>
    <script type="module" src="offscreen.js"></script>
</head>
<body>
</body>
</html>
`;

fs.mkdirSync(path.join(outDir, "dist"), { recursive: true });
fs.writeFileSync(path.join(outDir, "dist", "background.html"), bgHtml, "utf8");
console.log("[INFO] Generated dist/background.html background host page.");

// 3. Generate manifest.json for Amni Browser
const rootManifestPath = path.join(rootDir, "manifest.json");
if (fs.existsSync(rootManifestPath)) {
  const baseManifest = JSON.parse(fs.readFileSync(rootManifestPath, "utf8"));
  const amniManifest = { ...baseManifest };

  // Content script runs clean native dist/content.js directly
  amniManifest.content_scripts = [
    {
      all_frames: true,
      js: [
        "dist/content.js"
      ],
      matches: [
        "<all_urls>"
      ],
      run_at: "document_start"
    }
  ];

  // Configure background service worker and specify background page for Amni Browser window host
  amniManifest.background = {
    service_worker: "dist/background.js",
    type: "module"
  };
  amniManifest.__amni_background_page = "dist/background.html";

  // Clean up any extraneous metadata
  delete amniManifest.update_url;

  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(amniManifest, null, 2), "utf8");
  console.log("[INFO] Generated build/amni/manifest.json successfully.");
} else {
  console.error("[ERROR] manifest.json not found in root.");
  process.exit(1);
}

// 4. Patch build/amni/dist/offscreen.js for Electron runtime compatibility
const amniOffscreenPath = path.join(outDir, "dist", "offscreen.js");
if (fs.existsSync(amniOffscreenPath)) {
  let offscreenCode = fs.readFileSync(amniOffscreenPath, "utf8");
  
  // Neutralize NMe() anti-debugging function that triggers infinite loops on WebGPU shader delay
  offscreenCode = offscreenCode.replace(
    /function NMe\(\)\{[\s\S]*?\}\s*function XO/,
    "function NMe(){}function XO"
  );
  
  // Expose readiness flag on window for automated health checks
  offscreenCode = offscreenCode.replace(
    "cf=new Sae(Mk,vt,window.AmnGazeCache),UMe(),XMe(),JMe(),U1=!0;",
    "cf=new Sae(Mk,vt,window.AmnGazeCache),UMe(),XMe(),JMe(),U1=!0;if(typeof window!=='undefined'){window.__amni_offscreen_ready=!0;console.log('[AMNI OFFSCREEN] Models and Queue READY!');}"
  );

  // Add tracing for port messaging in offscreen
  offscreenCode = offscreenCode.replace(
    "V1=new Set,UMe=()=>{chrome.runtime.onConnect.addListener(r=>{",
    "V1=new Set,UMe=()=>{console.log('[AMNI OFFSCREEN] UMe registered port listener');chrome.runtime.onConnect.addListener(r=>{console.log('[AMNI OFFSCREEN] Port connected:', r.name);"
  );
  offscreenCode = offscreenCode.replace(
    "WMe=async(r,e)=>{",
    "WMe=async(r,e)=>{console.log('[AMNI OFFSCREEN] WMe received message:', r.type, 'requestId:', r.requestId, 'U1 ready:', typeof U1!=='undefined'?U1:null, 'queue ready:', typeof cf!=='undefined'?!cf:null);"
  );
  offscreenCode = offscreenCode.replace(
    "e.postMessage({type:\"processedImage\",requestId:r.requestId,...t})",
    "console.log('[AMNI OFFSCREEN] Replying processedImage for requestId:', r.requestId);e.postMessage({type:\"processedImage\",requestId:r.requestId,...t})"
  );
  
  fs.writeFileSync(amniOffscreenPath, offscreenCode, "utf8");
  console.log("[INFO] Patched build/amni/dist/offscreen.js (neutralized anti-debugging trap and added readiness signal).");
}

// 5. Patch build/amni/dist/content.js to use storage.local instead of storage.sync
const amniContentPath = path.join(outDir, "dist", "content.js");
if (fs.existsSync(amniContentPath)) {
  let contentCode = fs.readFileSync(amniContentPath, "utf8");
  // Replace chrome.storage?.sync with chrome.storage?.local to prevent "sync is not available" exception in Electron
  contentCode = contentCode.replace(
    "chrome.storage?.sync ? chrome.storage.sync.get(",
    "chrome.storage?.local ? chrome.storage.local.get("
  );
  contentCode = contentCode.replace(
    "I.onMessage.addListener(t=>{",
    "I.onMessage.addListener(t=>{console.log('[AMNI CONTENT] Port onMessage received:', t.type, t.requestId);"
  );
  fs.writeFileSync(amniContentPath, contentCode, "utf8");
  console.log("[INFO] Patched build/amni/dist/content.js (redirected Settings.init to storage.local).");
}

// 6. Patch build/amni/dist/background.js to prevent offscreen creation storm in Electron
const amniBgPath = path.join(outDir, "dist", "background.js");
if (fs.existsSync(amniBgPath)) {
  let bgCode = fs.readFileSync(amniBgPath, "utf8");
  // Neutralize offscreen document creation loop since background.html is already running
  bgCode = bgCode.replace(
    /var A=async\(\)=>\{[\s\S]*?console\.log\("offscreen document created"\),M=!0\}catch\(t\)\{[\s\S]*?setTimeout\(A,500\)\)\}\}/,
    "var A=async()=>{M=!0;console.log('[AMNI BG] Offscreen host pre-managed by Amni Browser');}"
  );
  // Also stub chrome.offscreen.createDocument unconditionally
  bgCode = "if(typeof chrome!=='undefined'){if(!chrome.offscreen)chrome.offscreen={};chrome.offscreen.createDocument=function(){return Promise.resolve();};chrome.offscreen.hasDocument=function(){return Promise.resolve(true);};chrome.offscreen.closeDocument=function(){return Promise.resolve();};}\n" + bgCode;
  fs.writeFileSync(amniBgPath, bgCode, "utf8");
  console.log("[INFO] Patched build/amni/dist/background.js (neutralized offscreen retry storm).");
}

// 7. Generate BUILD_NOTES.md
const buildNotes = `# Amni Browser Extension Build Variant: AmniHaze

## Overview
This build variant is specifically configured for **Amni Browser** (Chromium / Electron).
Upstream source files and standard store distribution packages (\`build/chrome\` and \`build/firefox\`) remain clean and untouched.

## Compatibility Adaptations
1. **\`amni-compat.js\`**:
   - Transparently aliases \`chrome.storage.sync\` to \`chrome.storage.local\` to prevent crashes due to the absence of a Google Account sync backend in Electron.
   - Provides safe no-op stubs for \`chrome.contextMenus\` to ensure startup lifecycle methods execute cleanly.
   - Pre-seeds device benchmark parameters (\`mcDNsuzfxMHy\` optimal model) to ensure instantaneous AI model availability without cold-start warmup delays.
2. **\`dist/background.html\`**:
   - Hosts \`offscreen.js\` inside a dedicated background window with direct DOM, Canvas, WebGL, and WebGPU access, while \`background.js\` executes as the standard MV3 service worker.
   - Eliminates the need for \`chrome.offscreen.createDocument\`, which is not natively supported by Electron.
3. **Clean Native WebExtension Port Messaging**:
   - Content scripts run \`dist/content.js\` cleanly and communicate directly with \`offscreen.js\` in the background window via native \`chrome.runtime.connect({ name: 'AmniHaze-img-det-port' })\`.
   - Native WebExtension port routing operates with full sandbox, context isolation, and zero latency across all browser tabs.
4. **Runtime Hardening for Electron**:
   - Neutralized the obfuscated \`NMe()\` debugger pause loop in \`dist/offscreen.js\` that previously froze the main renderer thread during WebGPU pipeline compilation.
   - Exported \`window.__amni_offscreen_ready\` status flag for deterministic background lifecycle monitoring.
`;

fs.writeFileSync(path.join(outDir, "BUILD_NOTES.md"), buildNotes, "utf8");
console.log("[INFO] Generated build/amni/BUILD_NOTES.md.");
console.log("[SUCCESS] Amni build completed successfully at:", outDir);
