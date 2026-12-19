'use strict';

// Derives workflow-state.json from the stage artifacts. currentStage, executionRound,
// reviewRound and history are computed from the files on disk, so they cannot drift.
// The gate and pause fields are changed only through the commands below, never by hand. sync keeps them as written.
// Orchestrator gate answers are appended to history with status GATE_ANSWERED.
//
// Usage:
//   node scripts/workflow-state.js sync <workflow-dir>                    write workflow-state.json
//   node scripts/workflow-state.js check <workflow-dir>                   exit 1 on state drift or execution/review guardrail failures
//   node scripts/workflow-state.js next <workflow-dir>                    print the next stage, its agent, and memoryContext (read-only)
//   node scripts/workflow-state.js pause <workflow-dir> <reason>
//   node scripts/workflow-state.js resume <workflow-dir>
//   node scripts/workflow-state.js mirror <workflow-dir> <stage-artifact-relative-path>
//   node scripts/workflow-state.js open-gate <workflow-dir> <gate-json-file>
//   node scripts/workflow-state.js answer-gate <workflow-dir> <gate-name> <answer>
//   node scripts/workflow-state.js answer-gate-file <workflow-dir> <gate-name> <answer-json-file>

const fs = require('node:fs');
const path = require('node:path');
const { checkReviewLoop, checkPostRevisionExecution, executionPassed, revisionExecutions } = require('./guardrails');
const { searchMemory } = require('./memory');
const { appendSession, recordArtifact, sessionContext, safeData } = require('./session-memory');

const STATE_FILE = 'workflow-state.json';
const REQUIRED_KEYS = ['workflowId', 'storyId', 'createdAt', 'updatedAt', 'paused', 'pausedAt', 'pauseReason',
  'currentStage', 'executionRound', 'reviewRound', 'gate', 'pendingDecision', 'history'];
const STAGE_COUNT = 6;
const GATE_ANSWERED = 'GATE_ANSWERED';

const ARTIFACTS = {
  story: '01-story-analysis/story-analysis.json',
  design: '02-test-design/test-design.json',
  automation: '03-automation/automation.json',
  execution: '04-test-execution',
  review: '05-code-review',
  codeReview: '05-code-review/code-review.json',
  revision: '06-revision',
  signoff: '07-signoff/signoff.json',
};

const EXECUTION_ROUND = /^execution-round-(\d+)\.json$/;
const REVIEW_ROUND = /^review-round-(\d+)\.json$/;
const REVISION_ROUND = /^revision-review-(\d+)\.json$/;

// Agent names match the orchestrator's stage table. keywords feed the memory search.
const STAGE_PLAN = [
  { stage: 1, agent: 'Story Analyst', keywords: ['story', 'acceptance', 'criteria', 'jira'], inputArtifact: null },
  { stage: 2, agent: 'Test Designer', keywords: ['test', 'design', 'scenario', 'cases'], inputArtifact: ARTIFACTS.story },
  { stage: 3, agent: 'Test Automator', keywords: ['playwright', 'automation', 'page', 'fixture'], inputArtifact: ARTIFACTS.design },
  { stage: 4, agent: 'Test Execution Agent', keywords: ['execution', 'playwright', 'run', 'failure'], inputArtifact: ARTIFACTS.automation },
  { stage: 5, agent: 'Code Reviewer', keywords: ['review', 'pull', 'request', 'finding'], inputArtifact: ARTIFACTS.execution },
  { stage: 6, agent: 'QA Signoff', keywords: ['signoff', 'approval', 'review'], inputArtifact: ARTIFACTS.codeReview },
];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function listRounds(dir, folder, pattern) {
  const full = path.join(dir, folder);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full)
    .map((name) => ({ name, match: pattern.exec(name) }))
    .filter((entry) => entry.match)
    .map((entry) => ({ round: Number(entry.match[1]), file: path.join(full, entry.name) }))
    .sort((a, b) => a.round - b.round);
}

function statusOf(file) {
  return fs.existsSync(file) ? readJson(file).Status ?? null : null;
}

function isStageComplete(dir, stage) {
  const executionRounds = listRounds(dir, ARTIFACTS.execution, EXECUTION_ROUND);
  switch (stage) {
    case 1: return statusOf(path.join(dir, ARTIFACTS.story)) === 'COMPLETED';
    case 2: return statusOf(path.join(dir, ARTIFACTS.design)) === 'COMPLETED';
    case 3: return statusOf(path.join(dir, ARTIFACTS.automation)) === 'COMPLETED';
    case 4: {
      const latest = executionRounds[executionRounds.length - 1];
      const automationFile = path.join(dir, ARTIFACTS.automation);
      return Boolean(latest) && executionPassed(readJson(latest.file),
        fs.existsSync(automationFile) ? readJson(automationFile) : undefined)
        && checkPostRevisionExecution(dir).length === 0;
    }
    case 5: return statusOf(path.join(dir, ARTIFACTS.codeReview)) === 'COMPLETED'
      && checkReviewLoop(dir).length === 0;
    case 6: return statusOf(path.join(dir, ARTIFACTS.signoff)) === 'COMPLETED';
    default: return false;
  }
}

function currentStageFor(dir) {
  for (let stage = 1; stage <= STAGE_COUNT; stage += 1) {
    if (!isStageComplete(dir, stage)) return stage;
  }
  return STAGE_COUNT;
}

function fileTimestamp(file) {
  return fs.statSync(file).mtime.toISOString();
}

function historyEntries(dir) {
  const entries = [];
  const add = (stage, file, note) => {
    if (!fs.existsSync(file)) return;
    const doc = readJson(file);
    const entry = {
      stage,
      status: doc.Status ?? doc.verdict ?? 'MISSING_STATUS',
      timestamp: fileTimestamp(file),
    };
    if (note) entry.note = note;
    entries.push(entry);
  };
  const addRounds = (stage, folder, pattern) => {
    for (const { round, file } of listRounds(dir, folder, pattern)) add(stage, file, `round ${round}`);
  };

  add('Story Analyst', path.join(dir, ARTIFACTS.story));
  add('Test Designer', path.join(dir, ARTIFACTS.design));
  add('Test Automator', path.join(dir, ARTIFACTS.automation));
  addRounds('Test Execution', ARTIFACTS.execution, EXECUTION_ROUND);
  addRounds('Code Review', ARTIFACTS.review, REVIEW_ROUND);
  add('Code Review', path.join(dir, ARTIFACTS.codeReview), 'final');
  addRounds('Revision', ARTIFACTS.revision, REVISION_ROUND);
  add('QA Signoff', path.join(dir, ARTIFACTS.signoff));
  return entries;
}

// Keeps the timestamp and any hand-written note of the matching earlier entry (same stage and status, in order).
function mergeHistory(derived, existingHistory) {
  const pool = [...existingHistory];
  return derived.map((entry) => {
    const index = pool.findIndex((old) => old.stage === entry.stage && old.status === entry.status);
    if (index === -1) return entry;
    const [old] = pool.splice(index, 1);
    return {
      stage: entry.stage,
      status: entry.status,
      timestamp: old.timestamp ?? entry.timestamp,
      ...(entry.note ?? old.note ? { note: entry.note ?? old.note } : {}),
    };
  });
}

function deriveState(dir, existing) {
  const storyFile = path.join(dir, ARTIFACTS.story);
  const storyId = existing?.storyId ?? (fs.existsSync(storyFile) ? readJson(storyFile).storyId : undefined);
  if (!storyId) throw new Error('storyId is unknown: no workflow-state.json and no story-analysis.json storyId');

  const executionRounds = listRounds(dir, ARTIFACTS.execution, EXECUTION_ROUND);
  const reviewRounds = listRounds(dir, ARTIFACTS.review, REVIEW_ROUND);
  return {
    workflowId: path.basename(path.resolve(dir)),
    storyId,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: existing?.updatedAt ?? new Date().toISOString(),
    paused: existing?.paused ?? false,
    pausedAt: existing?.pausedAt ?? null,
    pauseReason: existing?.pauseReason ?? null,
    currentStage: currentStageFor(dir),
    executionRound: executionRounds.length ? executionRounds[executionRounds.length - 1].round : 0,
    reviewRound: reviewRounds.length ? reviewRounds[reviewRounds.length - 1].round : 0,
    gate: existing?.gate ?? null,
    pendingDecision: existing?.pendingDecision ?? [],
    history: deriveHistory(dir, existing?.history ?? []),
  };
}

function deriveHistory(dir, existingHistory) {
  const gateAnswers = existingHistory.filter((entry) => entry.status === GATE_ANSWERED);
  const artifactHistory = existingHistory.filter((entry) => entry.status !== GATE_ANSWERED);
  return [...mergeHistory(historyEntries(dir), artifactHistory), ...gateAnswers];
}

function sync(dir, now = new Date().toISOString()) {
  const file = path.join(dir, STATE_FILE);
  const existing = fs.existsSync(file) ? readJson(file) : null;
  const derived = deriveState(dir, existing);
  const changed = !existing || JSON.stringify(withoutTimes(existing)) !== JSON.stringify(withoutTimes(derived));
  const next = { ...derived, updatedAt: changed ? now : existing.updatedAt };
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

function withoutTimes(state) {
  const { updatedAt, history, ...rest } = state;
  return { ...rest, history: history.map(({ stage, status, note }) => ({ stage, status, note: note ?? null })) };
}

function check(dir) {
  const file = path.join(dir, STATE_FILE);
  if (!fs.existsSync(file)) return [{ type: 'state-drift', match: `${STATE_FILE} is missing; run sync` }];
  const existing = readJson(file);
  const findings = REQUIRED_KEYS.filter((key) => !(key in existing))
    .map((key) => ({ type: 'state-drift', match: `missing key ${key}` }));
  const derived = deriveState(dir, existing);
  for (const key of ['currentStage', 'executionRound', 'reviewRound']) {
    if (existing[key] !== derived[key]) {
      findings.push({ type: 'state-drift', match: `${key} is ${existing[key]} but the artifacts give ${derived[key]}` });
    }
  }
  const historyOf = (history) => JSON.stringify((history ?? []).map(({ stage, status }) => [stage, status]));
  if (historyOf(existing.history) !== historyOf(derived.history)) {
    findings.push({ type: 'state-drift', match: 'history does not match the stage artifacts; run sync' });
  }
  findings.push(...checkReviewLoop(dir));
  const executionRounds = listRounds(dir, ARTIFACTS.execution, EXECUTION_ROUND);
  if (executionRounds.length) {
    const execution = readJson(executionRounds[executionRounds.length - 1].file);
    const automationFile = path.join(dir, ARTIFACTS.automation);
    if (execution.Status === 'COMPLETED' && !executionPassed(execution,
      fs.existsSync(automationFile) ? readJson(automationFile) : undefined)) {
      findings.push({ type: 'execution-results', match: 'COMPLETED execution does not contain passing results for every automated case' });
    }
  }
  return findings;
}

// Read-only: derives the next stage from the artifacts and attaches the memory search for that stage.
function next(dir) {
  const file = path.join(dir, STATE_FILE);
  const existing = fs.existsSync(file) ? readJson(file) : null;
  const state = deriveState(dir, existing);
  const context = sessionContext(dir);
  if (Array.from({ length: STAGE_COUNT }, (_, index) => index + 1).every((stage) => isStageComplete(dir, stage))) {
    return { done: true, workflowId: state.workflowId, ...(context ? { sessionContext: context } : {}) };
  }
  const plan = STAGE_PLAN[state.currentStage - 1];
  const revisions = revisionExecutions(dir);
  const revision = revisions[revisions.length - 1];
  const executionRounds = listRounds(dir, ARTIFACTS.execution, EXECUTION_ROUND);
  const latest = executionRounds.length ? readJson(executionRounds[executionRounds.length - 1].file) : null;
  const blockers = [];
  if (plan.stage === 4 && state.executionRound >= 3) {
    blockers.push({ type: 'limit-reached', match: 'Three execution rounds reached; user decision required before another run' });
  }
  if (plan.stage === 4 && latest && latest.Status !== 'COMPLETED') {
    blockers.push({ type: 'execution-feedback', match: `Latest execution is ${latest.Status}; resolve its failure, faulty tests, or blockers before rerunning` });
  }
  if (plan.stage >= 5) blockers.push(...checkReviewLoop(dir));
  return {
    done: false,
    workflowId: state.workflowId,
    stage: plan.stage,
    agent: plan.agent,
    inputArtifact: plan.inputArtifact,
    paused: state.paused,
    pendingDecision: state.pendingDecision,
    ...(context ? { sessionContext: context } : {}),
    ...(revision && plan.stage === 4 ? { revisionArtifact: `${ARTIFACTS.revision}/${revision.file}` } : {}),
    ...(blockers.length ? { blocked: true, blockers } : {}),
    memoryContext: searchMemory({
      keywords: plan.keywords.join(','),
      stage: plan.agent,
      limit: 10,
    }),
  };
}

function writeState(dir, state) {
  fs.writeFileSync(path.join(dir, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
  return state;
}

// Every command below syncs first so the derived fields are current, then changes only its own fields.
function updateState(dir, change, now = new Date().toISOString()) {
  const state = sync(dir, now);
  return writeState(dir, { ...change(state), updatedAt: now });
}

function pause(dir, reason, now = new Date().toISOString()) {
  safeData(reason);
  return updateState(dir, (state) => {
    appendSession(dir, { kind: 'pause', data: { stage: state.currentStage, reason } }, now);
    return { ...state, paused: true, pausedAt: now, pauseReason: reason };
  }, now);
}

function resume(dir, now = new Date().toISOString()) {
  return updateState(dir, (state) => {
    appendSession(dir, { kind: 'resume', data: { stage: state.currentStage } }, now);
    return { ...state, paused: false, pausedAt: null, pauseReason: null };
  }, now);
}

// Copies the stage artifact's pendingDecision into the state when the artifact is CURRENT.
function mirror(dir, artifactRelative, now = new Date().toISOString()) {
  const doc = readJson(path.join(dir, artifactRelative));
  const open = doc.Status === 'CURRENT' && Array.isArray(doc.pendingDecision) ? doc.pendingDecision : [];
  safeData(open);
  if (open.some((entry) => !entry
    || !(typeof entry.name === 'string' && entry.name.trim())
      && !(typeof entry.gate === 'string' && entry.gate.trim()))) {
    throw new Error('Each stage decision requires a name or gate');
  }
  return updateState(dir, (state) => {
    const pending = open.map((entry, index) => ({
      ...entry,
      name: entry.name ?? `${entry.gate}-${index + 1}`,
      stage: entry.stage ?? state.currentStage,
    }));
    if (new Set(pending.map((entry) => entry.name)).size !== pending.length) {
      throw new Error('Each stage decision requires a unique name');
    }
    recordArtifact(dir, artifactRelative, now);
    if (JSON.stringify(state.pendingDecision) !== JSON.stringify(pending) && pending.length) {
      appendSession(dir, { kind: 'gate-opened', sourceArtifact: artifactRelative, data: { questions: pending } }, now);
    }
    return { ...state, pendingDecision: pending, gate: pending[0] ?? null };
  }, now);
}

function openGate(dir, gate, now = new Date().toISOString()) {
  safeData(gate);
  return updateState(dir, (state) => {
    const pending = [...state.pendingDecision.filter((entry) => entry.name !== gate.name), gate];
    appendSession(dir, { kind: 'gate-opened', data: { questions: [gate] } }, now);
    return { ...state, pendingDecision: pending, gate: pending[0] };
  }, now);
}

const GATE_HISTORY_STAGE = { 1: 'Story Analyst', 2: 'Test Designer', 3: 'Test Automator', 4: 'Test Execution', 5: 'Code Review', 6: 'QA Signoff' };

function answerGate(dir, name, answer, now = new Date().toISOString()) {
  safeData(answer);
  return updateState(dir, (state) => {
    const answered = state.pendingDecision.find((entry) => entry.name === name);
    if (!answered) throw new Error(`no open gate named ${name}`);
    const pending = state.pendingDecision.filter((entry) => entry.name !== name);
    const stage = GATE_HISTORY_STAGE[answered.stage] ?? answered.stage;
    appendSession(dir, {
      kind: 'gate-answered', occurredAt: now,
      data: { gate: answered, answer, stage },
    }, now);
    const entry = { stage, status: GATE_ANSWERED, name, answer, timestamp: now };
    return { ...state, pendingDecision: pending, gate: pending[0] ?? null, history: [...state.history, entry] };
  }, now);
}

function main(argv) {
  const [command, dir, ...rest] = argv;
  const usage = [
    'sync <workflow-dir>',
    'check <workflow-dir>',
    'next <workflow-dir>',
    'pause <workflow-dir> <reason>',
    'resume <workflow-dir>',
    'mirror <workflow-dir> <stage-artifact-relative-path>',
    'open-gate <workflow-dir> <gate-json-file>',
    'answer-gate <workflow-dir> <gate-name> <answer>',
    'answer-gate-file <workflow-dir> <gate-name> <answer-json-file>',
  ];
  if (!dir || !usage.some((line) => line.split(' ')[0] === command)) {
    usage.forEach((line) => console.error(`Usage: node scripts/workflow-state.js ${line}`));
    return 2;
  }
  if (command === 'check') {
    const findings = check(dir);
    console.log(JSON.stringify({ ok: findings.length === 0, findings }, null, 2));
    return findings.length === 0 ? 0 : 1;
  }
  if (command === 'next') {
    console.log(JSON.stringify(next(dir), null, 2));
    return 0;
  }
  const commands = {
    sync: () => sync(dir),
    pause: () => pause(dir, rest[0] ?? 'unspecified'),
    resume: () => resume(dir),
    mirror: () => mirror(dir, rest[0]),
    'open-gate': () => openGate(dir, readJson(rest[0])),
    'answer-gate': () => answerGate(dir, rest[0], rest[1]),
    'answer-gate-file': () => {
      const response = readJson(rest[1]);
      if (typeof response.answer !== 'string') throw new Error('Gate answer file requires an answer string');
      return answerGate(dir, rest[0], response.answer);
    },
  };
  const state = commands[command]();
  console.log(JSON.stringify({
    ok: true,
    paused: state.paused,
    currentStage: state.currentStage,
    executionRound: state.executionRound,
    reviewRound: state.reviewRound,
    gate: state.gate,
  }));
  return 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { deriveState, sync, check, next, currentStageFor, pause, resume, mirror, openGate, answerGate };

