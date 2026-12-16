# Security

## Threat model

Assume the network and MCP clients are untrusted until authenticated, and assume project content may be malicious or may contain secrets.

Protected assets:

1. Files outside configured workspace roots, and files outside a project folder.
2. Sensitive files inside projects (`.env`, keys, credential stores, `.freebuffignore` paths).
3. The Codebuff API key, static bearer tokens, OAuth owner password, access and refresh tokens, and confirmation tokens.
4. Project files and Git state that an unauthorized caller could modify through the coding agent.
5. The MCP server process and the host it runs on.

Out of scope:

- A malicious OS user who can read the process environment or state directory.
- A compromised Freebuff/Codebuff SDK or backend. Agent runs send prompts and project data to the Codebuff service per its own terms.
- Full sandboxing of the coding agent. See "Agent runs are privileged".

## Controls

| Area | Control |
| --- | --- |
| HTTP authentication | Static bearer tokens (≥32 chars, SHA-256 hashed lookup, per-token subject and scopes) or OAuth 2.1 access tokens. No anonymous HTTP mode. |
| OAuth | Single owner, password consent, PKCE `S256` required, exact redirect URI and host allowlist, exact resource binding, single-use codes, rotating refresh tokens, public clients only (`none`), rate-limited consent (20 failures per 15 minutes per IP) and registration (30 attempts per 15 minutes per IP), bounded client cap with unused-client eviction, constant-time password comparison, hashed token storage. |
| Authorization | `read`, `write`, `run` scopes enforced per tool on each call; OAuth `insufficient_scope` challenge; sessions bound to the static token hash or the OAuth client identity. |
| Transports | stdio local trust; HTTP `Host` allowlist (`421`), `Origin` check on `/mcp` (`403`), header timeout (30 s), body size cap, bounded session count (200) and idle expiry (30 min). |
| Destructive actions | Archive/restore needs `write` plus a random single-use confirmation token bound to credential, tool, project, and action, valid 5 minutes. Agent runs are annotated non-read-only/open-world so clients prompt. |
| Filesystem boundary | Project IDs resolve only to immediate children of canonical workspace roots. File paths reject absolute paths, `..`, NUL bytes, Windows drive/UNC forms, and any symlink component. |
| Sensitive files | Blocklist for `.env*` (except templates), private keys, keystores, credential files, `.ssh`, `.gnupg`, `.aws`, and dependency/build folders. Respects `.freebuffignore`. Blocked from file reads, tree, search, resources, and Git change lists. |
| Output hygiene | Secret patterns are redacted in file reads, search previews, file resources, operation prompts/status/result/logs, and Git author/subject. Operation logs store summaries, not raw tool payloads or reasoning. |
| Errors and logs | Clients get a stable error envelope; unexpected errors become `INTERNAL_ERROR` without details. Logs are JSON lines to stderr with tool name, subject, outcome, duration; never tokens, passwords, file contents, prompts, or raw arguments. |
| Input validation | Strict Zod schemas on every tool and HTTP JSON body; limits on prompt, queries, path length, line counts, page sizes, and Git output. |
| State | State directory `0700`, files written atomically with mode `0600`. No plaintext tokens, passwords, API keys, or full prompts in state. |
| Process hygiene | No shell execution in connector code, including Git (fixed argv with `execFile`). CLI child processes never used. SDK is dynamically imported only when a run starts. Connector secrets are removed from `process.env` once configuration is loaded, before any agent code can run. |
| Container | Multi-stage build, production dependencies only, non-root uid 10001, loopback port mapping in Compose. |

## Agent runs are privileged

Starting an agent run is the most powerful operation this connector offers. The agent can read and edit files in the selected project and run commands available to the server process user. It can also reach anything that user can reach on the machine and network.

- Grant the `run` scope only to clients and users who are allowed to modify projects and execute commands.
- Run the connector under a dedicated OS user with the least filesystem and network access it needs.
- Do not run it as root or on a host containing unrelated secrets accessible to that user.
- After configuration is loaded (in the CLI entrypoint and in `createContext`), the connector deletes `CODEBUFF_API_KEY`, `FREEBUFF_MCP_AUTH_TOKENS`, `FREEBUFF_MCP_AUTH_TOKENS_FILE`, and `FREEBUFF_MCP_OAUTH_PASSWORD` from `process.env` while keeping their values in memory. The SDK spawns terminal commands with `process.env`, so this prevents those connector secrets from being inherited by agent commands. It does not remove unrelated environment variables, files readable by the service user, or OS-level access (for example `/proc`), so this is a mitigation, not isolation.
- The SDK's own read policy (for example, blocking `.env` through SDK file tools) is a safeguard, not a sandbox. Terminal commands run by the agent may bypass such filters. Do not place secrets in projects that agents can access.
- The SDK may read project instruction files and MCP configuration (for example `.agents/mcp.json`) from the project or home directory as part of a run. Treat projects as code you are allowing the agent to execute.
- `.freebuffignore` is respected by this connector's inspection tools and by Freebuff's own behavior, but it is not a kernel enforcement mechanism for agent terminal commands.
- Cancellation and timeouts are cooperative at the SDK signal level. A run can leave partial edits.
- Prompt injection: files, search results, and history are untrusted content. An LLM client may follow instructions embedded in a project file. Treat outputs as data; ask for confirmation before write/run tools; review diffs before committing.

## File filtering details

Blocked directories: `.git`, `.ssh`, `.gnupg`, `.aws`, `.freebuff`, `.freebuff-mcp`, `node_modules`, `.next`, `.cache`, `.turbo`, `.venv`, `venv`, `__pycache__`, `coverage`, `dist`, `build`.

Blocked files: `.env` and `.env.*` except `.env.example`, `.env.sample`, `.env.template`; extensions `.pem`, `.key`, `.p12`, `.pfx`, `.jks`, `.keystore`, `.kdbx`, `.secret`; names `credentials`, `credentials.json`, `secrets.json`, `secrets.yml`, `secrets.yaml`, `.npmrc`, `.netrc`, `.pypirc`, `.htpasswd`, `.git-credentials`, `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519`; `service-account*.json`.

Also skipped: symlinks, binary files for reads/search, files over `FREEBUFF_MAX_FILE_BYTES` for reads/search, and everything matching `.freebuffignore` (up to 64 KiB; if the file is a symlink or too large it is ignored, not partially applied).

What still can leak:

- **Names, not values.** Project names, allowed file paths, branch names, commit metadata, and changed-file paths are visible. Sensitive and ignored paths are omitted from Git change lists and counts, but commit subjects and authors are controlled by repository history and are only redacted, not filtered.
- **Redaction is best effort.** Patterns cover common API keys, bearer tokens, private key blocks, URL credentials, and `key=value` assignments with secret-like names. Unusual secret formats, encoded data, or secrets inside prose can pass through.
- **Search previews** contain up to 240 characters around a match, redacted.
- **Agent log summaries** can include a terminal command (redacted and capped at 300 characters). Avoid secrets in commands.
- **Git commands** operate on the project and inherit `GIT_*` configuration. A malicious `.git/config` can execute local filters on commands like `git status` or `git log`. Only run this connector on projects you trust. Git is invoked with `GIT_OPTIONAL_LOCKS=0`, `GIT_TERMINAL_PROMPT=0`, and `LC_ALL=C`, with a 10-second timeout and fixed display arguments.

## Authentication checks

### Static tokens

- Constant-time-ish lookup by SHA-256 digest in a map; token strings are not compared byte by byte.
- Duplicate tokens, tokens under 32 characters, and invalid scopes fail startup.
- The token file (`FREEBUFF_MCP_AUTH_TOKENS_FILE`) is read at startup only.

### OAuth

- Redirect URIs: HTTPS only, except HTTP on `localhost`, `127.0.0.1`, `::1`; no credentials, query, or fragment; host must be on the allowlist or a subdomain of an allowed host; exact string match on later requests.
- Authorization request: client must exist, redirect URI must be registered for that client, `response_type=code`, `code_challenge_method=S256`, PKCE challenge length 43–128, `resource` must equal the configured MCP resource, `scope` must contain at least one allowed scope (a request containing only `offline_access` is rejected with `invalid_scope`), `state` length capped.
- Owner login: password compared with `timingSafeEqual` after hashing both sides to equal length; 20 failures per 15 minutes per socket IP; HTML-escaped client name and details; CSP `default-src 'none'; form-action 'self'; frame-ancestors 'none'`; `Cache-Control: no-store`.
- Codes: 256-bit random, 5-minute TTL, single use, consumed on first exchange attempt (even a failed verifier). Expired codes are pruned on new authorization requests. Pending codes are capped at 1000.
- Access tokens: 256-bit random, stored as SHA-256 hash, 1-hour TTL, bound to the resource `${FREEBUFF_MCP_PUBLIC_URL}/mcp`. A token whose stored resource differs from the current public URL is rejected and deleted.
- Refresh tokens: 256-bit random, stored as hash, 30-day TTL, rotated on every use, and bound to the same resource. Presenting a rotated or wrong-audience token fails.
- DCR: unauthenticated registration is rate limited to 30 attempts per 15 minutes per socket IP; at most 200 clients; redirect URIs capped at 10 per client; metadata fields sanitized and capped; `token_endpoint_auth_method` must be omitted or `none`; no client secrets. At the client cap, the oldest client with no access token, refresh token, or pending code is evicted; if every client is active or has a pending code, registration fails with `temporarily_unavailable` (`503`).
- Scope escalation: token exchange cannot grant scopes beyond those approved. Requested scopes must be a subset of those enabled for OAuth; `offline_access` is not a connector scope and cannot be requested by itself.
- Access token scope check on each tool call returns OAuth `insufficient_scope` challenge with the resource metadata URL.
- All state is per-server instance; tokens are tied to the configured resource. Changing `FREEBUFF_MCP_PUBLIC_URL` should be followed by removing `oauth.json`.

Single-owner model: every OAuth client that knows the owner password gets the same principal (`owner`). The password is a shared secret; use a unique, long value and rotate it by revoking OAuth state.

### Sessions and HTTP

- `POST /mcp` without a session ID initializes a new session or runs a stateless JSON-RPC exchange for `initialize`; new sessions get a 256-bit random ID. Static-token sessions are bound to the token hash. OAuth sessions are bound to the OAuth client ID, so a refreshed access token from the same client keeps the session; a token from a different OAuth client is rejected.
- A request with an unknown or expired session ID returns `404` (client must re-initialize). A mismatched static token or OAuth client gets `403` and the request is not forwarded.
- Running sessions are deleted on `DELETE /mcp`; idle sessions expire after 30 minutes; the oldest sessions are evicted beyond 200.
- `Origin` must match the public origin or a loopback origin when present on `/mcp`.
- Proxy headers such as `X-Forwarded-For` are not trusted.
- Request bodies are capped while streaming: OAuth and registration bodies are read through a bounded reader (64 KiB or `FREEBUFF_MCP_MAX_BODY_BYTES`, whichever is smaller) and return `413` when exceeded; `/mcp` bodies are bounded by the MCP transport's `maxRequestBodySize`. The server does not rely on `Content-Length`.
- Unexpected request handling errors return a generic JSON error; OAuth endpoints return OAuth error objects.

## Secrets handling checklist

- Store `CODEBUFF_API_KEY`, static tokens, and `FREEBUFF_MCP_OAUTH_PASSWORD` in environment variables or a secrets file injected at runtime. The connector scrubs its own secret variables from `process.env` at startup, but unrelated variables already in the service environment still reach agent commands; keep that environment minimal.
- Never commit `.env`; use `.env.example` for names only.
- Use TLS in front of HTTP mode; never expose plain HTTP on an untrusted network.
- Keep `FREEBUFF_STATE_DIR` and `oauth.json` readable only by the service user.
- Restrict who can reach `/oauth/authorize`; everyone reaching it can attempt the owner password (rate limited, but still).
- For multi-user or multi-tenant deployments, run one connector instance per trust boundary. There is no per-user isolation.

## Reporting

This repository has no dedicated security inbox. Report issues privately to the repository owner rather than opening a public issue with exploit details.
