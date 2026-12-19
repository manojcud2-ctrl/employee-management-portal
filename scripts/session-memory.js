'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { SECRET_PATTERNS } = require('./memory');

const JOURNAL = path.join('memory', 'session.jsonl');
const ACTIVITY_KINDS = ['tool', 'skill', 'step', 'agent'];
const KINDS = ['conversation', 'gate-opened', 'gate-answered', 'stage', ...ACTIVITY_KINDS, 'handoff', 'pause', 'resume'];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function identity(dir) {
  const state = readJson(path.join(dir, 'workflow-state.json'));
  if (state.workflowId !== path.basename(path.resolve(dir)) || !/^wf-[A-Za-z0-9-]+$/.test(state.workflowId)
    || !/^EMP-\d+$/.test(state.storyId)) {
    throw new Error('Session memory requires a matching workflow ID and EMP story ID');
  }
  return { workflowId: state.workflowId, storyId: state.storyId };
}

function safeData(value) {
  if (typeof value === 'string') {
    if (SECRET_PATTERNS.some((pattern) => pattern.test(value))) {
      throw new Error('Session memory refuses content containing credentials; remove them before recording');
    }
    return value.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
  }
  if (Array.isArray(value)) return value.map(safeData);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [safeData(key), safeData(entry)]));
  }
  return value;
}

function readSession(dir) {
  const ids = identity(dir);
  const file = path.join(dir, JOURNAL);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter((line) => line.trim()).map((line) => {
    const event = JSON.parse(line);
    if (event.workflowId !== ids.workflowId || event.storyId !== ids.storyId) {
      throw new Error('Session journal contains an event from another workflow or story');
    }
    return event;
  });
}

function appendSession(dir, candidate, now = new Date().toISOString()) {
  const ids = identity(dir);
  if (!candidate || !KINDS.includes(candidate.kind)) throw new Error('Invalid session event kind');
  if (candidate.role !== undefined && !['user', 'assistant', 'tool'].includes(candidate.role)) {
    throw new Error('Session role must be user, assistant, or tool');
  }
  if (candidate.kind === 'conversation'
    && (!['user', 'assistant'].includes(candidate.role) || typeof candidate.content !== 'string' || !candidate.content.trim())) {
    throw new Error('Conversation events require a user/assistant role and non-empty content');
  }
  if (ACTIVITY_KINDS.includes(candidate.kind)) {
    const data = candidate.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || !['name', 'actor', 'callId'].every((key) => typeof data[key] === 'string' && data[key].trim())
      || !['started', 'completed', 'failed'].includes(data.status)) {
      throw new Error('Activity events require name, actor, callId, and a valid status in data');
    }
  }
  if (candidate.content !== undefined && typeof candidate.content !== 'string') throw new Error('Session content must be text');
  if (candidate.occurredAt !== undefined && !Number.isFinite(Date.parse(candidate.occurredAt))) {
    throw new Error('Session occurredAt must be a valid timestamp; omit it if the original time is unknown');
  }
  const allowed = ['kind', 'role', 'stage', 'content', 'data', 'sourceArtifact', 'occurredAt'];
  if (Object.keys(candidate).some((key) => !allowed.includes(key))) throw new Error('Unknown session event field');
  const sanitized = safeData(candidate);
  const events = readSession(dir);
  const digest = crypto.createHash('sha256').update(JSON.stringify(sanitized)).digest('hex');
  if (candidate.kind === 'stage') {
    const previous = [...events].reverse().find((event) => event.kind === 'stage' && event.sourceArtifact === sanitized.sourceArtifact);
    if (previous && previous.digest === digest) return previous;
  }
  const event = { id: `session-${crypto.randomUUID()}`, ...ids, recordedAt: now, ...sanitized, digest };
  const file = path.join(dir, JOURNAL);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(event)}\n`, 'utf8');
  return event;
}

function recordArtifact(dir, relative, now = new Date().toISOString()) {
  if (typeof relative !== 'string' || path.isAbsolute(relative)) throw new Error('Artifact path must be relative to the workflow');
  const file = path.resolve(dir, relative);
  const prefix = `${path.resolve(dir)}${path.sep}`;
  if (!file.startsWith(prefix) || !/^(01-story-analysis|02-test-design|03-automation|04-test-execution|05-code-review|06-revision|07-signoff)[\\/]/.test(relative)) {
    throw new Error('Artifact must be inside a workflow stage folder');
  }
  const contents = fs.readFileSync(file);
  JSON.parse(contents.toString('utf8').replace(/^\uFEFF/, ''));
  const artifactDigest = crypto.createHash('sha256').update(contents).digest('hex');
  return appendSession(dir, { kind: 'stage', sourceArtifact: relative, data: { artifactDigest } }, now);
}

function sessionContext(dir) {
  if (!fs.existsSync(path.join(dir, JOURNAL))) return null;
  const events = readSession(dir);
  if (!events.length) return null;
  return {
    journalPath: JOURNAL,
    eventCount: events.length,
    conversationCount: events.filter((event) => event.kind === 'conversation').length,
    lastEventId: events[events.length - 1].id,
    handoff: [...events].reverse().find((event) => event.kind === 'handoff') ?? null,
  };
}

function handoff(dir, candidate, now = new Date().toISOString()) {
  if (typeof candidate.content !== 'string' || !candidate.content.trim()) {
    throw new Error('Handoff requires a description of completed work, unresolved issues, and next action');
  }
  const state = readJson(path.join(dir, 'workflow-state.json'));
  return appendSession(dir, {
    kind: 'handoff', content: candidate.content,
    data: {
      currentStage: state.currentStage, executionRound: state.executionRound, reviewRound: state.reviewRound,
      paused: state.paused, pauseReason: state.pauseReason, gate: state.gate,
      pendingDecision: state.pendingDecision, history: state.history,
      ...(candidate.data === undefined ? {} : { notes: candidate.data }),
    },
  }, now);
}

function main(argv) {
  const [command, dir, file] = argv;
  if (!dir || !['append', 'artifact', 'handoff', 'read'].includes(command)) {
    throw new Error('Usage: session-memory.js <append|artifact|handoff|read> <workflow-dir> [candidate.json|relative-artifact]');
  }
  if (command !== 'read' && !file) throw new Error(`${command} requires a candidate file or artifact path`);
  const result = command === 'read' ? { ...identity(dir), state: readJson(path.join(dir, 'workflow-state.json')), events: readSession(dir) }
    : command === 'artifact' ? recordArtifact(dir, file)
      : command === 'handoff' ? handoff(dir, readJson(file)) : appendSession(dir, readJson(file));
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`session-memory: ${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { appendSession, readSession, recordArtifact, sessionContext, handoff, safeData };
