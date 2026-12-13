'use strict';

// Derives workflow-state.json from the stage artifacts. currentStage, executionRound,
// reviewRound and history are computed from the files on disk, so they cannot drift.
// The gate and pause fields are changed only through the commands below, never by hand. sync keeps them as written.
// Orchestrator gate answers are appended to history with status GATE_ANSWERED.
//
// Usage:
//   node scripts/workflow-state.js sync <workflow-dir>                    write workflow-state.json
//   node scripts/workflow-state.js check <workflow-dir>                   exit 1 when the file has drifted
//   node scripts/workflow-state.js pause <workflow-dir> <reason>
//   node scripts/workflow-state.js resume <workflow-dir>
//   node scripts/workflow-state.js mirror <workflow-dir> <stage-artifact-relative-path>
//   node scripts/workflow-state.js open-gate <workflow-dir> <gate-json-file>
//   node scripts/workflow-state.js answer-gate <workflow-dir> <gate-name> <answer>

const fs = require('node:fs');
const path = require('node:path');
const { checkReviewLoop } = require('./guardrails');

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
      return Boolean(latest) && statusOf(latest.file) === 'COMPLETED';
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
  return findings;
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
  return updateState(dir, (state) => ({ ...state, paused: true, pausedAt: now, pauseReason: reason }), now);
}

function resume(dir, now = new Date().toISOString()) {
  return updateState(dir, (state) => ({ ...state, paused: false, pausedAt: null, pauseReason: null }), now);
}

// Copies the stage artifact's pendingDecision into the state when the artifact is CURRENT.
function mirror(dir, artifactRelative, now = new Date().toISOString()) {
  const doc = readJson(path.join(dir, artifactRelative));
  const open = doc.Status === 'CURRENT' && Array.isArray(doc.pendingDecision) ? doc.pendingDecision : [];
  return updateState(dir, (state) => ({ ...state, pendingDecision: open, gate: open[0] ?? null }), now);
}

function openGate(dir, gate, now = new Date().toISOString()) {
  return updateState(dir, (state) => {
    const pending = [...state.pendingDecision.filter((entry) => entry.name !== gate.name), gate];
    return { ...state, pendingDecision: pending, gate: pending[0] };
  }, now);
}

function answerGate(dir, name, answer, now = new Date().toISOString()) {
  return updateState(dir, (state) => {
    const answered = state.pendingDecision.find((entry) => entry.name === name);
    if (!answered) throw new Error(`no open gate named ${name}`);
    const pending = state.pendingDecision.filter((entry) => entry.name !== name);
    const entry = { stage: answered.stage, status: GATE_ANSWERED, name, answer, timestamp: now };
    return { ...state, pendingDecision: pending, gate: pending[0] ?? null, history: [...state.history, entry] };
  }, now);
}

function main(argv) {
  const [command, dir, ...rest] = argv;
  const usage = [
    'sync <workflow-dir>',
    'check <workflow-dir>',
    'pause <workflow-dir> <reason>',
    'resume <workflow-dir>',
    'mirror <workflow-dir> <stage-artifact-relative-path>',
    'open-gate <workflow-dir> <gate-json-file>',
    'answer-gate <workflow-dir> <gate-name> <answer>',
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
  const commands = {
    sync: () => sync(dir),
    pause: () => pause(dir, rest[0] ?? 'unspecified'),
    resume: () => resume(dir),
    mirror: () => mirror(dir, rest[0]),
    'open-gate': () => openGate(dir, readJson(rest[0])),
    'answer-gate': () => answerGate(dir, rest[0], rest[1]),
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

module.exports = { deriveState, sync, check, currentStageFor, pause, resume, mirror, openGate, answerGate };

