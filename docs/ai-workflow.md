# Build with your AI editor

KurirTracker menyertakan instruksi proyek (`AGENTS.md`, `agent.md`, `CLAUDE.md`) dan konfigurasi Context7 MCP agar asisten AI dapat mengambil dokumentasi pustaka terbaru (Next.js, Firebase Admin SDK, Zod, Tailwind CSS, Motion, Playwright).

## Konfigurasi Editor

| Editor            | Berkas Tersedia                                       | Cara Pakai                                              |
| ----------------- | ----------------------------------------------------- | ------------------------------------------------------- |
| Codex             | `AGENTS.md`, `.agents/skills/`, `.codex/config.toml`  | Trust proyek dan aktifkan MCP Context7                  |
| Claude Code       | `CLAUDE.md`, `.mcp.json`                              | Aktifkan MCP Context7 pada proyek                       |
| Cursor            | `.cursor/mcp.json`, `.cursor/rules/starter.mdc`       | Aktifkan Context7 di Tools & MCP                        |
| VS Code / Copilot | `.vscode/mcp.json`, `.github/copilot-instructions.md` | Jalankan server MCP Context7 dari konfigurasi workspace |

Next.js 16.3 juga memelihara blok `<!-- BEGIN:nextjs-agent-rules -->` di `AGENTS.md`. Pertahankan blok tersebut bersama blok `<!-- ngodingpakeai:skill:start -->` saat menyunting `AGENTS.md`.

## Alur Kerja

1. Jalankan `npm run setup` atau `npm run doctor` untuk memastikan lingkungan RTDB lokal siap.
2. Gunakan Context7 saat membutuhkan sintaks terbaru untuk Next.js, Firebase Admin SDK, Zod, atau Playwright. Jangan pernah mengirim kredensial atau isi `.env*` ke prompt.
3. Verifikasi perubahan dengan `npm run check`, `npm run build`, dan `npm run test:e2e`.
