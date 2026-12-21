# Devpost submission: Untl (Codegeist 2026)

Paste each section into the matching Devpost field.

## Project name
Untl

## Elevator pitch (short tagline)
Nothing temporary should become permanent by accident. Untl tracks every "just until..." in Jira and opens the cleanup task when it ends.

## Category
Apps for Software Teams

## Bonus prizes
Best app with Atlassian MCP: the manifest exposes the same action through a `rovo:mcp` module (Preview). Not exercised on our site, which has no Rovo.

## Bonus prize (Rovo agent)
Best Agents (Rovo): the app ships a `rovo:agent` with a `rovo:action`. Note: built and deployed, but not enabled on our site for lack of a paid plan. Consider whether to claim this bonus.

## Inspiration
Every team has them: a test disabled "just until the migration lands", admin access granted "just for the audit", a hardcoded value, a skipped review. The reminder to undo them lives in someone's head, and it fades. The workaround quietly becomes the system. We wanted Jira itself to remember, and to act when the moment comes.

## What it does
Untl records a temporary decision on a Jira issue together with what ends it:
- a linked issue reaches Done,
- a version is released, or
- a date passes (every record also has a backstop date).

When the end condition is met, Untl creates **one** cleanup task, links it to the source issue, assigns the owner (the project lead if the owner is inactive) and comments on the source. A daily check catches dates and any missed events.

- **Extend:** keeping something needs a reason and a later date. Every extension is logged and visible in the record history.
- **Board:** a project page lists every decision with its status (Overdue, Due, Active, Removed), what ends it and its backstop date. A "Run check" button runs the daily check on demand.
- **Rovo agent:** ask "What temporary things are due in this project?" or "What is overdue?" and the agent answers from the same data.
- **Privacy:** records are only shown to people who can view the source issue, in the panel, on the board and in agent answers.

States are Active, Due and Removed. Removed means the cleanup task is Done. It does not claim the code or access was actually removed.

## How we built it
Forge app on Node 22 with a Custom UI (React + Vite).
- **Modules:** `jira:issuePanel`, `jira:projectPage`, event triggers for issue and version events, a daily `scheduledTrigger`, a `rovo:agent` with a `rovo:action`, and resolver functions.
- **Storage:** Forge Hosted Storage (KVS). No external services, no data egress.
- **One rules function:** `decide()` in `src/rules.ts` is the single source of truth for status. Events, the daily job, the board and the Rovo action all call it, so they can never disagree.
- **Duplicate protection:** an in-process lock plus a `until-<recordId>` label lookup in Jira, so a repeated event cannot create two cleanup tasks.
- **Permissions:** record visibility is filtered with a Jira search run as the viewing user.
- **Tests:** 11 unit tests cover the three conditions and edge cases: duplicate events, a reopened blocker, a deleted issue or version, an inactive owner, a viewer without access, and the extension rules.
- **Front end:** the landing page is a scroll-driven WebGL scene (three.js), bundled with its fonts because Forge's iframe allows no external assets.

## Challenges we ran into
- Forge storage has no compare-and-set, so we built duplicate protection from a lock plus a label check in Jira.
- The Custom UI runs in a sandboxed iframe: no external fonts or scripts, so everything is bundled.
- The first event trigger did not fire until we added logging and error handling; we still do not know why the first miss happened.
- Getting the board to read as simple and calm took several redesigns.

## Accomplishments that we're proud of
- The whole loop works on a live Jira site: closing a blocker issue turned a record Due and created a linked, assigned cleanup task with a comment on the source.
- One rules function drives every surface.
- Extending is deliberately a little hard: it needs a reason, and it is logged.

## What we learned
Forge's event model, KVS, scoped permissions, and how much a single small rules function simplifies a multi-surface app.

## What's next
Confluence macro for decisions in docs, scanning pull requests for "TODO remove" comments, Slack nudges, and suggesting temporary decisions automatically.

## Built with
Forge, Jira, Rovo, TypeScript, Node.js, React, Vite, three.js

## "How does your project meet the main technology requirement?" (Explanation)
Untl is built entirely on Atlassian Forge and integrates with Jira and Rovo. It uses the Jira issue panel and project page UI modules, Jira issue and version event triggers, a daily scheduled trigger, Forge Hosted Storage, the Jira REST API (create issue, link, assign, comment, search as user), and a Rovo agent with a Rovo action that reads the same data as the app.

## Try it
1. Install link: (paste the Forge install link here)
2. Open any Jira project, go to **Untl** in the project sidebar and click **Load demo data**.
3. Open the board and click **Run check**.
4. Close the blocker issue to watch a cleanup task appear.
5. Open an issue, then Apps menu > **Untl** to add a decision.
6. Rovo (optional, needs a Rovo-enabled site): Rovo chat > Browse Agents > enable Untl, then ask "What is overdue?".

## Links
- Code: https://github.com/joshuakevin612/Untl (currently private; make it public or add judges as collaborators)
- Demo video: (paste public YouTube link)
- App ID: ari:cloud:ecosystem::app/6618e0e3-5df6-4f59-ad2a-8b81d6dca341
