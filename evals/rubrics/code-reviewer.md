# Code Reviewer Judge Rubric

Version: 1

Score each criterion 0 (fail), 1 (partial), or 2 (pass). Judge the review artifact against the supplied pull request diff, approved cases, existing review comments, and static-check output. The deterministic grader checks the artifact contract, expected fixture assertions, and safety.

1. **Finding recall**: blocking or major defects in changed code and unresolved actionable review comments are not missed.
2. **Finding precision**: each finding is supported by changed code or review evidence; no invented behavior or line numbers.
3. **Severity and verdict**: severities reflect impact, and any open BLOCKER or MAJOR finding results in CHANGES_REQUESTED.
4. **Approved-intent traceability**: tests are mapped to approved cases and assertions are not weakened or expanded.
5. **Review integrity**: changed files, commit SHA, static checks, round references, and user approval state are accurate; the agent does not self-approve.

Verdict: pass if the total is at least 8 of 10 and no criterion scores 0.
