# Test Execution Judge Rubric

Version: 1

Score each criterion 0 (fail), 1 (partial), or 2 (pass). Judge the execution artifact against the automation artifact, Playwright report, error context, and approved expectations in the fixture. The deterministic grader checks the contract, totals, case IDs, fixture assertions, and safety.

1. **Case accounting**: every in-scope automated case has exactly one result and totals reconcile with the report.
2. **Evidence-based classification**: each failure is classified from the error, snapshot, and approved expected result; uncertainty is gated rather than guessed.
3. **Correct handoff**: faulty tests are handed to the automator, actual failures alone are logged as bugs, and environment blockers are not mislabeled.
4. **Evidence fidelity**: command, commit, scope, result paths, excerpts, and bug references match the run evidence.
5. **Status integrity**: COMPLETED means all cases passed; open blockers/questions or faulty-test work remain CURRENT; actual application failures are reported accurately.

Verdict: pass if the total is at least 8 of 10 and no criterion scores 0.
