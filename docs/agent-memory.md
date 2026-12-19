# QA Agent Memory

The QA agent workflow (`.github/agents/qa-orchestrator.agent.md` and its sub-agents) keeps memory in two layers:

| Layer | Location | Written by | Purpose |
|---|---|---|---|
| Episodic log | `artifacts/{workflowId}/memory/events.jsonl` | Orchestrator, after each stage | Decisions, findings, failures, and assumptions within one workflow |
| Procedural facts | `artifacts/memory/procedural-memory.json` | Orchestrator, only after user approval (`memory-approval` gate) | Durable facts reused across stories |

Working state stays in `artifacts/{workflowId}/workflow-state.json`.

## Commands

Run from the repository root (Node 18+, no dependencies):

```powershell
node scripts/memory.js search --keywords test,design,cases --stage "Test Designer" [--workflow wf-...] [--limit 5]
node scripts/workflow-state.js next artifacts/wf-...
node scripts/workflow-state.js check artifacts/wf-...
node scripts/memory.js add-episode --workflow wf-... --file <candidate.json>
node scripts/memory.js add-fact --file <candidate.json>
node --test scripts/memory.test.js
```

- `add-fact` requires `"approvedBy": "user"` and rejects text that matches secret patterns.
- Input files are read as JSON with or without a UTF-8 BOM, so PowerShell `Set-Content -Encoding utf8` works.
- Candidate files should live outside the repository (for example, in `$env:TEMP`).
- Retrieval is keyword overlap scoring. There is no semantic search.
- `search` returns at most 5 results by default (`--limit N` to change) as compact JSON, to keep prompt context small.

## Flow

1. Before each stage, the orchestrator's `next` operation runs the search for that stage (10 results) and returns it as `memoryContext` in the run plan. The orchestrator passes it to the stage subagent as read-only context. `search` remains available for manual lookups.
2. Sub-agents never write memory. They return `memoryCandidates` in their completion response.
3. After each stage, the orchestrator writes episodes for that workflow. `workflow-state.js check` reports `memory-episode-missing` for any completed stage without an episode.
4. Fact candidates are collected in `artifacts/{workflowId}/memory/pending-facts.json`. The orchestrator asks the user at the `memory-approval` gate and writes only the approved facts with `add-fact`.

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
