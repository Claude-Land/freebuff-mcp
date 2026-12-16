# Client Setup: Claude Desktop, Claude Code, and ChatGPT

The connector was tested with the official MCP SDK clients over stdio and Streamable HTTP. It was **not** tested inside a live Claude Desktop, Claude Code, or ChatGPT account in the build environment. The configuration below follows each vendor's current documentation; menu labels can change between app versions.

## Comparison

| Client | Transport | Authentication | Where to configure |
| --- | --- | --- | --- |
| Claude Desktop (local) | stdio | Local process trust; scopes via `FREEBUFF_MCP_SCOPES` | `claude_desktop_config.json` |
| Claude Desktop / Claude (remote custom connector) | Streamable HTTP | OAuth or a static request header such as `Authorization: Bearer ...` | Connectors UI → Add custom connector |
| Claude Code | stdio or Streamable HTTP | None locally; `--header "Authorization: Bearer ..."` remotely | `claude mcp add ...` or `.mcp.json` |
| ChatGPT (web, custom MCP plugin) | Streamable HTTP (streaming responses use SSE); no legacy `/sse` endpoint | OAuth 2.1 or no authentication. **Static API keys are not supported.** | Plugins UI → Add custom MCP server |
| Codex CLI / ChatGPT desktop app / IDE extension (optional, separate from ChatGPT web) | stdio or Streamable HTTP | Bearer token env/header supported | `config.toml` or Settings → MCP servers |

## Claude Desktop — local stdio (recommended for local projects)

1. Build the connector: `npm ci && npm run build`.
2. Open Claude Desktop → Settings → Developer → Edit Config (labels vary by version). The file is:
   - macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
   - Windows: `%APPDATA%\Claude\claude_desktop_config.json`
   - Linux: `~/.config/Claude/claude_desktop_config.json`
3. Add a server entry. A copy is in [`examples/claude-desktop.stdio.json`](../examples/claude-desktop.stdio.json).

```json
{
  "mcpServers": {
    "freebuff": {
      "command": "node",
      "args": ["/absolute/path/to/freebuff-mcp/dist/index.js", "stdio"],
      "env": {
        "FREEBUFF_WORKSPACE_ROOTS": "[\"/absolute/path/to/your/projects\"]",
        "FREEBUFF_STATE_DIR": "/absolute/path/to/.freebuff-mcp",
        "CODEBUFF_API_KEY": "cb_your_key_here"
      }
    }
  }
}
```

4. Restart Claude Desktop completely. Confirm that the Freebuff tools appear in the tools/connectors panel.
5. Ask: "Use freebuff_get_connector_status, then list my Freebuff projects."

Notes:

- Use absolute paths. GUI apps often have a different `PATH` than your terminal; if `node` is not found, replace `"command": "node"` with the absolute path from `which node` (macOS/Linux) or `where node` (Windows).
- `node` must be version 22 or newer.
- The local config file is for stdio servers only. Do not put `url` or `headers` entries in `claude_desktop_config.json`.
- The server's stdout is protocol traffic. Logs go to stderr and are not shown as chat content.

## Claude Desktop — remote connector (HTTP, static header or OAuth)

Claude's remote custom connectors are configured in the app under **Customize → Connectors → Add → Add custom connector** (labels can vary). Requests to remote connectors originate from Anthropic's cloud, so the connector must be reachable over public HTTPS on port 443. A localhost server is not reachable this way.

1. Deploy the HTTP server with a public URL, and configure a static token, OAuth, or both. See [DEPLOYMENT.md](DEPLOYMENT.md).
2. Add a custom connector with URL `https://mcp.example.com/mcp`.
3. For static-token mode, add a request header:
   - Name: `Authorization`
   - Value: `Bearer <your static token>` (or choose the bearer/no-prefix option and paste the full value).
4. For OAuth mode, enable `FREEBUFF_MCP_OAUTH_PASSWORD` and restart the server. **This server does not advertise Client ID Metadata Documents (CIMD).** When Claude's connector settings ask how to identify the client, choose the automatic/dynamic client registration option (DCR) — sometimes shown as **Automatic registration (DCR)** or a registration-first sign-in flow — and do not enter a CIMD metadata URL or a pre-published client identity. Claude registers at `/oauth/register`; then approve the consent page with the connector owner password. Static-header mode is simpler for a single owner.
5. Test with: "Use the Freebuff connector to show my projects."

### Local or private-network server with `mcp-remote`

If the HTTP server is not public (for example, it runs on localhost, a VPN, or a private LAN), bridge it through `mcp-remote` in `claude_desktop_config.json`. The connection then comes from your machine, not Anthropic's cloud.

```json
{
  "mcpServers": {
    "freebuff-remote": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://mcp.example.com/mcp",
        "--header",
        "Authorization:${FREEBUFF_AUTH_HEADER}",
        "--no-oauth"
      ],
      "env": {
        "FREEBUFF_AUTH_HEADER": "Bearer replace_with_your_static_token"
      }
    }
  }
}
```

- The odd `Authorization:${FREEBUFF_AUTH_HEADER}` form avoids spaces in arguments, which helps on Windows.
- `--no-oauth` tells `mcp-remote` not to start its own OAuth flow; the static header is used instead.
- For localhost HTTP during testing, use `http://127.0.0.1:8787/mcp` and ensure `Host: 127.0.0.1:8787` is allowed (it is by default for loopback).
- An alternative is a private tunnel (Tailscale, Cloudflare Tunnel, ngrok) with HTTPS, but only expose the connector where you control access.

## Claude Code

Official reference: <https://code.claude.com/docs/en/mcp>.

### Local stdio

```bash
claude mcp add \
  --env FREEBUFF_WORKSPACE_ROOTS='["/home/you/projects"]' \
  --env FREEBUFF_STATE_DIR=/home/you/.freebuff-mcp \
  --env CODEBUFF_API_KEY=cb_your_key_here \
  --transport stdio freebuff -- node /absolute/path/to/freebuff-mcp/dist/index.js stdio
```

- Put `--transport stdio` between `--env` options and the server name. If the name comes directly after `--env`, the CLI may parse it as another `KEY=value` pair.
- Scope defaults to `local` (current project, private to you). Add `--scope user` to use it everywhere, or `--scope project` to commit `.mcp.json` (without secrets).

Read-only example:

```bash
claude mcp add \
  --env FREEBUFF_WORKSPACE_ROOTS='["/home/you/projects"]' \
  --env FREEBUFF_MCP_SCOPES=read \
  --transport stdio freebuff-read -- node /absolute/path/to/freebuff-mcp/dist/index.js stdio
```

### Remote Streamable HTTP with a static bearer token

```bash
export FREEBUFF_MCP_TOKEN="$(openssl rand -hex 32)"   # also configure it on the server
claude mcp add --transport http freebuff-remote https://mcp.example.com/mcp \
  --header "Authorization: Bearer $FREEBUFF_MCP_TOKEN"
```

Using JSON (useful for scripts):

```bash
claude mcp add-json freebuff-remote '{"type":"http","url":"https://mcp.example.com/mcp","headers":{"Authorization":"Bearer YOUR_TOKEN"}}'
```

For an OAuth remote server, omit the header and use `/mcp` inside Claude Code to complete sign-in. If Claude Code offers a choice of client registration method, use dynamic client registration (DCR); this server does not advertise Client ID Metadata Documents (CIMD). Our OAuth server allows `claude.ai` and `claude.com` as redirect hosts by default.

### Verify in Claude Code

```bash
claude mcp list
claude mcp get freebuff
```

Inside a session, run `/mcp` to see connection status and tools. Then ask: "Use freebuff_get_connector_status and summarize which Freebuff tools you can use."

## ChatGPT

Official references:

- OpenAI Help Center, connecting custom MCP servers in ChatGPT: <https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt>
- OpenAI, connect and test your plugin: <https://developers.openai.com/plugins/deploy/connect-chatgpt>
- OpenAI, add a custom MCP server: <https://developers.openai.com/api/docs/guides/custom-mcp-server>
- OpenAI, authentication for MCP servers: <https://developers.openai.com/plugins/build/auth>

### Key differences from Claude

- **Web plugin UI, not a JSON file.** ChatGPT custom MCP servers are added as plugins at `chatgpt.com/plugins` by selecting the plus button → **Add custom MCP server**.
- **HTTPS URL including `/mcp`.** Enter `https://your-host.example/mcp`. ChatGPT must reach it from the public internet.
- **OAuth, not static API keys.** ChatGPT's auth options are OAuth, no authentication, or OAuth-or-no-auth. OpenAI states that ChatGPT cannot present custom API keys. Configure OAuth on this server; do not try to paste a static bearer token into ChatGPT.
- **Availability is restricted.** Current OpenAI help lists custom MCP server connections and full MCP support for ChatGPT Business and Enterprise/Edu customers on ChatGPT web (not mobile). On Business, only admins and owners can create and publish custom plugins. On Enterprise/Edu, admins grant the "Create plugins with MCPs" permission through RBAC; only admins/owners publish. Check the current help page for your plan.
- **Workspace policies apply.** Account and workspace policies, admin publishing, and security settings such as Lockdown can restrict adding or using custom MCP servers.
- **OAuth refresh support.** OpenAI's help notes that OAuth servers must be able to issue refresh tokens and should advertise `offline_access`. This connector advertises `offline_access` in its authorization server metadata and always issues rotating refresh tokens, so ChatGPT can renew access after the one-hour access token expires.

### Step-by-step

1. **Deploy publicly over HTTPS.** The server must listen behind a TLS reverse proxy with a certificate ChatGPT trusts. Set:
   ```bash
   FREEBUFF_MCP_TRANSPORT=http
   FREEBUFF_MCP_HOST=127.0.0.1
   FREEBUFF_MCP_PORT=8787
   FREEBUFF_MCP_PUBLIC_URL=https://mcp.example.com
   FREEBUFF_MCP_OAUTH_PASSWORD='use-a-long-unique-password-from-a-password-manager'
   FREEBUFF_MCP_ALLOWED_HOSTS=mcp.example.com
   FREEBUFF_WORKSPACE_ROOTS='["/srv/freebuff-projects"]'
   FREEBUFF_STATE_DIR=/srv/freebuff-mcp-state
   ```
   `FREEBUFF_MCP_AUTH_TOKENS` is optional when OAuth is enabled.
2. **Check discovery from the public internet:**
   ```bash
   curl -s https://mcp.example.com/.well-known/oauth-protected-resource/mcp
   curl -s https://mcp.example.com/.well-known/oauth-authorization-server
   ```
   The `resource` must be `https://mcp.example.com/mcp` and the issuer must be `https://mcp.example.com`.
3. **Open ChatGPT on the web** and go to `https://chatgpt.com/plugins`.
4. **Select the plus button → Add custom MCP server.**
5. Enter a name such as `Freebuff` and optionally a description. Under **Connection**, enter `https://mcp.example.com/mcp` (the public endpoint must include `/mcp`). For a server on a private network or developer machine, OpenAI's **Tunnel** option (Secure MCP Tunnel) can connect it without exposing it publicly; if you use a tunnel, set `FREEBUFF_MCP_PUBLIC_URL` to the exact HTTPS URL ChatGPT uses for discovery and OAuth. Public HTTPS is the simpler path.
6. Configure authentication as **OAuth**. ChatGPT discovers the protected resource metadata from the `401` challenge, registers dynamically at `/oauth/register`, and opens the authorization page. Its callback is `https://chatgpt.com/connector_platform_oauth_redirect` (or a callback-ID-specific URL under `chatgpt.com/connector/oauth/`); both hosts are allowed by default.
7. **Approve the connection.** Sign in if prompted, check that the page names the ChatGPT client and shows `read`, `write`, `run`, then enter the connector owner password (`FREEBUFF_MCP_OAUTH_PASSWORD`). Do not enter your Freebuff or OpenAI password here; this page is served by your connector.
8. Review the risk warning, select **I understand and want to continue**, then select **Create as a plugin**.
9. **Review the discovered tools and metadata**, then install the resulting plugin from your personal plugins or the workspace where you created it. On Business workspaces, only admins and owners can create and publish; on Enterprise/Edu, an admin may need to grant creation permission and publish it for members.
10. In a new chat, type `@` and select the Freebuff plugin, then ask: "List my Freebuff projects and explain the latest changes in my-app."
11. If tools are missing or tool definitions changed, open the connection at `chatgpt.com/plugins`, select **Refresh**, and start a new conversation. Workspace admins can refresh an existing server's tool list from workspace app settings (Enterprise/Edu can also enable or disable individual tools). Confirm the server is running and reachable.

### What happens on authorization

- ChatGPT's redirect URI is registered and validated against `FREEBUFF_MCP_OAUTH_REDIRECT_HOSTS` (default includes `chatgpt.com` and `platform.openai.com`).
- The access token is scoped to what was approved, sent as `Authorization: Bearer fbat_...`, and refreshed automatically. Refresh tokens rotate, and `offline_access` is advertised so ChatGPT can renew access.
- MCP sessions are bound to the OAuth client identity, not the individual access token, so a refreshed access token from the same ChatGPT client continues to use the existing session. A token from a different OAuth client on that session gets `403`.
- If the access token expires and no refresh is used, the next call gets `401` with a fresh resource metadata challenge and the client re-authorizes. Confirmation tokens remain bound to the exact access token hash, so a token refresh between requesting and using one invalidates that confirmation token; request a new one.
- Write tools prompt for confirmation in ChatGPT by default; read-only tools are recognized by `readOnlyHint`. `freebuff_start_agent_run` is marked non-read-only and open-world, so ChatGPT should ask before running it. Archive also requires the server-side confirmation token.

### Using Codex instead

The ChatGPT desktop app, Codex CLI, and IDE extension share a `config.toml` MCP configuration documented at <https://developers.openai.com/codex/mcp> (by default `~/.codex/config.toml`). They support stdio, Streamable HTTP, bearer token environment variables, headers, and OAuth. That is different from adding a custom connector to ChatGPT web.

```toml
[mcp_servers.freebuff]
command = "node"
args = ["/absolute/path/to/freebuff-mcp/dist/index.js", "stdio"]
env = { FREEBUFF_WORKSPACE_ROOTS = "[\"/home/you/projects\"]", FREEBUFF_STATE_DIR = "/home/you/.freebuff-mcp" }

[mcp_servers.freebuff-remote]
url = "https://mcp.example.com/mcp"
bearer_token_env_var = "FREEBUFF_MCP_TOKEN"
```

In the ChatGPT desktop app you can also use **Settings → MCP servers → Add server**, choosing STDIO or Streamable HTTP. For write tools, Codex prompts by default; `default_tools_approval_mode = "writes"` prompts for tools that are not marked read-only, which fits this connector's annotations.

## Other MCP clients

Most clients accept the standard `mcpServers` shape:

```json
{
  "mcpServers": {
    "freebuff": {
      "command": "node",
      "args": ["/absolute/path/to/freebuff-mcp/dist/index.js", "stdio"],
      "env": {
        "FREEBUFF_WORKSPACE_ROOTS": "[\"/absolute/path/projects\"]"
      }
    }
  }
}
```

For remote Streamable HTTP clients, use URL `https://mcp.example.com/mcp` and either an `Authorization: Bearer ...` header or the client's OAuth flow.

## Tool confirmation behavior

- Read-only tools do not change state and are marked with `readOnlyHint: true`.
- `freebuff_create_project` and `freebuff_update_project` change metadata.
- `freebuff_start_agent_run` can edit files and run commands; it is marked destructive/open-world and needs the `run` scope.
- `freebuff_archive_project` needs `write` scope **and** a token from `freebuff_request_confirmation`. The expected sequence is: ask the user → call `freebuff_request_confirmation` → user confirms → call `freebuff_archive_project` with the token. Do not request a token before the user agrees.
