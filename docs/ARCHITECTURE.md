# Architecture

## Design goals

- Keep MCP protocol code separate from project, file, auth, and agent logic.
- Expose only capabilities that can be implemented reliably today.
- Make side effects explicit through scopes, annotations, and confirmation tokens.
- Never trust paths, project IDs, cursors, OAuth parameters, or tool arguments without validation.

## High-level view

```text
Claude Desktop / Claude Code / ChatGPT / other MCP clients
        │
        │  stdio (local process)  or  Streamable HTTP + Bearer/OAuth
        ▼
┌──────────────────────────────────────────────────────────────┐
│ Transport layer                                              │
│  src/stdio.ts            stdio JSON-RPC via official SDK     │
│  src/http/server.ts      /mcp, /healthz, Host/Origin, sessions│
│  src/auth/oauth-http.ts  /oauth/*, /.well-known/* metadata   │
└──────────────────────────────────────────────────────────────┘
        │  authenticated Principal { subject, scopes, credentialId }
        ▼
┌──────────────────────────────────────────────────────────────┐
│ MCP layer                                                    │
│  src/mcp/server.ts       tool schemas, annotations, results   │
│  src/mcp/resources.ts    freebuff:// resources               │
│  src/scopes.ts           read / write / run enforcement      │
└──────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────┐
│ Business services                                            │
│  ProjectService    registry, workspace roots, archive state  │
│  FileService       tree, reads, search, ignore + redaction   │
│  git.ts            status and history via execFile           │
│  ConfirmationService  short-lived single-use tokens          │
│  OperationService  background runs, logs, cancel, timeouts   │
│  OAuthService      codes, access/refresh tokens, DCR clients │
└──────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────┐
│ Integration boundaries                                       │
│  Local filesystem under FREEBUFF_WORKSPACE_ROOTS only        │
│  Git CLI (no shell)                                          │
│  AgentBackend → CodebuffAgentBackend → @codebuff/sdk         │
│  State files under FREEBUFF_STATE_DIR (mode 0600/0700)       │
└──────────────────────────────────────────────────────────────┘
```

## Source map

| Path | Responsibility |
| --- | --- |
| `src/index.ts` | CLI entry: `stdio` or `http`, help/version, signals, redirect logs to stderr |
| `src/config.ts` | Environment parsing and validation; no hard-coded project paths |
| `src/context.ts` | Builds services, resolves bearer tokens to a principal |
| `src/errors.ts` | Stable error codes and envelope shape |
| `src/scopes.ts` | `read`, `write`, `run` definitions and checks |
| `src/redact.ts` | Secret redaction and safe summaries |
| `src/core/projects.ts` | Workspace scanning, registry persistence, create/update/archive |
| `src/core/files.ts` | `.freebuffignore`, sensitive-file policy, tree, read, search |
| `src/core/git.ts` | Git status and history with fixed arguments, no shell |
| `src/core/confirmations.ts` | Credential-bound confirmation tokens |
| `src/core/agent/backend.ts` | Agent backend interface and result types |
| `src/core/agent/sdk-backend.ts` | `@codebuff/sdk` adapter, event mapping, redaction |
| `src/core/operations.ts` | Persisted operation state, logs, cancellation, timeouts |
| `src/core/status.ts` | Shared connector status builder for tools and resources |
| `src/auth/tokens.ts` | Hashed static bearer token lookup |
| `src/auth/oauth.ts` | OAuth 2.1 service: DCR, authorize validation, PKCE, tokens |
| `src/auth/oauth-http.ts` | OAuth HTTP endpoints, metadata, consent page, rate limit |
| `src/mcp/server.ts` | 15 tool definitions and uniform error handling |
| `src/mcp/resources.ts` | MCP resources for status, projects, and files |
| `src/http/server.ts` | Node HTTP server, Streamable HTTP sessions, middleware |

## Project model

- A configured **workspace root** has an `id`, `name`, and canonical absolute `path`.
- A **project** is an immediate, non-hidden, non-symlink child directory of a root.
- The **project ID** is a stable slug such as `my-app`. Collisions get numeric suffixes and the mapping is stored in `projects.json`.
- `project.name` and `project.description` are connector metadata. Renaming does not move the directory.
- Archiving sets `archivedAt` in connector metadata. It does not delete files. Archived projects stay readable but cannot start agent runs until restored.
- Folders added to or removed from a workspace root are reflected the next time the registry is reconciled.

## State layout

`FREEBUFF_STATE_DIR` (default `~/.freebuff-mcp`) is created with mode `0700`. Files are written atomically with mode `0600`.

```text
$FREEBUFF_STATE_DIR/
├── projects.json          Project metadata and ID mapping
├── operations.json        Operation records (running ops become interrupted after restart)
├── oauth.json             Dynamic clients, hashed OAuth access and refresh tokens
└── operations/
    └── op_<id>.jsonl      Redacted operation log entries
```

- No credentials are stored in these files.
- OAuth stores only SHA-256 hashes of tokens. Authorization codes live in memory only.
- Confirmation tokens live in memory only and expire after five minutes.
- The project registry does not store absolute paths; it stores `rootId` and `dirName`, so moving a whole workspace root does not break it.

## Agent execution lifecycle

1. Client calls `freebuff_start_agent_run` with `run` scope.
2. Server checks backend configuration, project existence, archive state, prompt size, step limit, timeout, and concurrency limit.
3. Operation record is persisted as `running`; tool returns immediately with `operationId`.
4. In-process `OperationService` calls `CodebuffAgentBackend.run()` with the project's canonical directory, `agent: "base"`, the prompt, max steps, timeout, and an `AbortController` signal. Connector secrets were removed from `process.env` when the context was created, so terminal commands spawned by the SDK do not inherit them.
5. SDK events are mapped to a small safe log vocabulary. Internal reasoning deltas are dropped; tool calls are summarized, not stored with full inputs.
6. On completion, cancellation, timeout, or failure, the result/error is redacted, capped, logged, and persisted.
7. If the process stops while an operation is `running`, the next process marks it `failed` with `OPERATION_INTERRUPTED`.

Cancellation is cooperative and asynchronous: the server aborts the SDK signal, then records `cancelled` when the backend returns. Partial file edits are possible; callers should inspect Git status after cancelling.

## Transport details

### stdio

- Uses the official `StdioServerTransport`.
- Stdout is reserved for JSON-RPC. All console and SDK output is redirected to stderr.
- The local process is one principal (`local-stdio`) with scopes from `FREEBUFF_MCP_SCOPES` (default `read,write,run`).
- Client disconnect closes stdin; the server shuts down active operations and exits.

### Streamable HTTP

- Endpoint: `/mcp`. Health: `GET /healthz`.
- Stateful sessions use `mcp-session-id`. A session created with a static token is bound to that token's SHA-256 hash. A session created with OAuth is bound to the OAuth client ID, so a refreshed access token from the same client keeps the session. A different static token or OAuth client presenting the same session ID gets `403`.
- Idle sessions close after 30 minutes; at most 200 sessions are kept.
- `Host` must match loopback, the configured host, `FREEBUFF_MCP_PUBLIC_URL`, or `FREEBUFF_MCP_ALLOWED_HOSTS`; otherwise `421`.
- `Origin`, if present on `/mcp`, must match the public origin or a local origin; otherwise `403`.
- Request bodies are capped by `FREEBUFF_MCP_MAX_BODY_BYTES` (default 1 MiB).
- A new server instance is created per session, with the authenticated principal captured in its handlers. There are no cross-session server objects.

## Error model and logging

- Tool failures are returned as normal MCP tool results with `isError: true` and a JSON envelope. Unknown tool names and schema violations are handled by the MCP SDK and produce validation errors.
- Unexpected exceptions are logged with details, but clients receive only `INTERNAL_ERROR` and a generic message.
- Logs are JSON lines on stderr: tool name, subject, outcome, error code, duration; HTTP method, path without query, status, duration. Tokens, passwords, prompts, file contents, and tool inputs are never logged.

## Extending the connector

- Add a new backend by implementing `AgentBackend` in `src/core/agent/` and passing it to `createContext`. Keep the tool layer unchanged.
- Add a new tool in `src/mcp/server.ts`, give it a Zod schema, an annotation set, a scope, and use `safely()` so scope checks, logging, and envelopes stay consistent.
- If a future official Freebuff project API appears, add a cloud project service behind the same tool contracts. Do not call undocumented `/api/v1/*` routes.
