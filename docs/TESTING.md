# Testing and Verification

## Commands

```bash
npm ci
npm run check
```

`npm run check` runs:

1. `npm run typecheck` — `tsc --noEmit` over `src/` only. Test files are transpiled by Vitest and are not typechecked by this command.
2. `npm run pretest` — `npm run build`, producing `dist/` and executable `dist/index.js`.
3. `npm test` — Vitest, single run, Node environment, 20-second timeout per test and hook (configured in `vitest.config.ts`).

Focused runs:

```bash
npm test -- tests/security.test.ts
npm test -- tests/http-oauth.test.ts
npx vitest run -t "cancels"
```

Last result in the build environment (2026-12-16, Linux, Node v24.22.1): typecheck passed, build passed, **7 test files, 58 tests passed**. The package requires Node 22 or newer; tests were run on Node 24, not specifically on Node 22.

## What the automated suite covers

| File | Tests | Coverage |
| --- | --- | --- |
| `tests/stdio.test.ts` | 5 | Help/version output; real child-process stdio server with the official MCP SDK client: initialization, capabilities, `tools/list` (15 tools), `resources/list`, `resources/read`, connector status; projects persist across disconnect/reconnect; stdio scopes enforced; invalid parameters return an MCP validation error without crashing the transport. |
| `tests/projects.test.ts` | 7 | Connector status does not expose credentials; create project with Git init and `main` branch, read it back, update metadata without moving the folder; duplicate folder and invalid input rejection; project pagination, invalid cursors, unknown workspace; auto-discovery and removal of folders; single-use credential-bound archive/restore confirmation (mismatched action, reuse, archived run block); status and errors with no workspace roots. |
| `tests/inspection.test.ts` | 7 | Filtered paginated tree with depth; line-range reads, redaction, validation of line counts; blocking sensitive files, `.freebuffignore` paths, symlinks, traversal, binaries, invalid UTF-8, oversized files, directories, missing files; literal search with pagination, case sensitivity, path scoping, redacted previews, blocked files skipped, blank-query rejection; Git status/history/pagination and hidden changed paths omitted; non-Git behavior; status/project/file resources including blocked file errors. |
| `tests/operations.test.ts` | 8 | Start run returns immediately, completes asynchronously, redacts prompt preview/log/result, records structured events; log pagination; backend failures with redacted error and hint; cancel running operation, log entry, second cancel rejected, unknown operation; service-level timeout marks `timed_out` (`AGENT_TIMEOUT`); concurrency limit and slot release; backend-not-configured status and error; restart recovery marks running operations `OPERATION_INTERRUPTED`. |
| `tests/http-oauth.test.ts` | 12 | Health, missing/bad credentials, bad `Host` and `Origin`; official MCP HTTP client with static bearer token; per-token scopes and session-credential binding for static tokens; OAuth metadata and dynamic client registration; full authorization-code + PKCE flow with consent HTML escaping/CSP, wrong password `401`, wrong PKCE verifier invalidating the code, scope echo, refresh rotation and old-refresh rejection, resource mismatch on refresh, OAuth MCP client call; refreshed access token keeps the existing MCP session while a different OAuth client gets `403`; an `offline_access`-only scope request is rejected; unused dynamic clients are evicted at the cap and registration returns `503` when all slots are active; registration throttle (`429`); insufficient-scope challenge with `error_description`; consent throttle (`429`); access/refresh token expiry. |
| `tests/sdk-backend.test.ts` | 6 | Mocked `@codebuff/sdk`: event mapping, documented options, final response extraction; streamed-text fallback; error output mapped to redacted failure with API-key hint for auth errors; cancellation and thrown errors; missing/unloadable SDK configuration; real installed `@codebuff/sdk` package import under Node. |
| `tests/security.test.ts` | 13 | Secret redaction for credential shapes, ordinary prose left unchanged, structured secret fields and safe summaries; safe path normalization and traversal rejection; slug creation; sensitive path classification; HTTP config rejection without auth; OAuth config validation (public URL, password length, HTTPS); static token validation and token file loading; workspace root and numeric limit validation; connector secrets removed from `process.env` after `createContext` while config keeps them; confirmation token binding, expiry, and cap eviction. |

Auxiliary files: `tests/helpers.ts` builds temporary workspaces, seeds a Git repository, creates contexts and an MCP client pair, and provides a scripted fake agent backend. The exact test names are listed by `npx vitest run --reporter=verbose`.

## Real versus simulated

**Real in tests:**

- The MCP server and official `@modelcontextprotocol/sdk` client over stdio, using a spawned Node child process.
- The HTTP server over TCP on `127.0.0.1` with the official SDK Streamable HTTP transport, real `fetch` requests for OAuth, HTML form posting, and redirects.
- Filesystem operations, Git CLI invocations, state files, confirmation tokens, redaction, pagination, path checks.
- The real `@codebuff/sdk` package import.

**Simulated in tests:**

- Agent model execution. `tests/operations.test.ts` uses a fake `AgentBackend` to exercise the operation lifecycle deterministically. `tests/sdk-backend.test.ts` mocks the SDK module to verify event mapping and error handling. No request is sent to the Codebuff backend.
- Client applications. Claude Desktop, Claude Code, and ChatGPT are not launched. Compatibility is verified at the protocol level (initialize, tool/resource discovery, validation errors, OAuth, Streamable HTTP responses), not through their UIs.

## Not tested live

The following require credentials or accounts not available in the build environment:

1. A real `freebuff_start_agent_run` end-to-end against the Codebuff service with a valid `CODEBUFF_API_KEY`, including billing, model behavior, real tool events, timeout during a real run, and cancellation during a real run.
2. Importing this server in Claude Desktop or Claude Code and using it in a conversation.
3. Connecting it to Claude Desktop's custom connector UI or Claude Code OAuth flow.
4. Connecting it from ChatGPT, including ChatGPT's exact DCR request, consent redirect, refresh behavior, and plugin review flow.
5. `docker build` and `docker compose up` (Docker was not available in the build environment) and running health checks in the container.
6. Windows-specific path, symlink, and Git behavior. The code handles Windows paths and tests run platform-neutral logic, but the suite ran on Linux.

These are stated again in [LIMITATIONS.md](LIMITATIONS.md).

## Manual verification checklist for a real environment

### 1. Connector smoke test

```bash
npm run check
node dist/index.js --version
FREEBUFF_WORKSPACE_ROOTS='["/absolute/path/projects"]' node dist/index.js stdio
```

A quick MCP handshake using the SDK's stdio client is already covered by tests. For a live check, configure your client and call `freebuff_get_connector_status`; confirm `capabilities.agentRuns` is true only when `CODEBUFF_API_KEY` is set.

### 2. Live agent run

Use a disposable Git repository with no secrets:

1. Set `CODEBUFF_API_KEY` and `FREEBUFF_WORKSPACE_ROOTS` to its parent folder.
2. Call `freebuff_start_agent_run` with a small prompt, for example: `Create hello.txt containing "hello" and nothing else. Do not run commands.`
3. Poll `freebuff_get_operation` every 5–10 seconds; read `freebuff_get_operation_log`.
4. Confirm `status: "succeeded"`, `result.text`, and that `hello.txt` exists with the expected content.
5. Check that the prompt preview and log entries contain no secrets.
6. Test `freebuff_cancel_operation` on a longer prompt and confirm the status becomes `cancelled`.
7. If the run fails, inspect `error.code`, `error.message`, `error.hint` (when present), and server stderr. Common causes are an invalid key, exhausted credits, or network restrictions. To check the environment scrub, start the server with a dummy key and verify server stderr never prints it and that an agent command like `env` does not show `CODEBUFF_API_KEY`, static-token variables, or `FREEBUFF_MCP_OAUTH_PASSWORD`.

### 3. Claude Desktop (local stdio)

1. Add the config from [CLIENTS.md](CLIENTS.md) and restart the app.
2. Confirm the Freebuff tools appear.
3. Call `freebuff_list_projects` and `freebuff_read_file` through the UI.
4. Confirm write and run tools show confirmation prompts.

### 4. Claude Code

1. `claude mcp add --transport stdio ...` as shown in [CLIENTS.md](CLIENTS.md), or use the remote HTTP command with a static token.
2. `claude mcp list` should show the server connected.
3. In a session, run `/mcp` and verify 15 tools and 3 resource kinds.
4. For remote static-token mode, initialize a session with the bearer token and verify a wrong token gets `401`.
5. For remote OAuth mode, choose dynamic client registration (DCR) if Claude asks how to identify the client (this server does not support CIMD), complete the consent page, and confirm a refreshed access token from the same client keeps the MCP session.

### 5. ChatGPT

1. Deploy the HTTP server behind public HTTPS with OAuth enabled and a test workspace containing a disposable project.
2. Add the custom MCP server at `chatgpt.com/plugins` with URL `https://your-host/mcp` and OAuth.
3. Complete consent with the owner password; verify the consent page names the client, resource, and scopes.
4. Check server logs: `/oauth/register` and `/oauth/token` should return success, and `/mcp` should show authenticated tool calls.
5. Ask ChatGPT to list projects and read a harmless file; confirm no write happens without confirmation.
6. Approve a harmless project creation or a small agent run on a disposable project and check the result.
7. Remove the plugin and revoke state by deleting `oauth.json` and restarting if you used a test deployment.
