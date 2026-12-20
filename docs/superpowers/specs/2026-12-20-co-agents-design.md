# Co-Agents: design

Date: 2026-12-20
Status: draft, awaiting approval

## Intent

A personal desktop app where the user types one task and two AIs, Claude and
ChatGPT, work on it together and return one final answer. It uses the user's
existing **Claude subscription** (Pro/Max) and **ChatGPT subscription**
(Plus/Pro), not paid API keys.

Why: one AI checking the other gives a better result than either alone, and
the user already pays for both subscriptions.

## Key constraint: how the subscriptions are used

The app does **not** take login tokens or cookies from the chatgpt.com or
claude.ai websites. That breaks both providers' terms and gets blocked.

Instead it runs the providers' **official command-line tools**, which sign in
with the subscriptions themselves:

| AI | Tool | Sign-in |
|----|------|---------|
| Claude | Claude Code CLI (`claude`, npm `@anthropic-ai/claude-code`) | `claude` → log in with Claude account |
| ChatGPT | OpenAI Codex CLI (`codex`, npm `@openai/codex`) | `codex` → "Sign in with ChatGPT" |

The app runs each tool in its non-interactive mode (`claude -p …`,
`codex exec …`), sends it a prompt, and reads its output as a stream
(JSON-lines output where the tool offers it). Each tool keeps its own login on
disk; the app never sees or stores credentials.

Consequences:
- Personal use only. Distributing it so others sign in with their Claude
  account through this app is not allowed by Anthropic; that is a non-goal.
- Usage counts against each subscription's normal limits. The app must keep
  round counts low and show when a tool reports a rate/usage limit.

## Goals

1. Desktop app (Windows, macOS, Linux) built with Electron.
2. One task box; the user submits a task and watches the two AIs work live.
3. Two modes:
   - **Discussion mode** (default, no folder): the AIs only talk and write.
     Both tools run read-only / with no file or shell tools.
   - **Folder mode**: the user picks a folder; the lead AI may read and edit
     files in it. The reviewer stays read-only.
4. Collaboration style **Lead + Reviewer**:
   1. Lead writes a plan and a first answer.
   2. Reviewer critiques: mistakes, gaps, better ideas, and ends with a
      verdict `APPROVED` or `CHANGES NEEDED`.
   3. If changes are needed, lead revises using the critique; reviewer
      reviews again.
   4. Stop when reviewer approves or after **3 rounds max** (setting, 1–5).
   5. Final answer = lead's last version. If the cap was hit without
      approval, show the reviewer's remaining objections under it.
5. Default lead is Claude, reviewer is ChatGPT; a toggle swaps them.
6. Screen shows: sign-in status for each tool (with a button that opens a
   terminal running that tool's own login), a **Final** tab, a
   **Conversation** tab with every message labelled by AI and round, and a
   **Stop** button that kills the running tools.
7. History: past tasks (task, mode, folder, full conversation, final answer)
   saved locally and reopenable.
8. Copy final answer to clipboard; export a task as Markdown.

## Non-goals

- No paid API keys, no scraping the providers' websites.
- No sharing, accounts, cloud sync, or multi-user features.
- No second collaboration style yet ("both answer, then merge") — possible
  later, so keep the orchestration logic separate from the UI.
- No model-picker beyond what each CLI uses by default (a free-text "extra
  flags" field per tool is acceptable if cheap).

## Anti-goals (would make it a failure even if it works)

- Handling or storing the user's passwords/tokens.
- Burning through subscription limits with long, unbounded back-and-forth.
- Either AI changing files when the user did not pick a folder.
- Looking frozen: output must stream in as it arrives.

## Approaches considered

| Approach | Trade-off | Decision |
|----------|-----------|----------|
| Electron | Real cross-platform app, easy to spawn CLIs and stream output, JS/TS is easy to maintain; large download (~150 MB) | **Chosen by the user** |
| Tauri | Small and light, but Rust backend makes changes harder and CLI handling is more code | Rejected |
| Local web app in browser | Fastest to build, but not a real desktop app | Rejected (could be wrapped later) |

## Decided how

- Electron + TypeScript.
- The CLIs are **not bundled**; the app detects them on PATH (with a
  settings field to point at a custom path) and tells the user how to install
  them if missing.
- Each turn is a fresh CLI run with the full needed context in the prompt
  (task + previous answer + critique). No reliance on CLI session resume, so
  the loop is simple and either tool can be swapped.
- Read-only enforcement uses each CLI's own permission/sandbox options
  (e.g. Codex `--sandbox read-only`; Claude Code permission mode / disallowed
  tools). In folder mode the lead runs with its working directory set to the
  folder and edit permission limited to that folder; it must not get
  unrestricted shell access without the user confirming in settings.
- History stored as JSON files in Electron's user-data folder.

## Calls made while writing this up (check these)

- **Folder mode edits happen without asking per change.** Picking a folder is
  the consent; the app warns once that files will be changed and suggests a
  folder under git. Edits never reach outside the chosen folder.
- **In folder mode the reviewer reads the actual changes**: it gets the
  lead's summary plus the list of changed files and their diffs (git diff if
  the folder is a git repo, otherwise a before/after snapshot the app takes),
  and has read-only access to the folder.
- **No attachments in v1** (no dropping files or images into discussion
  mode); folder mode covers working with files.
- **Turns run one at a time**, never both AIs at once, so usage stays
  predictable.

## Left to the builder

- Exact CLI flags and output parsing: verify against the installed versions
  (`claude --help`, `codex exec --help`) rather than memory; isolate them in
  one adapter per tool so flag changes touch one file.
- Wording of the lead and reviewer prompts (they must ask the reviewer for an
  explicit final verdict line that the app can parse; treat an unparseable
  verdict as `CHANGES NEEDED`).
- UI framework inside Electron (React or plain), styling, packaging tool.
- Error display: tool missing, not signed in, usage limit hit, tool crash,
  timeout (sensible default per turn, e.g. 10 minutes, configurable).
- Tests: unit tests for the orchestration loop using fake tool adapters;
  the real CLIs can't run in CI without logins.
