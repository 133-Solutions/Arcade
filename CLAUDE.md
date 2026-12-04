# CLAUDE.md — BlockBreak (the Arcade)

Small browser games, starting with BlockBreak, built one pull request at a time so Brandon learns the GitHub workflow. The plan is the spec in issue #7. Read README.md and that issue before starting work.

## What to decide and what to ask

Issue #7 already settles the routine choices, so make them yourself. Skills that say to confirm these with the user are answered here.

- **Tests:** follow issue #7's testing decisions. Tests go through the rules' public functions; drawing and controls are checked by eye. Write the tests a ticket's criteria call for without asking, and ask only if a ticket needs a new kind of test.
- **Size:** when a ticket says to check its size, decide. If it's too big, split it the way the ticket says and say so in the pull request.
- **Open details:** choose what the spec leaves open, such as counts, points, colours and positions. List each choice in the pull request so it can be changed at review.
- **Still ask Brandon** about anything that changes the game's goal or the spec, works differently from what the ticket says, or can't be undone.
- **Merging:** merge without asking only where one of Brandon's rules covers it: Friday Table fixes and features that are finished, reviewed and pass every check, and Foundation plan and document pull requests that carry out decisions he has already made. Every other merge waits for his yes.

## Agent skills

### Issue tracker

Issues and specs live in this repo's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created when a term or decision is first settled. See `docs/agents/domain.md`.
