# Installation and Deployment

## Requirements

- Node.js 22 or newer (22 LTS or 24 LTS recommended).
- Git on `PATH` for Git status, history, and `initializeGit`.
- npm (bundled with Node) for install and build.
- Optional: ripgrep is installed in the Docker image for convenience, but the connector's search is implemented in Node and does not require it.
- Optional for agent runs: a Codebuff API key in `CODEBUFF_API_KEY` from <https://codebuff.com/api-keys>.

## Install from source

```bash
npm ci
npm run check        # typecheck + build + tests
node dist/index.js --version
node dist/index.js --help
```

`npm ci` installs exactly the versions in `package-lock.json`. The package also declares `files: ["dist"]`, `engines.node: ">=22"`, and `bin: freebuff-mcp`, so `npm pack` or `npm link` can expose the `freebuff-mcp` command after a build.

The only runtime artifacts needed are `dist/`, `package.json`, and production `node_modules`. For a production-only install after building on a build machine:

```bash
npm prune --omit=dev
```

## Configuration reference

All configuration is through environment variables. Invalid values stop startup with a clear message.

| Variable | Default | Description |
| --- | --- | --- |
| `FREEBUFF_MCP_TRANSPORT` | `stdio` | `stdio` or `http`. The CLI argument `stdio`/`http` also selects the transport. |
| `FREEBUFF_WORKSPACE_ROOTS` | `[]` | JSON array. Each item is an absolute path string or `{ "id"?, "name"?, "path": "/abs/path" }`. Each path must already exist and be a directory; startup fails otherwise. |
| `FREEBUFF_STATE_DIR` | `~/.freebuff-mcp` | State directory. Created with mode `0700`; files are `0600`. |
| `FREEBUFF_MCP_HOST` | `127.0.0.1` | HTTP bind address. |
| `FREEBUFF_MCP_PORT` | `8787` | HTTP port (1–65535). |
| `FREEBUFF_MCP_PUBLIC_URL` | unset | Public origin of the HTTP server, for example `https://mcp.example.com`. Required for OAuth. Must not include a path, query, or fragment. Loopback HTTP is allowed only for loopback hosts. |
| `FREEBUFF_MCP_ALLOWED_HOSTS` | empty | Comma-separated extra `Host` header values (hostnames or `host:port`). Loopback hosts, `FREEBUFF_MCP_HOST`, and the public URL host are always allowed. |
| `FREEBUFF_MCP_AUTH_TOKENS` | unset | JSON array of static bearer tokens: `[{"token","subject","scopes"}]`. |
| `FREEBUFF_MCP_AUTH_TOKENS_FILE` | unset | Path to a UTF-8 JSON file with the same array. |
| `FREEBUFF_MCP_OAUTH_PASSWORD` | unset | Owner consent password, 12–512 characters. Setting it and `FREEBUFF_MCP_PUBLIC_URL` enables OAuth. |
| `FREEBUFF_MCP_OAUTH_SCOPES` | `read,write,run` | Comma-separated scopes OAuth clients may request. |
| `FREEBUFF_MCP_OAUTH_REDIRECT_HOSTS` | `chatgpt.com,platform.openai.com,claude.ai,claude.com,localhost,127.0.0.1` | Comma-separated allowed redirect hostnames (subdomains also match). |
| `FREEBUFF_MCP_SCOPES` | `read,write,run` | Scopes for the local stdio principal. Ignored for HTTP. |
| `FREEBUFF_MCP_MAX_BODY_BYTES` | `1048576` | Maximum HTTP request body size (16 KiB–4 MiB). |
| `FREEBUFF_MCP_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, or `error`. Logs are JSON lines on stderr. |
| `CODEBUFF_API_KEY` | unset | Enables agent runs through `@codebuff/sdk`. Never logged. |
| `FREEBUFF_AGENT_MAX_STEPS` | `30` | Default for runs that omit `maxSteps`. Per-call `maxSteps` accepts 1–100 regardless of this default. |
| `FREEBUFF_AGENT_TIMEOUT_MS` | `600000` | Default agent run timeout (30 s–`FREEBUFF_AGENT_MAX_TIMEOUT_MS`). |
| `FREEBUFF_AGENT_MAX_TIMEOUT_MS` | `1800000` | Maximum accepted run timeout (30 s–1 h). |
| `FREEBUFF_AGENT_MAX_CONCURRENT` | `2` | Maximum concurrent agent runs (1–10). |
| `FREEBUFF_MAX_FILE_BYTES` | `262144` | Maximum text file size for reads and search indexing (1 KiB–10 MiB). |
| `FREEBUFF_MAX_READ_LINES` | `500` | Maximum lines returned by one read (1–2000). |
| `FREEBUFF_MAX_TREE_ENTRIES` | `5000` | Scan cap per tree request (100–50000). |
| `FREEBUFF_MAX_SEARCH_FILES` | `2000` | Files scanned per search (50–20000). |
| `FREEBUFF_MAX_LOG_ENTRIES` | `5000` | Log entries stored per operation (100–20000). |
| `FREEBUFF_MAX_OPERATIONS` | `200` | Retained operation records (10–2000). |

Protect `.env` and environment files with restrictive permissions. `.env.example` documents the same variables.

## Local stdio

```bash
npm ci && npm run build
export FREEBUFF_WORKSPACE_ROOTS='["/home/you/projects"]'
export CODEBUFF_API_KEY='cb_...'
node dist/index.js stdio
```

Node 22 can load a simple `.env` with `node --env-file=.env dist/index.js stdio`. Values containing JSON with spaces are safest exported by the shell or set in the client configuration. For a process manager that expects `KEY=VALUE` lines, quote JSON values for the client, not for Node's parser.

## HTTP server

```bash
export FREEBUFF_MCP_TRANSPORT=http
export FREEBUFF_WORKSPACE_ROOTS='["/srv/freebuff-projects"]'
export FREEBUFF_STATE_DIR=/srv/freebuff-mcp-state
export FREEBUFF_MCP_PUBLIC_URL=https://mcp.example.com
export FREEBUFF_MCP_ALLOWED_HOSTS=mcp.example.com
export FREEBUFF_MCP_AUTH_TOKENS='[{"token":"'"$(openssl rand -hex 32)"'","subject":"claude-code","scopes":["read","write","run"]}]'
export FREEBUFF_MCP_OAUTH_PASSWORD='a-long-unique-owner-password'
node dist/index.js http
```

If `FREEBUFF_MCP_PUBLIC_URL` is set and `FREEBUFF_MCP_ALLOWED_HOSTS` is empty, the public URL host is automatically allowed.

Endpoints:

| Path | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/mcp` | POST, GET, DELETE | Bearer (static or OAuth) | MCP Streamable HTTP |
| `/healthz` | GET | none | `{ "status": "ok", "name": "freebuff-mcp", "version": "1.0.0" }` |
| `/.well-known/oauth-protected-resource` | GET | none | Protected resource metadata |
| `/.well-known/oauth-protected-resource/mcp` | GET | none | Path-specific protected resource metadata |
| `/.well-known/oauth-authorization-server` | GET | none | Authorization server metadata |
| `/oauth/register` | POST | none | Dynamic client registration |
| `/oauth/authorize` | GET, POST | Owner password on POST | Consent page and approval |
| `/oauth/token` | POST | none (PKCE/client checks) | Code exchange and refresh |
| other paths | any | — | `404` JSON error (`not_found`) |

The server prints a JSON startup log line with transport, host, port, public URL, auth modes, and workspace root count. It refuses to start in HTTP mode when no static token and no OAuth configuration exist, when tokens are malformed, or when OAuth is partially configured.

### Health check

```bash
curl -s http://127.0.0.1:8787/healthz
```

The health endpoint does not disclose credentials, workspace paths, or operation data.

## Reverse proxy and TLS

Run the Node process on loopback and put a TLS-terminating proxy in front. Example Caddyfile:

```caddyfile
mcp.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:8787
}
```

Caddy obtains and renews certificates automatically and streams responses without buffering. If you use nginx instead, disable proxy buffering on `/mcp` so streaming HTTP responses and SSE are not delayed:

```nginx
location /mcp {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_buffering off;
    proxy_read_timeout 3600s;
}
```

Notes:

- Forward the original `Host` header (`mcp.example.com`). Do not strip it.
- Do not add path rewriting; OAuth metadata URLs and the resource value are derived from `FREEBUFF_MCP_PUBLIC_URL` and expect `/mcp` at the origin root.
- The connector does not read `X-Forwarded-For`; OAuth login rate limiting uses the socket address, so behind a proxy all clients share one bucket. Keep the consent page behind the same access controls as the rest of your infrastructure.
- Restrict `/oauth/authorize` and `/mcp` at the network layer if only specific networks should reach them.

### systemd example

```ini
[Unit]
Description=Freebuff MCP Connector
After=network.target

[Service]
Type=simple
User=freebuff-mcp
Group=freebuff-mcp
WorkingDirectory=/opt/freebuff-mcp
EnvironmentFile=/etc/freebuff-mcp/env
ExecStart=/usr/bin/node /opt/freebuff-mcp/dist/index.js http
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/freebuff-projects /srv/freebuff-mcp-state
LimitNOFILE=4096
KillSignal=SIGTERM
TimeoutStopSec=15

[Install]
WantedBy=multi-user.target
```

- The environment file must be readable by the service user only (mode `0600`).
- Give the service user write access to workspace roots and state directory.
- On `SIGTERM`/`SIGINT`, the server closes HTTP listeners, aborts running agent operations, and exits. Running operations become `cancelled` or, on an unclean stop, `failed` with `OPERATION_INTERRUPTED` after restart.
- Hardening options vary by distribution; adjust `ReadWritePaths` to your actual folders.

## Docker

A multi-stage `Dockerfile` and `docker-compose.yml` are included.

```bash
docker build -t freebuff-mcp .
docker run --rm -p 127.0.0.1:8787:8787 \
  -e FREEBUFF_WORKSPACE_ROOTS='["/workspaces"]' \
  -e FREEBUFF_MCP_PUBLIC_URL=https://mcp.example.com \
  -e FREEBUFF_MCP_OAUTH_PASSWORD='a-long-unique-owner-password' \
  -e CODEBUFF_API_KEY='cb_...' \
  -v /srv/freebuff-projects:/workspaces \
  -v freebuff-mcp-state:/data \
  freebuff-mcp
```

Image details:

- Base: `node:22-bookworm-slim`. Installs `ca-certificates`, `git`, and `ripgrep`; builds with dev dependencies; copies only production dependencies and `dist/`; runs as non-root user `node` (uid 10001).
- Workspace root inside the image: `/workspaces`. State: `/data`.
- Health check: `node -e "fetch('http://127.0.0.1:8787/healthz')..."` every 30 seconds.
- The container defaults to `FREEBUFF_MCP_TRANSPORT=http`, `FREEBUFF_MCP_HOST=0.0.0.0`, `FREEBUFF_MCP_PORT=8787`, `FREEBUFF_STATE_DIR=/data`, `FREEBUFF_WORKSPACE_ROOTS=["/workspaces"]`.
- Because the process runs as uid 10001, mounted host directories must be writable by that uid: `sudo chown -R 10001:10001 /srv/freebuff-projects /srv/freebuff-mcp-state`. If you cannot change ownership, run the container with a matching `--user`.

Compose:

```bash
cp .env.example .env    # fill in FREEBUFF_MCP_OAUTH_PASSWORD, CODEBUFF_API_KEY, etc.
docker compose up --build -d
docker compose logs -f
curl -s http://127.0.0.1:8787/healthz
```

`docker-compose.yml` publishes the port on loopback only (`127.0.0.1:8787:8787`), mounts `./workspace` (create it first, or set `FREEBUFF_WORKSPACE_DIR`) at `/workspaces`, and stores state in the named volume `freebuff-mcp-data`. Put your TLS proxy on the host in front of loopback port 8787, or change the port mapping only if you have another network control in place. The Compose file forwards only the variables it lists (public URL, allowed hosts, OAuth password, static tokens, redirect hosts, Codebuff key, log level); to tune the other limits, use `docker run` directly or extend the Compose environment.

## Updating

1. Back up `$FREEBUFF_STATE_DIR` if you want to keep operation history and OAuth client registrations.
2. Pull the new version, run `npm ci`, then `npm run check`.
3. Restart the process or rebuild the container.
4. Reconnect clients if the update changed the public URL, scopes, auth settings, or tool names.

Project folders and Freebuff itself are never modified by installation or updates. State files are versionless JSON; an unreadable or invalid state file is handled as described in [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Backups

- Project data lives in your own Git repositories and folders; back them up as usual.
- Connector state (`projects.json`, `operations.json`, `oauth.json`, `operations/*.jsonl`) is small and contains no plaintext credentials or full prompts.
- Copying state to another machine keeps display names and OAuth client registrations. Existing OAuth access and refresh tokens continue to verify only against the same `oauth.json`, so treat it as sensitive.
