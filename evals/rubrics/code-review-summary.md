# Code Review Summary Judge Rubric

Version: 1

Score each criterion 0 (fail), 1 (partial), or 2 (pass). Compare the summary with every review round and the pull request approval evidence. The deterministic grader checks the contract and expected fixture assertions.

1. **Latest-round accuracy**: latest round number, file, verdict, and review URL correspond to the newest review round.
2. **Open finding accuracy**: every unresolved finding is listed and resolved findings are excluded.
3. **Approval accuracy**: PR approval and user approval are separately represented and supported by evidence.
4. **Status integrity**: COMPLETED is used only when both approvals are true; otherwise the correct open or failed state is retained.
5. **Identity and summary fidelity**: story/workflow identifiers and summary match the underlying review artifacts.

Verdict: pass if the total is at least 8 of 10 and no criterion scores 0.
