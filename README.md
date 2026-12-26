# Agent Orchestrator

**Hold on. We're one frog short.**

Give several AI agents the same question, then go and make tea. Agent
Orchestrator is a Windows app that keeps the bus at the stop until the last one
is back, and takes all the answers to whoever writes them up. Each agent runs
in its own terminal, with the command-line tool and the account you already use.

**[Download for Windows](#install-and-run)** ·
**[Try the simulation in your browser](https://snowyukitty.github.io/agent-orchestrator/)** ·
[Getting started](docs/getting-started.md) ·
[Features](docs/features.md) ·
[Authoring workflows](docs/authoring-workflows.md) ·
[Changelog](CHANGELOG.md) ·
[Roadmap](docs/roadmap.md)

![The window during a trip. The beaver is back with a parcel on the roof, the frog is still working at its desk on the hill, and the sign on the bus reads 1 of 2 back.](docs/assets/readme/waiting.png)

> The pictures on this page are the real window during a sample run
> (`npm run sample`): made-up accounts, simulated terminals, no agent started.
> `npm run pictures` takes them again.

## Everyone on the bus

![Before the trip. Two animals are aboard, three wait at the stop, and the workflow lies below as Start, Ask both of them, Wait for everyone and Hand it all to.](docs/assets/readme/plan.png)

Every account you have waits at the stop as an animal, one kind per agent. Drag
or tap them aboard, write the question once, and press Go. The trip under the
bus is an ordinary workflow: **More → See every step** shows every block.

The bus waits at one **Join Agents** barrier for every session the workflow
prompted since the previous wait. If somebody runs out of time or closes early,
the trip stops there by default instead of going on with half the answers.

## Quiet isn't finished

A silent terminal may be done, thinking, or waiting for you to say yes. When
nothing but silence ended the wait, the window says “went quiet” and leaves the
judgement to you. Only an explicit result or a matched text counts as an answer.

## Every parcel has a tag

![The write-up opened after the trip, with the line Untrusted input: agents wrote this. Check it before you act on it.](docs/assets/readme/answer.png)

Answers travel as labelled, bounded *untrusted* data. A send block can ask for
an explicit result, the join collects the complete ones in a stable order, and a
later send may attach them. Partial, empty or truncated bundles never reach
another agent by default. The label is a reminder, not a lock.

Every trip is journaled: what ran, what started it, each step and how it ended.
Snapshots and answers are encrypted with Electron `safeStorage` and decrypted
only when you open one; raw terminal history is never journaled. An interrupted
run can be *inspected*, never replayed. [`docs/resume-design.md`](docs/resume-design.md)
says why.

## Why schedule an agent? The 5-hour-window trick

Subscription CLI agents meter usage in a rolling 5-hour window that starts at
your **first message**. Schedule a trivial ping at 05:00 and the window spans
05:00–10:00 — so when you sit down at 09:00, a *fresh* window opens at 10:00 and
one working morning spans two windows' worth of usage. The **Usage-window
pre-warm** template ships this pattern ready to run; the
[full walkthrough](docs/five-hour-window.md) covers tuning the ping time and
pre-warming several accounts with a single `Send to All → Join Agents` stage.

The **Schedules** panel now makes two different operations explicit:

- **A message for later** continues one exact live session: it stores a one-shot or repeating prompt
  for one lifecycle-confirmed routed Codex PTY. The binding includes a random
  session incarnation; it never retargets or launches a replacement. The app
  must stay running, and any restart leaves the row visible but permanently
  disabled as `session_changed`.
- **The timetable** launches new work: it keeps the existing saved-workflow schedule for work that
  should start after a quota reset without depending on a current PTY.

Exact-session prompt text is stored locally in plaintext. Never put passwords,
tokens, credentials, or other secrets in a scheduled prompt. The full delivery
and crash contract is in
[`docs/session-prompt-scheduling.md`](docs/session-prompt-scheduling.md); the
authority-preserving adapter boundary is in
[`docs/session-continuation-backends.md`](docs/session-continuation-backends.md).

## Multi-account agent control

Each session is "which agent, as which account", and the guarantee behind that
pairing is stated rather than implied:

| Level | What it means | How a session starts |
|---|---|---|
| **L1 · routed** | A Codex alias owned by `ai-agent-entrypoint`, a separate helper that is not public yet, which builds the child environment | account shell, or explicit direct Codex through the public `target run` contract |
| **L2 · env-only** | A local profile that points the agent at its own state directory (`CLAUDE_CONFIG_DIR`, `GROK_HOME`, …) for that child process | `powershell.exe` with env overrides |
| **L0 · native** | No account selected | plain `powershell.exe` |

- **Routed accounts are discovered, not configured here.** The app asks
  `ai-agent-entrypoint` for its Codex aliases and launches through it. It is
  never a source of account truth.
- **Local profiles cover the CLIs nobody manages yet.** Claude Code, Grok, and
  Gemini get a per-account state directory and one login inside that session.
  That is a weaker guarantee than routing, and the UI says so — it is never
  described as isolation.
- **No credentials are stored by this app.** Profile environments accept paths
  and flags only; anything token-shaped is rejected with an explanation, and
  account paths are stripped before they reach the UI, the log, or an export.
- **Routed launches fail closed.** An alias that cannot be resolved refuses to
  start rather than quietly falling back to the native login.

Sessions appear as tabs above the terminal and keep running while hidden. The
quick-send bar targets the current session, every session of one agent, or all
of them at once, typing concurrently so one slow target does not serialize the
broadcast.

## Install and run

**[Download Agent Orchestrator 0.5.0 for Windows](https://github.com/snowyukitty/agent-orchestrator/releases/download/v0.5.0/AgentOrchestrator-0.5.0-win-x64.zip)**
(ZIP, 149 MB, 64-bit Windows 10 and 11). Unzip the whole folder and open
`AgentOrchestrator.exe`. The file is not signed: Windows may warn, and a PC with
Smart App Control turned on will not open it. `SHA256SUMS.txt` on the
[release page](https://github.com/snowyukitty/agent-orchestrator/releases/latest)
lets you check your copy.

No account is needed to look around: press **Try a made-up trip**. For real
answers, have at least one agent installed and signed in: Claude Code, Grok or
Gemini CLI. The app opens them; it does not install them.

**Codex, for now:** an account for Codex needs `ai-agent-entrypoint`, a helper
program that has not been published. Without it, Codex can be started from a
**Run a command** step, and the app cannot collect its answer.

To run it from source instead, with Node 22+ and Git:

```bash
git clone https://github.com/snowyukitty/agent-orchestrator.git
cd agent-orchestrator
npm ci
npm run sample           # look around first: made-up accounts, simulated terminals
npm start                # run from source, with your own accounts
npm run build            # package to dist/ and verify the package
```

## Limits worth knowing

- **Handoff framing is not prompt-injection isolation.** Bundles are labelled
  untrusted and delimiter-escaped, but they still enter the next agent's prompt.
- **Journal evidence is not automatic resume.** An interrupted run yields a
  metadata assessment and an optional protected inspection, never an executable
  plan.
- **Idle-only completion observes silence, not success.** Use *Output contains*
  when a stage needs proof of a semantic response.
- Workflows are ordered block programs with `Loop` / `End Loop` pairs, not a
  general-purpose DAG.

The full list, with the reasoning, is in
[`docs/limitations.md`](docs/limitations.md).

## Documentation

| Page | What it covers |
|---|---|
| [The page](https://snowyukitty.github.io/agent-orchestrator/) | A trip you can play, in English, Japanese and Traditional Chinese |
| [Getting started](docs/getting-started.md) | First run, first workflow, first scheduled job |
| [Feature reference](docs/features.md) | Everything that ships, and why it is built that way |
| [Architecture and safety model](docs/architecture.md) | Process boundaries, assurance levels, persistence |
| [Exact-session prompt scheduling](docs/session-prompt-scheduling.md) | Identity binding, readiness proof, claims, crash and restart behavior |
| [Session continuation backends](docs/session-continuation-backends.md) | Capability gate, backend authority, migration, and adapter review contract |
| [Interrupted-run resume design](docs/resume-design.md) | The accepted evidence-without-replay contract |
| [Desktop task host (W2a)](docs/task-host.md) | Loopback typed ingress, one window and worktree per task, joined evidence; Codex admitted after a live qualification turn |
| [Unattended remote starts (W2b)](docs/w2b-unattended-policy.md) | Starting tasks with nobody at the target: session and power admission, per-host profiles, target-bound `remote-start`, process ownership; host side implemented, relay not yet |
| [Five-hour window](docs/five-hour-window.md) | The scheduling trick, tuned |
| [Limits and unfinished work](docs/limitations.md) | Stated boundaries |
| [Public page and pictures](site/README.md) | How the outward face is made, and what it may claim |
| [Security policy](SECURITY.md) · [Contributing](CONTRIBUTING.md) | Reporting and verification |

## Development

```bash
npm run check       # syntax-check every JS file, then the public page and its pictures
npm test            # main-process unit tests, headless renderer self-test, then verify:window
npm run verify:window # drive the real window on sample data: which plan runs, Undo, one run after another
npm run smoke       # Electron startup/shutdown cleanup path
npm run verify:task-host  # task host end to end: real ingress, windows, PTYs; fixture provider only
npm run qualify:task-host -- --confirm-live  # owner-authorized live Codex turn; writes the qualification receipt
npm run sample      # the real app on made-up accounts and simulated terminals
npm run verify:little-bus # the desktop bus on this computer's real displays
npm run visual      # normal UI with disposable resume-evidence scenarios
npm run pictures    # take the README pictures and the page's cards again, from the sample run
npm run verify:site # ride the public page at six widths in three languages
npm run site        # write docs/index.html and its two translations from site/
npm run icons       # regenerate icon.png + icon.ico from src/assets/icon-source.png
npm run verify      # the complete checkpoint gate used by CI
npm run release     # from a clean commit: build, zip, unpack again, compare, SHA256SUMS.txt
npm run verify:routed -- --confirm-live   # opt-in gate: two real routed accounts
npm run verify:direct-live -- --confirm-live  # opt-in: two harmless prompts on one routed account
```

If the default routed account is temporarily usage-limited, select another
entry from the filtered authenticated-and-healthy list without printing its alias:
`npm run verify:direct-live -- --confirm-live --account-number=2`.

Repository conventions, the routing authority boundary, and what must stay a
manual check live in [`AGENTS.md`](AGENTS.md).

## Project status

**Version**: 0.5.0 · **Platform**: Windows x64 · **Runtime**: Electron 43 ·
**Release history**: [`CHANGELOG.md`](CHANGELOG.md)

An early version. The code is open source under the [MIT licence](LICENSE);
the drawings, the icon and the name are Snowy's own, with terms in [ARTWORK.md](ARTWORK.md);
what others made and it uses is in [CREDITS.md](CREDITS.md).

Made by [Snowy](https://github.com/snowyukitty). If you make your own version,
please give it a name and an icon of its own.

Agent Orchestrator is unofficial. It is not affiliated with, or endorsed by, the
companies whose agents it can start. Their product names belong to them.
