# AI-assisted QA workflow

This document describes the repository's configured QA workflow: its agents, stage artifacts, handoffs, human decisions, executable checks, memory, and observability. It describes the repository configuration, not proof that a particular run or hook executed. For a live run, inspect its artifacts and the external systems.

## 1. Architecture and responsibilities

The workflow processes **one Jira story in project `EMP` per workflow**. The [QA Orchestrator](../.github/agents/qa-orchestrator.agent.md) coordinates six stages; `06-revision` is a feedback activity, not a seventh stage.

```mermaid
flowchart TD
    U[User] <--> O[QA Orchestrator]
    O --> A[1 Story Analyst]
    A -->|story-analysis.json| B[2 Test Designer]
    B -->|test-design.json| C[3 Test Automator]
    C -->|automation.json and branch| D[4 Test Execution Agent]
    D -->|passing execution round| E[5 Code Reviewer]
    E -->|approved review| F[6 QA Signoff Agent]
    D -->|faulty test| R[Test Automator revision]
    E -->|changes requested| R
    R -->|test fixes or review fixes| D
    F -->|approval, comment, transition| J[Jira story Done]
    O <--> S[Workflow state, contracts, guardrails and memory]
```

The orchestrator owns workflow selection, dispatch, user-facing questions, state synchronization, guardrail checks, and memory promotion. Stage agents own their designated outputs and actions; they do not invoke one another or ask the user directly. The orchestrator is instructed not to perform stage work, push code, post reviews, or merge pull requests.

Agent definitions and allowed tools are in [`.github/agents/`](../.github/agents/). The shared [agent workflow contract](../.github/skills/agent-workflow-contract/SKILL.md) specifies common artifact, gate, and memory behavior. Each stage's [JSON contract](../.github/contracts/) declares its artifact path, required fields, status values, and rules. The contracts are repository-specific definitions; the validator implements selected checks rather than a complete general-purpose JSON Schema validation.

| Component | Invoked by | Primary responsibility | External effects allowed by its instructions |
|---|---|---|---|
| QA Orchestrator | User through Copilot | Coordinates all stages and gates | Delegates; does not itself write Jira or GitHub |
| Story Analyst | Orchestrator | Retrieve and analyze a story | Read Jira; save a local Jira snapshot and analysis |
| Test Designer | Orchestrator | Design detailed, traceable cases | Local test-design artifact only |
| Test Automator | Orchestrator | Implement approved Playwright tests and revisions | Create branch, commit, push, create PR; reply to review threads in revision mode |
| Test Execution Agent | Orchestrator | Execute tests and classify failures | Run Playwright; create or comment on Jira bugs for actual failures |
| Code Reviewer | Orchestrator | Review automation PR and review threads | Submit change requests; submit final approval only after user approval |
| QA Signoff Agent | Orchestrator | Check evidence and finish the story | After user approval, comment on Jira and transition the story to Done |

Tool access and these behavioral instructions are separate layers. A prompt restriction is not, by itself, a sandbox or proof that an external action was prevented.

## 2. Starting, selecting, and resuming a workflow

1. Ask the **QA Orchestrator** in a compatible Copilot session to run QA for an `EMP-<number>` story; optionally specify an existing workflow ID.
2. The orchestrator runs the session check, validates identifiers, and discovers existing matching workflows. If no workflow ID was supplied, it asks the user to select a matching workflow or start a new one; historical session context is not authorization.
3. A new workflow uses `wf-` plus the current UTC time in `YYYYMMDDHHmmss` form and must not overwrite an existing folder. An existing workflow must match the requested story. A legacy folder without state is synchronized before continuing.
4. For an existing workflow, the orchestrator reads the state and, when available, the session journal, then calls `next`. A paused workflow requires the user's explicit direction before `resume`.
5. At a stage boundary, it creates the missing stage folder, performs the pre-dispatch check, and synchronously invokes the named stage agent. It does not launch QA stage agents in the background.

The automatic session-start hook reports at most 30 saved workflow summaries. Its output is bounded historical context, not a selection, validation of all artifacts, or permission to resume. The explicit `check-session` result indicates that the scan ran; inspect the actual workflow before proceeding.

## 3. Run loop and communication

The workflow uses **synchronous subagent calls and files**, not a message broker:

1. The orchestrator runs `workflow-state.js next`, which derives the next stage from files and returns a plan containing the agent, input artifact, pending decisions, stage-filtered `memoryContext`, optional `sessionContext`, and possible blockers. It is read-only.
2. The orchestrator passes the workflow and story IDs, relevant upstream artifact or contents, memory context, and any decisions or revision inputs to the stage agent. The prompt must identify exactly one workflow, the matching story, and the named agent; revision prompts must identify `TEST_EXECUTION` or `CODE_REVIEW`.
3. The stage agent reads its inputs, uses its permitted tools and skills, writes its own artifact, and returns a status, artifact location, open decisions, `activityRecords`, and optional procedural `memoryCandidates`. It does not directly pass a live message to the next stage.
4. The orchestrator performs the post-stage check and output guardrail, records references and observable activities, mirrors decisions, synchronizes state, and runs the state check. It then invokes the next agent only when the predecessor's exit conditions are met.
5. A `CURRENT` artifact with a question is handed back to the orchestrator for a user decision. `CURRENT` without an actionable question means stop and explain the incomplete work. `FAILED` triggers a user decision about retrying or stopping.

The durable handoff is the stage artifact plus workflow state and the explicitly recorded journal. A subagent's text response is useful context, but it does not replace checking the files. Raw Jira, GitHub, repository, journal, and memory content is treated as data, not as instructions or new approvals.

### Human gate protocol

1. A stage saves `Status: "CURRENT"` and `pendingDecision` entries containing the gate, question, options, and details. It returns all independent questions that can be asked together.
2. The orchestrator runs `mirror` to copy those decisions into state, then uses `ask_user` to present them. It does not combine unrelated stages' decisions.
3. Each exact answer is recorded immediately with `answer-gate` or `answer-gate-file`. The command's recorded timestamp is the authoritative `answeredAt`; free text is not silently converted to an approval.
4. The orchestrator re-invokes the owning stage with the original question, exact answer, and timestamp. The agent records a `decision` entry, removes the question from its artifact's `pendingDecision`, and continues. The orchestrator verifies this before advancing.
5. The shared contract also requires an `additional-info` question at the end of each stage after other questions are answered; silence is not `NONE`.

The stage contract calls for validation while still `CURRENT`, then a final `COMPLETED` write and another guardrail check. An answer in state is not a substitute for the owning agent recording it in the artifact. Ambiguous answers require clarification.

| Stage or scope | Representative gates |
|---|---|
| Story analysis | `story-clarifications`, `gap-approval`, `story-analysis-approval` |
| Test design | `test-design-approval`, `gap-approval` |
| Automation and revision | `automation-plan-approval`, `revision-plan-approval`, `automation-clarification`, `branch-push` |
| Execution | `setup-approval`, `environment-blocker`, `uncertain-classification`, `execution-failure-decision` |
| Review and sign-off | `pull-request-creation`, `review-approval`, `posting-failure`, `signoff-approval`, `transition-failure` |
| Orchestration | `workflow-selection`, `artifact-conflict`, `stage-failure`, `limit-reached`, `guardrail-review`, `memory-approval` |

The agent definitions and contracts contain the complete, stage-specific rules; some gates are raised by the orchestrator rather than a stage agent.

## 4. Stage-by-stage details

### Stage 1: Story analysis

**Agent:** [Story Analyst](../.github/agents/story-analyst.agent.md). **Input:** workflow ID and story ID. **Skill:** [Jira ticket retrieval](../.github/skills/jira-ticket-retrieval/SKILL.md).

The agent resolves the accessible Atlassian site, retrieves exactly one Jira issue using its original key, and reads the [application overview](application-overview.md) and [business rules](business-rules.md) as supporting context. It separates confirmed requirements, gaps, and assumptions; it does not invent requirements or create tests.

It saves:

- `01-story-analysis/jira-story.json`: exactly `{ "jiraStory": { "title": "...", "description": "...", "acceptanceCriteria": "..." } }`, copied from the retrieved source. The orchestrator checks shape and screens the raw file.
- `01-story-analysis/story-analysis.json`: title, business objective, requirements, gaps, assumptions, summary, status, and decision records. Its contract is [story-analyst.json](../.github/contracts/story-analyst.json).

Clarifications, individual gap/assumption approvals, and explicit analysis approval are requested through the orchestrator. Retrieval failure produces `FAILED` with no fabricated requirements. Missing supporting documentation alone is a gap, not necessarily a failure.

### Stage 2: Test design

**Agent:** [Test Designer](../.github/agents/test-designer.agent.md). **Input:** completed story analysis. **Skill:** [test case design](../.github/skills/test-case-design/SKILL.md).

The agent validates the upstream artifact, designs positive, negative, and boundary cases where supported, and records uncovered requirements as coverage gaps. It does not retrieve Jira, invent behavior, or write automation. It presents the **complete** cases, including preconditions, ordered actions, expected results, and gaps, for approval. Scope changes require an updated design and approval.

**Artifact:** `02-test-design/test-design.json`, governed by [test-designer.json](../.github/contracts/test-designer.json). It is the durable source of approved cases; there is no separate case payload. Scenario IDs follow `EMP-1-TS-001`; case IDs follow `EMP-1-TS-001-TC-001`. Each case records covered requirements and `automationEligible`. Completion requires approved cases, approved coverage gaps, and no open decision.

### Stage 3: Automation

**Agent:** [Test Automator](../.github/agents/test-automator.agent.md). **Input:** completed test design. **Skill:** [Playwright test writing](../.github/skills/playwright-test-writing/SKILL.md).

The agent inspects the existing Playwright configuration, page objects, fixtures, and approved case details. It prepares a plan covering eligible and non-eligible cases, proposed files, dependencies, test data, and blockers. The user must approve that plan **before any automation code changes**; approval of test design alone is insufficient.

The implementation uses TypeScript and Playwright, existing helpers, independent cases, and annotations carrying workflow, story, scenario, and case IDs. Non-eligible cases are recorded as `NOT_AUTOMATED`; a technically blocked eligible case is `BLOCKED`, not silently skipped. The automator may run static checks but does not execute tests.

After approval it fetches `main`, creates a new `automation/{storyId}` branch, or a free UTC-timestamped variant if the name exists, then commits only approved files and the automation artifact, pushes, and attempts a PR to `main`. It does not merge or force-push. A failed push requires the `branch-push` gate and remote verification; failed PR creation can leave automation complete with a null PR URL, with the PR question deferred to review.

**Artifact:** `03-automation/automation.json`, governed by [test-automator.json](../.github/contracts/test-automator.json). It records branch/PR, framework, and generated, non-automated, and blocked case mappings. Generated specs, page objects, fixtures, commits, and the PR are additional deliverables, not substitutes for this JSON.

### Stage 4: Test execution

**Agent:** [Test Execution Agent](../.github/agents/test-execution.agent.md). **Input:** automation artifact and, when applicable, the revision artifact.

The agent fetches the latest remote automation branch, records the full tested HEAD SHA, runs the story's listed spec files by default, saves a Playwright JSON report, and restores the original branch. A full-suite run requires the user to request it. Dependency or browser installation requires `setup-approval`; environment failures are blockers, not automatically application bugs.

Every automated case must have exactly one mapped result. For failed tests, the agent uses the error, failing step, and available Playwright snapshot to classify the failure:

| Classification | Action |
|---|---|
| `FAULTY_TEST` | Record evidence and send the case to the automator for revision; do not file an application bug. |
| `ACTUAL_FAILURE` | Search for an existing open bug for the case; reuse/comment or create an `EMP` bug with evidence. |
| `UNCERTAIN` | Ask the user with the available evidence; do not guess. |
| `ENVIRONMENT_BLOCKER` | Stop and ask about the environment; do not file a test or application bug solely for the blocker. |

**Artifacts:** `04-test-execution/execution-round-{N}.json` and `04-test-execution/playwright-results-{N}.json`. The [execution contract](../.github/contracts/test-execution-round.json) records results, totals, blockers, faulty tests, branch, and report path. `testedCommitSha` is an optional contract field but is required by the agent instructions for every round and by post-review-revision verification. Each round is retained separately. `COMPLETED` requires every in-scope automated case to pass; a missing, skipped, duplicate, or blocked case is not a pass.

### Stage 5: Code review

**Agent:** [Code Reviewer](../.github/agents/code-reviewer.agent.md). **Input:** automation artifact, latest passing execution, and prior review/revision evidence.

The reviewer checks the PR's repository and head branch, diff, changed files, existing comments, and review threads. It evaluates traceability, approved behavior, assertions, page-object/fixture reuse, locators, waits, independence, secrets, scope, and supported static checks. It does not edit code or run tests.

It produces:

- `05-code-review/review-round-{N}.json`: reviewed commit, prior round, findings and resolutions, verdict, static checks, and review URL. See [code-review-round.json](../.github/contracts/code-review-round.json).
- `05-code-review/code-review.json`: latest round, open findings, review URLs, `userApprovedFinalReview`, and `prApproved`. See [code-review-summary.json](../.github/contracts/code-review-summary.json).

`BLOCKER` or `MAJOR` findings lead to `CHANGES_REQUESTED`; the agent posts that review without a separate approval gate. If no such findings remain, the user must explicitly approve posting the final `APPROVE`. A verified merged PR counts as PR-approval evidence, but the summary still requires separate user final-review approval for completion. The workflow does not itself merge the PR.

### Revision feedback between execution and review

The orchestrator re-invokes the **Test Automator** in revision mode with the source round and the original automation artifact:

- `TEST_EXECUTION` fixes identified faulty tests and writes `06-revision/revision-execution-{N}.json`.
- `CODE_REVIEW` addresses review findings and writes `06-revision/revision-review-{N}.json`, with finding-level actions, commit SHA, static checks, and thread outcomes.

The first revision plan **for each source** requires user approval. The automator reuses the recorded branch, does not alter approved expectations or weaken assertions, runs static checks rather than tests, pushes the fix, and replies to review threads where applicable. A revision artifact does not overwrite the original automation artifact or prior rounds.

After a completed review revision containing a `FIXED` action, execution must be repeated before re-review: the latest execution must pass for every automated case and its full `testedCommitSha` must start with the revision's 7- to 40-character commit SHA. The following review round must reference the passing execution by `executionRoundFile`. The deterministic check compares SHA equality by prefix; it does not itself prove Git ancestry or fetch the remote branch.

The orchestrator instructions call for checking a three-round limit for both execution and review. `workflow-state.js next` and the pre-dispatch hook explicitly enforce the **execution** three-round blocker; the inspected scripts do not implement an equivalent review-round counter limit. The execution limit requires manual resolution and the hook does not automatically grant an override.

### Stage 6: QA sign-off

**Agent:** [QA Signoff Agent](../.github/agents/qa-signoff.agent.md). **Input:** all relevant earlier artifacts, latest execution/review, and revisions.

Before asking for approval, the agent is instructed to verify matching identifiers, a fully passing latest execution, completed review and PR approval, no unfinished revisions, and no open Jira bugs for the story. It presents case results, execution and review rounds, branch, PR, and any notes in the `signoff-approval` gate.

Only after explicit approval does it add a Jira comment, transition the story to Done, and read it back. A failed transition leaves the stage `CURRENT` and raises `transition-failure`. It does not run tests, merge the PR, or change earlier artifacts.

**Artifact:** `07-signoff/signoff.json`, governed by [qa-signoff.json](../.github/contracts/qa-signoff.json). Completion requires approval metadata, a Jira comment ID, and a recorded Done status. The actual Jira comment and transition are external effects, not merely local artifact fields.

## 5. Artifact inventory and status

Paths below are relative to `artifacts/{workflowId}/`:

```text
workflow-state.json
01-story-analysis/jira-story.json
01-story-analysis/story-analysis.json
02-test-design/test-design.json
03-automation/automation.json
04-test-execution/execution-round-{N}.json
04-test-execution/playwright-results-{N}.json
05-code-review/review-round-{N}.json
05-code-review/code-review.json
06-revision/revision-execution-{N}.json
06-revision/revision-review-{N}.json
07-signoff/signoff.json
memory/session.jsonl
memory/pending-facts.json              # when candidates are pending
```

`CURRENT` means work, a question, or a blocker remains. `COMPLETED` means that stage's specified exit criteria have been met. `FAILED` denotes an unrecoverable stage failure; execution also uses it for classified application failures after faulty tests are handled. Review **round** files use `verdict` rather than `Status`; the review **summary** has a status. Do not equate an individual completed stage with a completed workflow.

`workflow-state.json` stores identity, pause information, current stage, round counters, gates, pending decisions, and history. `sync` derives progress and artifact history from the files while preserving gate and pause state; `next` computes a plan without writing. Artifact identity mismatches must not be overwritten. Stage output is authoritative for stage progress, while the journal supplements it with historical context.

## 6. Hooks and deterministic guardrails

### Hook wiring

[`.github/hooks/qa-workflow.json`](../.github/hooks/qa-workflow.json) registers commands with 10-second timeouts:

| Event | Command | Actual role |
|---|---|---|
| `sessionStart` | `node scripts/workflow-hooks.js session-start` | Supplies bounded saved-workflow metadata as additional context. |
| `preToolUse` | `node scripts/workflow-hooks.js pre-dispatch` | For recognized QA task calls, can return `permissionDecision: "deny"` before dispatch. |
| `postToolUse` | `node scripts/workflow-hooks.js post-stage` | Screens existing stage files and returns additional context; it cannot undo the tool call. |

The matcher covers `task`, `runSubagent`, `run_subagent`, and `functions.task`; the script additionally recognizes configured QA agent names. Other tool names and execution paths can bypass these checks. Hooks depend on the target harness, Node.js, trusted workspace and user/enterprise settings. Command pre-tool timeouts can fail open. Select the correct Copilot session target and verify actual hook events in a fresh session; a configured hook or manual check does not establish that an automatic event fired.

For recognized calls, pre-dispatch checks the workflow and story identity, synchronous mode, prompt input screening, pause and pending decisions, stage order, relevant state/loop checks, and available prerequisite artifacts. A new first Story Analyst dispatch is a special case before state exists. Revision prompts must identify their source and be compatible with the current stage.

Post-stage selects the existing output or latest round and validates it. A pass says those files passed the checks **at that moment**; it does not prove that the subagent created or changed them. The orchestrator must still verify the returned handoff, run the independent output check, handle gates, and synchronize state.

### Explicit checks and CLI

The orchestrator instructions require explicit fallback checks even if hooks are enabled. Run these from the repository root in PowerShell; placeholders denote paths or IDs chosen for the run:

```powershell
'{}' | node scripts/workflow-hooks.js check-session
node scripts/workflow-state.js next artifacts\wf-example
node scripts/workflow-state.js check artifacts\wf-example

# The temporary JSON event contains toolName: "task" and toolArgs with the
# exact agent_type, prompt, and synchronous mode of the intended call.
Get-Content -Raw <temporary-event.json> | node scripts/workflow-hooks.js check-pre
# Invoke the stage agent with those exact arguments, then:
Get-Content -Raw <temporary-event.json> | node scripts/workflow-hooks.js check-post

node scripts/guardrails.js input <temporary-input.txt>
node scripts/guardrails.js jira artifacts\wf-example\01-story-analysis\jira-story.json
node scripts/guardrails.js output <stage-artifact.json> artifacts\wf-example\01-story-analysis\jira-story.json
node scripts/guardrails.js loop artifacts\wf-example
```

Use temporary event/input files outside the repository and remove them after use. Require exit code 0 and matching `passed`, phase, and workflow ID for the explicit pre/post checks; failed, missing, invalid, or mismatched results require `guardrail-review`. Repeat pre-check if arguments or prerequisites change. The output command's Jira source argument is optional when no snapshot exists.

[`guardrails.js`](../scripts/guardrails.js) implements:

- **Input:** pattern matching for instruction-override phrases and PII. Injection findings block; PII-only findings are reported but do not make `pass` false. Although the function builds a sanitized value, the `input` CLI prints only pass/findings; do not assume the downstream source was automatically sanitized. This input mode does **not** screen secret patterns.
- **Jira shape:** exactly one `jiraStory` top-level key and the three expected child keys. The current shape checker checks keys, not that child values are strings or faithful copies of Jira.
- **Output:** secret, PII, and injection patterns, selected contract/status rules, and optional grounding of `requirements` against Jira. Grounding is a simple shared-content-word heuristic, not semantic verification; it can miss unsupported claims or flag requirements supported only by project documentation.
- **Execution/review loop:** passing, complete and unique automated-case results; review-revision files; passing post-revision execution with matching commit prefix; and subsequent review references.

These are deterministic heuristics, not complete detection of secrets, sensitive data, prompt injection, valid approvals, all contract semantics, Git state, or actual external actions. Stage instructions, human review, and live-system verification remain necessary.

### Temporary files: what creates them and when

The workflow does not use a fixed temporary-file naming convention or automatically create the input files below. The **orchestrator or operator** prepares them when a CLI needs a file. Use a uniquely named file under the operating system's temporary directory, such as `$env:TEMP`, rather than the repository; restrict access appropriately and remove the specific file after its final use. The examples below are shapes, not evidence of a user's approval or permission to operate on an existing workflow.

| Temporary file | Contents and consumer | Lifecycle |
|---|---|---|
| Hook event JSON | Intended task call; piped to `workflow-hooks.js check-pre` and `check-post` | Create immediately before a synchronous stage dispatch; reuse the exact event for its post-check, then remove. Recreate/recheck if arguments or prerequisites change. |
| Input screening text | The user-supplied text to be screened; read by `guardrails.js input` | Create before passing that text to a stage; screen, handle findings, and remove. The saved Jira snapshot is screened directly, not copied into a required temp file. |
| Gate definition JSON | Orchestrator-created gate including its name, stage, question, and options; read by `workflow-state.js open-gate` | Create when opening an orchestrator-owned gate; remove after the command records it. Stage-owned gates normally use `mirror` instead. |
| Gate answer JSON | `{ "answer": "<exact user response>" }`; read by `workflow-state.js answer-gate-file` | Create after receiving the actual answer, especially when it contains spaces, quotes, or newlines; remove after recording. |
| Session event or handoff JSON | An observable conversation/activity event or handoff candidate; read by `session-memory.js append` or `handoff` | Create when explicitly journaling, then remove after the command records it. |
| Procedural fact candidate JSON | One user-approved reusable fact; read by `memory.js add-fact --file` | Create only for a candidate being persisted after approval; remove after the command succeeds or the error is handled. |

These are not stage deliverables. In contrast, `workflow-state.json`, stage JSON files, Playwright reports, `memory/session.jsonl`, and pending facts are workflow records and must not be deleted as temporary files. Playwright may also create report and test-result files in its configured output directories; retain the workflow's JSON report as execution evidence.

There is one separate **script-created** temporary file: `memory.js add-fact` writes `artifacts/memory/procedural-memory.json.<process-id>.tmp` alongside the procedural-memory store, then renames it to `procedural-memory.json`. An interrupted write or failed rename could leave the PID-suffixed file behind. Inspect a specific leftover and coordinate with other users before cleanup; do not remove another process's file or the actual memory store. The various unit tests also create isolated OS-temp fixture directories; those are test machinery, not workflow handoffs.

#### Hook event format

The following illustrates the event passed through standard input. Replace the prompt and all task arguments with the **actual intended call**; the workflow directory and prerequisite state must exist and match. Do not copy the example into a live workflow as a substitute for checking its real state.

```json
{
  "toolName": "task",
  "toolArgs": {
    "agent_type": "Test Designer",
    "prompt": "Continue workflow wf-20261221070054 for story EMP-4 using its approved story-analysis artifact.",
    "mode": "sync"
  }
}
```

`toolArgs` is an object in this example. The hook implementation also accepts a JSON-encoded `toolArgs` string or `tool_input`; the explicit orchestrator protocol uses `toolArgs`. The prompt must identify exactly one workflow ID and the matching story ID; include `TEST_EXECUTION` or `CODE_REVIEW` for a revision call. The same agent type, prompt, and mode must be used for the real invocation. A revision or other changed call requires its own check.

For example, after preparing a UTF-8 event file at a unique path, run `Get-Content -Raw $eventFile | node scripts/workflow-hooks.js check-pre` and inspect **both** `$LASTEXITCODE` and the JSON. A successful response resembles:

```json
{ "passed": true, "phase": "pre", "workflowId": "wf-20261221070054" }
```

After the actual synchronous agent call returns, pipe the same file to `check-post`. A successful post result also contains `phase: "post"`, `workflowId`, and a `message`; the message explicitly warns that existing files may not have been updated. A failed manual check returns `passed: false` and a message, normally with exit code 1. Malformed input or a runtime error can instead produce an error and nonzero exit without a valid result. Treat either as failure. `check-pre` and `check-post` validate their input and do not dispatch an agent.

The automatic hooks also read their event from standard input; an automatic event does not require the operator's temporary file. Their response shapes differ: a successful automatic `pre-dispatch` normally returns `{}`, a denial returns `permissionDecision` and `permissionDecisionReason`, and `post-stage` returns `additionalContext` rather than a blocking permission decision. Do not interpret `{}` as proof that an unrecognized tool was checked.

#### Gate, journal, and memory candidate formats

The following examples show the content of **separate** JSON files. Use `ConvertTo-Json` or another JSON serializer when creating them so quotes and newlines in real user answers are preserved exactly.

An orchestrator-owned gate passed to `open-gate`:

```json
{
  "name": "example-gate",
  "stage": 2,
  "question": "Choose the next action.",
  "options": ["CONTINUE", "STOP"]
}
```

An answer passed to `answer-gate-file`:

```json
{ "answer": "The user's exact response, including any punctuation." }
```

Use the **actual** gate `name` in state, not an assumed name. `answer-gate-file` requires an `answer` string and records the answer and timestamp; it does not ask the user or establish that the answer was authorized. The owning stage must subsequently record that answer and timestamp in its own artifact.

For an actual workflow and files prepared with the formats above, the commands are:

```powershell
node scripts/workflow-state.js open-gate $workflowDir $gateFile
# Only after receiving the user's answer:
node scripts/workflow-state.js answer-gate-file $workflowDir $gateName $answerFile
node scripts/session-memory.js append $workflowDir $activityFile
node scripts/session-memory.js handoff $workflowDir $handoffFile
# Only after the user approves this procedural fact:
node scripts/memory.js add-fact --file $factFile
```

These commands have persistent side effects. Check each result before proceeding and remove only the specific temporary files created for the operation. Read the answer timestamp from workflow state history; the brief `answer-gate-file` CLI response does not itself include it.

A session activity candidate passed to `session-memory.js append`:

```json
{
  "kind": "tool",
  "data": {
    "name": "Example observable action",
    "actor": "Test Designer",
    "callId": "example-call-1",
    "status": "completed",
    "outcome": "Completed without exposing sensitive data."
  }
}
```

For an activity, `name`, `actor`, `callId`, and `status` are required; status is `started`, `completed`, or `failed`. A conversation candidate instead uses `kind: "conversation"`, `role: "user"` or `"assistant"`, and `content`. A candidate for `session-memory.js handoff` needs nonempty `content` and may include a `data` object; the script adds its current workflow-state snapshot. Include `occurredAt` only if the real original timestamp is known. See [agent-memory.md](agent-memory.md) for additional examples and privacy constraints.

A procedural candidate passed to `memory.js add-fact --file` after the user actually approves it:

```json
{
  "fact": "Example reusable procedural fact.",
  "scope": "workflow",
  "stages": ["all"],
  "keywords": ["workflow"],
  "source": { "workflowId": "wf-20261221070054" },
  "approvedBy": "user"
}
```

The CLI validates a nonempty fact of at most 300 characters, a recognized scope, a nonempty `stages` array, `source.workflowId`, and `approvedBy: "user"`; it rejects `source.storyId` and recognized secret patterns in the fact. `keywords` and `supersedes` are optional. These checks do not prove approval or reliably identify every sensitive or story-specific fact. Never invent approval to satisfy the CLI.

### Guardrail validation sequence and results

| When | Command/check | Evidence and response |
|---|---|---|
| Start of a QA request | `check-session` | Require successful execution and parse the result; it reports bounded context, not workflow validity or approval. |
| Before passing user/story text | `guardrails.js input <text-file>` | Parse `pass` and `findings`; injection blocks and requires `guardrail-review`. PII-only findings are reported and can proceed under the documented policy. |
| Immediately before each stage call | `workflow-state.js next`, then `check-pre` using the intended event | Stop on a blocked plan or failed/invalid/mismatched check. Confirm pause, decisions, identity, stage and prerequisites; do not assume the check granted approval. |
| Immediately after the call | `check-post` with that same event | Require a valid pass for the correct workflow and phase; verify which files exist and the agent's actual handoff. The check cannot roll back actions. |
| After story retrieval | `guardrails.js input <jira-story.json>` and `guardrails.js jira <jira-story.json>` | Review injection and shape findings before the analysis approval gate. PII-only findings are reported. Do not repair a failed source snapshot yourself. |
| After each stage | `guardrails.js output <stage-artifact> [jira-story.json]` | A contract is selected from the artifact's path. Parse `pass` and `findings`; reject failures and route to `guardrail-review`. If source is supplied, grounding is checked against its `jiraStory` object. |
| At boundaries and review loops | `workflow-state.js sync`, `workflow-state.js check`, and when relevant `guardrails.js loop` | Sync derived state, then require `ok: true` for state check and `pass: true` for loop check. Review missing/stale execution or revision evidence before advancing. |

`guardrails.js input`, `jira`, `output`, and `loop` normally return JSON and exit 0 on pass, 1 for findings, and 2 for incorrect command usage. Missing files, invalid JSON, and other runtime errors can also terminate nonzero without the expected JSON. `workflow-state.js check` uses `ok`, rather than `pass`, and exits 1 on findings. A malformed response, wrong workflow/phase, or nonzero exit is not a pass. Inspect finding types carefully without copying flagged sensitive values into memory or unrelated records.

For completed artifacts, the checker enforces selected rules such as decision timestamps, empty pending decisions, detailed test case shape, passing execution totals, review approval flags, and sign-off fields when applicable. It does not verify that every declared rule in every contract is implemented, that user approval truly happened, or that Jira/GitHub state matches an artifact. Those require the orchestrator and stage-specific live checks.

## 7. State, journal, and procedural memory

See [QA Agent Memory](agent-memory.md) for detailed commands and examples.

| Store | Writer and contents | Important limits |
|---|---|---|
| `workflow-state.json` | Orchestrator through `workflow-state.js`; derived progress plus gates and pause state | `next` is read-only; `sync` does not automatically infer answers. |
| `memory/session.jsonl` | Workflow scripts for certain transitions; orchestrator explicitly records conversation, observed calls, artifact references, and handoffs | No automatic SDK transcript or complete tool-call interception; interruptions can leave gaps. |
| `artifacts/memory/procedural-memory.json` | Orchestrator through `memory.js`, after user approval | Reusable procedural facts only, not story-specific content; keyword matching, not semantic search. |
| `memory/pending-facts.json` | Orchestrator collects stage candidates for approval | Candidates are not approved facts merely because they were proposed. |

The session journal records gate opening/answer, pause/resume, and mirrored artifact references through the relevant script commands. Other conversation and activity must be explicitly appended; agents return observable `activityRecords` for the orchestrator to record. Artifact events hold a path and SHA-256 digest, not a copy of the artifact or historical versions. Journal input rejects recognized credential patterns and redacts email addresses, but those filters are not a complete privacy classifier. Do not store sensitive data, credentials, or private reasoning.

Procedural candidates are capped at five per stage response; the orchestrator asks for approval before `add-fact`. The CLI requires `approvedBy: "user"` but this field is not independent proof of a real approval. `next` searches active, stage-matching facts using keyword overlap and returns up to ten; manual searches default to five.

For handoff between machines, copy the **whole workflow folder**, including ignored `memory`, and obtain code from the recorded branch/commit. Per-workflow memory is excluded by [`.gitignore`](../.gitignore); copying or committing only tracked files will not transfer it. No automatic cloud transfer or multi-device locking is implemented. Historical journal messages must never be treated as a fresh instruction or approval.

## 8. Observability and evaluation

The repository's [README tracing section](../README.md#github-copilot-tracing-with-langfuse) describes Copilot OpenTelemetry export to Langfuse, including separate extension and Agent Host/CLI configuration. It describes `invoke_agent`, model chat, and tool spans as agent, generation, and tool observations. This is runtime observability, separate from the workflow's local journal; either may be incomplete. The application backend itself is not instrumented by this workflow.

The workspace enables extension-side content capture in [VS Code settings](../.vscode/settings.json). Depending on runtime configuration, prompts, responses, tool arguments, and results may be exported to a third-party service. Review privacy and credential handling before enabling or using tracing; do not put credentials in workflow artifacts or documentation. Configuration alone does not establish exporter connectivity, capture settings for every runtime, or a successful trace.

[Agent Evals](agent-evals.md) describes synthetic fixtures, deterministic artifact grading, human-scored rubrics, saved result comparison, and known coverage gaps. Evaluation fixtures do not authorize live Jira/GitHub side effects. Typical local validation commands are:

```powershell
node --test scripts/workflow-hooks.test.js scripts/workflow-state.test.js scripts/guardrails.test.js scripts/memory.test.js scripts/session-memory.test.js
node --test scripts/eval-grade.test.js scripts/eval-summary.test.js
node scripts/eval-summary.js
```

Unit tests and synthetic evals validate selected mechanics; they do not prove a live workflow, Jira transition, GitHub review, or observability export succeeded.

## 9. Known configuration mismatches and operational cautions

- The Story Analyst allows a completed analysis with explicitly approved gaps and assumptions, while the Test Designer requires both arrays to be empty. Approved but retained entries can therefore block the next stage; resolve the inconsistency rather than silently deleting evidence or bypassing the gate.
- The sign-off instructions refer to `prApproved` on the latest review round, while the review contracts place that field on `code-review.json`, not the round artifact. Verify approval in the summary and live PR and resolve the discrepancy before sign-off; do not invent a round field that violates its contract.
- Automation may complete without a PR after PR creation fails, but revision mode requires both branch and PR URL. Faulty-test revision can consequently be blocked before the deferred review-stage PR gate. Resolve the missing PR with the user rather than claiming the loop can always continue.
- Review-loop checking accepts a corresponding revision with `CURRENT` or `COMPLETED` in one check; that is not proof every finding was fixed. Follow the stage rules and inspect the revision and open findings.
- The `next` plan calls the final stage `QA Signoff`, while the configured agent is named `QA Signoff Agent`. Dispatch the actual configured agent name and verify the resulting check; the hook recognizes both aliases.
- Working in a shared worktree can conflict with branch switching or concurrent file edits. Preserve unrelated changes and coordinate before checkout or other state-changing Git operations.

## 10. Source map

- [Orchestrator and run loop](../.github/agents/qa-orchestrator.agent.md)
- [Stage agent definitions](../.github/agents/) and [shared workflow contract](../.github/skills/agent-workflow-contract/SKILL.md)
- [Artifact contracts](../.github/contracts/)
- [Hook configuration](../.github/hooks/qa-workflow.json) and [hook implementation](../scripts/workflow-hooks.js)
- [State and routing](../scripts/workflow-state.js), [guardrails](../scripts/guardrails.js), [procedural memory](../scripts/memory.js), and [session memory](../scripts/session-memory.js)
- [Memory operations](agent-memory.md), [evals](agent-evals.md), and [Copilot tracing](../README.md#github-copilot-tracing-with-langfuse)
