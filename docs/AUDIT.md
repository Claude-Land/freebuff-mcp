# Audit: How Freebuff Works and What This Connector Can Integrate

Audit date: 2026-12-16. Sources are official Freebuff documentation and the public Freebuff source mirror. Parts of Freebuff are closed source, so this audit separates verified facts from things that are not publicly available.

## 1. Repository audit

The starting repository contained one 34-byte UTF-16 `README.md` with the text `# freebuff-mcp` and no code. There was no Freebuff application code to inspect locally. The audit therefore used the official docs and the public source mirror.

## 2. What Freebuff is

Freebuff is an AI coding agent from the team behind Codebuff. It works on a real project: it reads files, edits them, runs commands, and reports the result. One account is shared across the browser workspace at freebuff.com, Desktop, CLI, and mobile. The workspace has Code and Chat sides, with plan/read-only and build behaviors, and uses several specialized helper agents for finding files, planning, editing, research, and review.

Sources:

- <https://docs.freebuff.page/what-is-freebuff/>
- <https://github.com/CodebuffAI/freebuff> (README)
- <https://docs.freebuff.page/working-with-the-agent/>

## 3. Application architecture

Verified from public material:

- **Monorepo:** Freebuff is a TypeScript monorepo built with Bun. Exported paths include `cli/`, `agents/`, `common/`, `sdk/`, `freebuff/`, `packages/`, and `eval/`.
- **Open agent framework:** Agent orchestration, tools, and the SDK are open in the public mirror. `@codebuff/sdk` is published on npm and exposes `CodebuffClient.run()` with event callbacks, a working directory, step limits, abort signals, and a default `base` agent.
- **Closed parts:** the hosted web app and backend, billing, internal packages, and secret management are not exported. `CONTRIBUTING.md` calls the public tree a mirror of a private source tree. The exact hosted backend stack and database schema are not documented.
- **Cloud workspaces:** a Cloud chat runs on a copy of the project stored by Freebuff. Different Cloud chats on one project keep separate copies; Git is the shared history. Local changes reach Cloud only through Git, not automatically.
- **Sites:** published projects run as Cloudflare Workers with static assets (Preview and Production environments, D1 databases, R2 file storage, secrets, sign-in). Sites is the publishing layer for projects and is a separate feature from project automation.
- **Clients:** browser workspace, Desktop, CLI, and mobile apps all use the same account.

Sources:

- <https://github.com/CodebuffAI/freebuff>
- <https://raw.githubusercontent.com/CodebuffAI/freebuff/main/CONTRIBUTING.md>
- <https://raw.githubusercontent.com/CodebuffAI/freebuff/main/sdk/README.md>
- <https://docs.freebuff.page/cloud/>
- <https://docs.freebuff.page/sites/>

## 4. Frontend and backend

- **Frontend:** browser workspace at freebuff.com, Desktop apps, CLI terminal UI, mobile apps. Public source does not include the hosted frontend.
- **Backend:** not published as a supported integration surface. The public mirror contains runtime code that calls internal `/api/v1/*` routes, but these are not documented as public APIs and must not be treated as stable endpoints.
- **Public HTTP APIs that do exist:**
  - **Freebuff model gateway** at `https://api.freebuff.page/v1`: OpenAI-compatible. Three documented endpoints: `POST /v1/chat/completions`, `GET /v1/models`, `GET /v1/health`. Auth: `Authorization: Bearer fb-free-...` key from the Freebuff account Developer API page. This serves chat completions, not project control or agent runs.
  - **Freebuff Ads API and Ads MCP server:** at `POST /api/ads/mcp`, for advertising campaigns. Auth uses separate `fbadv_...` keys. It is unrelated to coding projects.
  - **Freebuff OIDC for Sites:** lets deployed sites sign in users. It is not an API for managing Freebuff projects.

Sources:

- <https://api.freebuff.page/>
- <https://freebuff.com/docs/advertisers/mcp>
- <https://freebuff.com/docs/advertisers/authentication>
- <https://docs.freebuff.page/api-keys/>

## 5. Authentication systems

- **Account sign-in:** Google, GitHub, Apple, and email with password. These are for the user, not for third-party APIs.
- **CLI:** `freebuff login` signs in and stores a session. `freebuff doctor` checks the install.
- **Public model API:** separate free key from the account Developer API page; billed to API credits, separate from plan hours.
- **Ads API:** separate `fbadv_` keys with `ingest`, `read`, and `manage` scopes.
- **No project API key:** there is no documented personal access token or OAuth scope for managing Freebuff Cloud projects, chats, or workspaces from another application.

Sources:

- <https://docs.freebuff.page/account/>
- <https://docs.freebuff.page/cli>
- <https://docs.freebuff.page/api-keys/>

## 6. Project management and data structures

Documented project behavior:

- A **project** is the container for chats, files, and published things.
- Ways to start: blank, upload, GitHub repository and branch, template, or an existing Desktop folder.
- Project menu: New chat, Share, Rename, Open in Finder, Connect to GitHub, Archive project.
- Rename changes the name, not the folder path.
- Archive puts a project away with its chats. It is not deletion.
- Project settings: startup script, secrets (write-only; names visible, values never shown), `AGENTS.md` instructions, `.freebuffignore`.
- Desktop keeps per-project state under `<project>/.freebuff/` (for example `desktop-v2.db` and `settings.json`).
- None of these cloud project records has a documented public HTTP schema or API.

Source: <https://docs.freebuff.page/projects/>

## 7. CLI and headless automation

The CLI is interactive:

- Flags include `login`, `--continue [id]`, `--cwd <directory>`, `--trust-agents`, `-v`, `-h`.
- It does not accept an initial prompt as an argument and has no scriptable JSON mode.
- The official docs say so directly.

The SDK is the documented programmatic path:

- `CodebuffClient({ apiKey, cwd })`, then `client.run({ agent, prompt, handleEvent, previousRun, maxAgentSteps })`.
- Output has `lastMessage`, `allMessages`, `structuredOutput`, or `error`.
- `signal` supports cancellation.
- README says an API key is required; generated at codebuff.com/api-keys.

Freebuff login tokens are a different credential class:

- Open issue CodebuffAI/freebuff#947 asks for a `--print` headless flag and for Freebuff session tokens to work with `CodebuffClient`.
- It remains open (last updated 2026-12-11). Community notes report that Freebuff session tokens are rejected or not billed through the SDK path.
- Therefore this connector does not read Freebuff CLI credentials or pass them to the SDK.

Sources:

- <https://docs.freebuff.page/cli>
- <https://raw.githubusercontent.com/CodebuffAI/freebuff/main/sdk/README.md>
- <https://github.com/CodebuffAI/freebuff/issues/947>

## 8. Integration mechanisms that exist

- **MCP as a client:** Freebuff itself consumes MCP servers; it is not an MCP server. Supported transports: stdio, Streamable HTTP, and SSE for the CLI. Config lives in `.agents/mcp.json` and `~/.agents/mcp.json`; Desktop stores approvals in `~/.freebuff/mcp.json`. Agent tools are `search_mcp_tools` and `call_mcp_tool`.
- **Agent skills and hooks:** `.agents/skills`, instruction files (`AGENTS.md`, `CLAUDE.md`), and Desktop hooks.
- **Managed integrations:** Gmail, Slack, Notion, GitHub, etc. These act inside connected accounts and are not MCP servers.
- **GitHub inbound webhooks:** internal, not a public subscription API.
- **No public outbound webhooks** for project or chat events were found.

Sources:

- <https://docs.freebuff.page/mcp-servers>
- <https://docs.freebuff.page/integrations/>
- <https://docs.freebuff.page/project-rules/>

## 9. Capability matrix for an external connector

| Capability | Real public support | Connector decision |
| --- | --- | --- |
| List/inspect local projects | Local filesystem access, with user permission | **Expose**, limited to configured workspace roots |
| Create local project | Folder plus optional Git init | **Expose** as a local project; not a Cloud project |
| Update/rename local project | Metadata update; folder unchanged | **Expose** display name and description |
| Archive/restore local project | Local connector metadata | **Expose** with two-step confirmation |
| Read files/tree/search | Local filesystem | **Expose** with sensitive-file blocking, redaction, and pagination |
| Git status/history | Local Git repository | **Expose** |
| Run coding agent | Official `@codebuff/sdk` with `CODEBUFF_API_KEY` | **Expose** asynchronously, with `run` scope, limits, logs, cancel, timeout |
| Freebuff Cloud projects/chats | No public API | **Do not invent**; report unsupported |
| Account settings/usage | No public API for third-party clients | **Do not invent**; report unsupported |
| Freebuff workflows/workflows API | No public workflow API | **Do not expose**; no fake workflow tools |
| Project secrets | Write-only in Freebuff, no public API | **Do not expose** |
| Cloud Sites deploy | Agent tools only, no public API | **Do not expose** |
| Freebuff CLI automation | Interactive only, no headless mode | **Do not automate** with TUI scraping |
| Freebuff login token for runs | Not supported by SDK per issue #947 | **Do not use**; require `CODEBUFF_API_KEY` |

## 10. Decisions and consequences

1. **Name the boundary honestly.** The server is called Freebuff MCP Connector because it exposes Freebuff-compatible local projects and the official agent framework. It must not claim to be a Cloud project API.
2. **Local workspace roots are the security boundary.** No arbitrary paths from clients. Project IDs map to immediate subfolders of configured roots.
3. **Agent runs use `@codebuff/sdk`.** This is the documented, maintainable path that supports events, step limits, abort signals, and output extraction. It requires a Codebuff API key and may have different billing/limits than Freebuff's ad-supported app.
4. **No browser automation.** The connector does not drive the Freebuff web app or Desktop UI.
5. **HTTP needs real auth.** Claude Code and connectors can send static bearer headers. ChatGPT cannot present custom API keys, so the server includes OAuth 2.1 with dynamic client registration and PKCE.
6. **ChatGPT compatibility is based on current public docs.** OpenAI documents custom MCP servers via Plugins on ChatGPT web, with SSE or streaming HTTP, OAuth or no authentication, and plan/workspace restrictions. That is why HTTP and OAuth are first-class here.
7. **Revisit when Freebuff ships an API.** If Freebuff publishes project APIs or headless SDK auth, add a new backend adapter behind the same tool layer rather than changing tool contracts.

## 11. Things this audit could not verify

- Whether Codebuff API keys can be created or used from every Freebuff account. That is an account and billing question outside this repository.
- The exact private backend stack, internal route stability, and whether undocumented `/api/v1/*` routes accept third-party keys. They are intentionally not used.
- Real end-to-end agent execution against the Codebuff backend, because no `CODEBUFF_API_KEY` was available in the build environment.
- Real connection from Claude Desktop, Claude Code, or ChatGPT, because those clients were not available in the build environment. Protocol compatibility is tested with the official MCP SDK clients over stdio and Streamable HTTP.
