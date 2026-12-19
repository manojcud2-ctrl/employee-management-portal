'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scoreEntry, searchMemory, SECRET_PATTERNS } = require('./memory');

test('searchMemory matches episodes across stage name styles and returns only the workflow episodes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memsearch-'));
  fs.mkdirSync(path.join(dir, 'memory'));
  fs.writeFileSync(path.join(dir, 'memory', 'events.jsonl'),
    `${JSON.stringify({ stage: 'Story Analyst', type: 'decision', summary: 'Acceptance criteria were clear', keywords: [] })}\n`);
  const episodes = searchMemory({ keywords: 'acceptance', stage: 'story-analyst', workflowDir: dir })
    .filter((entry) => entry.type === 'episode');
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].summary, 'Acceptance criteria were clear');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('secret patterns flag credentials and allow normal text', () => {
  const isSecret = (text) => SECRET_PATTERNS.some((pattern) => pattern.test(text));
  assert.equal(isSecret('Use token ghp_abcdefghijklmnopqrstuvwxyz123456 for GitHub'), true);
  assert.equal(isSecret('api_key = abc123'), true);
  assert.equal(isSecret('GitHub Enterprise posting was unauthorized for managed users'), false);
});

test('scoreEntry counts matching terms from fact text and keywords', () => {
  const entry = { fact: 'Playwright uses stable test IDs', keywords: ['Playwright', 'test'] };
  assert.equal(scoreEntry(entry, ['playwright', 'test']), 2);
  assert.equal(scoreEntry(entry, ['suite']), 0);
});
