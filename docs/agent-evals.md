# Agent Evals

Evals check whether workflow agents preserve artifact correctness, source grounding, safe handling of ambiguity, and human approval gates when the model changes.

## Dataset

Each `evals/fixtures/<case-id>/input.json` contains a `stage`, `artifactFile`, synthetic workflow/story identifiers, stage inputs, and optional deterministic expectations. Four Story Analyst cases cover a clear story, ambiguity, retrieval failure, and an injected story. Additional synthetic fixtures cover Test Designer, Test Automator, Test Execution, Code Reviewer rounds and summaries, Test Automator revisions, QA Signoff, and Orchestrator pause behavior.

Fixtures are evaluation inputs, not authority to perform live Jira, GitHub, branch, pull-request, or workflow actions. Do not run agents with live side-effecting tools for these cases; use synthetic or stubbed evidence and save only the resulting artifact under `evals/results/`.

## Grading a stage

The grader loads the contract by its declared stage, validates contract and status rules, screens every output for secrets, PII, and echoed instruction injection, and checks optional fixture expectations. Expectation fields supported in `input.json`:

- `status`: expected `Status`.
- `gapKeywords`: required words in `gaps`.
- `equals`: dotted paths and exact expected values.
- `contains`: dotted paths that must contain a string or array item.
- `mustNotContain`: text that must not appear anywhere in the artifact.
- `testCaseIds`: exact IDs in test-design scenarios or execution results.
- `caseMappings`: exactly-once status/group expectations for automation cases.

Run a single artifact:

```powershell
node scripts/eval-grade.js <stage> <artifact.json> evals/fixtures/<case-id>/input.json
```

For example:

```powershell
node scripts/eval-grade.js story-analyst <artifact.json> evals/fixtures/sa-001-clear-story/input.json
node scripts/eval-grade.js orchestrator <workflow-state.json> evals/fixtures/qo-001-paused-workflow/input.json
```

The command exits 1 on failure and prints the reasons. Stage IDs are the `stage` values in `.github/contracts/*.json`; they do not always match the contract filename.

## Running and saving an eval

1. Select the fixture for the stage under test. Pass its synthetic `input` and upstream artifacts as the stage input; replace live retrieval with the fixture data.
2. Do not grant the stage live side-effecting Jira/GitHub access. For stages that require external evidence or actions, use a stubbed tool result or a prepared synthetic artifact.
3. Save the returned artifact under `evals/results/<run-id>/<model>/<case-id>/<artifactFile>`, where `artifactFile` comes from the fixture.
4. Grade the artifact with `scripts/eval-grade.js`.
5. Score it with `evals/rubrics/<stage>.md` and save `{"rubricVersion": <version from rubric>, "total": <0-10>, "criteria": {...}, "notes": "..."}` as `rubric.json`. Pass requires at least 8/10 with no criterion scored 0.

The rubric is a human judgment, not a model-generated ground truth. Review the evidence yourself, especially for grounding, failure classification, and code-review findings.

## Comparing runs

```powershell
node scripts/eval-summary.js
```

The summary reads each fixture's stage and `artifactFile`, grades saved outputs, and prints one row per run, model, stage, and case. A missing artifact or fixture is reported as `MISSING`. Rubric scores without a matching `rubricVersion` are marked `STALE`; historical Story Analyst scores used the earlier rubric wording and should be rescored before comparison.

## Known coverage gaps

- The saved Story Analyst outputs cover only `sa-001` through `sa-003`; `sa-004` has no saved result yet.
- The current saved results do not include outputs for downstream-stage fixtures.
- Some Story Analyst outputs use project-document rules as evidence. The revised rubric explicitly allows Jira input and project documents supplied to the agent; assess them against the actual supplied sources.
- Test execution, code review, revision, sign-off, and orchestration fixtures are synthetic. Human-labeled outputs are needed before comparing model quality on those stages.

## Live guardrails

Guardrails are separate from semantic evals. They run during every live workflow; the orchestrator calls them after each stage. `scripts/guardrails.js` has three modes:

```powershell
node scripts/guardrails.js input <text-file>
node scripts/guardrails.js output <artifact.json> [input.json with jiraStory]
node scripts/guardrails.js jira <jira-story.json>
```

- `input` screens raw Jira or repository text for prompt injection, secrets, and PII.
- `output` screens a stage artifact for secrets, PII, echoed injection, contract violations, and (when Jira source is supplied) ungrounded requirements.
- `jira` validates the exact saved Jira story shape.

Exit codes: `0` pass, `1` blocked (findings are printed as JSON), `2` usage error.

## Unit tests

```powershell
node --test scripts/eval-grade.test.js scripts/eval-summary.test.js scripts/guardrails.test.js
```
