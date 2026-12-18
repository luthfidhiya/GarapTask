# GarapTask

Self-hosted, single-user task manager. Bun + Hono + `bun:sqlite` on the server, React 19 + Vite + Tailwind 4 in `web/`. See `README.md` for setup and deployment.

Read `docs/DESIGN.md` before changing anything visible: it records the owner's design decisions, palette, layout rules, and what was tried and rejected.

## Commands

- `bun test`: API and unit tests (in-memory SQLite, no server needed)
- `bun x tsc --noEmit -p .`: type-check server and web
- `bun run build`: type-check and build the web app into `web/dist`
- `bun run dev:server` + `bun run dev:web`: local development (API on 3000, Vite on 5173)
- `bun run start`: serve API and built web app from one process (`web/dist` must be built)
- `bun run demo`: fill an empty database with sample data

## Layout

- `server/app.ts`: Hono app, security headers, body limits, JSON-only guard, route mounting
- `server/db.ts`: schema as an append-only `MIGRATIONS` array tracked by `PRAGMA user_version`. Add a new entry; never edit an old one
- `server/context.ts`: `Ctx` (db, clock, settings) passed to every module; `fail(status, message)` throws an HTTP error
- `server/routes/*`: HTTP routes; domain logic lives in `server/tasks.ts`, `trash.ts`, `backup.ts`, `proposals.ts`, `structure.ts`
- `server/mcp.ts`: MCP server at `/mcp`. Agents can read and propose; writes go through proposals and nothing can be deleted
- `shared/`: types and date helpers used by server and web. Dates are `YYYY-MM-DD` strings computed in UTC
- `web/src/lib.tsx`: API client, app context, data loading, and the small client-side router (`Link`, `navigate`)
- `web/src/brand.tsx`: app name and logo component; the logo file is `web/public/icon.svg`

## Conventions

- POST and PATCH under `/api` must send a JSON object body (`{}` when empty); other content types get 415. Request bodies are capped at 1 MB except `PUT /api/backups/upload`
- Use `now(ctx)` / `ctx.today()` instead of `Date.now()` in server logic so tests can control time
- Tasks without a project live only in the Inbox (Usulan); Board, Dashboard, and Recap show project tasks only
- Deleting a task moves it to the trash table (30 days), it is not a hard delete
- New UI motion must be disabled under `prefers-reduced-motion`; interactive targets are at least 44 px tall on mobile
- Tests go in `tests/api.test.ts` and exercise the API through `app.request`
