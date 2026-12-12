# Build and host with Blockyard MCP

Build in your own coding assistant and use Studio for visual editing, playtesting and releases. Blockyard stores your source, builds it and hosts a multiplayer preview. You can close your laptop and the last working build stays online while the host is running.

## Connect a coding assistant

Open **+ Create → Connect MCP** on your Blockyard site, or go directly to `/?studio=connect` on that site. Choose **Codex** or **Claude Code** and copy the command. You can also start from the terminal if you already have your host's MCP URL. You need a Blockyard account with upload access. You can sign in and accept the host's terms during connection.

The assistant runs under the account and billing settings you use in your local client. Choose [Codex with your ChatGPT plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) or [Claude Code with a supported subscription](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan). Check which account your client is using, especially if you also use API keys. Plan limits still apply. This workflow needs no AI provider key on the Blockyard server and no local game checkout.

The commands below use the default development host from `npm run dev`. For a hosted server, replace `http://localhost:8787/mcp` with the HTTPS address shown in Studio.

### Codex

```sh
codex mcp add blockyard --url http://localhost:8787/mcp
```

Approve the request in your browser. If the browser doesn't open, run `codex mcp login blockyard`. Start a new [Codex session](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

### Claude Code

```sh
claude mcp add --transport http --scope user blockyard http://localhost:8787/mcp
claude mcp login blockyard
```

You can also choose Blockyard in [Claude Code's `/mcp` menu](https://code.claude.com/docs/en/mcp) to authenticate. The user scope makes the connection available across your projects.

### Make a first game

Try this in a new conversation after connecting.

> Use Blockyard to make Lantern Dash, a timed scavenger hunt. Check my games first. Add a combo bonus for quick pickups, test it and give me the play and Studio links.

- **Play** opens the hosted preview for anyone with the link, as a guest. Leave it open for live changes. Player progress in previews is temporary.
- **Studio** opens that exact remote draft for its owner or invited editors. The link itself grants no editing rights.
- **Publish** creates or updates the release under its game ID. The default MCP connection cannot publish. The owner can publish a passing build in Studio. Listing a game publicly is a separate choice.

Ask your assistant to change something while you play. The preview address stays the same. You can return later from another machine using `list_games` or **Live**. A failed build leaves edits saved and the last successful build playable. Fix the reported problems using the latest revision.

### Manage access

Only approve a connection you started. The local app supplies its display name. It can read and edit your drafts, copy the source of games you own, edit projects shared with you and delete your own drafts. Its AI provider may process the files it reads. Keep secrets out of game files and prompts.

Under **Live → Editor access**, **Disconnect** revokes one connected app and **Disconnect all editors** revokes every connection and manual editor token for the account. Existing previews stay hosted. **Delete draft** stops a preview.

For a [Streamable HTTP](https://modelcontextprotocol.io/specification/latest/basic/transports) client without OAuth, open **Manual editor token**. Store the token in a secret store and send it as `Authorization: Bearer <token>` to `/mcp`. Keep **Also allow publishing** off for everyday work. Never put tokens in URLs or checked-in files.

## Start on the website

1. Sign in on a server where you have upload access. If prompted, accept the upload terms in **Your games**. For local development, run `npm run dev` and sign in with a development account.
2. In **Live**, choose **Start from local draft** to copy your current Studio project once, **Open hosted game** to copy a game you own, or select an existing remote project. Use **Local** to return to the separate browser copy. The left panel shows projects and files. The right panel contains publishing and MCP controls. On a phone, use the panel buttons on the top bar to open them.
3. Click **Open preview** and start playing. Keep that tab open. In the Live editor, try **Save & reload** or press Cmd+S / Ctrl+S. Saving builds the draft, while **Publish…** is a separate action.
4. Use **Download source** for a ZIP of all the saved remote files. **Delete draft** permanently removes that copy and stops the preview. Published games stay online.

## Work with someone else

In **Live tools**, the owner can choose **Invite editor**. Send the one-use code privately. It expires in 15 minutes. The other person signs in with upload access and chooses **Join project**, or uses `join_project` from MCP. Editors can read and change all draft files and rebuild the preview. Only the owner can invite, revoke, checkpoint, restore, run the built-in agent, delete the draft or publish. **Revoke all** ends shared access and invalidates unused codes. Downloaded copies stay with their recipients.

This is revision-based collaboration. Clean files follow remote changes. Two people working on the same revision must reconcile the second save. **Checkpoint** stores one copy of all files. **Restore** replaces the draft with that copy and rebuilds.

Use **Scene** on a saved Studio project to edit its objects visually. **Save & reload** applies all scene changes together. **Save copy** preserves the scene as JSON if a remote change prevents saving. For a draft with custom setup, edit the code directly. The [creator guide](CREATORS.md) covers scene data and the optional **Studio AI** service.

## How an edit works

Call `create_game` with these arguments.

```json
{ "game": "lantern-dash", "template": "hunt", "title": "Lantern Dash" }
```

Open the returned `play` URL. Call `read_file` with `{"game":"lantern-dash","path":"server.ts"}`. Use the actual `revision` from the response in place of the example value below when calling `edit_file`.

```json
{
  "game": "lantern-dash",
  "revision": "0123456789abcdef01234567",
  "path": "server.ts",
  "oldText": "'Hearts'",
  "newText": "'Lanterns'"
}
```

The open preview should show **Lanterns** after the build. Studio follows remote changes automatically when the file is clean. If you have unsaved changes, copy those edits before using **Refresh file**, then reconcile the changes. A stale revision always rejects the write.

### Tool reference

| Tool | Arguments and behavior |
| --- | --- |
| `list_games` | Pass `{}` to see your drafts, hosted games, templates and publishing permission. |
| `create_game` | Give a `title` or `idea` to generate an available ID, or choose a `game` ID with 2–32 lowercase letters, digits or dashes, beginning with a letter. Use the returned `game` for subsequent edits. Supply `template` (`hunt`, `jumps`, `sprint` or `rover`), optional `title` and `idea` using [Studio's local rules](STUDIO.md), or provide a complete `files` map of text sources. A draft doesn't reserve the public ID. |
| `open_game` | Copy the current uploaded source of a `game` you own. Each account gets its own draft. Resume an existing draft with `list_files`. |
| `list_files` | Pass `game` for paths, sizes, revision, `play` and `studio` links, build `problems` and recent runtime `issues`. The `hosting` field is `live`, `last_good_build` or `offline`. Only `ready: true` means the current revision is playable. |
| `read_file` | Pass `game` and `path`. The default page is 32,000 characters. Pass `limit` up to 262,144 and use `next` as `offset` until it is null. Use `encoding: "base64"` for binary files. |
| `search_files` | Find literal `query` text in a `game`. Returns up to 80 matching lines with paths and line numbers. |
| `read_api` | Look up a symbol with `query` or a starting `line` in `section`. Choose `game`, `models`, `scene`, `landmarks`, `wardrobe` or `physics`. |
| `write_file` | Create or replace `path` with `content`. Use `createOnly: true` to reject overwrites, or `encoding: "base64"` for padded base64. |
| `edit_file` | Replace an exact `oldText` with `newText` in `path`. Include enough context for a unique match, or opt into `replaceAll: true`. |
| `move_file`, `delete_file` | Move `path` to an unused `to` path or remove `path`. Use relative paths with `/` separators. |
| `apply_edits` | Send up to 64 operations in `edits`, each with `op` equal to `write`, `edit`, `move` or `delete` and its file arguments. The batch commits together and builds once. |
| `read_scene` | Pass `game` to read objects, template settings, component defaults, style options and whether setup is editable. |
| `update_scene` | Pass `game`, `revision` and the complete `objects` array. Existing objects you omit are removed. Supports `preview: false`. |
| `join_project` | Pass the one-use `code` issued by the owner in Studio. |
| `checkpoint`, `restore_checkpoint` | Pass `game` and `revision` as owner. Save one recovery point or restore it and rebuild. |
| `preview_game` | Build a staged draft or retry a build. |
| `publish_game` | Release the tested revision with explicit publishing permission. |
| `delete_draft` | Remove the draft and take its preview offline. |

All changes to an existing draft take `game` and `revision`. For several related changes, prefer `apply_edits`. To stage a longer series, pass `preview: false` on creation or file changes, then call `preview_game` with the final revision. Send one write request at a time per account.

### Recovery and performance

- Tool responses include `structuredContent` and JSON text. After a conflict, read the current source and reapply the intended change. An invalid operation rolls back the whole batch.
- A build error returns `isError` with the **saved** revision and diagnostics. Fix that revision. The previous working preview stays available. A client runtime fault can pause the preview until the next corrected build.
- Identical saves on ready drafts skip compilation. Identical compiled output skips reload. When server code and assets match the tested build, client changes reuse the running simulation. The sandboxed screen reconnects, so player state can reset and the browser may need a click to recapture the pointer. Editing only `update(game)` between `/*! @live-begin */` and `/*! @live-end */` in a current template can keep the same socket, players, timers and progress. Keep persistent values in the object returned by `live(previous)`. The original setup and callbacks stay in memory.
- The server smoke-tests changed rules before applying them. An in-place change requires matching compiled code outside the markers, unchanged client and assets, no worker entries, and a compiled server smaller than 256,000 characters. The room restarts after 48 in-place edits or for incompatible changes such as a new scene or modified setup. A new preview also picks up all changes.
- Preview guests earn no persistent rewards or play stats. Publishing runs the release checks again and affects new rooms. A new game starts link-only. If the hosted source or ownership changes, download your edits, reopen the hosted version in a fresh draft and merge them before publishing.

## Hosting

Use the [normal game server and sandbox setup](PLATFORM.md#games-outside-the-platforms-build). Set `PUBLIC_URL` to the externally reachable game server origin and put the canonical website first in `SITE_ORIGINS`. Set `UPLOADERS` according to who may create games. Keep the game library volume persistent, including `.drafts.sqlite` and its SQLite journal files.

Forward `/mcp` with the authorization, content negotiation and MCP headers intact, including the `WWW-Authenticate` response header. Route `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server`, `/oauth/*` and `/auth/*` to the same game server. Use HTTPS outside local development. Preserve the original host and forwarded protocol. Configure Discord sign-in for the game server.

The [MCP authorization flow](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) supports dynamically registered native editors with an HTTP loopback callback, authorization code and PKCE S256. Access lasts one hour. Rotating refresh credentials expire after 30 days of inactivity. Keep `accounts.sqlite` persistent alongside the library. Pending approvals and one-minute codes live in memory, so route a login to a single server process and retry after a restart.

Forward `/uploads/editor` and its subpaths for Studio. Allow long-lived, unbuffered server-sent events on `/uploads/editor/changes` and `/g/<preview-id>/live`. Only Live editors and previews subscribe. Published games do no polling for changes.

The editor accepts up to 3 MiB per JSON request, 1,000 files and 16 MiB per project, and ten drafts per account. The default preview budget is 240 builds per hour, separate from the 20 uploads per hour for releases. Development servers and administrators are exempt from the hourly budgets. The server keeps the last two preview builds and prunes their unused assets.
