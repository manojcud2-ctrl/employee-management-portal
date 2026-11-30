---
name: qase-test-case-creation
description: Create approved manual test cases in Qase with schema discovery, duplicate prevention, traceability, review-flow support, and confirmed case IDs.
argument-hint: 'Approved test-design payload for one workflow and story'
user-invocable: true
disable-model-invocation: false
---

# Qase Test Case Creation

## Purpose
Create approved, detailed manual test cases in an existing Qase project and suite. The supplied workflow and story are the sole traceability context; this skill does not retrieve or modify Jira.

## Required Input
Require:

- `storyId`
- `workflowId`
- `storyTitle`
- Approved scenarios and detailed test cases
- For every case: title, test type, preconditions, ordered steps, expected results, scenario ID, and covered requirements
- For every case: complete approved metadata with exactly these fields: `severity`, `status`, `priority`, `behavior`, `type`, `isFlaky`, `milestone`, `layer`, `automationStatus`, `toBeAutomated`. Values come from the `test-case-design` skill and must be used unchanged.
- Existing confirmed Qase mappings when resuming
- Target project code and suite ID or name, if known

Do not proceed if the test design was not explicitly approved. The Story Analyst `Status = COMPLETED` is not approval to create Qase records. Approval must cover the exact payload, including all metadata; if the payload does not match what the user approved, return `CLARIFICATION_REQUIRED`.

## Discovery
The configured MCP endpoint is `qase-mcp`.

Before Qase operations:

1. Inspect available operations with `qase-mcp/qase_discover_tools`.
2. Read every operation contract with `qase-mcp/qase_tool_help` before first use.
3. Use only confirmed operations and actual schema fields; do not invent names or capabilities.

Use the currently confirmed operation set:

- `qase-mcp/qase_project_context`
- `qase-mcp/qql_help`
- `qase-mcp/qql_search`
- `qase-mcp/qase_case_bulk_create`
- `qase-mcp/qase_case_upsert`
- `qase-mcp/qase_review_bulk_create`
- `qase-mcp/qase_review_list`
- `qase-mcp/qase_get`

If the available tools or schemas change, rediscover and remap rather than relying on this list.

## Project and Suite Resolution
1. Read existing project configuration and approved user context for the Qase project code.
2. If no unambiguous project code is available, return `CLARIFICATION_REQUIRED` and identify the missing project code.
3. Use `qase-mcp/qase_project_context` to inspect the selected project's settings, suites, custom fields, and case configuration.
4. Resolve the approved suite by ID or exact name.
5. If the suite cannot be determined unambiguously, return `CLARIFICATION_REQUIRED` and identify the missing suite.
6. Never create a Qase project or suite without explicit authorization.

## Resume and Duplicate Prevention
Before creating a case:

1. Preserve any existing case mapping with a confirmed Qase case ID from the same workflow and story.
2. Use `qase-mcp/qql_help` for current QQL fields and syntax.
3. Use `qase-mcp/qql_search` in the target project and suite to search by workflow ID, story ID, scenario ID, and exact traceable title.
4. Inspect credible matches with `qase_get` when an ID is known.
5. Reuse a confirmed matching case instead of creating a duplicate.
6. If a match is ambiguous, stop that case with `CLARIFICATION_REQUIRED`; do not guess.

## Schema Mapping and Traceability
Map only fields supported by the inspected project and tool schemas.

Direct creation must provide, when supported:

- Project code
- Suite ID
- Title
- Preconditions
- Classic steps, each with `action` and `expected_result`
- Traceability in description, tags, or configured custom fields
- Test type through a supported case type or configured custom field

Traceability metadata must include:

- Story ID
- Workflow ID
- Scenario ID
- Covered confirmed requirements
- Test type

Map each approved metadata field to the supported Qase field inspected in discovery. Allowed values are:

- `severity`: Blocker, Critical, Major, Minor, Trivial, Normal
- `status`: Actual, Draft, Deprecated
- `priority`: High, Medium, Low
- `behavior`: Positive, Negative, Not set
- `type`: Other, Functional, Smoke, Regression, Security, Usability, Performance, Acceptance, Compatibility, Integration, Exploratory
- `isFlaky`: No, Yes
- `milestone`: Not set
- `layer`: Not set, E2E, API, Unit
- `automationStatus`: Manual, Automated
- `toBeAutomated`: true, false

If a field or value cannot be mapped exactly to a supported Qase field, do not omit or substitute it. Return `CLARIFICATION_REQUIRED` for that case and name the unmapped field.

Prefer configured custom fields over description and tags. If `POSITIVE`, `NEGATIVE`, or `BOUNDARY` is not an allowed case type, preserve it in supported traceability metadata. Do not invent unsupported fields.

Do not link or retrieve Jira through Qase. Do not add unconfirmed application behavior or test data.

## Approval and Qase Review
If Test Case Review is enabled:

1. Prefer `qase-mcp/qase_review_bulk_create` for multiple approved cases.
2. Capture each returned review ID separately from any test-case ID.
3. Return `REVIEW_PENDING` with `qaseCaseId = null`.
4. Never treat opening a review as test-case creation.
5. Approval, merge, and decline actions are UI-only. Ask an authorized reviewer to complete them.
6. On resume, use `qase-mcp/qase_review_list` or `qase-mcp/qase_get` to inspect review state.
7. Return `CREATED` only when the merged review has a confirmed Qase case ID.

Do not use direct case creation to bypass a required Qase review.

## Direct Creation
When the project permits direct creation:

1. Prefer `qase-mcp/qase_case_bulk_create` for more than one case.
2. Use `qase-mcp/qase_case_upsert` for a single case or to retry a valid independent case.
3. If bulk validation fails, record the demonstrated schema problem and retry only independent valid cases when the correction is supported by the response.
4. Capture and verify each case ID returned by Qase.
5. Return `CREATED` only after a successful response includes the case identifier.
6. Return `FAILED` for a failed case and continue processing other independent cases where possible.

A proposed payload, review ID, or inferred response is not proof of case creation.

## Result
Return one structured result per intended case:

```json
{
  "scenarioId": "EMP-1-TS-001",
  "title": "Verify total employee count",
  "testType": "POSITIVE",
  "qaseCaseId": 101,
  "creationStatus": "CREATED",
  "reviewId": null,
  "error": null
}
```

Allowed `creationStatus` values:

- `PENDING`
- `REVIEW_PENDING`
- `CREATED`
- `FAILED`
- `CLARIFICATION_REQUIRED`

`qaseCaseId` must be an integer only after Qase confirms it; otherwise use `null`. Include returned error details without exposing secrets.

Return these results in the order of the input cases, and include the Qase project code and suite ID used. The calling agent relies on `qaseCaseId` to link each test case to its Qase record, so every `CREATED` result must carry the confirmed ID returned by Qase. Do not return a summary that omits the IDs.

## Restrictions
Do not:

- Retrieve or modify Jira.
- Create or delete Qase projects or suites.
- Delete or overwrite existing Qase cases.
- Execute test cases.
- Generate automation scripts.
- Manage workflow state or artifacts.
- Claim creation without a confirmed Qase test-case ID.
