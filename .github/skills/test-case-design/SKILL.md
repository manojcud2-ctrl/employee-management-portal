---
name: test-case-design
description: Design traceable manual test scenarios, detailed test cases, and Qase metadata from a validated COMPLETED Story Analyst output, for user approval. Does not create Qase cases.
argument-hint: 'Validated Story Analyst JSON for one workflow and story'
user-invocable: true
disable-model-invocation: false
---

# Test Case Design

## Purpose
Convert confirmed requirements from a validated Story Analyst output into scenarios, detailed manual test cases, and complete proposed Qase metadata. The output is an in-memory design payload for user approval.

This skill does not create Qase records, retrieve or modify Jira, write artifacts, or generate automation scripts.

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

1. Title.
2. Test type: `POSITIVE`, `NEGATIVE`, or `BOUNDARY`.
3. Preconditions.
4. Ordered steps, each with an action and a specific expected result.
5. Complete Qase metadata (see below).
6. Covered confirmed requirements.

Guidelines:

- Each case has one clear, independently verifiable objective.
- Provide enough detail for a tester to execute without guessing.
- Write steps in execution order.
- Do not combine unrelated validations in one case.
- Describe test data neutrally, and only where the requirements support it. For example, "a dataset containing an active employee" is allowed only if the requirements state that condition.

Do not invent:

- Application behavior, validations, error messages, layouts, labels, or UI elements.
- Employee names, IDs, counts, or other application-specific data.
- Expected results based on gaps or assumptions.

Do not create test cases for unsupported assumptions. Requirements that cannot be adequately covered go into `coverageGaps`.

## Qase Metadata Assignment
Every test case must have all ten fields below before it is presented for approval. Do not leave metadata for the Qase creation skill to decide.

| Field | Allowed values | Assignment rule |
|---|---|---|
| `severity` | Blocker, Critical, Major, Minor, Trivial, Normal | Based on business impact |
| `status` | Actual, Draft, Deprecated | Always `Actual` |
| `priority` | High, Medium, Low | Always explicit; never unset |
| `behavior` | Positive, Negative, Not set | See Behavior mapping; never `Destructive` |
| `type` | Other, Functional, Smoke, Regression, Security, Usability, Performance, Acceptance, Compatibility, Integration, Exploratory | `Functional` by default; another value only when the objective justifies it |
| `isFlaky` | No, Yes | Always `No` |
| `milestone` | Not set | Always `Not set` |
| `layer` | Not set, E2E, API, Unit | Based on actual test scope; do not default to E2E |
| `automationStatus` | Manual, Automated | Always `Manual` |
| `toBeAutomated` | true, false | `true` if repeatable and deterministic; otherwise `false` |

### Severity guidance
- Blocker: failure prevents critical business functionality.
- Critical: failure causes major business impact.
- Major: important functionality does not work as expected.
- Minor: limited functional impact.
- Trivial: cosmetic or very low impact.
- Normal: standard impact with no higher severity justified.

### Priority guidance
- High: important business functionality or high-risk behavior.
- Medium: normal business importance.
- Low: lower-risk or less frequently used functionality.

### Behavior mapping
- `POSITIVE` → `Positive`.
- `NEGATIVE` → `Negative`.
- `BOUNDARY` → `Positive` when the boundary value is accepted, `Negative` when it is rejected.
- `Not set` only when neither classification applies, and the reason must be stated.

### Layer guidance
- E2E: complete user-facing workflow.
- API: API-level behavior.
- Unit: unit-level behavior.
- Not set: the layer cannot be determined.

## Metadata Validation
Before returning the payload:

1. Confirm every test case has all ten fields.
2. Confirm every value is in the allowed list.
3. Confirm `priority` is High, Medium, or Low.
4. Confirm `status` is Actual, `isFlaky` is No, `milestone` is Not set, `automationStatus` is Manual, and `behavior` is never Destructive.
5. Confirm `behavior` follows the mapping above.
6. Confirm every other value is justified by the test objective.

If validation fails, correct the payload before returning it. Do not return a payload with missing or invalid metadata.

## Traceability
Maintain the chain:

`Workflow ID → Story ID → Scenario ID → Test Case → Qase Test Case ID`

Each test case carries `storyId`, `workflowId`, `scenarioId`, covered requirements, test type, and its complete metadata. The Qase creation skill maps these to supported Qase fields.

## Output: Detailed Design Payload
Return this in-memory structure. It is the sole source for approval and Qase creation.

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
          "title": "Verify total employee count",
          "testType": "POSITIVE",
          "preconditions": ["Given ..."],
          "steps": [
            { "stepNumber": 1, "action": "...", "expectedResult": "..." }
          ],
          "coveredRequirements": ["The dashboard displays the total number of employees."],
          "metadata": {
            "severity": "Major",
            "status": "Actual",
            "priority": "High",
            "behavior": "Positive",
            "type": "Functional",
            "isFlaky": "No",
            "milestone": "Not set",
            "layer": "E2E",
            "automationStatus": "Manual",
            "toBeAutomated": true
          }
        }
      ]
    }
  ],
  "coverageGaps": [
    { "requirement": "...", "reason": "..." }
  ]
}
```

## Restrictions
Do not:

- Retrieve or modify Jira.
- Create, update, or delete Qase records.
- Write or modify artifacts.
- Modify the Story Analyst output.
- Execute tests or generate automation scripts.
- Invent requirements, gaps, assumptions, behavior, or test data.
- Manage workflow IDs, checkpoints, or orchestration state.
