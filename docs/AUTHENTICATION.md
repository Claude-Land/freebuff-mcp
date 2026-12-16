# Authentication and Permissions

## Credential types

| Transport | Credential | Principal | When to use |
| --- | --- | --- | --- |
| stdio | Local process trust (no network token) | `local-stdio` | Claude Desktop, Claude Code, and other local clients |
| HTTP | Static bearer token | Configured `subject` | Claude Code, Claude custom connectors, scripts, service integrations |
| HTTP | OAuth 2.1 access token | `owner` | ChatGPT and OAuth-only clients |

HTTP never runs without authentication. Startup fails unless at least one static token or OAuth is configured.

## Scopes

| Scope | Grants | Tools |
| --- | --- | --- |
| `read` | Inspect projects, files, Git, operations, resources, status | All `freebuff_get_*`, `freebuff_list_*`, `freebuff_read_*`, `freebuff_search_*` |
| `write` | Create or update projects; request confirmation; archive/restore with a valid token | `freebuff_create_project`, `freebuff_update_project`, `freebuff_request_confirmation`, `freebuff_archive_project` |
| `run` | Start and cancel coding-agent operations | `freebuff_start_agent_run`, `freebuff_cancel_operation` |

- **Least privilege:** a read-only client should receive only `read`. A client that only launches work might get `read,run`. Reserve `write` for clients that manage project metadata.
- **Enforcement:** checked in the tool handler on every call, not only at connection time.
- **Scope failures:** return `FORBIDDEN` with `details.requiredScope` and `details.grantedScopes`. For OAuth clients, the error also includes `_meta["mcp/www_authenticate"]` with an `insufficient_scope` challenge so ChatGPT can request a new grant.

### Local stdio scopes

The stdio process is started by the user and speaks only over stdin/stdout, so it is treated as a trusted local principal.

```bash
# Default: read,write,run
FREEBUFF_MCP_SCOPES=read,write,run
# Read-only local assistant
FREEBUFF_MCP_SCOPES=read
```

Unknown or empty scope lists are configuration errors.

## Static bearer tokens

Static tokens are for clients that support custom request headers, such as Claude Code (`--header`) and Claude custom connectors.

### Configuration

Inline JSON:

```bash
export FREEBUFF_MCP_AUTH_TOKENS='[
  {"token":"REPLACE_WITH_64_HEX_CHARACTERS","subject":"claude-code","scopes":["read","write","run"]},
  {"token":"REPLACE_WITH_ANOTHER_64_HEX_TOKEN","subject":"reader","scopes":["read"]}
]'
```

Or point to a file containing the same JSON array:

```bash
export FREEBUFF_MCP_AUTH_TOKENS_FILE=/run/secrets/freebuff-mcp-tokens.json
```

Both may be set; the lists are merged. Generate tokens with `openssl rand -hex 32`.

Rules:

- Token: at least 32 characters, no whitespace, unique across all configured tokens.
- Subject: matches `[A-Za-z0-9._:@-]{1,64}`; shown in status and logs.
- Scopes: non-empty subset of `read`, `write`, `run`.
- Tokens are stored in memory only as SHA-256 hashes and compared by hash lookup. They are never logged.
- Changing tokens requires a server restart. Existing MCP sessions tied to removed tokens fail authentication on their next request.

### HTTP behavior

- `Authorization: Bearer <token>` is required on `/mcp`.
- Missing or invalid token: `401` with `WWW-Authenticate`. When OAuth is enabled it includes `resource_metadata=".../.well-known/oauth-protected-resource/mcp"`.
- An MCP session ID created with a static token is bound to that token's hash. Using a different static token with the same session ID returns `403`.
- Static tokens and OAuth can be enabled at the same time.

## OAuth 2.1 for ChatGPT and OAuth-only clients

ChatGPT cannot send static API keys to remote MCP servers (see OpenAI's authentication guide linked below). It uses OAuth or no authentication. Since this connector never exposes an unauthenticated `/mcp`, OAuth is the ChatGPT path.

This server acts as both the protected resource and its own authorization server for a single owner. It implements the MCP authorization contract used by ChatGPT: protected resource metadata, authorization server metadata, dynamic client registration (DCR) for public clients, authorization code with PKCE `S256`, resource binding, refresh token rotation, and issuer identification.

### Enable OAuth

```bash
export FREEBUFF_MCP_PUBLIC_URL=https://mcp.example.com
export FREEBUFF_MCP_OAUTH_PASSWORD='a-long-unique-owner-password'
export FREEBUFF_MCP_OAUTH_SCOPES=read,write,run          # default
export FREEBUFF_MCP_OAUTH_REDIRECT_HOSTS=chatgpt.com,platform.openai.com,claude.ai,claude.com,localhost,127.0.0.1
```

- `FREEBUFF_MCP_PUBLIC_URL` must be the public HTTPS origin, with no path, query, or fragment. Loopback HTTP is accepted for local development.
- `FREEBUFF_MCP_OAUTH_PASSWORD` must be 12–512 characters. Use a password-manager-generated value.
- The server must be reachable from the client at that URL. For ChatGPT, it must be public HTTPS.

### Discovery endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /.well-known/oauth-protected-resource/mcp` | Protected resource metadata (also served at `/.well-known/oauth-protected-resource`) |
| `GET /.well-known/oauth-authorization-server` | Authorization server metadata |

Protected resource metadata:

```json
{
  "resource": "https://mcp.example.com/mcp",
  "authorization_servers": ["https://mcp.example.com"],
  "scopes_supported": ["read", "write", "run"],
  "bearer_methods_supported": ["header"],
  "resource_name": "Freebuff MCP Connector"
}
```

Authorization server metadata:

```json
{
  "issuer": "https://mcp.example.com",
  "authorization_endpoint": "https://mcp.example.com/oauth/authorize",
  "token_endpoint": "https://mcp.example.com/oauth/token",
  "registration_endpoint": "https://mcp.example.com/oauth/register",
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token"],
  "token_endpoint_auth_methods_supported": ["none"],
  "code_challenge_methods_supported": ["S256"],
  "scopes_supported": ["read", "write", "run", "offline_access"],
  "authorization_response_iss_parameter_supported": true
}
```

This server does not advertise Client ID Metadata Documents (CIMD). ChatGPT falls back to dynamic client registration. Authorization codes are short-lived and single-use; codes live in memory and are lost on restart. Pending codes are capped at 1000.

### Flow

1. **Dynamic client registration:** `POST /oauth/register` with JSON:

   ```json
   {
     "client_name": "My MCP Client",
     "redirect_uris": ["https://chatgpt.com/connector_platform_oauth_redirect"],
     "token_endpoint_auth_method": "none",
     "grant_types": ["authorization_code", "refresh_token"],
     "response_types": ["code"]
   }
   ```

   Response `201` includes `client_id` (prefixed `fbmcp_`). No client secret is issued; only public clients using `token_endpoint_auth_method: "none"` are accepted.

   Redirect URIs must use HTTPS (HTTP is allowed only for loopback hosts), must not contain credentials or fragments, and their host must be in `FREEBUFF_MCP_OAUTH_REDIRECT_HOSTS` or a subdomain of an allowed host.

   Registration is capped at 30 attempts per 15 minutes per socket IP (`429` beyond that) and at 200 stored clients. At the cap, the oldest client with no tokens and no pending authorization code is evicted; if every client is active or pending, registration returns `503 temporarily_unavailable`. Claude clients must use dynamic registration; this server does not advertise CIMD.

2. **Authorization request:** the client opens `/oauth/authorize` with `response_type=code`, `client_id`, registered `redirect_uri`, `code_challenge` (43–128 characters), `code_challenge_method=S256`, optional `scope`, optional `state`, and `resource=https://mcp.example.com/mcp`. If `resource` is present it must match exactly. If `scope` is omitted or blank, all `FREEBUFF_MCP_OAUTH_SCOPES` are requested. Any requested scope must be enabled; `offline_access` is accepted and advertised in authorization server metadata, and refresh tokens are always issued even when it is not requested. A `scope` value that contains only `offline_access` is rejected with `invalid_scope` so it cannot silently grant every scope.

   ChatGPT uses `https://chatgpt.com/connector_platform_oauth_redirect` when the authorization server supports issuer identification (this server does), or a callback-ID-specific URL under `https://chatgpt.com/connector/oauth/` otherwise. Both hosts are allowed by default, so the same client registration flow works in either case.

3. **Owner approval:** the server shows an HTML consent page naming the client, redirect destination, resource, and requested scopes. The owner enters `FREEBUFF_MCP_OAUTH_PASSWORD`. The page has no JavaScript, denies framing, and uses a strict Content Security Policy. Wrong passwords return `401`; 20 failures in 15 minutes from one IP return `429`. The IP is the direct socket address; behind a reverse proxy all clients share the proxy address.

4. **Authorization response:** on approval, `303` redirect to the exact registered redirect URI with `code`, `state` (if sent), and `iss=<publicUrl>`. Errors after the client and redirect URI are validated redirect with `error`, `error_description`, `state`, and `iss`.

5. **Token exchange:** `POST /oauth/token` with `application/x-www-form-urlencoded` (JSON is also accepted): `grant_type=authorization_code`, `code`, `client_id`, `redirect_uri`, `code_verifier`, optional `resource`. The server verifies the PKCE `S256` challenge, exact redirect URI, client, and resource. A failed verifier invalidates the code. Response:

   ```json
   {
     "access_token": "fbat_...",
     "token_type": "Bearer",
     "expires_in": 3600,
     "refresh_token": "fbrt_...",
     "scope": "read write run"
   }
   ```

6. **Refresh:** `POST /oauth/token` with `grant_type=refresh_token`, `refresh_token`, `client_id`, optional `resource`. Refresh tokens rotate: the old one is deleted and a second use fails with `invalid_grant`. Access tokens last 1 hour; refresh tokens last 30 days. Expired tokens are rejected (`401` on `/mcp`).

7. **Authenticated MCP calls:** `Authorization: Bearer fbat_...` on `/mcp`. The OAuth principal has subject `owner`, method `oauth`, the approved scopes, and the client ID/name. All OAuth clients share the single owner principal. MCP sessions are bound to the OAuth client ID, so a refreshed access token from the same client keeps the existing session; a token from another OAuth client gets `403` on that session. Confirmation tokens are bound to the exact access token hash, so if the token refreshes between requesting and using a confirmation token, request a new confirmation token.

### Token and client management

- OAuth state is stored in `$FREEBUFF_STATE_DIR/oauth.json` (mode `0600`) as SHA-256 hashes only.
- Dynamic clients are persisted and capped at 200, with oldest-unused eviction at the cap. Authorization codes (pending cap 1000) and confirmation tokens (pending cap 500, oldest evicted) are memory-only.
- To revoke all OAuth access, stop the server, delete `oauth.json` (and optionally restart with a new password), and start again. Clients must reconnect and re-authorize.
- Changing `FREEBUFF_MCP_OAUTH_PASSWORD` only affects future approvals; existing access/refresh tokens stay valid until they expire or state is removed.
- Changing `FREEBUFF_MCP_PUBLIC_URL` changes the token audience. Access tokens and refresh tokens bound to the old resource are rejected (access tokens are deleted on use), and pending codes become invalid. Reconnect clients after changing it.

## Operational security

- Keep `CODEBUFF_API_KEY`, static tokens, and the OAuth password in environment variables or an injected secret file, never in `mcp.json` committed to a repository. After loading configuration, the connector removes its own secret variables from `process.env` so agent commands spawned by the SDK do not inherit them; values stay in server memory.
- Use `FREEBUFF_MCP_AUTH_TOKENS_FILE` for file-based secrets in production.
- Do not paste tokens or the owner password into conversations or tool prompts. The connector never returns them.
- Terminate TLS in a reverse proxy and bind the connector to loopback or a private network.
- See [SECURITY.md](SECURITY.md) for the full threat model.

## References

- OpenAI, building MCP servers and authentication: <https://developers.openai.com/plugins/build/auth>
- OpenAI, custom MCP server setup: <https://developers.openai.com/api/docs/guides/custom-mcp-server>
- MCP authorization specification: <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization>
- RFC 9728, OAuth 2.0 Protected Resource Metadata; RFC 8414, Authorization Server Metadata; RFC 9207, Issuer Identification; RFC 7636, PKCE.
