# <img src="frontend/public/dima2-icon.svg" alt="" width="48" align="center"> dima2

A UI for git worktrees across your projects: a table of everything in flight, a diff / markdown-review
workspace per worktree, and a detached tmux terminal per session. Review comments on a markdown file
can be sent straight into the active terminal session.

Design reference: `docs/initial_plan/` (brainstorm + UI mockups).

## Install

Needs [uv](https://docs.astral.sh/uv/), git, tmux and curl (Linux or macOS; on Windows, use WSL).

```sh
uv tool install --force https://github.com/Joe-Withers/dima2/releases/download/v0.6.0/dima2-0.6.0-py3-none-any.whl
dima2                                          # http://localhost:8000
```

To upgrade, run the install command shown on the [latest release](https://github.com/Joe-Withers/dima2/releases/latest).
`dima2 --help` lists the options (`--host`, `--port`). It listens on localhost only by default, since its terminals
give shell access.

### Open it as an app

With dima2 running, Chrome and Edge can install the page as an app with its own window and taskbar/dock icon:

- **Chrome:** ⋮ menu → *Cast, save and share* → *Install page as app…* (older versions: *More tools* → *Create
  shortcut…* → tick *Open as window*)
- **Edge:** ⋯ menu → *Apps* → *Install this site as an app*

The app is just a window onto the server, so `dima2` still has to be running, and it is tied to the address it was
installed from: install it again if you change `--port`. On WSL, install it from the Windows browser; `localhost`
is forwarded.

State lives in `~/.dima2/dima2.db` (override with `DIMA2_DB`). Sessions are tmux sessions named `dima2-<id>`,
so they survive restarts of the backend and the browser.

## Viewing files

Markdown, HTML and SVG files open rendered; the switch in the file's header shows the **Raw** source, or the **Diff** if the
file was modified. HTML runs sandboxed: its scripts work, but can't make network requests or reach dima2.

## Dictation

The microphone button in the session tab bar (or `Ctrl+Shift+Space`) records what you say. Pause to read it back and
edit it, resume, then **Finish** (`Ctrl+Enter`): Haiku tidies the ramble, and the text goes into the comment box you
last used, if it's still open, or else the session that's open when you finish. Nothing is submitted for you. **Show original** has the raw transcript.

Speech is transcribed on your machine by [Parakeet v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), downloaded
on first use (about 670 MB) and using about 1.2 GB of memory while you dictate. The cleanup
sends the transcript to Claude through your `claude` login; without it you get the transcript as is. Browsers only
allow the microphone on `localhost` or https.

## Develop

Needs Node 18+ as well.

```sh
cd frontend && npm install && npm run dev      # http://localhost:5173, proxies /api
cd backend && uv run dima2 --reload
```

A source checkout serves `frontend/dist` if it's built (`npm run build`), so `uv run dima2` alone works too.

To release, bump `version` in `backend/pyproject.toml` and the install URL above, commit, and push a matching tag (`git tag v0.2.0 && git push
--tags`). The Release workflow builds the frontend into the wheel and attaches it to a GitHub release.

## Agent status

For Claude Code sessions, dima2 writes hooks into the worktree's `.claude/settings.local.json` (git-ignored
via `.git/info/exclude`) when a session is started. They POST the agent's events to the backend using
`DIMA2_SESSION_ID` / `DIMA2_URL`, which are set only inside dima2 sessions. This drives the **needs input**
pill (a permission prompt or question is waiting), the **done** badge (the agent finished a turn and you
haven't opened the worktree since), and the attention count in the browser tab title. Other agents still get
running / idle from terminal activity.

## Test

```sh
cd backend && uv run pytest
cd frontend && npm run build   # type-checks
```

## Layout

- `backend/dima2/git.py`, `tmux.py` — thin wrappers over the `git` and `tmux` CLIs
- `backend/dima2/routes/` — projects, worktrees (diff, content), sessions (PTY websocket), comments (+ send), views, dictation
- `backend/dima2/dictation.py` — speech to text and the cleanup prompt
- `frontend/src/workspace/` — the worktree workspace (file tree, diff, markdown review, terminal)
- `frontend/src/markdown/` — shared markdown renderer (sanitized HTML, mermaid, stable block ids)

## License

[MIT](LICENSE)
