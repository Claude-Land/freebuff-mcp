# MCP Tools, Schemas, Resources, and Errors

## Conventions

- **Tool names** start with `freebuff_` so models can find them easily.
- **Inputs** are strict JSON objects validated with Zod. Unknown fields and wrong types are rejected. The MCP SDK reports schema violations as tool errors (`isError: true`) with an `Input validation error` message.
- **Success envelope:** `{ "ok": true, "data": { ... } }` in both `structuredContent` and the text content.
- **Error envelope:** `{ "ok": false, "error": { "code": "...", "message": "...", "hint"?: "...", "details"?: {...} } }` with `isError: true`. `INTERNAL_ERROR` never includes details.
- **Pagination:** list results include `page: { limit, returned, total?, hasMore, nextCursor }`. Pass `nextCursor` back as `cursor`. Cursors are opaque base64url JSON; an invalid cursor returns `INVALID_CURSOR`.
- **Resource references:** project/file results include `resourceUri` or `uri` with the `freebuff://` scheme.
- **Annotations:** read tools set `readOnlyHint: true` (operation status/log reads also set `openWorldHint: true`). `freebuff_start_agent_run`, `freebuff_cancel_operation`, `freebuff_create_project`, `freebuff_update_project`, `freebuff_request_confirmation`, and `freebuff_archive_project` set `readOnlyHint: false`. `freebuff_archive_project`, `freebuff_start_agent_run`, and `freebuff_cancel_operation` set `destructiveHint: true`. Agent runs set `openWorldHint: true` because they call a hosting backend.
- **Scopes:** every tool needs `read`, `write`, or `run`. See [AUTHENTICATION.md](AUTHENTICATION.md).

## Tool summary

| Tool | Scope | Read-only hint | Destructive hint |
| --- | --- | --- | --- |
| `freebuff_get_connector_status` | `read` | yes | no |
| `freebuff_list_projects` | `read` | yes | no |
| `freebuff_get_project` | `read` | yes | no |
| `freebuff_get_project_tree` | `read` | yes | no |
| `freebuff_read_file` | `read` | yes | no |
| `freebuff_search_project` | `read` | yes | no |
| `freebuff_get_project_history` | `read` | yes | no |
| `freebuff_create_project` | `write` | no | no |
| `freebuff_update_project` | `write` | no | no |
| `freebuff_request_confirmation` | `write` | no | no |
| `freebuff_archive_project` | `write` | no | yes |
| `freebuff_start_agent_run` | `run` | no | yes |
| `freebuff_get_operation` | `read` | yes | no |
| `freebuff_get_operation_log` | `read` | yes | no |
| `freebuff_cancel_operation` | `run` | no | yes |

---

## 1. `freebuff_get_connector_status`

**Use when:** you need to know what this connector supports before planning work.

- **Input:** none.
- **Scope:** `read`.

**Output (`data`):**

```json
{
  "connector": { "name": "freebuff-mcp", "title": "Freebuff MCP Connector", "version": "1.0.0", "transport": "stdio" },
  "principal": { "subject": "local-stdio", "method": "stdio", "scopes": ["read", "write", "run"] },
  "capabilities": {
    "projectManagement": true,
    "projectInspection": true,
    "agentRuns": true,
    "destructiveActionsNeedConfirmation": true,
    "cloudProjects": false,
    "workflows": false,
    "accountOrUsage": false
  },
  "agent": {
    "configured": true,
    "backend": "@codebuff/sdk",
    "activeOperations": 0,
    "maxConcurrent": 2,
    "defaultMaxSteps": 30,
    "defaultTimeoutSeconds": 600,
    "maxTimeoutSeconds": 1800,
    "note": "Runs use the official Codebuff agent SDK with the documented API-key path. Freebuff Cloud projects are not reachable."
  },
  "workspaces": [{ "id": "projects", "name": "projects" }],
  "oauth": { "enabled": false },
  "limits": {
    "maxFileBytes": 262144,
    "maxReadLines": 500,
    "maxTreeEntries": 5000,
    "maxSearchFiles": 2000,
    "maxSearchMatches": 200,
    "maxLogEntries": 5000
  },
  "limitations": ["..."]
}
```

`hints` appears when workspace roots are missing or `CODEBUFF_API_KEY` is unset. Credential hashes, tokens, and passwords are never included. For OAuth principals, `clientId` and `clientName` are also shown.

---

## 2. `freebuff_list_projects`

**Use when:** you need project IDs or an overview of available local projects.

- **Scope:** `read`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `includeArchived` | boolean | no | `false` | Include archived projects |
| `workspace` | string (1–80) | no | all | Workspace root ID; unknown ID returns `NOT_FOUND` |
| `limit` | integer 1–50 | no | `20` | Items per page |
| `cursor` | string | no | — | `nextCursor` from the previous page |

**Output (`data`):** `{ "projects": [ProjectSummary...], "page": {...} }`

`ProjectSummary`:

```json
{
  "projectId": "my-app",
  "name": "My App",
  "description": "Short description",
  "workspace": { "id": "projects", "name": "projects" },
  "archived": false,
  "archivedAt": null,
  "createdAt": "2026-12-16T12:00:00.000Z",
  "updatedAt": "2026-12-16T12:00:00.000Z"
}
```

Sorted by display name, then ID. Hidden folders (starting with `.`), symlinks, and non-directories are not projects.

---

## 3. `freebuff_get_project`

**Use when:** you need one project's details and Git state.

- **Scope:** `read`.
- **Input:** `{ "projectId": string }` (1–80 chars).

**Output (`data`):** `{ "project": ProjectDetails, "git": GitInfo }`

`ProjectDetails` adds to `ProjectSummary`:

```json
{
  "hasAgentsMd": true,
  "hasClaudeMd": false,
  "hasFreebuffIgnore": true,
  "resourceUri": "freebuff://projects/my-app"
}
```

`GitInfo`:

```json
{
  "available": true,
  "branch": "main",
  "ahead": 0,
  "behind": 0,
  "clean": false,
  "counts": { "changed": 2, "staged": 0, "modified": 1, "untracked": 1, "conflicted": 0 },
  "changes": [{ "status": "worktree:M", "path": "src/index.ts" }],
  "changesTruncated": false,
  "lastCommit": { "shortHash": "a1b2c3d", "date": "2026-12-16T10:00:00+00:00", "author": "Ada", "subject": "Add endpoint" }
}
```

- Non-Git folders return `{ "available": false, "reason": "..." }`.
- At most 20 changed paths are listed; `changesTruncated` tells you when more exist.
- `changes[].status` values: `untracked`, `conflicted`, `staged:<X>`, or `worktree:<Y>` using Git porcelain codes.
- Sensitive files, blocked dependency/build folders, and `.freebuffignore` matches are omitted from `changes` and from `counts`. When anything was omitted this way, `hiddenChangesOmitted: true` is present. Because of that, `clean` and `counts` describe only the changes the connector may reveal; they can differ from raw `git status`.

---

## 4. `freebuff_get_project_tree`

**Use when:** you need to find files or understand folder structure.

- **Scope:** `read`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `projectId` | string | yes | — | Project ID |
| `path` | string (≤500) | no | root | Project-relative folder |
| `depth` | integer 1–5 | no | `2` | Levels to traverse |
| `limit` | integer 1–500 | no | `200` | Entries per page |
| `cursor` | string | no | — | `nextCursor` from previous page |

**Output (`data`):**

```json
{
  "projectId": "my-app",
  "path": ".",
  "entries": [
    { "path": "src", "name": "src", "type": "directory", "depth": 1 },
    { "path": "src/index.ts", "name": "index.ts", "type": "file", "depth": 2, "size": 482 }
  ],
  "page": { "limit": 200, "returned": 2, "total": 2, "hasMore": false, "nextCursor": null },
  "scanTruncated": false
}
```

**Filtering:**

- Skipped directories: `.git`, `.ssh`, `.gnupg`, `.aws`, `.freebuff`, `.freebuff-mcp`, `node_modules`, `.next`, `.cache`, `.turbo`, `.venv`, `venv`, `__pycache__`, `coverage`, `dist`, `build`.
- Skipped files: `.env` and `.env.*` (except `.env.example`, `.env.sample`, `.env.template`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `*.kdbx`, `*.secret`, exact names `credentials`, `credentials.json`, `secrets.json`, `secrets.yml`, `secrets.yaml`, `id_rsa`/`id_ed25519`/`id_ecdsa`/`id_dsa`, `.npmrc`, `.netrc`, `.pypirc`, `.htpasswd`, `.git-credentials`, and `service-account*.json`.
- Paths matching `.freebuffignore` are skipped (including `.freebuffignore` itself when ignored).
- Symlinks are skipped. Binary and large files are listed with their size; reading them returns `BINARY_FILE` or `FILE_TOO_LARGE`.
- Traversal is deterministic: directories first, then files, code-unit name order.
- When the scan reaches `maxTreeEntries` (default 5000), `scanTruncated` is true and `note` suggests narrowing the path.

---

## 5. `freebuff_read_file`

**Use when:** you need the contents of a specific text file.

- **Scope:** `read`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `projectId` | string | yes | — | Project ID |
| `path` | string (1–1000) | yes | — | Project-relative file path |
| `startLine` | integer ≥1 | no | `1` | 1-based first line |
| `lineCount` | integer 1–2000 | no | `min(200, maxReadLines)` | Server rejects values above `maxReadLines` (default 500) with `VALIDATION_ERROR` |

**Output (`data`):**

```json
{
  "projectId": "my-app",
  "path": "src/index.ts",
  "content": "export const value = 1;\nconst apiKey = \"[REDACTED]\";",
  "startLine": 1,
  "endLine": 2,
  "totalLines": 2,
  "lineCount": 2,
  "truncated": false,
  "redactions": 1,
  "sizeBytes": 54,
  "uri": "freebuff://projects/my-app/files/src/index.ts"
}
```

**Rules:**

- Only regular UTF-8 text files inside the project are readable.
- Any symlink on the path returns `FILE_BLOCKED`; `..` and absolute paths return `VALIDATION_ERROR`.
- Sensitive files return `FILE_BLOCKED` with a hint. They are never partially returned.
- `.freebuffignore` matches return `FILE_BLOCKED`.
- Files larger than `maxFileBytes` return `FILE_TOO_LARGE`; use search to find lines.
- NUL bytes or invalid UTF-8 return `BINARY_FILE`.
- Lines are returned joined with `\n`. Empty files return `content: ""`, `totalLines: 0`, `lineCount: 0`. A `startLine` beyond the end returns empty content and `truncated: false`.
- Obvious credentials are replaced with `[REDACTED]` and counted in `redactions`. Redaction is a safety net; it cannot catch every possible secret format.

---

## 6. `freebuff_search_project`

**Use when:** you need to locate a literal string without knowing the file.

- **Scope:** `read`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `projectId` | string | yes | — | Project ID |
| `query` | string (1–200) | yes | — | Literal text, not a regex |
| `path` | string (≤500) | no | project root | Limit to a folder or one file |
| `caseSensitive` | boolean | no | `false` | Exact case matching |
| `limit` | integer 1–50 | no | `20` | Matches per page |
| `cursor` | string | no | — | `nextCursor` from previous page |

**Output (`data`):**

```json
{
  "projectId": "my-app",
  "query": "hello",
  "path": ".",
  "matches": [{ "path": "README.md", "line": 3, "preview": "Hello from the project." }],
  "page": { "limit": 20, "returned": 1, "total": 1, "hasMore": false, "nextCursor": null },
  "scannedFiles": 12,
  "scanTruncated": false
}
```

- Matching is line-by-line and literal. One match can exist per matching line.
- Same blocking and ignore rules as file reads and tree. Files over `maxFileBytes`, binaries, symlinks, and sensitive files are skipped.
- Previews are redacted, whitespace-collapsed, and capped at 240 characters.
- The scan stops at `maxSearchFiles` files (default 2000) or `maxSearchMatches` matches (default 200). When a cap is hit, `scanTruncated` is true and a `note` explains how to narrow the search.
- Results are ordered by sorted traversal and line number. Pagination slices the collected matches.

---

## 7. `freebuff_get_project_history`

**Use when:** you need recent Git commits.

- **Scope:** `read`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `projectId` | string | yes | — | Project ID |
| `limit` | integer 1–50 | no | `10` | Commits per page |
| `cursor` | string | no | — | `nextCursor` from previous page |

**Output (`data`):**

```json
{
  "projectId": "my-app",
  "commits": [
    { "hash": "full-40-char-hash", "shortHash": "a1b2c3d", "date": "2026-12-16T10:00:00+00:00", "author": "Ada", "subject": "Add endpoint" }
  ],
  "page": { "limit": 10, "returned": 1, "hasMore": false, "nextCursor": null }
}
```

- Non-Git folders or repositories without commits return `GIT_UNAVAILABLE` with a hint.
- Author and subject are redacted/sanitized and length-capped. Author email addresses are not returned.

---

## 8. `freebuff_create_project`

**Use when:** the user asks for a new local project. It does not create a Freebuff Cloud project.

- **Scope:** `write`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `name` | string 1–80 | yes | — | Display name |
| `slug` | string matching `^[a-z0-9][a-z0-9-]{0,47}$` | no | slug of `name` | Folder name under the workspace root |
| `description` | string ≤500 | no | `""` | Stored in connector metadata |
| `workspace` | string 1–80 | no | first root | Workspace root ID |
| `initializeGit` | boolean | no | `true` | Runs `git init` and sets the initial branch to `main` |

**Output (`data`):** `{ "project": ProjectDetails, "git": GitInfo }`

**Behavior and errors:**

- Creates exactly one directory under the chosen root. No files are added.
- Existing folder: `CONFLICT` (no files are overwritten).
- No workspace roots configured: `WORKSPACE_NOT_CONFIGURED`.
- Git missing or init fails: `GIT_UNAVAILABLE`; the empty directory is removed.
- After creation, use `freebuff_start_agent_run` to scaffold or build the project.

---

## 9. `freebuff_update_project`

**Use when:** you need to change display metadata. The folder is not renamed or moved.

- **Scope:** `write`.
- **Input:** `{ "projectId": string, "name"?: string (1–80), "description"?: string (≤500) }`. At least one of `name` or `description` is required. Send `""` as `description` to clear it.
- **Output (`data`):** `{ "project": ProjectDetails }`.
- Idempotent: unchanged values leave timestamps untouched.

---

## 10. `freebuff_request_confirmation`

**Use when:** the user has agreed to archive or restore a project and you need the required token.

- **Scope:** `write`.

| Input | Type | Required | Notes |
| --- | --- | --- | --- |
| `tool` | literal `"freebuff_archive_project"` | yes | Only confirmable tool today |
| `projectId` | string | yes | Existing project |
| `action` | `"archive"` or `"restore"` | yes | Must match the later call |

**Output (`data`):**

```json
{
  "confirmationToken": "fbconfirm_...",
  "expiresAt": "2026-12-16T12:10:00.000Z",
  "expiresInSeconds": 300,
  "tool": "freebuff_archive_project",
  "summary": "Archive project \"My App\" (my-app).",
  "nextStep": "Ask the user to confirm, then call freebuff_archive_project with the same projectId and action plus this confirmationToken."
}
```

- Tokens are 192-bit random values, stored only as hashes in memory, valid for five minutes, and single-use.
- A token is bound to the current credential hash, the tool name, and the exact `{projectId, action}` pair.
- A mismatched attempt does not consume the token; a successful use does.

---

## 11. `freebuff_archive_project`

**Use when:** you have user approval and a valid confirmation token.

- **Scope:** `write`.
- **Input:** `{ "projectId": string, "action": "archive" | "restore", "confirmationToken": string }`.
- **Output (`data`):** `{ "project": ProjectDetails, "note": string }`.

**Behavior:**

- Archive sets `archivedAt`; restore clears it. Files never change.
- Archived projects are hidden from default lists, remain inspectable, and cannot start agent runs (`PROJECT_ARCHIVED`).
- Missing, expired, reused, credential-mismatched, or argument-mismatched token: `CONFIRMATION_INVALID`.
- The project is checked before the token is consumed, so a nonexistent project does not burn a valid token.

---

## 12. `freebuff_start_agent_run`

**Use when:** the user asks to build, change, fix, or analyze a local project using the coding agent.

- **Scope:** `run`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `projectId` | string | yes | — | Active (not archived) project |
| `prompt` | string 1–20000 | yes | — | Clear task, constraints, and acceptance checks |
| `timeoutSeconds` | integer 30–3600 | no | server default (600) | Must not exceed `FREEBUFF_AGENT_MAX_TIMEOUT_MS / 1000` |
| `maxSteps` | integer 1–100 | no | server default (30) | Forwarded as the SDK root step ceiling |

**Output (`data`):**

```json
{
  "operation": {
    "operationId": "op_1a2b3c4d5e6f7a8b9c",
    "kind": "agent_run",
    "projectId": "my-app",
    "status": "running",
    "createdAt": "2026-12-16T12:00:00.000Z",
    "startedAt": null,
    "finishedAt": null,
    "timeoutAt": "2026-12-16T12:10:00.000Z",
    "promptPreview": "Add a health endpoint. Authorization: [REDACTED]",
    "maxSteps": 30,
    "timeoutMs": 600000,
    "statusMessage": "Agent run is starting.",
    "cancelRequested": false,
    "stats": { "events": 0, "logEntries": 0 },
    "result": null,
    "error": null
  },
  "nextStep": "Poll freebuff_get_operation with operationId \"op_...\" until status is not \"running\"."
}
```

**Behavior and errors:**

- Backend not configured: `AGENT_BACKEND_NOT_CONFIGURED` with a `CODEBUFF_API_KEY` hint.
- Archived project: `PROJECT_ARCHIVED`.
- Concurrency limit reached: `LIMIT_EXCEEDED` with `details.maxConcurrent`.
- The agent runs asynchronously in the server process. It uses the fixed agent ID `base`; client-chosen agent IDs, repository-defined custom agents, and arbitrary SDK options are not exposed.
- The agent has the normal coding-agent capabilities: it can edit files and run project commands. It is not a read-only analysis mode. Ask for read-only analysis in the prompt if desired, and review changes with Git.
- Full prompts are not stored; only a redacted 160-character preview is returned/persisted.

---

## 13. `freebuff_get_operation`

**Use when:** you need to poll a run or read its final result.

- **Scope:** `read`.
- **Input:** `{ "operationId": string (1–80) }`.

**Output (`data`):** `{ "operation": PublicOperation, "nextStep"?: string }`.

`status` is one of:

| Status | Meaning |
| --- | --- |
| `running` | Active; poll again later |
| `succeeded` | Finished; `result` contains redacted text, output type, optional reported cost, `truncated` |
| `failed` | `error` contains `code`, `message`, optional `hint` |
| `cancelled` | Cancelled by caller or shutdown; project may have partial edits |
| `timed_out` | Reached the time limit; project may have partial edits |

On success, `result` looks like:

```json
{ "text": "Implemented the endpoint and added tests.", "outputType": "lastMessage", "totalCost": 4, "truncated": false }
```

- Result text is redacted and capped at 8000 characters; `truncated: true` means there is more raw agent text than returned.
- Error messages are redacted and capped at 800 characters.
- Operations interrupted by a server restart are reported as `failed` with `error.code = "OPERATION_INTERRUPTED"`.
- Unknown operation ID: `NOT_FOUND`.

---

## 14. `freebuff_get_operation_log`

**Use when:** you need progress details or want to verify what the agent did.

- **Scope:** `read`.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `operationId` | string 1–80 | yes | — | Operation ID |
| `limit` | integer 1–100 | no | `50` | Entries per page |
| `cursor` | string | no | — | `nextCursor` from previous page |

**Output (`data`):**

```json
{
  "operationId": "op_...",
  "entries": [
    { "ts": "2026-12-16T12:00:00.100Z", "type": "status", "text": "Agent run started." },
    { "ts": "2026-12-16T12:00:01.200Z", "type": "tool_call", "text": "Read files: src/index.ts", "toolName": "read_files", "toolCallId": "call-1" },
    { "ts": "2026-12-16T12:00:05.000Z", "type": "text", "text": "Implemented the endpoint." },
    { "ts": "2026-12-16T12:00:05.100Z", "type": "status", "text": "Agent run completed." }
  ],
  "page": { "limit": 50, "returned": 4, "total": 4, "hasMore": false, "nextCursor": null }
}
```

- Log entry types: `status`, `text`, `tool_call`, `tool_result`, `subagent_start`, `subagent_finish`, `finish`, `error`.
- `tool_call` entries contain a short summary and tool name/ID, never full tool input. `run_terminal_command` summaries include the command text, redacted and capped; avoid putting secrets in commands.
- Internal model reasoning (`reasoning_delta`) is not recorded.
- Each entry text is redacted; `text` entries are capped at 1000 characters, `tool_call` entries at 240, and all other entry types at 300.
- Logs are capped at `FREEBUFF_MAX_LOG_ENTRIES` entries per operation (default 5000).

---

## 15. `freebuff_cancel_operation`

**Use when:** a running operation should stop.

- **Scope:** `run`.
- **Input:** `{ "operationId": string (1–80) }`.
- **Output (`data`):** `{ "operation": PublicOperation, "nextStep": string }`.

**Behavior:**

- Sends abort to the backend and records `cancelRequested: true`. The immediate response may already show `cancelled` if the backend stops instantly.
- Poll `freebuff_get_operation` until status is `cancelled`.
- Cancelling a terminal operation returns `OPERATION_NOT_CANCELLABLE` with a hint.
- Cancellation is cooperative. The project may contain partial edits; inspect with `freebuff_get_project`, `freebuff_get_project_history`, and file reads afterwards.

---

## MCP resources

| URI | MIME type | Description |
| --- | --- | --- |
| `freebuff://connector/status` | `application/json` | Same data as `freebuff_get_connector_status` |
| `freebuff://projects/{projectId}` | `application/json` | Project details and Git status |
| `freebuff://projects/{projectId}/files/{+path}` | `text/plain` | Redacted file content up to `maxReadLines`; blocked files fail |

- `resources/list` returns the status resource plus one resource per project (including archived).
- The file template is not enumerated; clients read it directly with a path.
- Resources require the `read` scope. Errors are MCP errors with code `-32600` (invalid request) and a message that includes the connector error code (`-32603` for unexpected internal errors).
- The file resource uses the same blocking, ignore, size, binary, and redaction rules as `freebuff_read_file`. Truncated content ends with `[TRUNCATED: call freebuff_read_file with startLine for more]`.

## Error codes

| Code | Typical cause |
| --- | --- |
| `VALIDATION_ERROR` | Semantic input problem Zod cannot express (traversal, empty workspace search, unsupported path) |
| `INVALID_CURSOR` | Malformed or tampered pagination cursor |
| `FORBIDDEN` | Missing scope or credential not allowed for the session |
| `NOT_FOUND` | Unknown project, workspace, path, or operation |
| `CONFLICT` | Project folder already exists |
| `PROJECT_ARCHIVED` | Tried to start an agent run on an archived project |
| `CONFIRMATION_INVALID` | Token missing, wrong, expired, reused, or bound to different arguments/credential |
| `AGENT_BACKEND_NOT_CONFIGURED` | `CODEBUFF_API_KEY` unset or SDK unavailable |
| `AGENT_RUN_FAILED` | Agent backend returned an error or threw |
| `OPERATION_NOT_CANCELLABLE` | Operation already finished |
| `LIMIT_EXCEEDED` | Prompt exceeds the character limit, or concurrent run limit reached |
| `FILE_BLOCKED` | Sensitive file, `.freebuffignore` path, symlink, or similar policy block |
| `FILE_TOO_LARGE` | File exceeds `maxFileBytes` |
| `BINARY_FILE` | NUL bytes or invalid UTF-8 |
| `GIT_UNAVAILABLE` | Not a Git repo, no commits, Git missing, or Git command failed |
| `WORKSPACE_NOT_CONFIGURED` | No workspace roots configured |
| `INTERNAL_ERROR` | Unexpected server problem; details are hidden from clients |

`UNAUTHENTICATED`, `CONFIRMATION_REQUIRED`, `RATE_LIMITED`, and `CONFIGURATION_ERROR` exist in the type but are not emitted as tool envelopes in normal use: HTTP authentication uses status codes (`401`/`403`), archive confirmation is a required schema field, OAuth throttling uses `429`, and configuration errors stop startup.
