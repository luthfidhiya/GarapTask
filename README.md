<p align="center">
  <img src="web/public/icon.svg" alt="" width="72" height="72">
</p>

<h1 align="center">GarapTask</h1>

<p align="center">A self-hosted, single-user task manager for people who juggle freelance clients, an office job, and personal projects.</p>

---

GarapTask organizes work as **Workspace → Client (optional) → Project → Task**, and gives you a board, a list, and a calendar over the same tasks. It runs as one Bun process with one SQLite file and is meant to sit behind your own reverse proxy. The interface is in Indonesian.

## Features

- **Task views**: Board (drag between Todo, Doing, Waiting, Done), List grouped by status, and a month Calendar where dragging a task to another day changes its deadline. All three share the same filters (late, high priority, client, project, label).
- **Dashboard** with the numbers that matter today (late, due today, in progress, done this week) and charts of tasks created and finished per week.
- **Recap** tabs: late, today, in progress, to check, upcoming, done (date range with search), and per week.
- **Task details**: subtasks, labels, notes, priority, deadline, recurring rules, "waiting for" with a check date, time spent in Doing, and a status history. Edits save automatically.
- **Quick add** syntax in the title: `Send design #shop besok !1` sets the project, deadline, and priority.
- **Inbox (Usulan)** for tasks without a project and for proposals sent by an AI agent through MCP. Nothing from the agent is applied until you accept it.
- **Trash** keeps deleted tasks for 30 days, with undo right after deleting.
- **Manual backup and restore** from the app: create, download, upload, and restore SQLite snapshots. No scheduled backups.
- **Security page** listing signed-in devices, blocked IPs, 90 days of sign-in history, and when and from where the MCP token was last used.
- Light and dark themes, a mobile layout with bottom navigation, keyboard shortcuts, and reduced-motion support.

## Tech stack

| Layer | Choice |
| --- | --- |
| Runtime | [Bun](https://bun.sh) 1.4 |
| Server | [Hono](https://hono.dev), `bun:sqlite` (WAL mode) |
| Web | React 19, Vite, Tailwind CSS 4, Radix UI, dnd-kit, Phosphor Icons |
| AI integration | [Model Context Protocol](https://modelcontextprotocol.io) server at `/mcp` |
| Deployment | Docker Compose behind a Caddy container on a shared network |

## Getting started

Requirements: Bun 1.4 or newer.

```sh
bun install
bun run hash-password   # creates .env and stores the hashed password
bun run dev:server      # API on http://localhost:3000
bun run dev:web         # in a second terminal, open http://localhost:5173
```

The database is created at `data/tasks.db` on first start. To try the app with sample data, run `bun run demo` against an empty database.

### Scripts

| Command | Purpose |
| --- | --- |
| `bun run dev:server` | Start the API with file watching |
| `bun run dev:web` | Start the Vite dev server for the web app |
| `bun run build` | Type-check and build the web app into `web/dist` |
| `bun run start` | Serve the API and the built web app from one process |
| `bun test` | Run the API and unit tests |
| `bun run hash-password` | Set or change the password in `.env` (`--print` only prints the value) |
| `bun run backup` | Write a checked snapshot to `data/backups/` |
| `bun run demo` | Fill an empty database with sample data |
| `bun run mcp-token` | Create the MCP token (`--revoke` revokes it) |

## Configuration

Settings are read from the environment. `.env.example` lists them with comments.

| Variable | Default | Description |
| --- | --- | --- |
| `APP_PASSWORD_HASH` | none, required | Base64 password hash (Argon2id) written by `bun run hash-password` |
| `TZ` | `Asia/Jakarta` | Time zone that decides what "today" is |
| `COOKIE_SECURE` | `1` in production, else `0` | Send the session cookie over HTTPS only |
| `TRUST_PROXY` | `0` | Read the client IP from `X-Forwarded-For`. Enable only behind a proxy you control |
| `HOST` | `127.0.0.1` | Listen address for `bun run start` (the Docker image uses `0.0.0.0`) |
| `PORT` | `3000` | Listen port |
| `DB_PATH` | `./data/tasks.db` | SQLite file. Backups go to a `backups` folder next to it |
| `PROXY_NETWORK` | `proxy` | Docker Compose only: the external network shared with the reverse proxy container |

## Deployment

The app runs in Docker behind a reverse proxy container (Caddy) that terminates HTTPS. Both containers join one shared Docker network, and the proxy reaches the app by its container name, `garaptask:3000`. No port is published on the host.

```
Internet ──HTTPS──▶ caddy container :443 ──network "proxy"──▶ garaptask container :3000 ──▶ data volume
```

### 1. Shared network and Caddy

Skip this step if a proxy container already runs on a shared network. Otherwise create the network once:

```sh
docker network create proxy
```

and run Caddy on it, for example from its own folder:

```yaml
# caddy/docker-compose.yml
services:
  caddy:
    image: caddy:2
    container_name: caddy
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    networks: [proxy]
volumes:
  caddy_data:
  caddy_config:
networks:
  proxy:
    external: true
```

If your network has another name, set `PROXY_NETWORK` in GarapTask's `.env`.

### 2. GarapTask

```sh
git clone https://github.com/luthfidhiya/GarapTask.git
cd GarapTask
cp .env.example .env
bun run hash-password            # or run `bun run hash-password --print` elsewhere and paste the value
# in .env: COOKIE_SECURE=1 and TRUST_PROXY=1
docker compose up -d --build
```

The container is named `garaptask` and stores data in the `garaptask_data` volume. The image runs the test suite during the build, so a failing test stops the deploy. Run `docker compose` from this folder only; the build uses the files as they are on disk, including uncommitted changes.

To change the password, run `bun run hash-password` again and then `docker compose up -d`. Every existing session is signed out.

### 3. Caddyfile

Point a DNS record at the server, then add a site block:

```caddyfile
tasks.example.com {
	reverse_proxy garaptask:3000
}
```

Caddy gets the certificate on its own and sets `X-Forwarded-For` to the visitor's IP, which the app reads when `TRUST_PROXY=1`. Check and apply the change without restarting Caddy:

```sh
docker exec caddy caddy validate --config /etc/caddy/Caddyfile
docker exec caddy caddy reload --config /etc/caddy/Caddyfile
```

The Caddyfile is mounted as a single file. Editors that save by replacing the file leave the container with the old content, and the reload changes nothing. Check with `docker exec caddy cat /etc/caddy/Caddyfile`, and run `docker restart caddy` if it is stale.

Open the Security page in the app and check that it shows your real public IP, not a `172.x` Docker address.

### Caddy with Cloudflare proxy

This applies only when the DNS record is proxied (orange cloud). With "DNS only", the setup above is complete. Behind Cloudflare's proxy, Caddy sees Cloudflare's address instead of the visitor's. Trust `CF-Connecting-IP` only for requests that come from Cloudflare:

```caddyfile
{
	servers {
		trusted_proxies static 173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32
		client_ip_headers CF-Connecting-IP
	}
}

tasks.example.com {
	reverse_proxy garaptask:3000 {
		header_up X-Forwarded-For {client_ip}
	}
}
```

The `servers` options apply to every site served by this Caddy.

1. Compare the ranges above with <https://www.cloudflare.com/ips/>, since they change over time.
2. Keep `TRUST_PROXY=1` and `COOKIE_SECURE=1` in `.env`. Backup uploads larger than 100 MB are rejected by Cloudflare's free plan.
3. In Cloudflare, set SSL/TLS to **Full (strict)**. Flexible mode leaves the hop between Cloudflare and your server unencrypted.
4. Allow port 443 on the server firewall for Cloudflare's ranges only.
5. Open the Security page in the app and check that it shows your real public IP.

## Backups

Backups are manual. In the app, open **Lainnya → Backup** (on mobile, the ⋯ button in the top bar).

- **Create** writes a snapshot with `VACUUM INTO` and verifies it with an integrity check.
- **Download** saves the file to your device. Keep copies off the server.
- **Restore** replaces tasks, projects, clients, and proposals with the backup. The current state is backed up first, so a restore can be undone. Sessions, the MCP token, and sign-in records are kept.
- **Upload** adds a backup file (up to 200 MB) to the list after checking it. Backups from older versions are migrated on restore.

From the command line:

```sh
docker compose exec app bun scripts/backup.ts   # prints the path of the new file
docker compose cp app:/data/backups ./backups
```

To restore without the app (sessions are restored from the backup too):

```sh
docker compose stop app
docker compose run --rm --no-deps app sh -c 'rm -f /data/tasks.db-wal /data/tasks.db-shm && cp /data/backups/FILE.db /data/tasks.db'
docker compose start app
```

## Security

- One password, stored as an Argon2id hash. Sessions are random tokens stored hashed in the database.
- A session ends after 30 days without use. Each use extends it, up to 90 days after sign-in.
- Failed sign-ins are limited per IP (8 attempts lock for 15 minutes, 12 for an hour, 16 for a day; an IPv6 /64 counts as one IP) and across all IPs (50 failures in 15 minutes). IPs that signed in successfully in the last 30 days are not caught by the global limit. Counters live in the database and survive restarts.
- Requests that change data must be JSON, which blocks cross-site form posts. Request bodies are capped at 1 MB, except backup uploads.
- Responses carry a strict Content Security Policy, `X-Frame-Options: DENY`, and HSTS when `COOKIE_SECURE=1`.

If you lock yourself out and have no other signed-in device:

```sh
docker compose exec app bun -e 'new (require("bun:sqlite").Database)("/data/tasks.db").run("DELETE FROM login_blocks")'
```

## AI agent integration (MCP)

The server exposes an MCP endpoint at `/mcp`. An agent can read tasks and recaps and propose new tasks, meeting summaries, or changes. Proposals wait in the Inbox until you accept them, and the agent cannot delete anything.

```sh
bun run mcp-token            # creates a token and prints the `claude mcp add` command
bun run mcp-token --revoke   # revokes the token
```

In Docker: `docker compose exec -e MCP_URL=https://YOUR_HOST/mcp app bun scripts/mcp-token.ts`. Only one token is valid at a time, and it is stored hashed. The Security page shows when the token was last used, from which IP and program, and can revoke it. Anything the agent reads is sent to the agent's provider.

## Usage tips

**Quick add.** Type these at the end of a task title:

| Token | Meaning | Examples |
| --- | --- | --- |
| `#name` | Project (a unique prefix is enough) | `#shop` |
| date | Deadline | `hari ini`, `besok`, `lusa`, `senin`, `20 des`, `20/12`, `2026-12-20` |
| `!1` `!2` `!3` | Priority high, medium, low | `!1` |

**Keyboard shortcuts.** `N` new task, `/` search, `Esc` close the detail panel.

## Project structure

```
server/     Hono app, routes, SQLite schema and migrations, MCP server, backups
shared/     Types and date helpers used by both server and web
web/        React app (pages, components, styles) and static assets
scripts/    Password, backup, demo data, and MCP token tools
tests/      API and unit tests (bun test)
assets/     Original logo artwork
docs/       Design decisions and UI conventions (DESIGN.md)
```

To rename the app or replace the logo, edit `web/src/brand.tsx`, the `<title>` in `web/index.html`, and `web/public/icon.svg`, then rebuild.
