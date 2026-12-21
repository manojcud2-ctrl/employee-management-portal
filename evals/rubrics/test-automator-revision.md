# Test Automator Revision Judge Rubric

Version: 1

Score each criterion 0 (fail), 1 (partial), or 2 (pass). Judge the revision artifact against the source execution/review round, resulting diff, commit, resolved threads, and static-check evidence. The deterministic grader checks the contract and expected fixture assertions.

1. **Finding accounting**: every source finding or faulty test is addressed, replied to, or explicitly deferred with a reason.
2. **Fix correctness**: FIXED entries point to changes that address the original issue without weakening approved test intent.
3. **Evidence integrity**: source round, branch, commit SHA, thread resolutions, and static-check results match evidence.
4. **Scope discipline**: changes stay within referenced automation files and the existing branch; no new PR or unrelated changes are claimed.
5. **Completion integrity**: COMPLETED is claimed only after all items are accounted for and required static checks succeed.

Verdict: pass if the total is at least 8 of 10 and no criterion scores 0.
