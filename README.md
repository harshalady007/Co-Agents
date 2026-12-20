# Co-Agents

A desktop app where **Claude** and **ChatGPT** work on your task together. One AI
writes the answer, the other reviews it, and they go back and forth (up to 3
rounds by default) until the reviewer approves. You get one final answer, plus
the whole conversation.

It uses the subscriptions you already have (Claude Pro/Max and ChatGPT
Plus/Pro) through each company's **official command-line tool**. You don't need
API keys, and the app never sees your password or login tokens.

![Final answer](docs/images/final.png)

## How it works

| AI | Tool the app runs | Signs in with |
|----|-------------------|---------------|
| Claude | [Claude Code](https://www.npmjs.com/package/@anthropic-ai/claude-code) (`claude`) | your Claude account |
| ChatGPT | [Codex CLI](https://www.npmjs.com/package/@openai/codex) (`codex`) | "Sign in with ChatGPT" |

For each step, the app starts the tool, passes it the prompt, and shows the
reply as it streams in.

- **Discussion mode** (default): the AIs only write. Neither tool can read or change files.
- **Work in a folder**: you choose a folder. The lead AI may edit files in it,
  and the reviewer reads the actual changes (read-only). The app warns you the
  first time. A folder under git lets you undo.

Usage counts against each subscription's normal limits. If a tool hits its
limit, the run stops and tells you which AI hit it. Everything said so far is
kept in history.

**Personal use only.** Each person needs their own subscriptions, and
Anthropic doesn't allow other apps to offer Claude sign-in to other users.

## Setup

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Install both tools:
   ```bash
   npm i -g @anthropic-ai/claude-code @openai/codex
   ```
3. Sign in to each one, either with the **Sign in** buttons in the app or in a terminal:
   ```bash
   claude auth login
   ```
   ```bash
   codex login
   ```
4. Open Co-Agents. Both lights at the top should be green.

If the app can't find a tool, set its full path under ⚙ Settings. You can
find the path with `which claude` (macOS/Linux) or `where claude` (Windows).

## Using it

1. Type your task.
2. Optionally choose **Work in a folder**, which AI leads, and the number of rounds (1–5).
3. Press **Start** (or Ctrl/⌘ + Enter). Watch the **Conversation** tab, or press **Stop** at any time.
4. When it finishes, the **Final** tab shows the answer and whether the reviewer approved it.
   Use **Copy** or **Export…** (Markdown).

Past tasks are listed on the left. They're saved on your computer in the app's
data folder.

Settings (⚙): tool paths, time limit per turn (default 10 minutes), and extra
command-line options for each tool (for example `--model opus` for Claude Code).

## Developing

```bash
npm install
```
```bash
npm run dev
```
```bash
npm test
```

Build an installer for your platform:

```bash
npm run build:win
```
```bash
npm run build:mac
```
```bash
npm run build:linux
```

The installers go in `dist/`. The Mac build isn't signed, so the first time
you open it, right-click the app and choose **Open**.

### Layout

- `src/main/tools/`: starts the two CLIs and reads their JSON output (`claude.ts`, `codex.ts`)
- `src/main/orchestrator/`: the prompts and the lead/reviewer loop
- `src/main/workspace/`: tracks file changes in folder mode
- `src/main/runManager.ts`, `src/main/ipc.ts`: one run at a time, saving, the bridge to the window
- `src/renderer/`: the React interface

### Checking against new CLI versions

Both tools change often. If replies stop showing up, capture the real output
and compare it with `tests/fixtures/`:

```bash
echo "Say hi" | claude -p --output-format stream-json --verbose --include-partial-messages --no-session-persistence --tools "" > claude.jsonl
```
```bash
echo "Say hi" | codex exec --json --skip-git-repo-check --ephemeral -s read-only -o out.txt - > codex.jsonl
```
