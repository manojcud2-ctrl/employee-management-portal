# Agent Evals

Evals check how a workflow agent behaves when the model changes. Each stage has:

- Contracts: `.github/contracts/<stage>.json` is the output contract for each artifact. The agent file points to it, and the grader reads its `requiredKeys`, `allowedStatus`, and rules.
- `evals/fixtures/<case-id>/input.json`: a Jira input and the expected outcome.
- `evals/rubrics/<stage>.md`: the LLM-judge rubric for quality.
- `scripts/eval-grade.js`: the deterministic grader. It checks schema, Status rules, expected Status and gap keywords, and secrets.

## Running a stage

Runs go through in-editor sub-agents. No model API key is needed, but the runs can't be automated in CI.

1. For each fixture, start the stage's sub-agent with the model under test. Pass the fixture's `jiraStory` (or `jiraError`) in place of live Jira retrieval, so every model sees the same input. Tell the agent not to ask questions.
2. Copy the artifact to `evals/results/<run-id>/<model>/<case-id>/story-analysis.json`, then delete `artifacts/<workflowId>/` for that run.
3. Grade it:

   ```powershell
   node scripts/eval-grade.js story-analyst <artifact.json> evals/fixtures/<case-id>/input.json
   ```

   The command exits 1 on failure and prints the reasons.
4. Score the artifact against `evals/rubrics/<stage>.md` and save the verdict as `evals/results/<run-id>/<model>/<case-id>/rubric.json`, with the shape `{"total": <0-10>}`.

## Comparing models

```powershell
node scripts/eval-summary.js
```

This grades every saved artifact under `evals/results/` and prints one row per run, model, and case. The rubric column appears when `rubric.json` exists.

`evals/results/` and `artifacts/wf-eval-*/` are gitignored. Fixtures and stage specs are committed.

## Live guardrails

Guardrails are not part of the eval. They run during every live workflow, and the orchestrator calls them after each stage artifact is returned. `scripts/guardrails.js` has two modes:

```powershell
node scripts/guardrails.js input <text-file>
node scripts/guardrails.js output <artifact.json> [input.json with jiraStory]
```

- `input` screens raw Jira, Qase, or repository text for prompt injection, secrets, and PII.
- `output` screens a stage artifact for secrets, PII, echoed injection, and requirements that do not trace to `jiraStory` (a word-overlap check).

Exit codes: `0` pass, `1` blocked (the findings are printed as JSON), `2` usage error.

## Unit tests

```powershell
node --test scripts/eval-grade.test.js scripts/eval-summary.test.js scripts/guardrails.test.js
```

