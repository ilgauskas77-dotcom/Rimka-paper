# RS Timesheet Paper — Desktop App (Windows / macOS / Linux)

Standalone native desktop window wrapper for **RS Timesheet Paper**.

## Run Locally
First build the web bundle from the parent folder:
```bash
npm install
npm run build
cd desktop
npm install
npm run start:local
```

## Build Installers
- **Windows (.exe NSIS):** `npm run build:win`
- **macOS (.dmg):** `npm run build:mac`
- **Linux (.AppImage):** `npm run build:linux`

Set `RS_TIMESHEET_URL` before launch to point directly at your own Cloudflare Pages deployment. When offline or when `RS_TIMESHEET_LOCAL=1` is set, the window automatically falls back to `../dist/index.html`.
