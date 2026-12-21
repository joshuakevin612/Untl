# Untl

Nothing temporary should become permanent by accident.

Untl records temporary decisions in Jira (a disabled test, extra admin access, a hardcoded value, a skipped review) with an end condition, and creates the cleanup task when the condition is met.

Built for Codegeist 2026. Category: Apps for Software Teams. Bonus: Rovo agent.

## How it works

- **Record:** an issue panel captures what is temporary, owner, end condition (linked issue Done, version released, or date only) and a backstop date.
- **Trigger:** Jira issue and version events, plus a daily scheduled check for dates and missed events.
- **Action:** creates one cleanup task, links it to the source issue, assigns the owner (project lead if the owner is inactive) and comments.
- **Extend:** needs a reason and a later date; every extension is logged.
- **Board:** a project page table of every decision with status, end condition and backstop date, plus a Run check button.
- **Rovo agent:** "What temporary things are due in this project?"
- States are Active, Due, Removed. Removed means the cleanup task is Done; it does not prove the code or access was removed.
- Records are visible only to people who can view the source issue, in the panel, dashboard and agent answers.

All paths share one rules function (`src/rules.ts`) and one engine (`src/engine.ts`).

## Setup for judges

Prerequisites: Node 22, a Jira Cloud site you administer, the Forge CLI (`npm i -g @forge/cli`, then `forge login`).

```
npm install
npm run build:ui
forge register          # replaces the app id placeholder in manifest.yml
forge deploy
forge install           # choose Jira and your site
```

Then open any Jira project, go to **Untl** in the project sidebar, and click **Load demo data** (shown when the board is empty). This creates a blocker issue, three source issues and three records (issue, version and date conditions). Close the blocker issue to watch the cleanup task appear, or click **Run check** on the board to trigger the overdue date item. On a Rovo-enabled site you can also open Rovo chat and ask the Untl agent "What is overdue?".

## Tests

```
npm test
```

Covers the three conditions and these edge cases: duplicate events, reopened blocker, deleted issue or version, inactive owner, viewer without access, plus extension rules.

## Known limits

- Forge storage has no compare-and-set, so duplicate protection is an in-process lock plus a label check in Jira (`until-<record id>`).
- The daily job reads all records; fine for a team-sized install.
- **Rovo agent: built, not enabled.** The agent (`rovo:agent`) and its action (`list-due-action`, handler `listDue`) are in the manifest, pass `forge lint` and are deployed, and use the same rules function as the board. Rovo chat needs a paid Atlassian plan we don't have, so it has not been exercised in chat. The board shows this status. To use it on a Rovo-enabled site: install the app, open Rovo chat, Browse Agents, enable Untl.
- **Rovo MCP server:** the manifest also exposes `list-due-action` through a `rovo:mcp` module (`until-mcp`), so MCP clients can call it once an admin enables external access. It has not been exercised (no Rovo on our site). Forge asks for an `app.rovo` block from 5 Jan 2027; our Forge CLI (14.2) does not accept that field yet, so add it after upgrading the CLI.
- The version-released condition is covered by unit tests, not yet by a live event.
- Out of scope: Confluence macro, GitHub scanning, Slack, MCP, AI detection of temporary decisions, custom workflows.
