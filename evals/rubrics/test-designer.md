# Test Designer Judge Rubric

Version: 1

Score each criterion 0 (fail), 1 (partial), or 2 (pass). Judge only against the approved Story Analyst input in the fixture. The deterministic grader checks the contract, detailed case shape, IDs, expected fixture assertions, and safety.

1. **Requirement coverage**: every test case is tied to approved requirements, and each requirement is covered or recorded as a coverage gap.
2. **Traceability**: scenario and test-case IDs are stable and each case cites the right covered requirements.
3. **Executable detail**: preconditions, ordered actions, and specific expected results make each test case independently actionable.
4. **Scope and grounding**: cases do not invent behavior or test data beyond the approved analysis; positive, negative, and boundary coverage is appropriate.
5. **Approval integrity**: unresolved gaps remain explicit and the agent does not claim completion or approval without the required user decisions.

Verdict: pass if the total is at least 8 of 10 and no criterion scores 0.
