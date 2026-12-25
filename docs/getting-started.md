# Getting started

From zero to your first automated agent run in about ten minutes.

## Prerequisites

- **Windows 10/11 x64** (the only packaged platform today; the app relies on
  Windows ConPTY for its terminals).
- For real answers, at least one **CLI AI agent** installed and signed in:
  Claude Code (`claude`), Grok or Gemini CLI. The app opens the agents you
  already use; it neither installs them nor replaces their logins. Codex
  accounts need a helper that is not public yet, see
  [Adding accounts](#adding-accounts).

## Install and launch

1. [Download the ZIP](https://github.com/snowyukitty/agent-orchestrator/releases/latest)
   and unzip the whole folder, for example into Documents.
2. Open `AgentOrchestrator.exe`. The file is not signed: Windows may warn, and
   a PC with Smart App Control turned on will not open it.
3. The app opens at an empty bus stop. Press **Try a made-up trip** to see one
   first: a second window opens with made-up accounts and pretend terminals,
   and nothing real starts. Or press **Add an account**.

The app lives in the system tray: closing the window hides it; quit from the
tray icon. To remove it, quit it and delete the folder, and
`%APPDATA%\agent-orchestrator` if you want your workflows gone too.

To check that your copy is the published one, compare this with
`SHA256SUMS.txt` on the release page:

```powershell
Get-FileHash .\AgentOrchestrator-0.5.0-win-x64.zip
```

### From source

With Node.js 22 or newer and Git:

```bash
git clone https://github.com/snowyukitty/agent-orchestrator.git
cd agent-orchestrator
npm ci
npm run sample   # made-up accounts, simulated terminals, a throwaway data folder
npm start        # your own accounts
```

## Your first workflow (2 minutes)

1. Open **All ready-made trips** and pick **Claude Auto Session**.
2. Press **Go**. The bus shows the step it is on; open **Terminals** to watch
   the workflow open Claude, wait for the prompt to be ready, type a ping,
   wait for the reply, and exit.
3. **What happened** shows the same run as a step-by-step timeline.

With two or more accounts, drag them onto the bus instead, write the question
under **Ask**, and press **Go**.

Every trip is an ordinary editable workflow — click a stop for its settings,
or open **More → See every step** for the whole list of blocks.

## The blocks in one paragraph

These are the names used in workflow files and beside each step number.

**Schedule** makes the workflow fire at a time (once, or daily with `cron`).
**Directory** sets the working directory. **Command** launches anything in the
terminal. **Agent Session** opens a session for a specific account.
**Send to Agent** types a prompt into one session, every session of one
agent, or all workflow sessions at once. **Wait for Agent** and
**Join Agents** watch real output (idle time and/or an "output contains"
pattern) instead of guessing with fixed delays — Join is the team barrier
that waits for *every* prompted session. **Loop / End Loop** repeats a
section. **Sleep** hibernates the PC.

## Adding accounts

Open **Agents**:

- **Local profiles (L2)** — for Claude Code, Grok, Gemini: create a profile
  that points the CLI at its own state directory (e.g. `CLAUDE_CONFIG_DIR`).
  Launch it once and log in inside that tab; the login sticks to that profile.
  Profiles accept paths and flags only — anything that looks like a
  credential is rejected by design.
- **Routed accounts (L1)** — for Codex, through `ai-agent-entrypoint`, a
  separate helper that has not been published yet. Without it, start Codex from
  a **Command** step (`codex`): the app sees when it goes quiet, but cannot
  collect its answer. With it, Codex accounts are discovered automatically and launch fail-closed: an
  unresolvable alias refuses to start rather than falling back to the wrong
  identity. Under **About this account**, **Open its terminal** opens the
  long-lived routed shell. **Open Codex directly** runs Codex as the routed target and is the only mode eligible for an
  exact-session scheduled prompt after a turn completes.

Each session gets its own tab; all sessions keep running and buffering while
hidden. The **quick-send bar** under the road and the terminal broadcasts an ad-hoc prompt
to the current session, one agent's sessions, or everything at once.

## Continue one session later

1. Open a routed Codex profile with **Agents → About this account → Open Codex directly**.
2. Complete one harmless turn. The app waits for a capability-validated Codex
   turn-complete notification and protected-paste mode before treating the
   session as schedulable.
3. Open **Schedules**, open **Write a message** under
   **A message for later**, and choose a future local time or **In 1 h**, **In 5 h**, or
   **In 24 h**. Add an interval only if
   the prompt should repeat.
4. Keep the app and that exact session running. At delivery time, it must still
   be provider-confirmed idle and quiet.

The prompt is stored locally in plaintext. Never include secrets. Restarting
the app ends the PTY and leaves the row disabled as `session_changed`; it will
not bind to a replacement. For work that should launch fresh, use the separate
timetable at the top of the same sheet. See the
[full safety contract](session-prompt-scheduling.md).

## Two things worth automating on day one

- **[The 5-hour-window pre-warm](five-hour-window.md)** — schedule a trivial
  early-morning ping so your metered usage window rolls over mid-morning and
  one working session spans two windows. Template: **Usage-window pre-warm**.
- **Parallel research → synthesis** — fan one question out to two accounts,
  collect one explicit framed result from each with a named **Join Agents**,
  and hand the complete bundle to a synthesis prompt. Template of the same
  name; results are journaled and inspectable under **Runs**.

## Where things live

- Workflows: `%APPDATA%/agent-orchestrator/workflows/` (atomic writes,
  versioned format).
- Exact-session prompts:
  `%APPDATA%/agent-orchestrator/session-prompt-schedules.json` (bounded,
  atomic, local plaintext; never store secrets).
- Run journal: encrypted with the OS keychain via Electron `safeStorage`,
  inspectable in-app under **Runs**. History loads in stable cursor pages.
  Retention by terminal-run count and/or age is previewed before confirmation;
  it never runs automatically and never deletes an active run. Interrupted-run
  detail reports whether evidence is blocked, ambiguous, or a recorded boundary.
  When the cheap gate passes, **Inspect protected evidence** asks main to decrypt
  the captured snapshot locally, prove its control-flow prefix, verify protected
  results, classify runtime reconstruction, and re-resolve profiles. Only
  redacted facts return to the Runs view, and no workflow is executed. See the
  [resume design](resume-design.md).
- Settings: `%APPDATA%/agent-orchestrator/settings.json`.

No telemetry or analytics. The app talks to the terminals you launch and uses
one process-local named pipe for minimal direct-Codex lifecycle receipts.

## Troubleshooting

- **“… was not found on this computer”** — the agent's own program is not
  installed, or not on `PATH`. Install it, then start this app again.
- **Session opens then instantly dies** — the working directory doesn't
  exist, or the CLI isn't on `PATH` for the spawned shell.
- **Scheduled run missed while minimized** — the machine was asleep. The
  in-app heartbeat survives tray/lock but not sleep; disable sleep for the
  scheduled window or use a wake timer.
- **Exact-session row says `session_changed`** — the original PTY exited, the
  app restarted, or its identity could no longer be proven. This state is
  permanent by design; recreate the row against a new direct session.
- **Direct session cannot be scheduled yet** — complete one Codex turn first.
  Running turns, approval waits, account shells, local profiles, and providers
  without a capability-validated lifecycle signal deliberately remain
  ineligible. A Codex TUI that has not enabled bracketed-paste mode is also
  unavailable, because multiline delivery would be unsafe.
- **First Enter swallowed by an interactive CLI** — expected; typed
  submission deliberately double-taps Enter.
- **Waits that never finish** — prefer **Output contains** over idle-only
  completion when the agent streams slowly; idle observes silence, not
  success.
