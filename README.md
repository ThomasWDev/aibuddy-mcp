# aibuddy-mcp

An MCP server and CLI that let AI agents generate **images, short videos and music** with AIBuddy.
Point Claude, Cursor, Codex or VS Code at it, then just describe what you want.

Every call is billed to your own AIBuddy credits through the public v2 API — the same key the
AIBuddy apps use. No provider keys and no other accounts.

## Tools

| Tool | What it does |
|---|---|
| `generate_image` | Text → image. Returned inline, and saved to disk when `AIBUDDY_OUTPUT_DIR` is set. |
| `edit_image` | Image + prompt → restyled variant. JPEG around 1024px; 480 KB cap once encoded. |
| `generate_video` | Text or still → short clip. Async: returns a `task_id`, or blocks with `wait_seconds`. |
| `generate_music` | Text → song or instrumental. Async, same pattern. |
| `get_task` | Status and result URLs of a video/music job. Ids expire after 24 h. |
| `list_models` | The image, video and music models available right now. No key needed. |

## Setup

You need Node 18+ and an AIBuddy API key from
<https://denvermobileappdeveloper.com/aibuddy-api>.

Install straight from GitHub — `npx` fetches and runs it, nothing to clone:

```bash
npx -y github:ThomasWDev/aibuddy-mcp models
```

Pin a release with `github:ThomasWDev/aibuddy-mcp#v0.1.2`.

**Claude Desktop** — Settings → Developer → Edit Config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "aibuddy": {
      "command": "npx",
      "args": ["-y", "github:ThomasWDev/aibuddy-mcp"],
      "env": { "AIBUDDY_API_KEY": "ab_live_...", "AIBUDDY_OUTPUT_DIR": "~/Pictures/AIBuddy" }
    }
  }
}
```

**Claude Code**

```bash
claude mcp add aibuddy -e AIBUDDY_API_KEY=ab_live_... -- npx -y github:ThomasWDev/aibuddy-mcp
```

**Cursor** — `~/.cursor/mcp.json`, same `mcpServers` block as Claude Desktop.

**VS Code** — `.vscode/mcp.json`:

```json
{
  "servers": {
    "aibuddy": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:ThomasWDev/aibuddy-mcp"],
      "env": { "AIBUDDY_API_KEY": "ab_live_..." }
    }
  }
}
```

**Codex** — `~/.codex/config.toml`:

```toml
[mcp_servers.aibuddy]
command = "npx"
args = ["-y", "github:ThomasWDev/aibuddy-mcp"]
env = { AIBUDDY_API_KEY = "ab_live_..." }
```

Then ask: *"make a 16:9 hero image of a lighthouse at dusk, then turn it into a 5-second video."*

## CLI

```bash
npx -y github:ThomasWDev/aibuddy-mcp models
npx -y github:ThomasWDev/aibuddy-mcp image "a lighthouse at dusk, oil painting" --aspect 16:9 --out ./art
npx -y github:ThomasWDev/aibuddy-mcp edit room.jpg "furnish in warm modern style"
npx -y github:ThomasWDev/aibuddy-mcp video "slow drone push-in over the lighthouse" --image art/image-1.png --wait 300
npx -y github:ThomasWDev/aibuddy-mcp music "calm piano for a product demo" --instrumental --wait 300
npx -y github:ThomasWDev/aibuddy-mcp task task_video_abc123
```

Add `--json` for machine-readable output. Exit codes: `0` ok, `1` the API refused or an image could not be saved, `2` bad arguments.

## Configuration

| Variable | Meaning |
|---|---|
| `AIBUDDY_API_KEY` | Required for every tool except `list_models`. |
| `AIBUDDY_OUTPUT_DIR` | Where MCP mode saves images; `~` is your home folder. The CLI defaults to the current directory. |
| `AIBUDDY_API_URL` | API root override (stage root, without `/v2`). Must be `https://`; plain `http://` is refused except on localhost, so the key is never sent in cleartext. |

## Protocol

Dual-era. Speaks MCP **2026-07-28** (stateless: `server/discover`, per-request `_meta`,
`resultType`, cacheable `tools/list`) and the legacy `initialize` handshake
(2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05) that most installed clients still use.
No runtime dependencies. Diagnostics go to stderr; stdout carries protocol bytes only.

## Development

```bash
npm test                     # from this directory
```

## Community

Questions about the tools or the API: join the Discord server at https://discord.gg/y52ZYCaKA5. Product page: https://aibuddy.life/
