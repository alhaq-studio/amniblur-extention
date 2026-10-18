# AmniHaze-Extention Workspace Agent Configuration

This repository (`AmniHaze-Extention` / `alhaq-studio/amnigaze-extention`) is part of the **Amni Product Family**.

## Active Agent Profile: `amni-ecosystem-agent`
- Full Architecture, Roadmap, and Product Specifications: `~/.gemini/config/agents/amni-ecosystem-agent.md`

## Key Technical Specs
- **Manifest Version**: Manifest V3 cross-browser extension (Chrome, Edge, Brave, Firefox, Firefox Android).
- **AI Engine**: TensorFlow.js (WebGL/WASM) local model execution in offscreen context (`dist/offscreen.js`).
- **DOM Scripting**: `amnigaze-content.js` dynamic image and video element inspection & blur overlay application.
- **Build Pipeline**: `scripts/build-firefox.js` for dynamic Gecko manifest translation.
