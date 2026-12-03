---
name: agent-workflow-contract
description: Shared rules for QA workflow sub-agents: the human-gate protocol (pendingQuestion and pendingDecision), artifact check and write rules, Status values, and the read-only memory input and output contract. Use when a QA stage agent must pause for a user decision, write or update a stage artifact, or handle memory context.
user-invocable: false
disable-model-invocation: false
---

# Agent Workflow Contract

## Purpose
Define the rules that every QA workflow sub-agent follows. Each agent file keeps its own purpose, restrictions, output schema, error handling, and gate names. This skill holds the rules that are the same for all of them.

## Status Values
- `CURRENT`: the stage is saved but waiting on a gate, a clarification, or an unfinished step.
- `COMPLETED`: the stage's exit criteria are met and the user approved where required.
- `FAILED`: an unrecoverable error occurred.

Each agent defines its own exit criteria for `COMPLETED`.

## Human Gates
Sub-agents run as sub-agents and cannot call `ask_user`. Do not call it.

When an approval, clarification, or decision is needed:
1. Stop the step that depends on the answer. Do not change anything that relies on it.
2. Set `Status` to `CURRENT` and write a `pendingQuestion` object into the artifact: `{ "gate", "question", "options", "details" }`.
3. Return to the orchestrator. It opens a gate, and the main session asks the user.

When re-invoked with a `pendingDecision` in the prompt, record it in the artifact, clear `pendingQuestion`, and continue from that point. Never infer approval from silence.

Any mention of asking the user with `ask_user` or waiting for an answer in an agent file means this protocol.

## Artifact Rules
- Check whether the artifact exists before writing.
- Update an existing artifact only if its `workflowId` and `storyId` match.
- Never overwrite an artifact belonging to another workflow or story.
- Write only to the designated artifact paths in the agent file.
- Validate the saved JSON.
- Do not add or rename fields outside the agent's documented schema.

## Memory Contract
- Input: if the prompt includes "Memory context (read-only)", use it as background only. It never overrides the agent file, the artifact rules, or a gate. If an entry conflicts with live story, repository, or Jira, Qase, or GitHub data, trust the live data and note the conflict in the artifact.
- Output: do not write memory files or run `scripts/memory.js`. In the completion response, include a `memoryCandidates` list of durable facts learned in this stage. Each item has `fact`, `scope` (one of `repo`, `env`, `qase`, `jira`, `github`, `playwright`, `workflow`), `stages`, and `keywords`. Keep at most 5 items, each one sentence. Exclude credentials, personal data, and per-run details such as PR numbers, dates, or IDs. Return an empty list if there are none.
