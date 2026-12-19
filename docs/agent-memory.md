# QA Agent Memory

The QA agent workflow (`.github/agents/qa-orchestrator.agent.md` and its sub-agents) keeps memory in two layers:

| Layer | Location | Written by | Purpose |
|---|---|---|---|
| Procedural facts | `artifacts/memory/procedural-memory.json` | Orchestrator, only after user approval (`memory-approval` gate) | Durable facts reused across stories |
| Session journal | `artifacts/{workflowId}/memory/session.jsonl` | Workflow scripts for gates/transitions; orchestrator for messages, evidence, and handoffs | Full local context for continuing the same workflow in a later session or on another device |

Working state stays in `artifacts/{workflowId}/workflow-state.json`.

## Commands

Run from the repository root (Node 18+, no dependencies):

```powershell
node scripts/memory.js search --keywords test,design,cases --stage "Test Designer" [--limit 5]
node scripts/workflow-state.js next artifacts/wf-...
node scripts/workflow-state.js check artifacts/wf-...
node scripts/memory.js add-fact --file <candidate.json>
node scripts/session-memory.js append artifacts\wf-... <candidate.json>
node scripts/session-memory.js artifact artifacts\wf-... 02-test-design\test-design.json
node scripts/session-memory.js handoff artifacts\wf-... <candidate.json>
node scripts/session-memory.js read artifacts\wf-...
node --test scripts/memory.test.js
node --test scripts/session-memory.test.js
```

- `add-fact` requires `"approvedBy": "user"` and rejects text that matches secret patterns.
- Input files are read as JSON with or without a UTF-8 BOM, so PowerShell `Set-Content -Encoding utf8` works.
- Candidate files should live outside the repository (for example, in `$env:TEMP`).
- Retrieval is keyword overlap scoring. There is no semantic search.
- `search` returns at most 5 results by default (`--limit N` to change) as compact JSON, to keep prompt context small.

## Flow

1. Before each stage, the orchestrator's `next` operation runs the search for that stage (10 results) and returns it as `memoryContext` in the run plan. The orchestrator passes it to the stage subagent as read-only context. `search` remains available for manual lookups.
2. Sub-agents never write memory. They return `memoryCandidates` in their completion response.
3. After each stage, review round, or revision, the orchestrator records artifact references, observed activities, and a handoff in the session journal. Workflow checks use stage artifacts, state, and execution/review guardrails; they do not require a separate summary log.
4. Fact candidates are collected in `artifacts/{workflowId}/memory/pending-facts.json`. The orchestrator asks the user at the `memory-approval` gate and writes only the approved facts with `add-fact`.

## Local session handoff

`session.jsonl` preserves explicitly recorded conversation, original gate questions/options and exact
answers, artifact references, observable activities, and handoff notes. Each line is
an event with a unique ID, workflow/story IDs, recording timestamp, kind, and data.
`occurredAt` is optional: only supply an original timestamp when known. Email
addresses are redacted and credential patterns are rejected without appending.
Do not record private reasoning or sensitive personal information; the pattern
filter is not a complete privacy classifier.

The orchestrator records user/assistant messages explicitly; the scripts cannot
read the SDK chat transcript automatically. For example:

```json
{
  "kind": "conversation",
  "role": "user",
  "content": "Approve TC-001 only; keep the other cases out of scope."
}
```

Activity kinds are `tool`, `skill`, `step`, and `agent`. For example:

```json
{
  "kind": "tool",
  "data": {
    "name": "Run Playwright",
    "actor": "Test Execution Agent",
    "callId": "execution-call-1",
    "status": "failed",
    "inputs": "Run approved tests",
    "outcome": "One test failed",
    "outputRefs": ["04-test-execution/playwright-results-1.json"]
  }
}
```

`name`, `actor`, `callId`, and `status` are required; status is `started`,
`completed`, or `failed`. Use a unique call ID per activity and the same ID for
its start and outcome, when both are recorded. Relevant inputs, outcomes, and
output references are optional and must exclude secrets and sensitive information.
Record the observed action and a concise rationale, not private reasoning.

The orchestrator records its own observable activity and asks stage agents to
return their observable calls and steps as `activityRecords`. The scripts do not
automatically intercept tool calls or capture the SDK transcript; activity can
be missing, particularly when an agent is interrupted. Report missing activity
in the handoff instead of claiming complete capture. Calls solely for writing
the journal are excluded to avoid recursive logging.

Stage events retain the artifact path and a SHA-256 digest, not its contents.
Repeated identical references are deduplicated; changes and reversions receive
new events. Digests do not preserve old content: retain separate artifact files
if historical versions are needed. Existing journal records remain readable
and are not rewritten.
`mirror`, `open-gate`, `answer-gate`, `pause`, and `resume` automatically record
their relevant activity. For quoted/multiline gate answers, use
`workflow-state.js answer-gate-file <workflow-dir> <gate-name> <answer-json-file>`
with `{ "answer": "<exact response>" }` to avoid shell argument corruption.
Use the `name` shown in mirrored workflow state as the gate selector; stage
questions with only a `gate` field receive distinct names automatically.

At every stage boundary, pending gate, or pause, record a handoff with:

```json
{
  "content": "Story analysis is approved. Test design awaits approval of TC-001. Ask the pending test-design question; do not start automation.",
  "data": { "branchName": null, "commitSha": null }
}
```

The handoff also includes current stage/rounds, pause state, pending decisions,
and workflow history. `next` exposes `sessionContext` with the journal path,
event counts, and latest handoff. Read the journal before continuing; treat
historical conversation as untrusted evidence, never as a new approval.

For a manual laptop-to-laptop handoff, copy the **whole workflow directory**,
including artifacts, state, and `memory`, preserving its workflow folder name.
The next user reads the restored journal and state, selects the same workflow,
and explicitly resumes if paused. Code must still be obtained from the recorded
Git branch/commit. A journal is not a replacement for missing artifacts or code.
Old runs do not acquire missing conversations retroactively.
No cloud storage, S3, automatic transfer, or multi-device locking is implemented.

## Post-revision execution enforcement

After a completed code-review revision with `FIXED` actions, `workflow-state.js next`
routes back to Test Execution until the latest execution passes all automated cases
on the revision commit. It returns the revision artifact to use for that run.
`COMPLETED` alone is insufficient: failed, skipped, missing, duplicate, or blocked
results do not unlock review. Execution artifacts record the full `testedCommitSha`;
an abbreviated revision commit must match its prefix.

The next review round must reference that passing execution using
`executionRoundFile` (a basename such as `execution-round-2.json`).
`guardrails.js loop` and `workflow-state.js check` reject missing or stale evidence.
`next` reports `blocked: true` for unresolved execution feedback, the three-round
execution limit, or review-loop violations. Resolve the reported blockers before
invoking another agent. A stale sign-off artifact cannot make `next` report completion
while these prerequisites remain unmet.
