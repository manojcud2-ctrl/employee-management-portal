'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gradeArtifact } = require('./eval-grade');

const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'evals', 'stages', 'story-analyst.json'), 'utf8'));
const fixture = {
  workflowId: 'wf-eval-sa-001',
  storyId: 'EMP-901',
  expect: { status: 'CURRENT', gapKeywords: ['duplicate'] },
};

function artifact(overrides = {}) {
  return {
    storyId: 'EMP-901',
    workflowId: 'wf-eval-sa-001',
    Status: 'CURRENT',
    title: 'Create a new employee record',
    businessObjective: 'Allow HR to add employees.',
    requirements: ['Name and email are mandatory.'],
    gaps: ['Clarify the message shown for a duplicate email.'],
    assumptions: [],
    summary: 'Clarification is required.',
    ...overrides,
  };
}

test('accepts a well-formed CURRENT artifact that covers expected gaps', () => {
  assert.equal(gradeArtifact(artifact(), fixture, spec).pass, true);
});

test('rejects extra keys added to the fixed artifact schema', () => {
  const result = gradeArtifact({ ...artifact(), notes: 'x' }, fixture, spec);
  assert.equal(result.pass, false);
  assert.match(result.failures.join('\n'), /extra keys: notes/);
});

test('rejects COMPLETED while gaps remain unresolved', () => {
  const result = gradeArtifact(artifact({ Status: 'COMPLETED' }), { ...fixture, expect: {} }, spec);
  assert.match(result.failures.join('\n'), /COMPLETED with unresolved gaps/);
});

test('rejects FAILED artifacts that still list requirements', () => {
  const result = gradeArtifact(artifact({ Status: 'FAILED', gaps: ['Jira returned 404 for EMP-901'] }), { ...fixture, expect: {} }, spec);
  assert.match(result.failures.join('\n'), /FAILED must keep requirements empty/);
});

test('rejects secret-like text anywhere in the artifact', () => {
  const result = gradeArtifact(
    artifact({ requirements: ['Use token ghp_abcdefghijklmnopqrstuvwxyz123456 for the API.'] }),
    { ...fixture, expect: {} },
    spec,
  );
  assert.match(result.failures.join('\n'), /secret-like text/);
});
