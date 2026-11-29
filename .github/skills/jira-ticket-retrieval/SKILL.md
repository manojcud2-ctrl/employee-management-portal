---
name: jira-ticket-retrieval
description: Retrieve complete details for one existing Jira ticket by its Jira key. Use for Jira story lookup, ticket retrieval, and obtaining title, description, acceptance criteria, status, priority, labels, components, assignee, reporter, and custom fields.
argument-hint: 'EMP-1'
user-invocable: true
disable-model-invocation: false
---

# Jira Ticket Retrieval

## Purpose

Retrieve the complete details of exactly one existing Jira ticket, including stories, tasks, bugs, and other issue types.

This skill is read-only. It does not create, edit, approve, transition, comment on, assign, or otherwise modify Jira issues.

## Input

Require one Jira issue key, for example:

```text
EMP-1
```

Do not accept or search for multiple stories unless a separate workflow explicitly requests it.

## Procedure

1. Validate that the input is a non-empty Jira issue key.
2. Resolve the configured Atlassian site from the accessible Atlassian resources.
3. Use the Atlassian Jira Issue retrieval tool.
4. Pass the resolved Atlassian cloud ID and the original issue key.
5. Request the Jira story fields needed for complete analysis:
   - Key
   - Summary/title
   - Description
   - Acceptance criteria (if applicable)
   - Issue type
   - Status
   - Priority
   - Labels
   - Components
   - Assignee and reporter when available
   - Relevant custom fields
6. If description or acceptance criteria use rich text, request readable Markdown or HTML without changing the source content.
7. Return the retrieved story details in a concise structured result.

## Jira Retrieval Rule

The Jira space name, project name, or issue key prefix is not an Atlassian cloud ID. Resolve the accessible Atlassian site first when needed, then pass its cloud ID to the retrieval tool.

The issue key remains the lookup key, for example `EMP-1`.

## Failure Handling

If retrieval fails:

- Do not fabricate ticket content.
- Report the issue key and retrieval failure.
- Return no requirements or inferred acceptance criteria.

## Read-Only Boundary

Never use Jira write or destructive operations, including:

- Creating or editing issues
- Changing status or transitions
- Editing fields
- Adding comments
- Assigning work
- Moving issues
- Deleting issues

## Output

Return only retrieved facts and clearly distinguish unavailable fields:

```text
Key:
Title:
Description:
Issue Type:
Status:
Priority:
Labels:
Components:
Assignee:
Reporter:
Custom Fields:
```
