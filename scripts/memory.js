#!/usr/bin/env node
// Memory store for the QA agent workflow (no external dependencies).
//
// Procedural memory:  artifacts/memory/procedural-memory.json
// Per-workflow log:   artifacts/{workflowId}/memory/events.jsonl
//
// Commands:
//   search       --keywords a,b [--stage NAME] [--workflow ID] [--limit N]
//   add-fact     --file candidate.json          (orchestrator only, after user approval)
//   add-episode  --workflow ID --file candidate.json

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ARTIFACTS_DIR = path.resolve(__dirname, '..', 'artifacts');
const FACTS_PATH = path.join(ARTIFACTS_DIR, 'memory', 'procedural-memory.json');
const SCOPES = ['repo', 'env', 'qase', 'jira', 'github', 'playwright', 'workflow'];
const EPISODE_TYPES = ['decision', 'finding', 'failure', 'assumption'];
const MAX_TEXT_LENGTH = 300;
const DEFAULT_LIMIT = 5;
// Text matching these patterns must never be stored in memory.
const SECRET_PATTERNS = [
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /bearer\s+[A-Za-z0-9._-]{16,}/i,
  /(password|passwd|api[_-]?key|token|secret)\s*[=:]\s*\S+/i,
];

function fail(message) {
  process.stderr.write(`memory: ${message}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {};
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i];
    if (!key || !key.startsWith('--') || rest[i + 1] === undefined) {
      fail(`invalid arguments near "${key}"`);
    }
    options[key.slice(2)] = rest[i + 1];
  }
  return { command, options };
}

// Windows tools often write a UTF-8 byte order mark, which JSON.parse rejects.
function parseJson(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function readJsonFile(filePath) {
  if (!filePath) fail('--file is required');
  try {
    return parseJson(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    return fail(`cannot read ${filePath}: ${error.message}`);
  }
}

function writeFileAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, content, 'utf8');
  fs.renameSync(tempPath, filePath);
}

function loadFacts() {
  if (!fs.existsSync(FACTS_PATH)) return { version: 1, facts: [] };
  return parseJson(fs.readFileSync(FACTS_PATH, 'utf8'));
}

function validateText(text, label) {
  if (typeof text !== 'string' || text.trim() === '') fail(`${label} must be a non-empty string`);
  if (text.length > MAX_TEXT_LENGTH) fail(`${label} exceeds ${MAX_TEXT_LENGTH} characters`);
  if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) {
    fail(`${label} looks like it contains a secret; rewrite it without credentials`);
  }
}

function tokenize(text) {
  return String(text).toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean);
}

function scoreEntry(entry, terms) {
  const words = new Set([
    ...tokenize(entry.fact || entry.summary || ''),
    ...(entry.keywords || []).flatMap(tokenize),
  ]);
  return terms.reduce((score, term) => (words.has(term) ? score + 1 : score), 0);
}

// Facts use agent-style names ("story-analyst") and episodes use display names ("Story Analyst").
function normalizeStage(name) {
  return String(name).toLowerCase().replace(/[-_\s]+/g, ' ').trim();
}

function stageMatches(stages, stage) {
  if (!stage) return true;
  const wanted = normalizeStage(stage);
  return stages.some((entry) => entry === 'all' || normalizeStage(entry) === wanted);
}

function episodesPath(workflowDir) {
  return path.join(workflowDir, 'memory', 'events.jsonl');
}

function readEpisodes(workflowDir) {
  const logPath = episodesPath(workflowDir);
  if (!fs.existsSync(logPath)) return [];
  return fs
    .readFileSync(logPath, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => parseJson(line));
}

function searchMemory({ keywords = '', stage, workflowDir, limit }) {
  const max = Number.parseInt(limit || DEFAULT_LIMIT, 10);
  const terms = keywords.split(',').flatMap(tokenize);
  const facts = loadFacts()
    .facts.filter((fact) => fact.status === 'active' && stageMatches(fact.stages, stage))
    .map((fact) => ({ type: 'fact', ...fact, score: scoreEntry(fact, terms) }));
  const episodes = workflowDir
    ? readEpisodes(workflowDir)
        .filter((event) => stageMatches([event.stage], stage))
        .map((event) => ({ ...event, type: 'episode', kind: event.type, score: scoreEntry(event, terms) }))
    : [];
  return [...facts, ...episodes]
    .filter((entry) => terms.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}

function search({ workflow, ...options }) {
  const workflowDir = workflow ? path.join(ARTIFACTS_DIR, workflow) : undefined;
  process.stdout.write(`${JSON.stringify(searchMemory({ ...options, workflowDir }))}\n`);
}

function addFact({ file }) {
  const candidate = readJsonFile(file);
  validateText(candidate.fact, 'fact');
  if (!SCOPES.includes(candidate.scope)) fail(`scope must be one of: ${SCOPES.join(', ')}`);
  if (!Array.isArray(candidate.stages) || candidate.stages.length === 0) fail('stages must be a non-empty array');
  if (!candidate.source || !candidate.source.workflowId) fail('source.workflowId is required');
  if (candidate.source.storyId !== undefined) {
    fail('source.storyId is not allowed: semantic facts must be procedural; story data belongs in episodes');
  }
  if (candidate.approvedBy !== 'user') fail('approvedBy must be "user"; facts need user approval');

  const store = loadFacts();
  const now = new Date().toISOString();
  if (candidate.supersedes) {
    const target = store.facts.find((fact) => fact.id === candidate.supersedes);
    if (!target) fail(`supersedes ${candidate.supersedes} not found`);
    target.status = 'superseded';
    target.supersededAt = now;
  }
  const id = `fact-${crypto.randomUUID().slice(0, 8)}`;
  store.facts.push({
    id,
    fact: candidate.fact,
    scope: candidate.scope,
    stages: candidate.stages,
    keywords: candidate.keywords || [],
    source: candidate.source,
    status: 'active',
    supersedes: candidate.supersedes || null,
    approvedBy: 'user',
    createdAt: now,
  });
  writeFileAtomic(FACTS_PATH, `${JSON.stringify(store, null, 2)}\n`);
  process.stdout.write(`${id}\n`);
}

function addEpisode({ workflow, file }) {
  if (!workflow || !/^wf-[A-Za-z0-9-]+$/.test(workflow)) fail('--workflow must look like wf-<id>');
  const candidate = readJsonFile(file);
  validateText(candidate.summary, 'summary');
  if (!EPISODE_TYPES.includes(candidate.type)) fail(`type must be one of: ${EPISODE_TYPES.join(', ')}`);
  if (!candidate.stage) fail('stage is required');
  const event = {
    id: `evt-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    workflowId: workflow,
    stage: candidate.stage,
    agent: candidate.agent || null,
    type: candidate.type,
    summary: candidate.summary,
    sourceArtifact: candidate.sourceArtifact || null,
    keywords: candidate.keywords || [],
  };
  const logPath = episodesPath(path.join(ARTIFACTS_DIR, workflow));
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  fs.appendFileSync(logPath, `${JSON.stringify(event)}\n`, 'utf8');
  process.stdout.write(`${event.id}\n`);
}

function main() {
  const { command, options } = parseArgs(process.argv.slice(2));
  switch (command) {
    case 'search':
      return search(options);
    case 'add-fact':
      return addFact(options);
    case 'add-episode':
      return addEpisode(options);
    default:
      return fail('usage: memory.js <search|add-fact|add-episode> [options]');
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  scoreEntry,
  tokenize,
  normalizeStage,
  searchMemory,
  readEpisodes,
  episodesPath,
  SECRET_PATTERNS,
};
