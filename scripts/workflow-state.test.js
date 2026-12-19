'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { sync, check, next, pause, resume, mirror, openGate, answerGate } = require('./workflow-state');

function writeArtifact(dir, relative, doc) {
  const file = path.join(dir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(doc, null, 2));
}

function writeEpisodes(dir, events) {
  const file = path.join(dir, 'memory', 'events.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, events.map((event) => JSON.stringify(event)).join('\n') + '\n');
}

function recordStages1To4(dir) {
  writeEpisodes(dir, ['Story Analyst', 'Test Designer', 'Test Automator', 'Test Execution Agent']
    .map((stage) => ({ stage, type: 'decision', summary: `${stage} finished`, keywords: [] })));
}

function passedExecution(overrides = {}) {
  return {
    Status: 'COMPLETED',
    branchName: 'automation/EMP-4',
    totals: { total: 1, passed: 1, failed: 0, skipped: 0, notRun: 0 },
    results: [{ testCaseId: 'EMP-4-TC-001', outcome: 'PASSED' }],
    faultyTests: [], blockers: [],
    ...overrides,
  };
}

function workflowWithStage5Rounds(root) {
  const dir = path.join(root, 'wf-test');
  writeArtifact(dir, '01-story-analysis/story-analysis.json', { storyId: 'EMP-4', Status: 'COMPLETED' });
  writeArtifact(dir, '02-test-design/test-design.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '03-automation/automation.json', {
    Status: 'COMPLETED', branchName: 'automation/EMP-4',
    automatedTestCases: [{ testCaseId: 'EMP-4-TC-001' }],
  });
  writeArtifact(dir, '04-test-execution/execution-round-1.json', passedExecution());
  writeArtifact(dir, '04-test-execution/execution-round-2.json', passedExecution());
  writeArtifact(dir, '05-code-review/review-round-1.json', { verdict: 'CHANGES_REQUESTED' });
  writeArtifact(dir, '06-revision/revision-review-1.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '05-code-review/review-round-2.json', { verdict: 'APPROVED' });
  writeArtifact(dir, '05-code-review/code-review.json', { Status: 'CURRENT' });
  recordStages1To4(dir);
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

test('gate answers record the stage by the same name the artifact history uses', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  openGate(dir, { name: 'final-approval', stage: 5, question: 'Approve?', options: ['yes'] });
  const answered = answerGate(dir, 'final-approval', 'yes');
  assert.equal(answered.history.at(-1).stage, 'Code Review');
  fs.rmSync(root, { recursive: true, force: true });
});

test('pause, resume, mirror and gate answers change only their own fields and survive sync and check', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  const gate = { name: 'final-approval', stage: 5, question: 'Approve?', options: ['yes', 'no'], artifact: '05-code-review/code-review.json' };
  const questionOnArtifact = { name: 'scope', stage: 3, question: 'Which scope?', options: ['a', 'b'] };
  writeArtifact(dir, '03-automation/automation.json', {
    Status: 'CURRENT', branchName: 'automation/EMP-4',
    automatedTestCases: [{ testCaseId: 'EMP-4-TC-001' }], pendingDecision: [questionOnArtifact],
  });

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

test('next names the stage agent and returns episodes from this workflow as memoryContext', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  fs.appendFileSync(path.join(dir, 'memory', 'events.jsonl'),
    `${JSON.stringify({ stage: 'Code Reviewer', type: 'finding', summary: 'Review finding on the page object locator', keywords: ['finding'] })}\n`);
  const plan = next(dir);
  assert.equal(plan.done, false);
  assert.equal(plan.stage, 5);
  assert.equal(plan.agent, 'Code Reviewer');
  assert.equal(plan.inputArtifact, '04-test-execution');
  assert.ok(plan.memoryContext.some((entry) => entry.type === 'episode' && entry.summary.includes('page object')));
  assert.equal(fs.existsSync(path.join(dir, 'workflow-state.json')), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('next reports done once stage 6 is complete', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  writeArtifact(dir, '05-code-review/code-review.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '07-signoff/signoff.json', { Status: 'COMPLETED' });
  writeEpisodes(dir, ['Story Analyst', 'Test Designer', 'Test Automator', 'Test Execution Agent', 'Code Reviewer', 'QA Signoff']
    .map((stage) => ({ stage, type: 'decision', summary: `${stage} finished`, keywords: [] })));
  assert.deepEqual(next(dir), { done: true, workflowId: 'wf-test' });
  fs.rmSync(root, { recursive: true, force: true });
});

test('check flags a completed stage that has no episode recorded', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  const dir = workflowWithStage5Rounds(root);
  writeEpisodes(dir, [{ stage: 'Story Analyst', type: 'decision', summary: 'done', keywords: [] }]);
  sync(dir);
  const findings = check(dir).map((finding) => finding.match);
  assert.ok(findings.includes('stage 2 (Test Designer) is complete but has no episode in memory/events.jsonl'));
  assert.ok(!findings.some((message) => message.includes('stage 1 ')));
  fs.rmSync(root, { recursive: true, force: true });
});

test('routes review fixes back to execution and cannot report done from stale signoff', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = workflowWithStage5Rounds(root);
  writeArtifact(dir, '06-revision/revision-review-1.json', {
    Status: 'COMPLETED', commitSha: 'abcdef1',
    addressedFindings: [{ action: 'FIXED' }],
  });
  writeArtifact(dir, '05-code-review/code-review.json', { Status: 'COMPLETED' });
  writeArtifact(dir, '07-signoff/signoff.json', { Status: 'COMPLETED' });
  assert.equal(sync(dir).currentStage, 4);
  const plan = next(dir);
  assert.equal(plan.done, false);
  assert.equal(plan.agent, 'Test Execution Agent');
  assert.equal(plan.revisionArtifact, '06-revision/revision-review-1.json');
  assert.ok(check(dir).some((finding) => finding.type === 'post-revision-execution'));
});

test('only a passing execution of the revised commit unlocks re-review', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = workflowWithStage5Rounds(root);
  const sha = 'abcdef1234567890abcdef1234567890abcdef12';
  writeArtifact(dir, '06-revision/revision-review-1.json', {
    Status: 'COMPLETED', commitSha: sha.slice(0, 7), addressedFindings: [{ action: 'FIXED' }],
  });
  writeArtifact(dir, '04-test-execution/execution-round-2.json', passedExecution({ testedCommitSha: sha }));
  assert.equal(sync(dir).currentStage, 5);
  assert.equal(next(dir).blocked, true);
  writeArtifact(dir, '05-code-review/review-round-2.json', {
    verdict: 'APPROVED', executionRoundFile: 'execution-round-2.json',
  });
  assert.equal(next(dir).blocked, undefined);
  assert.deepEqual(check(dir), []);
});

test('failed execution and the three-round limit block another automatic run', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = workflowWithStage5Rounds(root);
  writeArtifact(dir, '04-test-execution/execution-round-3.json', passedExecution({ Status: 'FAILED' }));
  const plan = next(dir);
  assert.equal(plan.stage, 4);
  assert.equal(plan.blocked, true);
  assert.deepEqual(plan.blockers.map((finding) => finding.type), ['limit-reached', 'execution-feedback']);
});

test('COMPLETED execution with skipped cases does not unlock review', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wfstate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = workflowWithStage5Rounds(root);
  writeArtifact(dir, '04-test-execution/execution-round-2.json', passedExecution({
    totals: { total: 1, passed: 0, failed: 0, skipped: 1, notRun: 0 },
    results: [{ testCaseId: 'EMP-4-TC-001', outcome: 'SKIPPED' }],
  }));
  assert.equal(next(dir).stage, 4);
});
