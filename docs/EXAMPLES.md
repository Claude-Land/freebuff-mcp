# Conversation Examples

These examples show how a user, an MCP client, and the connector interact. Tool arguments and outputs are **illustrative** and shortened to the fields that matter; real responses include the full envelopes, IDs, timestamps, and pagination objects documented in [TOOLS.md](TOOLS.md). Wording of the assistant's final message depends on the model.

Unless noted, examples assume the connector is configured with workspace root `projects` containing `my-app` and `notes-app`.

---

## Example 1: Inspect projects and understand one project (read-only)

**User:** "What Freebuff projects do I have? Show me what's in notes-app and what changed recently."

**Assistant:** "I'll check the available local projects first."

> Tool call: `freebuff_list_projects` `{ "limit": 20 }`

> Illustrative result:
> ```json
> {
>   "ok": true,
>   "data": {
>     "projects": [
>       { "projectId": "my-app", "name": "My App", "description": "Task tracker", "workspace": { "id": "projects", "name": "projects" }, "archived": false, "archivedAt": null, "createdAt": "2026-12-10T09:00:00.000Z", "updatedAt": "2026-12-10T09:00:00.000Z" },
>       { "projectId": "notes-app", "name": "Notes App", "description": "", "workspace": { "id": "projects", "name": "projects" }, "archived": false, "archivedAt": null, "createdAt": "2026-12-11T09:00:00.000Z", "updatedAt": "2026-12-11T09:00:00.000Z" }
>     ],
>     "page": { "limit": 20, "returned": 2, "total": 2, "hasMore": false, "nextCursor": null }
>   }
> }
> ```

> Tool call: `freebuff_get_project` `{ "projectId": "notes-app" }`

> Illustrative result (abridged):
> ```json
> {
>   "ok": true,
>   "data": {
>     "project": { "projectId": "notes-app", "name": "Notes App", "hasAgentsMd": true, "hasClaudeMd": false, "hasFreebuffIgnore": true, "resourceUri": "freebuff://projects/notes-app" },
>     "git": {
>       "available": true, "branch": "main", "ahead": 0, "behind": 0, "clean": false,
>       "counts": { "changed": 2, "staged": 0, "modified": 1, "untracked": 1, "conflicted": 0 },
>       "changes": [
>         { "status": "worktree:M", "path": "src/search.ts" },
>         { "status": "untracked", "path": "TODO.md" }
>       ],
>       "changesTruncated": false,
>       "lastCommit": { "shortHash": "9f2c1ab", "date": "2026-12-15T17:20:00+00:00", "author": "Ada", "subject": "Add tag filter" }
>     }
>   }
> }
> ```

> Tool call: `freebuff_get_project_tree` `{ "projectId": "notes-app", "depth": 2, "limit": 100 }`

> Illustrative result (abridged): directories `src`, `tests`; files `README.md`, `TODO.md`, `package.json`, `src/app.ts`, `src/search.ts`, `tests/search.test.ts`.

> Tool call: `freebuff_search_project` `{ "projectId": "notes-app", "query": "TODO" }`

> Illustrative result:
> ```json
> {
>   "ok": true,
>   "data": {
>     "projectId": "notes-app",
>     "query": "TODO",
>     "path": ".",
>     "matches": [{ "path": "TODO.md", "line": 1, "preview": "TODO: add fuzzy search and keyboard shortcuts" }],
>     "page": { "limit": 20, "returned": 1, "total": 1, "hasMore": false, "nextCursor": null },
>     "scannedFiles": 9,
>     "scanTruncated": false
>   }
> }
> ```

**Assistant:** "You have two local projects: My App (task tracker) and Notes App. Notes App is on `main`, with an uncommitted edit in `src/search.ts` and a new `TODO.md`. The last commit was `9f2c1ab` 'Add tag filter' by Ada. `TODO.md` lists fuzzy search and keyboard shortcuts as open items. Would you like me to inspect the diff or have the agent implement one of them?"

Notes:

- No `write` or `run` scope was needed. This entire flow works with `read` only and without `CODEBUFF_API_KEY`.
- Git changes never list `.env`, keys, or `.freebuffignore`-excluded paths. If any were omitted, `hiddenChangesOmitted: true` appears.
- If a blocked folder is the only change in the repository, `clean` may show `true` while Git itself is not clean; the connector reports only paths it is allowed to reveal.

---

## Example 2: Review uncommitted work without changing files (read-only)

**User:** "Review my uncommitted changes in my-app. Don't edit anything."

**Assistant:** "I'll look at the project status and read the changed files."

> Tool call: `freebuff_get_project` `{ "projectId": "my-app" }` → changes: `worktree:M src/tasks.ts`, `worktree:M tests/tasks.test.ts`.

> Tool call: `freebuff_read_file` `{ "projectId": "my-app", "path": "src/tasks.ts" }`

> Illustrative result (abridged):
> ```json
> {
>   "ok": true,
>   "data": {
>     "projectId": "my-app",
>     "path": "src/tasks.ts",
>     "content": "export function completeTask(tasks, id) {\n  return tasks.map((task) =>\n    task.id === id ? { ...task, done: true } : task,\n  );\n}",
>     "startLine": 1, "endLine": 5, "totalLines": 5, "lineCount": 5,
>     "truncated": false, "redactions": 0, "sizeBytes": 132,
>     "uri": "freebuff://projects/my-app/files/src/tasks.ts"
>   }
> }
> ```

> Tool call: `freebuff_read_file` `{ "projectId": "my-app", "path": "tests/tasks.test.ts", "startLine": 1, "lineCount": 200 }`

**Assistant:** "The change makes `completeTask` return a new array and marks the matching task done. Two things to check: unknown IDs silently return the list unchanged, and there is no test for completing an already completed task. I did not modify any files. I can run the tests or ask the coding agent to fix these if you want."

Notes:

- The connector does not have a diff tool; the model reads files and Git status. For large files, it pages with `startLine`.
- If the model tried to call `freebuff_start_agent_run` with only `read` scope, it would receive `FORBIDDEN`.

---

## Example 3: Create and build a project with an agent run

**Prerequisites:** `write` and `run` scopes, `CODEBUFF_API_KEY` configured. The client asks the user before creating projects and starting agent runs.

**User:** "Create a new project called Recipe Box. It should be a small Node CLI that reads recipes from recipes.json and prints a random one. Add a README and a basic test."

**Assistant:** "I'll create the local project folder first."

> Tool call: `freebuff_create_project` `{ "name": "Recipe Box", "slug": "recipe-box", "description": "Random recipe picker CLI", "workspace": "projects", "initializeGit": true }`

> Illustrative result:
> ```json
> {
>   "ok": true,
>   "data": {
>     "project": {
>       "projectId": "recipe-box", "name": "Recipe Box", "description": "Random recipe picker CLI",
>       "workspace": { "id": "projects", "name": "projects" },
>       "archived": false, "archivedAt": null,
>       "createdAt": "2026-12-16T12:00:00.000Z", "updatedAt": "2026-12-16T12:00:00.000Z",
>       "hasAgentsMd": false, "hasClaudeMd": false, "hasFreebuffIgnore": false,
>       "resourceUri": "freebuff://projects/recipe-box"
>     },
>     "git": { "available": true, "branch": "main", "ahead": 0, "behind": 0, "clean": true, "counts": { "changed": 0, "staged": 0, "modified": 0, "untracked": 0, "conflicted": 0 }, "changes": [], "changesTruncated": false }
>   }
> }
> ```

**Assistant:** "The folder `projects/recipe-box` exists with an empty Git repository on `main`. Now I'll start the coding agent to build it."

> Tool call: `freebuff_start_agent_run` `{ "projectId": "recipe-box", "prompt": "Build a small Node.js 22 CLI in this folder. Use plain JavaScript with no runtime dependencies. Files: recipes.json (at least 5 sample recipes with name and instructions), src/index.js (reads recipes.json relative to the script, picks one random recipe, prints its name and instructions), package.json with a bin entry and a start script, test/recipe.test.js using node:test that checks the picker returns a recipe object, and README.md with usage. Run the tests and fix any failures. Do not print secrets or access files outside this folder.", "timeoutSeconds": 600, "maxSteps": 30 }`

> Illustrative result:
> ```json
> {
>   "ok": true,
>   "data": {
>     "operation": {
>       "operationId": "op_7c1e9a2b4d5f6a7b8c9d",
>       "kind": "agent_run", "projectId": "recipe-box", "status": "running",
>       "createdAt": "2026-12-16T12:00:05.000Z", "startedAt": null, "finishedAt": null,
>       "timeoutAt": "2026-12-16T12:10:05.000Z",
>       "promptPreview": "Build a small Node.js 22 CLI in this folder. Use plain JavaScript with no runtime dependencies. Files: recipes.json (at least 5 sample recipes with name...",
>       "maxSteps": 30, "timeoutMs": 600000, "statusMessage": "Agent run is starting.",
>       "cancelRequested": false, "stats": { "events": 0, "logEntries": 0 }, "result": null, "error": null
>     },
>     "nextStep": "Poll freebuff_get_operation with operationId \"op_7c1e9a2b4d5f6a7b8c9d\" until status is not \"running\"."
>   }
> }
> ```

**Assistant:** "The agent run is queued as `op_7c1e9a2b4d5f6a7b8c9d`. I'll check its progress."

> Tool call: `freebuff_get_operation` `{ "operationId": "op_7c1e9a2b4d5f6a7b8c9d" }` → `status: "running"`, `stats.events: 6`.

> Tool call: `freebuff_get_operation_log` `{ "operationId": "op_7c1e9a2b4d5f6a7b8c9d", "limit": 20 }`

> Illustrative entries:
> ```json
> [
>   { "ts": "2026-12-16T12:00:05.100Z", "type": "status", "text": "Agent run started." },
>   { "ts": "2026-12-16T12:00:06.000Z", "type": "tool_call", "text": "Create files: recipes.json, package.json" },
>   { "ts": "2026-12-16T12:00:08.400Z", "type": "tool_call", "text": "Create files: src/index.js, test/recipe.test.js, README.md" },
>   { "ts": "2026-12-16T12:00:11.200Z", "type": "tool_call", "text": "Run tests" }
> ]
> ```
>
> Tool-call entries also carry `toolName` and `toolCallId` from the backend; their exact values depend on the installed SDK.

Wait about 20–60 seconds, then poll again:

> Tool call: `freebuff_get_operation` `{ "operationId": "op_7c1e9a2b4d5f6a7b8c9d" }`

> Illustrative final result (abridged):
> ```json
> {
>   "ok": true,
>   "data": {
>     "operation": {
>       "operationId": "op_7c1e9a2b4d5f6a7b8c9d",
>       "kind": "agent_run", "projectId": "recipe-box", "status": "succeeded",
>       "createdAt": "2026-12-16T12:00:05.000Z", "startedAt": "2026-12-16T12:00:05.050Z",
>       "finishedAt": "2026-12-16T12:00:31.700Z", "timeoutAt": "2026-12-16T12:10:05.000Z",
>       "promptPreview": "Build a small Node.js 22 CLI in this folder. Use plain JavaScript with no runtime dependencies. Files: recipes.json (at least 5 sample recipes with name...",
>       "maxSteps": 30, "timeoutMs": 600000, "statusMessage": "Agent run completed.",
>       "cancelRequested": false, "stats": { "events": 14, "logEntries": 12 },
>       "result": { "text": "Created the Recipe Box CLI with five sample recipes, added a node:test suite, and ran the tests. All 2 tests pass with `node --test`. Usage: `node src/index.js`.", "outputType": "lastMessage", "truncated": false },
>       "error": null
>     }
>   }
> }
> ```

> Tool call: `freebuff_get_project` `{ "projectId": "recipe-box" }` → `git.changes` lists the new files as untracked.

**Assistant:** "Done. The agent created the CLI, sample recipes, tests, and README, and reported that both tests pass. The files are untracked in Git; I can show them or start a follow-up run if you want changes. I have not committed anything."

Notes:

- Actual tool names in log summaries and final text come from the Codebuff agent backend; the exact log entries vary by run.
- If you poll too fast, you only waste calls; every few seconds is enough. The run also enforces `timeoutAt` server-side.
- If the client or user cancels, call `freebuff_cancel_operation` and then poll until `status: "cancelled"`. Inspect Git status before starting another run.
- Without a valid `CODEBUFF_API_KEY`, step 2 returns `AGENT_BACKEND_NOT_CONFIGURED` and the empty project folder remains.

---

## Example 4: Archive a project with explicit confirmation

**User:** "Archive notes-app; I'm done with it for now."

**Assistant:** "Archiving hides the project and blocks new agent runs. It does not delete any files. Should I proceed?"

**User:** "Yes."

> Tool call: `freebuff_request_confirmation` `{ "tool": "freebuff_archive_project", "projectId": "notes-app", "action": "archive" }`

> Illustrative result:
> ```json
> {
>   "ok": true,
>   "data": {
>     "confirmationToken": "fbconfirm_4f9c0d5a6b7e8f9012345678",
>     "expiresAt": "2026-12-16T12:07:30.000Z",
>     "expiresInSeconds": 300,
>     "tool": "freebuff_archive_project",
>     "summary": "Archive project \"Notes App\" (notes-app).",
>     "nextStep": "Ask the user to confirm, then call freebuff_archive_project with the same projectId and action plus this confirmationToken."
>   }
> }
> ```

> Tool call: `freebuff_archive_project` `{ "projectId": "notes-app", "action": "archive", "confirmationToken": "fbconfirm_4f9c0d5a6b7e8f9012345678" }`

> Illustrative result:
> ```json
> {
>   "ok": true,
>   "data": {
>     "project": { "projectId": "notes-app", "name": "Notes App", "archived": true, "archivedAt": "2026-12-16T12:02:30.000Z", "...": "..." },
>     "note": "Project archived. Files and Git history are unchanged. It is hidden from default lists and cannot start agent runs until restored."
>   }
> }
> ```

**Assistant:** "Notes App is archived. Its files in `projects/notes-app` are untouched. You can still inspect it by passing `includeArchived: true` to `freebuff_list_projects`, or restore it any time with a new confirmation."

What if the user says no after a token was issued?

- The assistant should simply not call `freebuff_archive_project`. The token expires in five minutes on its own.
- If the assistant tries to reuse the token on another project, or uses the wrong action, the server returns `CONFIRMATION_INVALID` and does not consume the token. A token issued for one credential cannot be used by another; a new `freebuff_request_confirmation` call is required.

What if the run was already archived?

- Starting a run returns `PROJECT_ARCHIVED`. Restore first.

---

## Example 5: Scope denial (read-only credential)

**User (using a read-only token):** "Start the agent to refactor my-app."

> Tool call: `freebuff_start_agent_run` `{ "projectId": "my-app", "prompt": "Refactor src/app.ts." }`

> Result (static-token principal):
> ```json
> {
>   "ok": false,
>   "error": {
>     "code": "FORBIDDEN",
>     "message": "This credential does not have the \"run\" scope required for freebuff_start_agent_run.",
>     "hint": "Ask the connector owner to grant the \"run\" scope to this token or use a credential that has it.",
>     "details": { "requiredScope": "run", "grantedScopes": ["read"] }
>   }
> }
> ```

For OAuth clients, the same error carries an `insufficient_scope` challenge in `_meta["mcp/www_authenticate"]` so the client can start a new authorization request for the missing scope.

**Assistant:** "I can't start agent runs with this read-only connection. I can still inspect the project and describe what a refactor should cover."

---

## Example 6: ChatGPT conversation with the hosted connector

**Setup:** the connector runs at `https://mcp.example.com/mcp` with OAuth enabled and the ChatGPT plugin is installed. The user starts a chat and mentions `@Freebuff`.

**User:** "@Freebuff list my projects and show the README of my-app."

**What happens:**

1. ChatGPT sends `POST https://mcp.example.com/mcp` with an OAuth access token `fbat_...` obtained earlier.
2. ChatGPT lists tools when the plugin is installed or refreshed. Tools are annotated `readOnlyHint: true` for inspection, so they run without a write warning. `freebuff_start_agent_run` and `freebuff_archive_project` prompt for approval.
3. ChatGPT calls `freebuff_list_projects` and `freebuff_read_file` with `{ "projectId": "my-app", "path": "README.md" }`.
4. ChatGPT summarizes the project list and README for the user.

**Assistant (in ChatGPT):** "You have two active projects, My App and Notes App. My App's README describes a task tracker with... Want me to look at the code or open items next?"

If the approval screen was never completed:

- ChatGPT receives `401` with resource metadata, starts OAuth discovery, opens the connector's consent page, and the owner enters `FREEBUFF_MCP_OAUTH_PASSWORD`.
- If the plugin lacks `run` scope and the user asks to start a run, ChatGPT sees `FORBIDDEN` with an `insufficient_scope` challenge and can ask the user to re-authorize with more access.

**User:** "@Freebuff ask the agent to add a dark mode toggle to my-app."

**What happens:**

1. ChatGPT shows a confirmation prompt because `freebuff_start_agent_run` is marked non-read-only, destructive, and open-world. The user approves.
2. The tool returns `operationId`; ChatGPT polls `freebuff_get_operation` and may read `freebuff_get_operation_log`.
3. When finished, ChatGPT reports `result.text`. If the run times out or the user cancels, it reports that state.

**User:** "@Freebuff archive notes-app."

**What happens:** ChatGPT confirms the action, calls `freebuff_request_confirmation`, asks the user once more, then calls `freebuff_archive_project` with the token. The token is bound to the OAuth access token hash; if ChatGPT refreshed its token in between, the connector returns `CONFIRMATION_INVALID` and the assistant requests a fresh token.

Notes:

- ChatGPT cannot send a static bearer token; OAuth is required. See [CLIENTS.md](CLIENTS.md).
- Real ChatGPT sessions were not available during the build, so this example describes the expected flow from the protocol and OpenAI documentation, not an observed session.

---

## Example 7: Error and edge cases

**Search finds nothing:**

> `freebuff_search_project` `{ "projectId": "my-app", "query": "GraphQL" }`
>
> ```json
> { "ok": true, "data": { "projectId": "my-app", "query": "GraphQL", "path": ".", "matches": [], "page": { "limit": 20, "returned": 0, "total": 0, "hasMore": false, "nextCursor": null }, "scannedFiles": 14, "scanTruncated": false } }
> ```
>
> Empty matches are a successful result. If `scanTruncated` is true, the model should narrow `path` before concluding the text is absent.

**Reading a blocked file:**

> `freebuff_read_file` `{ "projectId": "my-app", "path": ".env" }`
>
> ```json
> { "ok": false, "error": { "code": "FILE_BLOCKED", "message": "Sensitive file is not readable through the connector: .env", "hint": "Open secrets or credential files with a local tool. The connector blocks .env files, private keys, and credential stores." } }
> ```

**Invalid line count:**

> `freebuff_read_file` `{ "projectId": "my-app", "path": "README.md", "lineCount": 600 }` with default `FREEBUFF_MAX_READ_LINES=500` returns a `VALIDATION_ERROR` envelope explaining the maximum. Use smaller ranges and continue from `endLine + 1`.

**Unknown field:**

> `freebuff_list_projects` `{ "all": true }` returns an MCP validation error (`isError: true`, message contains `Input validation error`), because `all` is not in the schema. Use `includeArchived`.

**Non-Git project history:**

> `freebuff_get_project_history` `{ "projectId": "scratch" }`
>
> ```json
> { "ok": false, "error": { "code": "GIT_UNAVAILABLE", "message": "This project is not a Git repository, so it has no commit history.", "hint": "Initialize Git in the project folder to record history." } }
> ```

**Agent timed out:**

> `freebuff_get_operation` shows `status: "timed_out"` and `error: { "code": "AGENT_TIMEOUT", "message": "Agent run exceeded its 300-second limit and was stopped." }` (no hint field). Edits made before the timeout can remain; check Git status, then retry with a larger `timeoutSeconds` (up to the server maximum) or a smaller task.
