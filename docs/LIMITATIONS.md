# Limitations

This file states what the connector does not do and where its behavior differs from what "Freebuff integration" might suggest. Honest boundaries are part of the design.

## 1. Freebuff Cloud is not controlled

Freebuff has no documented public API for its cloud projects, chats, files, Sites, workspace settings, account, usage, or billing. The CLI has no headless or JSON mode. This connector therefore does **not**:

- list, create, read, update, archive, or delete Freebuff Cloud projects or chats;
- read cloud workspaces, snapshots, project secrets, or settings;
- deploy or manage Freebuff Sites;
- run Freebuff workflows (no public workflow API is documented);
- read account plan, credits, usage, or billing;
- drive the Freebuff web app or Desktop UI with browser automation;
- call undocumented `/api/v1/*` routes used by Freebuff's own clients.

Calls asking for these return unknown tools (the model should use the connector's documented tools only) or explain the gap in `freebuff_get_connector_status`.

The Freebuff model gateway (`api.freebuff.page`) is a separate OpenAI-compatible endpoint for chat completions only. This connector does not use it.

## 2. "Projects" means local folders

- A project is an immediate subfolder of a configured workspace root. Nested folders deeper than one level are not separate projects.
- Hidden folders, symlinked folders, and non-directories are ignored.
- Creating a project makes one directory and optionally runs `git init` (branch `main`). It does not clone templates, upload files, or create a Cloud project. Agent runs can scaffold contents.
- Renaming updates connector metadata only; the folder name and project ID do not change. Changing the folder name outside the connector changes discovery results.
- Archiving hides a project from default lists and blocks new agent runs. It never deletes files or Git history. Restoring reverses it.
- Project descriptions and display names live in `FREEBUFF_STATE_DIR/projects.json`, not inside the project repository.

## 3. Agent runs depend on the Codebuff SDK and a separate API key

- Agent runs use `@codebuff/sdk` with `CODEBUFF_API_KEY` obtained from <https://codebuff.com/api-keys>. Freebuff login credentials and session tokens are not read, forwarded, or supported for this purpose. Open issue CodebuffAI/freebuff#947 describes the gap between Freebuff session tokens and SDK usage.
- Key availability, account eligibility, pricing, API credits, and rate limits are controlled by Codebuff and are not guaranteed by this repository. Billing through the SDK path may differ from Freebuff's plan hours and ad-supported usage.
- Without a key, every read/write/inspection tool works, but `freebuff_start_agent_run` returns `AGENT_BACKEND_NOT_CONFIGURED`.
- The connector pins the agent ID to `base`. Client-chosen agent IDs, repository-defined custom agents, and arbitrary SDK options are not exposed.
- Runs happen in the server process. They do not continue after the process exits, and they are not queued across restarts. Interrupted runs are marked failed.
- Concurrency is limited (default 2), and runs are cooperative on cancel and timeout. The underlying SDK/model may take time to stop, and partial file edits can remain.
- Real end-to-end agent execution against the Codebuff service was **not tested** in the build environment because no API key was available. Operation handling and SDK event mapping were tested with a fake backend and a mocked SDK module.

## 4. Agent safety is not a sandbox

- Architecture: "local tools + native service sandbox": the agent can read/edit project files and run project commands as the server's OS user. The connector does not containerize each run, apply seccomp, or provide per-run filesystem isolation.
- The connector removes its own secret variables (`CODEBUFF_API_KEY`, static tokens and token file path, OAuth password) from `process.env` after loading configuration, so SDK terminal commands do not inherit them. Other environment variables, files readable by the service user, and OS-level process details are still reachable.
- The SDK may enforce its own file-read policy, and this connector blocks sensitive files in its own tools, but neither is a security boundary against terminal commands run by the agent.
- Only run the connector on projects and hosts you trust, with a least-privilege OS user. Do not store unrelated secrets where the server user can read them.
- Agent prompts, results, and logs are redacted for common secret formats only.

## 5. Inspection is intentionally limited

- **Text only:** binary files and invalid UTF-8 return errors (they are listed in the tree with sizes).
- **Read-only inspection:** there is no MCP tool to write, edit, delete, move, or rename files, or to run shell commands directly. File changes happen only through agent runs.
- **No regex search:** search is literal, case-insensitive by default. No whole-word, glob, or multiline search.
- **Caps:** file read size (256 KiB default), lines per read (500 default), tree scan (5000 entries), search scan (2000 files / 200 matches), visible changed files (20), log entries (5000 per operation), retained operations (200). Hitting a cap returns a truncation flag or error with a hint, not silent partial results labeled complete.
- **Filtering:** `.git`, dependencies, build output, caches, virtualenvs, `.env*` (except templates), private keys, credential stores, and `.freebuffignore` matches are blocked or skipped. Symlinks are never followed. Tree and search may omit files you can read locally.
- **Git:** status and commit history only. No diff, blame, branch, commit, push, or checkout tools. Git must be installed; repositories with no commits return `GIT_UNAVAILABLE` for history. Git operations run in the project directory and can be affected by repository configuration (including filters).
- **Redaction limits:** regex redaction cannot detect every secret. `.freebuffignore` is advisory and not an OS-level protection.

## 6. No arbitrary shell or filesystem access

By design, the MCP surface has no "run command" or "read any path" tool; agent runs are the only execution path. Requests to inspect files outside workspace roots, follow symlinks out of a project, or use absolute paths fail. If you need general terminal access, use a local terminal or a dedicated shell MCP server with its own access controls.

## 7. Authentication and multi-user limits

- **One owner:** OAuth has a single shared owner password and subject `owner`. There are no user accounts, roles, per-project permissions, or tenant isolation. The owner approves the scopes shown on the consent page; if a client omits `scope`, all enabled `FREEBUFF_MCP_OAUTH_SCOPES` are requested. Run separate server instances for separate trust boundaries.
- **No static API keys in ChatGPT:** OpenAI's ChatGPT custom MCP auth supports OAuth or no auth. This server never exposes anonymous `/mcp`, so ChatGPT depends entirely on OAuth. Static tokens are for Claude and other clients.
- **ChatGPT availability:** custom MCP connections are limited by OpenAI plan, workspace settings, roles, and rollout. At the time of writing, OpenAI help lists them for ChatGPT Business and Enterprise/Edu customers on web only (not mobile); on Business only admins and owners create and publish, and on Enterprise/Edu admins grant creation permission via RBAC. Exact UI labels change; availability is outside this project's control.
- **OAuth implementation scope:** authorization code + PKCE S256, rotating refresh tokens, dynamic client registration for public clients, resource metadata. Not implemented: Client ID Metadata Documents (CIMD), client secrets, mTLS, OIDC ID tokens, token introspection/revocation endpoints, consent screens listing per-client grants, per-client revocation, user registration or password reset. Clients that require CIMD and cannot use DCR or a predefined client cannot connect.
- **In-memory items:** OAuth authorization codes and rate-limit counters, confirmation tokens, and MCP sessions live in memory. A restart drops them. Access and refresh tokens, and dynamic client registrations, survive in `oauth.json`. Pending confirmation tokens are capped at 500 (oldest evicted); rate-limit maps are bounded.
- **Password rotation:** changing `FREEBUFF_MCP_OAUTH_PASSWORD` affects only future approvals. Remove `oauth.json` to revoke existing OAuth tokens.
- **Rate limiting:** consent failures are limited to 20 per 15 minutes per socket IP, dynamic client registration to 30 per 15 minutes per socket IP, and dynamic clients to 200 (oldest unused evicted; active clients preserved). Behind a reverse proxy these are shared buckets because proxy headers are not trusted. There is no general HTTP request rate limiter, and the active-client cap can still return `503` if all 200 clients hold tokens or pending codes.
- **Reverse proxy:** the server does not terminate TLS. It must be deployed behind HTTPS for ChatGPT and remote clients.
- **stdio trust:** the local stdio principal has all three scopes by default. Set `FREEBUFF_MCP_SCOPES=read` to make it read-only.

## 8. MCP feature limits

- Only MCP **tools** (15) and **resources** (status, projects, files) are provided. No prompts, sampling, elicitation, completions, logging protocol, or subscriptions.
- **Transport:** HTTP mode serves Streamable HTTP at `/mcp`. A legacy HTTP+SSE endpoint (`/sse`) is not implemented; clients that only speak the old SSE transport cannot connect. stdio is the other transport.
- Resource subscriptions and change notifications are not implemented. Clients poll resources or call tools.
- Cursors are opaque offsets into a re-evaluated sorted list. If files or projects change between pages, items can be missed or repeated.
- Tool errors use `isError: true` result envelopes rather than JSON-RPC protocol errors, except SDK-level validation errors and resource errors.
- Cancellation of a tool call does not cancel an already started agent operation; call `freebuff_cancel_operation`.

## 9. Platform and deployment limits

- Tested only on Linux with Node v24.22.1 (the package requires Node 22 or newer; Node 22 itself was not exercised). Windows-specific behavior (junctions, drive paths, symlinks, Git quoting) follows the code's cross-platform handling but was not verified in a live Windows environment.
- Docker image and Compose file were authored but not built or run in the build environment (no Docker available).
- Health endpoint is a liveness response; it does not probe the Codebuff backend or Git.
- No built-in backup, metrics, tracing, or centralized log shipping. Logs are JSON lines on stderr.
- The package is not published to npm; use source, `npm pack`, or a container image you build.

## 10. Client verification limits

Protocol compatibility was tested with the official MCP SDK clients over real stdio and Streamable HTTP. The connector was not connected to a live Claude Desktop, Claude Code, or ChatGPT account during this build. Follow the manual checklist in [TESTING.md](TESTING.md) before relying on a specific client in production.

## 11. What would change these limitations

If Freebuff publishes a supported project API, headless CLI, or OAuth scopes for Cloud, a new backend adapter can expose those capabilities behind the existing tool layer. Until then, this connector stays within what is documented and verifiable today.
