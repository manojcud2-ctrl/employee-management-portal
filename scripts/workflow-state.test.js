'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { sync, check, pause, resume, mirror, openGate, answerGate } = require('./workflow-state');

function writeArtifact(dir, relative, doc) {
  const file = path.join(dir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(doc, null, 2));
}

function workflowWithStage5Rounds(root) {
  const dir = path.join(root, 'wf-test');
  writeArtifact(dir, '01-story-analysis/story-analysis.json', { storyId: 'EMP-4', Status: 'COMPLETED' });
  writeArtifact(dir, '02-test-design/test-design.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '03-automation/automation.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '04-test-execution/execution-round-1.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '04-test-execution/execution-round-2.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '05-code-review/review-round-1.json', { verdict: 'CHANGES_REQUESTED' });
  writeArtifact(dir, '06-revision/revision-review-1.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '05-code-review/review-round-2.json', { verdict: 'APPROVED' });
  writeArtifact(dir, '05-code-review/code-review.json', { Status: 'CURRENT' });
  return dir;
}

test('derives stage 5 with execution and review round counters from the artifacts', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  const state = sync(dir);
  assert.equal(state.currentStage, 5);
  assert.equal(state.executionRound, 2);
  assert.equal(state.reviewRound, 2);
  assert.ok(state.history.some((entry) => entry.stage === 'Revision' && entry.status === 'COMPLETED'));
  assert.deepEqual(check(dir), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('keeps stage 5 open while a CHANGES_REQUESTED round has no completed revision', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  fs.rmSync(path.join(dir, '06-revision'), { recursive: true, force: true });
  writeArtifact(dir, '05-code-review/code-review.json', { Status: 'COMPLETED' });
  assert.equal(sync(dir).currentStage, 5);
  fs.rmSync(root, { recursive: true, force: true });
});

test('check reports drift from the artifacts and sync keeps orchestrator-owned gate fields', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  const pending = [{ name: 'final-approval', stage: 5, question: 'Approve?', options: ['yes', 'no'], artifact: '05-code-review/code-review.json' }];
  writeFileJson(path.join(dir, 'workflow-state.json'), {
    workflowId: 'wf-test', storyId: 'EMP-4', createdAt: '2026-12-13T12:00:00Z', updatedAt: '2026-12-13T13:00:00Z',
    paused: true, pausedAt: '2026-12-13T13:30:00Z', pauseReason: 'user stop',
    currentStage: 4, executionRound: 0, reviewRound: 0, gate: pending[0], pendingDecision: pending,
    history: [{ stage: 'Story Analyst', status: 'COMPLETED', timestamp: '2026-12-13T12:10:00Z' }],
  });
  const findings = check(dir).map((finding) => finding.match);
  assert.ok(findings.some((message) => message.startsWith('currentStage is 4')));
  assert.ok(findings.some((message) => message.startsWith('executionRound is 0')));
  assert.ok(findings.some((message) => message.startsWith('history does not match')));

  const state = sync(dir);
  assert.equal(state.paused, true);
  assert.equal(state.pauseReason, 'user stop');
  assert.deepEqual(state.pendingDecision, pending);
  assert.deepEqual(check(dir), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('pause, resume, mirror and gate answers change only their own fields and survive sync and check', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  const gate = { name: 'final-approval', stage: 5, question: 'Approve?', options: ['yes', 'no'], artifact: '05-code-review/code-review.json' };
  const questionOnArtifact = { name: 'scope', stage: 3, question: 'Which scope?', options: ['a', 'b'] };
  writeArtifact(dir, '03-automation/automation.json', { Status: 'CURRENT', pendingDecision: [questionOnArtifact] });

  assert.equal(mirror(dir, '03-automation/automation.json').gate.name, 'scope');
  assert.equal(pause(dir, 'user stop').paused, true);
  const opened = openGate(dir, gate);
  assert.deepEqual(opened.pendingDecision.map((entry) => entry.name), ['scope', 'final-approval']);

  const answered = answerGate(dir, 'scope', 'a');
  assert.equal(answered.gate.name, 'final-approval');
  assert.equal(answered.history.at(-1).status, 'GATE_ANSWERED');
  assert.equal(answered.history.at(-1).answer, 'a');

  const resumed = resume(dir);
  assert.equal(resumed.paused, false);
  assert.equal(resumed.pauseReason, null);
  assert.deepEqual(resumed.pendingDecision.map((entry) => entry.name), ['final-approval']);
  assert.deepEqual(check(dir), []);
  assert.equal(sync(dir).history.at(-1).status, 'GATE_ANSWERED');
  fs.rmSync(root, { recursive: true, force: true });
});

function writeFileJson(file, doc) {
  fs.writeFileSync(file, JSON.stringify(doc, null, 2));
}
