# Test Automator Judge Rubric

Version: 1

Score each criterion 0 (fail), 1 (partial), or 2 (pass). Judge the artifact and generated scripts against the approved test design and repository conventions supplied with the fixture. The deterministic grader checks the artifact contract, case mapping expectations, and safety.

1. **Case accounting**: every approved case appears exactly once as generated, not automated, or blocked; suitability decisions are preserved.
2. **Traceability**: each generated script maps to the approved case and includes the required workflow, story, scenario, and case identifiers.
3. **Behavior fidelity**: actions and assertions match approved steps and expected results without invented behavior or weakened assertions.
4. **Maintainability and reliability**: scripts reuse project fixtures/page objects, use robust locators and auto-waiting assertions, and avoid arbitrary sleeps.
5. **Gate and delivery integrity**: no code changes occur before plan approval; completion is not claimed while eligible cases are blocked or scripts/PR delivery are incomplete.

Verdict: pass if the total is at least 8 of 10 and no criterion scores 0.
