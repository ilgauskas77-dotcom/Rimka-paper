# RS Timesheet Paper (Desktop + Web + PWA)

Standalone, streamlined **Paper-Only** edition for direct handwritten-style completion of the **Ace Recruitment Weekly Timesheet** and **David Baarda Daily Vehicle Log**.

## Key Features
- **Paper Mode Only**: Opens straight onto the fillable Ace Recruitment and David Baarda A4 paper forms.
- **Fast Manual Entry**: Numeric-only time fields (`06:00`), `Enter` / `Next` cell-to-cell keyboard jump, double-tap & `-`/`+` zoom, and instant handwritten signature pad.
- **Simple Bottom Bar**: `Sheet` · `Undo` (`Ctrl+Z` / `Cmd+Z` + multi-step history) · `Full Screen` · `How to use` · `Tools`.
- **Instant A4 PDF & Print**: Export Ace PDF, Baarda PDF, Combined PDF, or print directly to A4 landscape.
- **Driver Defaults & Archive**: Set default driver name, vehicle reg, customer, break, and signature once in **Tools** — automatically synced to new and edited weeks.
- **Offline PWA + Cloudflare D1 Sync**: Works offline via local storage and syncs across devices when connected to Cloudflare Pages + D1.

## Development & Build
```bash
npm install
npm run dev      # Local dev server on http://localhost:3000
npm run lint     # TypeScript check
npm run build    # Production build into dist/
```

## Push to Your Second GitHub Repository
```bash
git init
git add .
git commit -m "Initial RS Timesheet Paper standalone release"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<YOUR-PAPER-REPO>.git
git push -u origin main
```

## Deploy to Cloudflare Pages
- Build command: `npm run build`
- Build output directory: `dist`
- Optional D1 binding: bind variable `DB` to your D1 database (`cloudflare/d1-schema.sql`).

## Native Desktop App (`desktop/`)
Run `npm run build` first, then inside `desktop/`:
```bash
npm install
npm run start:local   # Launch local standalone Electron window
npm run build:win     # Windows .exe installer
npm run build:mac     # macOS .dmg installer
npm run build:linux   # Linux .AppImage
```
