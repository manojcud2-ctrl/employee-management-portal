'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { summarize } = require('./eval-summary');
const { loadContract } = require('./eval-grade');

const spec = loadContract('story-analyst');

test('summarize grades saved artifacts and reports missing ones', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-summary-'));
  try {
    const fixtures = path.join(root, 'fixtures');
    const results = path.join(root, 'results');
    fs.mkdirSync(path.join(fixtures, 'sa-x'), { recursive: true });
    fs.writeFileSync(path.join(fixtures, 'sa-x', 'input.json'), JSON.stringify({
      workflowId: 'wf-1', storyId: 'EMP-1', expect: { status: 'CURRENT', gapKeywords: [] },
    }));
    const good = {
      storyId: 'EMP-1', workflowId: 'wf-1', Status: 'CURRENT', title: 't', businessObjective: 'b',
      requirements: ['r'], gaps: [], assumptions: [], summary: 's',
    };
    const caseDir = path.join(results, 'run1', 'model-a', 'sa-x');
    fs.mkdirSync(caseDir, { recursive: true });
    fs.writeFileSync(path.join(caseDir, 'story-analysis.json'), JSON.stringify(good));
    fs.writeFileSync(path.join(caseDir, 'rubric.json'), JSON.stringify({
      rubricVersion: 2, total: 8, criteria: { grounding: 0 },
    }));
    fs.mkdirSync(path.join(results, 'run1', 'model-b', 'sa-x'), { recursive: true });

    const rows = summarize(results, fixtures, 'story-analyst');
    const byModel = Object.fromEntries(rows.map((row) => [row.model, row]));
    assert.strictEqual(byModel['model-a'].grade, 'PASS');
    assert.strictEqual(byModel['model-a'].rubric, '8/10 FAIL');
    assert.strictEqual(byModel['model-b'].grade, 'MISSING');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('summarize selects each fixture stage and its contract artifact filename', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-summary-stage-'));
  try {
    const fixtures = path.join(root, 'fixtures');
    const results = path.join(root, 'results');
    const fixture = {
      stage: 'orchestrator',
      artifactFile: 'workflow-state.json',
      workflowId: 'wf-2',
      storyId: 'EMP-2',
      expect: { equals: { paused: true } },
    };
    const state = {
      ...loadContract('orchestrator').example,
      workflowId: fixture.workflowId,
      storyId: fixture.storyId,
      paused: true,
    };
    const fixtureDir = path.join(fixtures, 'qo-paused');
    const caseDir = path.join(results, 'run1', 'model-a', 'qo-paused');
    fs.mkdirSync(fixtureDir, { recursive: true });
    fs.mkdirSync(caseDir, { recursive: true });
    fs.writeFileSync(path.join(fixtureDir, 'input.json'), JSON.stringify(fixture));
    fs.writeFileSync(path.join(caseDir, fixture.artifactFile), JSON.stringify(state));
    fs.writeFileSync(path.join(caseDir, 'rubric.json'), JSON.stringify({
      rubricVersion: 1, total: 10, criteria: { stageOrder: 2 },
    }));

    const [row] = summarize(results, fixtures);
    assert.equal(row.stage, 'orchestrator');
    assert.equal(row.grade, 'PASS');
    assert.equal(row.rubric, '10/10 PASS');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('marks rubric scores stale when their recorded version differs from the current rubric', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-summary-stale-'));
  try {
    const fixtures = path.join(root, 'fixtures');
    const results = path.join(root, 'results');
    fs.mkdirSync(path.join(fixtures, 'sa-x'), { recursive: true });
    const fixture = { stage: 'story-analyst', artifactFile: 'story-analysis.json' };
    fs.writeFileSync(path.join(fixtures, 'sa-x', 'input.json'), JSON.stringify(fixture));
    const caseDir = path.join(results, 'run1', 'model-a', 'sa-x');
    fs.mkdirSync(caseDir, { recursive: true });
    fs.writeFileSync(path.join(caseDir, 'rubric.json'), JSON.stringify({ rubricVersion: 1, total: 10 }));

    const [row] = summarize(results, fixtures);
    assert.equal(row.rubric, '10/10 STALE');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
