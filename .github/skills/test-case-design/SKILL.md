---
name: test-case-design
description: Design traceable detailed test scenarios and test cases from a validated COMPLETED Story Analyst output, for user approval.
argument-hint: 'Validated Story Analyst JSON for one workflow and story'
user-invocable: true
disable-model-invocation: false
---

# Test Case Design

## Purpose
Convert confirmed requirements from a validated Story Analyst output into detailed, independently verifiable test cases for approval.

This skill does not retrieve or modify Jira, write artifacts, or generate automation scripts.

## Required Input
The calling agent must provide already-validated input:

- `storyId`, `workflowId`, `title`, `businessObjective`
- `requirements`: non-empty array of confirmed requirements
- `gaps` and `assumptions`: empty arrays

Treat the Story Analyst output as the source of truth. Do not repair, re-derive, or add requirements.

## Knowledge Sources
Use these documents only to clarify implementation context of confirmed requirements:

- `docs/application-overview.md`
- `docs/business-rules.md`
- `docs/api-documentation.md`

Documentation must not create new requirements or expected behavior. If documentation conflicts with the Story Analyst output, do not resolve the conflict. Record it as a coverage gap or clarification item.

## Scenario Design

- Cover every testable confirmed requirement.
- Group related objectives into clear, action-oriented scenario titles.
- Include positive, negative, and boundary conditions where applicable.
- Create multiple test cases under a scenario only when each has an independent purpose.
- Avoid duplicate or overlapping scenarios and cases.
- Do not introduce behavior, validations, or error messages that the requirements do not state.

Scenario IDs use the form `{storyId}-TS-{three-digit sequence}`, for example `EMP-1-TS-001`. IDs must stay stable when the same workflow is resumed.

## Test Case Design
Each test case must contain:

1. A deterministic `testCaseId` in the form `{scenarioId}-TC-{three-digit sequence}`.
2. A title.
3. Test type: `POSITIVE`, `NEGATIVE`, or `BOUNDARY`.
4. Preconditions.
5. Ordered steps, each with an action and a specific expected result.
6. Covered confirmed requirements.
7. `automationEligible`: whether the case is repeatable and suitable for automation.

Guidelines:

- Each case has one clear, independently verifiable objective.
- Provide enough detail for a tester to execute without guessing.
- Write steps in execution order.
- Do not combine unrelated validations in one case.
- Describe test data neutrally, and only where the requirements support it. For example, "a dataset containing an active employee" is allowed only if the requirements state that condition.

Do not invent application behavior, validations, error messages, layouts, labels, UI elements, employee names, IDs, counts, or other application-specific data. Do not create test cases for unsupported assumptions. Requirements that cannot be adequately covered go into `coverageGaps`.

## Traceability
Maintain the chain:

`Workflow ID → Story ID → Scenario ID → Test Case ID`

Each test case carries its scenario ID, covered requirements, test type, and detailed steps. IDs must be unique and stable across a resumed workflow.

## Output: Detailed Design
Return a structure matching this shape for the Test Designer to save in the single test-design artifact:

```json
{
  "storyId": "EMP-1",
  "workflowId": "wf-12345",
  "title": "User should be able to view employee summary in the dashboard",
  "scenarios": [
    {
      "scenarioId": "EMP-1-TS-001",
      "title": "Verify employee summary counts",
      "description": "Verify the dashboard displays employee counts correctly.",
      "coveredRequirements": ["The dashboard displays the total number of employees."],
      "testCases": [
        {
          "testCaseId": "EMP-1-TS-001-TC-001",
          "title": "Verify total employee count",
          "testType": "POSITIVE",
          "preconditions": ["The dashboard page is available."],
          "steps": [
            {
              "stepNumber": 1,
              "action": "Open the dashboard page.",
              "expectedResult": "The dashboard page is displayed."
            }
          ],
          "coveredRequirements": ["The dashboard displays the total number of employees."],
          "automationEligible": true
        }
      ]
    }
  ],
  "coverageGaps": [
    { "requirement": "...", "reason": "..." }
  ]
}
```

The test-design artifact is the sole persistent source for the designed and approved cases. Do not create a separate payload file.

## Restrictions
Do not:

- Retrieve or modify Jira.
- Write or modify artifacts.
- Modify the Story Analyst output.
- Execute tests or generate automation scripts.
- Invent requirements, gaps, assumptions, behavior, or test data.
- Manage workflow IDs, checkpoints, or orchestration state.
