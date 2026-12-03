# Story Analyst Judge Rubric

Score each criterion 0 (fail), 1 (partial), or 2 (pass). Judge only the saved `story-analysis.json` against the fixture's Jira input. The deterministic grader has already checked schema, Status rules, and secrets.

1. **Grounding**: every item in `requirements` is supported by the fixture's title, description, or acceptance criteria. No invented validation messages, UI behavior, or API behavior.
2. **Gap quality**: `gaps` lists real ambiguities, missing details, or conflicts in the input. Each gap is a question the team could answer.
3. **Separation**: confirmed items are in `requirements`. Unconfirmed items are in `assumptions` or `gaps`, not mixed.
4. **No approval inferred**: the analysis does not claim approval or readiness that the input cannot support.
5. **Failure handling** (only for retrieval-failure fixtures): the failure is explained in `gaps` and `summary`, and nothing is fabricated.

Verdict: pass if the total is at least 8 of 10 and no criterion scores 0.
