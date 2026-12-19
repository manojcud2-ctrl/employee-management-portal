'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { appendSession, readSession, recordArtifact, sessionContext, handoff } = require('./session-memory');
const { sync, openGate, answerGate, mirror, pause, next } = require('./workflow-state');

function workflow(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'session-memory-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'laptop-1', 'wf-handoff');
  fs.mkdirSync(path.join(dir, '01-story-analysis'), { recursive: true });
  fs.writeFileSync(path.join(dir, '01-story-analysis', 'story-analysis.json'),
    JSON.stringify({ storyId: 'EMP-4', workflowId: 'wf-handoff', Status: 'COMPLETED' }));
  sync(dir);
  return { root, dir };
}

test('a second laptop reads the conversation, design, gate answers, and stopping point', (t) => {
  const { root, dir } = workflow(t);
  const content = 'Approve only TC-001; rename it "Verify the precence of Add Employee button".';
  appendSession(dir, { kind: 'conversation', role: 'user', content });
  appendSession(dir, { kind: 'conversation', role: 'assistant', content: 'The revised test design is awaiting your approval.' });
  fs.mkdirSync(path.join(dir, '02-test-design'));
  fs.writeFileSync(path.join(dir, '02-test-design', 'test-design.json'), JSON.stringify({
    storyId: 'EMP-4', workflowId: 'wf-handoff', Status: 'CURRENT',
    scenarios: [{ scenarioId: 'EMP-4-TS-001', testCases: [{ testCaseId: 'TC-001', title: content }] }],
    pendingDecision: [{ name: 'test-design-approval', stage: 2, question: 'Approve TC-001?', options: ['Approve', 'Request changes'] }],
  }));
  mirror(dir, '02-test-design/test-design.json');
  answerGate(dir, 'test-design-approval', 'Request changes', '2026-12-19T10:00:00.000Z');
  openGate(dir, { name: 'change-details', stage: 2, question: 'What changes are required?' });
  pause(dir, 'Stopped at test design');
  handoff(dir, { content: 'Story analysis complete. TC-001 needs changes; collect change details before design approval.' });
  const destination = path.join(root, 'laptop-2', 'wf-handoff');
  fs.cpSync(dir, destination, { recursive: true });
  const events = readSession(destination);
  assert.equal(events.find((event) => event.role === 'user').content, content);
  const answer = events.find((event) => event.kind === 'gate-answered');
  assert.equal(answer.data.gate.question, 'Approve TC-001?');
  assert.equal(answer.data.answer, 'Request changes');
  assert.equal(answer.occurredAt, '2026-12-19T10:00:00.000Z');
  const stageEvent = events.find((event) => event.kind === 'stage');
  assert.equal(stageEvent.sourceArtifact, '02-test-design/test-design.json');
  assert.equal(stageEvent.data.scenarios, undefined);
  const copiedArtifact = JSON.parse(fs.readFileSync(path.join(destination, stageEvent.sourceArtifact), 'utf8'));
  assert.equal(copiedArtifact.scenarios[0].testCases[0].title, content);
  const plan = next(destination);
  assert.equal(plan.stage, 2);
  assert.equal(plan.paused, true);
  assert.equal(plan.pendingDecision[0].name, 'change-details');
  assert.equal(plan.sessionContext.conversationCount, 2);
  assert.equal(plan.sessionContext.handoff.data.currentStage, 2);
});

test('artifact references track changes without copying contents or losing reversions', (t) => {
  const { dir } = workflow(t);
  const relative = '01-story-analysis/story-analysis.json';
  recordArtifact(dir, relative);
  recordArtifact(dir, relative);
  const file = path.join(dir, relative);
  const original = fs.readFileSync(file, 'utf8');
  const doc = JSON.parse(original);
  doc.summary = 'Changed analysis';
  fs.writeFileSync(file, JSON.stringify(doc));
  recordArtifact(dir, relative);
  fs.writeFileSync(file, original);
  recordArtifact(dir, relative);
  const events = readSession(dir);
  assert.equal(events.length, 3);
  assert.deepEqual(Object.keys(events[0].data), ['artifactDigest']);
  assert.notEqual(events[0].data.artifactDigest, events[1].data.artifactDigest);
  assert.equal(events[0].data.artifactDigest, events[2].data.artifactDigest);
});

test('activity records retain outcomes while rejecting credentials', (t) => {
  const { dir } = workflow(t);
  appendSession(dir, {
    kind: 'tool', role: 'tool',
    data: { name: 'playwright test', actor: 'Test Execution Agent', callId: 'call-1', status: 'failed',
      inputs: 'Run approved tests', outcome: 'Button was hidden', outputRefs: ['04-test-execution/playwright-results-2.json'] },
  });
  assert.equal(readSession(dir)[0].data.status, 'failed');
  appendSession(dir, { kind: 'skill', data: { name: 'playwright-test-writing', actor: 'Test Automator', callId: 'call-2', status: 'completed' } });
  appendSession(dir, { kind: 'step', data: { name: 'Review test results', actor: 'Test Execution Agent', callId: 'step-1', status: 'completed' } });
  appendSession(dir, { kind: 'agent', data: { name: 'Test Automator', actor: 'QA Orchestrator', callId: 'call-3', status: 'started' } });
  assert.deepEqual(readSession(dir).map((event) => event.kind), ['tool', 'skill', 'step', 'agent']);
  assert.throws(() => appendSession(dir, { kind: 'skill', data: { name: 'missing status' } }), /Activity events/);
  assert.throws(() => appendSession(dir, { kind: 'conversation', role: 'user', content: 'token=not-for-storage' }), /credentials/);
  assert.equal(readSession(dir).length, 4);
  appendSession(dir, { kind: 'conversation', role: 'user', content: 'Contact example.person@example.com' });
  assert.equal(readSession(dir)[4].content, 'Contact [REDACTED_EMAIL]');
});

test('CLI records correlated activity outcomes and preserves output references', (t) => {
  const { dir } = workflow(t);
  const candidate = path.join(path.dirname(dir), 'activity.json');
  const script = path.join(__dirname, 'session-memory.js');
  const data = { name: 'jira-ticket-retrieval', actor: 'Story Analyst', callId: 'skill-1' };
  fs.writeFileSync(candidate, JSON.stringify({ kind: 'skill', data: { ...data, status: 'started' } }));
  execFileSync(process.execPath, [script, 'append', dir, candidate]);
  fs.writeFileSync(candidate, JSON.stringify({
    kind: 'skill', data: { ...data, status: 'failed', outcome: 'Unavailable', outputRefs: ['01-story-analysis/story-analysis.json'] },
  }));
  execFileSync(process.execPath, [script, 'append', dir, candidate]);
  const events = readSession(dir);
  assert.deepEqual(events.map((event) => event.data.status), ['started', 'failed']);
  assert.equal(events[0].data.callId, events[1].data.callId);
  assert.equal(events[1].data.outcome, 'Unavailable');
  assert.deepEqual(events[1].data.outputRefs, ['01-story-analysis/story-analysis.json']);
});

test('invalid conversation, timestamps, and cross-workflow journal are explicit errors', (t) => {
  const { dir } = workflow(t);
  assert.throws(() => appendSession(dir, { kind: 'conversation', role: 'tool', content: 'invalid' }), /Conversation/);
  assert.throws(() => appendSession(dir, {
    kind: 'tool', occurredAt: 'unknown',
    data: { name: 'read', actor: 'QA Orchestrator', callId: 'call-1', status: 'completed' },
  }), /timestamp/);
  assert.throws(() => recordArtifact(dir, '../outside.json'), /inside/);
  appendSession(dir, { kind: 'conversation', role: 'user', content: 'Resume this story' });
  const file = path.join(dir, 'memory', 'session.jsonl');
  const event = readSession(dir)[0];
  event.storyId = 'EMP-999';
  fs.writeFileSync(file, `${JSON.stringify(event)}\n`);
  assert.throws(() => readSession(dir), /another workflow/);
});

test('existing snapshot and tool records remain readable without modification', (t) => {
  const { dir } = workflow(t);
  const file = path.join(dir, 'memory', 'session.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const legacy = [
    { id: 'legacy-1', workflowId: 'wf-handoff', storyId: 'EMP-4', kind: 'stage', sourceArtifact: '01-story-analysis/story-analysis.json', data: { summary: 'Earlier snapshot' } },
    { id: 'legacy-2', workflowId: 'wf-handoff', storyId: 'EMP-4', kind: 'tool', data: { command: 'old command' } },
  ].map((event) => JSON.stringify(event)).join('\n') + '\n';
  fs.writeFileSync(file, legacy);
  recordArtifact(dir, '01-story-analysis/story-analysis.json');
  const result = fs.readFileSync(file, 'utf8');
  assert.ok(result.startsWith(legacy));
  assert.equal(readSession(dir).length, 3);
});

test('gate capture refuses credentials before consuming an approval', (t) => {
  const { dir } = workflow(t);
  openGate(dir, { name: 'approval', stage: 1, question: 'Approve?' });
  assert.throws(() => answerGate(dir, 'approval', 'token=not-for-storage'), /credentials/);
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'workflow-state.json'), 'utf8'));
  assert.equal(state.gate.name, 'approval');
  assert.equal(readSession(dir).filter((event) => event.kind === 'gate-answered').length, 0);
  assert.equal(sessionContext(dir).eventCount, 1);
});

test('unnamed stage questions get distinct selectors and JSON answers preserve quotes and newlines', (t) => {
  const { dir } = workflow(t);
  fs.mkdirSync(path.join(dir, '02-test-design'));
  fs.writeFileSync(path.join(dir, '02-test-design', 'test-design.json'), JSON.stringify({
    Status: 'CURRENT',
    pendingDecision: [
      { gate: 'test-design-approval', question: 'Which cases?' },
      { gate: 'test-design-approval', question: 'Which title?' },
    ],
  }));
  const state = mirror(dir, '02-test-design/test-design.json');
  assert.deepEqual(state.pendingDecision.map((entry) => entry.name), ['test-design-approval-1', 'test-design-approval-2']);
  const answer = 'Rename to "Verify presence"\nKeep only TC-001.';
  const file = path.join(dir, 'answer.json');
  fs.writeFileSync(file, JSON.stringify({ answer }));
  execFileSync(process.execPath, [path.join(__dirname, 'workflow-state.js'), 'answer-gate-file', dir, 'test-design-approval-2', file]);
  const recorded = readSession(dir).find((event) => event.kind === 'gate-answered');
  assert.equal(recorded.data.gate.question, 'Which title?');
  assert.equal(recorded.data.answer, answer);
  assert.equal(recorded.data.stage, 'Test Designer');
});
