# Troubleshooting

Start by reading the server's stderr. Logs are JSON lines. Set `FREEBUFF_MCP_LOG_LEVEL=debug` for more detail, then restart. Never paste tokens, passwords, or API keys into an issue or chat.

Useful checks:

```bash
node dist/index.js --version
node dist/index.js --help
curl -s http://127.0.0.1:8787/healthz
curl -s https://mcp.example.com/.well-known/oauth-protected-resource/mcp
```

## Startup and configuration

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Invalid configuration: FREEBUFF_WORKSPACE_ROOTS must be valid JSON` | Single quotes, shell escaping, or unquoted JSON in the client config | In shell use single quotes around JSON: `'["/abs/path"]'`. In JSON client configs escape the inner quotes: `"[\"/abs/path\"]"`. |
| `workspace root must be an absolute path` | Relative path given | Use an absolute canonical path. `~` is not expanded inside JSON. |
| `HTTP transport requires authentication` | No static tokens and no OAuth configured | Set `FREEBUFF_MCP_AUTH_TOKENS`/`_FILE` and/or both `FREEBUFF_MCP_PUBLIC_URL` and `FREEBUFF_MCP_OAUTH_PASSWORD`. |
| `FREEBUFF_MCP_PUBLIC_URL is required when OAuth is enabled` | Password set without public URL | Set the public HTTPS origin, for example `https://mcp.example.com`. |
| `OAuth password must be at least 12 characters` | Short consent password | Use a longer password from a password manager. |
| `FREEBUFF_MCP_PUBLIC_URL must be an https origin` | HTTP URL for a non-loopback host, or URL with a path | Use `https://host` with no trailing path. Loopback HTTP is allowed for local development. |
| `Each token must be at least 32 characters` | Weak token in token JSON | Generate with `openssl rand -hex 32`. |
| `Unknown scope` | Typo in a token's `scopes` or `FREEBUFF_MCP_SCOPES` | Use only `read`, `write`, `run`. |
| Process exits silently in desktop client | Config file JSON invalid, or `node` not found by GUI app | Check JSON syntax; use absolute path to Node; check client's MCP log files. |
| `Cannot find module dist/index.js` | Not built, or wrong path | Run `npm run build`; use absolute path to `dist/index.js`. |

## Claude Desktop and Claude Code

| Symptom | Cause | Fix |
| --- | --- | --- |
| Server entry is ignored in Claude Desktop | Remote-style fields (`url`, `headers`) placed in `claude_desktop_config.json`, or invalid JSON | Local desktop config accepts stdio servers only. Use a separate remote connector entry for HTTP. |
| Tools do not appear | App not fully restarted, build missing, or process crashed | Quit and reopen the app; run the same command manually with the same env; inspect stderr. |
| `node: command not found` | GUI PATH differs from shell PATH | Use the absolute path to the Node 22 binary in `command`. |
| `claude mcp add` fails or creates wrong args | `--env` consumes the following token as another `KEY=value` | Put `--transport stdio` between the `--env` flags and the server name as shown in [CLIENTS.md](CLIENTS.md). |
| Remote connector in Claude Desktop cannot reach `http://127.0.0.1:8787/mcp` | Anthropic's cloud connectors cannot reach your localhost | Use a public HTTPS deployment, or bridge locally with `npx mcp-remote` as described in [CLIENTS.md](CLIENTS.md). |
| Claude Code HTTP server returns `401` | Missing/wrong header, or token removed from server config | Check `claude mcp get <name>` and the server's `FREEBUFF_MCP_AUTH_TOKENS`. Restart server after token changes. |
| Suddenly `404` on every call | MCP session expired (30 minutes idle) or server restarted | Reconnect or run `/mcp` to reconnect. New `initialize` creates a new session. |

## HTTP and OAuth

| Status / symptom | Cause | Fix |
| --- | --- | --- |
| `401` with `WWW-Authenticate` | Missing, malformed, expired, or unknown bearer token | Reconnect or re-authorize. Static tokens do not expire. OAuth access tokens expire after 1 hour. |
| `403` "not authorized for this session" | A different token tried to reuse an existing `mcp-session-id` | Start a new session with the new token. |
| `403` from Origin check | Browser `Origin` not allowed | Use the public origin or a loopback origin; non-browser MCP clients normally omit `Origin`. |
| `404` from `/mcp` with session ID | Unknown/expired session | Re-initialize without the old session ID. |
| `413` | Request body exceeds `FREEBUFF_MCP_MAX_BODY_BYTES` | Send smaller payloads (for example shorter prompts or smaller paging limits) or raise the limit. |
| `421` "Invalid Host header" | Reverse proxy rewrote/stripped `Host`, or custom hostname not listed | Forward original `Host`; add the hostname to `FREEBUFF_MCP_ALLOWED_HOSTS`. |
| `429` on consent form | 20 wrong owner passwords in 15 minutes from this IP | Wait 15 minutes. Behind a reverse proxy all users share the proxy IP. |
| `429` on `/oauth/register` | More than 30 client registration attempts in 15 minutes from this IP | Wait 15 minutes. Behind a reverse proxy all users share the proxy IP. Normal clients register once and reuse the client ID. |
| `503 temporarily_unavailable` on `/oauth/register` | All 200 dynamic client slots belong to clients that have tokens or pending codes, so none can be evicted | Wait for tokens/codes to expire, remove `oauth.json` and restart to clear all clients and tokens, then reconnect clients. |
| `invalid_redirect_uri` at registration/authorize | Redirect host not in allowlist or URI not exactly registered | Use a client with a standard redirect; add the host to `FREEBUFF_MCP_OAUTH_REDIRECT_HOSTS` if it is trusted. |
| `invalid_client` / unknown `client_id` | Server OAuth state was reset, or a client used a pre-registered/CIMD identity instead of dynamic registration | Reconnect so the client registers again at `/oauth/register`. For Claude connectors, choose automatic/dynamic client registration (DCR); this server does not advertise CIMD. |
| `invalid_scope` (for example "offline_access alone grants no access") | Authorization request asked only for `offline_access`, or asked for a scope not enabled in `FREEBUFF_MCP_OAUTH_SCOPES` | Request at least one enabled scope (`read`, `write`, `run`) or omit `scope` to request all enabled scopes. |
| `invalid_resource` | Client requested a resource other than `${publicUrl}/mcp` | Make sure `FREEBUFF_MCP_PUBLIC_URL` is exactly the origin the client uses, with https and no path/trailing slash. |
| `invalid_grant` on refresh | Refresh token expired, was already rotated, server OAuth state was reset, or the public URL changed | Remove the plugin/connection and authorize again. If `oauth.json` was deleted or the public URL changed, this is expected. |
| Consent page shows unstyled text or buttons do nothing | HTML is intentionally JS-free; browser blocked form submission or reverse proxy stripped headers | Submit the form normally. If a proxy adds CSP/header conflicts, test directly against loopback first. |
| ChatGPT cannot connect over public URL | DNS, firewall, TLS certificate, or wrong URL | From another network run `curl -v https://mcp.example.com/healthz` and the metadata endpoints. URL must end in `/mcp` and use HTTPS on 443. |
| ChatGPT auth screen never appears | Server returned no `401` challenge or metadata unreachable | Confirm unauthenticated `POST /mcp` gets `401` with `WWW-Authenticate: Bearer resource_metadata="https://.../.well-known/oauth-protected-resource/mcp"`. Check that `FREEBUFF_MCP_PUBLIC_URL` matches the public host exactly. |
| ChatGPT says custom MCP servers are unavailable | Plan, workspace, or role restrictions | Check OpenAI's current help article. Custom MCP connections are currently for Business and Enterprise/Edu on ChatGPT web; Business admins/owners create and publish, and Enterprise/Edu admins grant creation permission via RBAC. Workspace policies and Lockdown may block custom servers. |
| ChatGPT connected before but loses access after about an hour | Refresh token was not issued or not accepted | This connector always issues rotating refresh tokens and advertises `offline_access`. Check that `oauth.json` is writable and persistent across restarts. In ChatGPT, remove and re-add the connection so it fetches current metadata. |
| Tools list changes after refresh but calls fail | Client session holds an old token, old session ID, or old tool snapshot | On `chatgpt.com/plugins`, select **Refresh** on the connection, then start a new conversation. Workspace admins can also refresh the tool list from workspace app settings. Restart the connector after changing scopes or tool definitions. |

OAuth flows can fail if the system clock is wrong; tokens and codes use wall-clock time.

## Tools and scopes

| Envelope error | Meaning | Fix |
| --- | --- | --- |
| `FORBIDDEN` | Credential lacks the tool's scope | Grant scope in static token config, `FREEBUFF_MCP_OAUTH_SCOPES`/approved scopes, or `FREEBUFF_MCP_SCOPES` for stdio. |
| MCP validation error `-32602` / `Input validation error` | Unknown field, wrong type, out-of-range value, extra property | Match the schema in [TOOLS.md](TOOLS.md). Inputs are strict. |
| `VALIDATION_ERROR` on search | Empty or whitespace-only query, or path outside project | Use a non-empty literal query; path must be project-relative. |
| `INVALID_CURSOR` | Cursor edited, from another query/list, or malformed | Restart pagination without `cursor`. |
| `NOT_FOUND` | Unknown project ID, workspace ID, path, or operation | Refresh with `freebuff_list_projects`. IDs can change if a folder is renamed outside the connector. |
| `CONFLICT` | Folder with the slug already exists | Choose a different `slug` or use the existing project. |
| `WORKSPACE_NOT_CONFIGURED` | No workspace roots | Set `FREEBUFF_WORKSPACE_ROOTS` and restart. |
| `LIMIT_EXCEEDED` | Maximum concurrent runs reached, or prompt-level limit | Wait for a run to finish/cancel, raise `FREEBUFF_AGENT_MAX_CONCURRENT` if appropriate, or shorten request. |
| `INTERNAL_ERROR` | Unexpected server exception | Inspect server stderr for the stack trace. Details are hidden from clients by design. |

## Agent runs

| Error / symptom | Cause | Fix |
| --- | --- | --- |
| `AGENT_BACKEND_NOT_CONFIGURED` | `CODEBUFF_API_KEY` not set, empty, or SDK failed to load | Set the key in the server environment and restart. Run `npm ci` so `@codebuff/sdk` is installed. |
| Run fails quickly with `AGENT_RUN_FAILED` | Key rejected, no API credits, model/network error, SDK returned an error result | Read `error.message` and `error.hint`, check the key at <https://codebuff.com/api-keys>, account credits, and outbound network access to the Codebuff service. |
| `PROJECT_ARCHIVED` | Project archived | Restore it using confirmation flow. |
| `OPERATION_NOT_CANCELLABLE` | Run already succeeded, failed, timed out, or was cancelled | Poll `freebuff_get_operation` first. |
| Status stays `running` but nothing happens | SDK retrying or long model call; check log | Read `freebuff_get_operation_log`; wait until `timeoutAt`; cancel if needed. |
| `timed_out` with `AGENT_TIMEOUT` | Run exceeded timeout | Increase `timeoutSeconds` up to `FREEBUFF_AGENT_MAX_TIMEOUT_MS`, simplify task, or raise step limit. Check partial edits in Git. |
| `failed` with `OPERATION_INTERRUPTED` after restart | Server process stopped while run was active | Start a new run; review Git status for partial changes from the interrupted run. |
| `result.text` ends with a truncation notice / `truncated: true` | Result exceeded 8000 characters | Ask the agent for a shorter summary in a follow-up run, or inspect files it changed. |
| Every run returns `AGENT_RUN_FAILED` mentioning credentials or 401 | Freebuff login token used instead of a Codebuff API key | Use a `CODEBUFF_API_KEY` (`cb_...` or key format from codebuff.com/api-keys). Freebuff session tokens are not supported by the SDK (issue #947). |
| Log contains no internal reasoning | By design | Reasoning deltas are not stored. Only status, text, summarized tool activity, subagent events, finish, and errors are logged. |
| Could not verify real agent behavior in this build | No live key in build environment | Follow the live checklist in [TESTING.md](TESTING.md). |

## Files, search, and Git

| Error | Cause | Fix |
| --- | --- | --- |
| `FILE_BLOCKED` | Sensitive file/path, `.freebuffignore` match, or symlink | Open those files locally yourself. `.env.example`, `.env.sample`, `.env.template` are allowed. |
| `FILE_TOO_LARGE` | Over `FREEBUFF_MAX_FILE_BYTES` | Use `freebuff_search_project` to find lines, or raise the limit and restart (memory risk). |
| `BINARY_FILE` | NUL bytes or invalid UTF-8 | Use project tools locally; the connector reads text only. |
| `Path is invalid` / `VALIDATION_ERROR` | Absolute path, `..`, NUL, backslash traversal, or path outside project | Use paths relative to the project root. |
| `GIT_UNAVAILABLE` | Folder is not a Git repository, has no commits, or Git binary missing | Run `git init`/make a commit, or install Git and restart. |
| Tree or search looks incomplete | Scan caps or filters | Check `scanTruncated`, narrow `path`, adjust `depth`, or raise limits. Remember `.freebuffignore`, hidden folders, symlinks, binaries, and blocked folders are skipped. |
| A sensitive file was committed and appears in history subjects | Commit metadata is repository-controlled | Never commit secrets; rewriting history is outside the connector. |
| Windows path or symlink surprises | Junctions and reparse points may behave differently | Keep project paths ASCII and simple on Windows; report reproducible issues with OS details. |

## State and operations

| Symptom | Cause | Fix |
| --- | --- | --- |
| Project IDs changed | Folder renamed/removed outside the connector, then rediscovered | Use the new ID from `freebuff_list_projects`. Display names survive only if IDs match. |
| Operation history is older than expected | Retention limited by `FREEBUFF_MAX_OPERATIONS` and log cap | Increase limits before running, or export results you need. |
| `EACCES` on state or workspace | Service user lacks write permission | Fix ownership/permissions; in Docker use uid 10001 or `--user`. |
| State JSON corrupted or unreadable | Disk issue or manual editing | Stop server, back up the file, remove or fix it. OAuth clients must re-register if `oauth.json` is removed; operations/project metadata resets are re-discovered from folders. |
| `EADDRINUSE` | Port already used | Change `FREEBUFF_MCP_PORT` or stop the other process. |

## Docker

| Symptom | Cause | Fix |
| --- | --- | --- |
| Container is healthy but tools get `WORKSPACE_NOT_CONFIGURED` or empty project list | Mount missing or folder mounted at the wrong path | Workspace path inside the container must match `FREEBUFF_WORKSPACE_ROOTS` (default `["/workspaces"]`). Only immediate subfolders are projects. |
| `EACCES` creating projects or writing state | Host directories owned by another uid | `chown -R 10001:10001` the mounts, or run with matching `--user`. |
| Health check fails | Server refused to start due to auth config | Run `docker compose logs`; check required environment variables. |
| OAuth redirect points to wrong host | `FREEBUFF_MCP_PUBLIC_URL` wrong or includes path | Use the exact public origin. |

If a problem is not covered here, reproduce it with `FREEBUFF_MCP_LOG_LEVEL=debug`, capture the relevant stderr lines with secrets removed, and include the transport, client, and command used.
