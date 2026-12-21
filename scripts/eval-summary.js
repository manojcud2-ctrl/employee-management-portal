'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { gradeArtifact, loadContract, parseJson } = require('./eval-grade');

const ROOT = path.resolve(__dirname, '..');
const RESULTS_DIR = path.join(ROOT, 'evals', 'results');
const FIXTURES_DIR = path.join(ROOT, 'evals', 'fixtures');
const RUBRICS_DIR = path.join(ROOT, 'evals', 'rubrics');
const RUBRIC_NAME = 'rubric.json';

function listDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function readRubricTotal(caseDir, stage) {
  const rubricPath = path.join(caseDir, RUBRIC_NAME);
  if (!fs.existsSync(rubricPath)) return '-';
  const rubric = parseJson(fs.readFileSync(rubricPath, 'utf8'));
  const criteria = Object.values(rubric.criteria || {});
  if (!Number.isInteger(rubric.total) || rubric.total < 0 || rubric.total > 10
    || criteria.some((score) => !Number.isInteger(score) || score < 0 || score > 2)) {
    return 'INVALID';
  }
  const rubricFile = path.join(RUBRICS_DIR, `${stage}.md`);
  const rubricText = fs.readFileSync(rubricFile, 'utf8');
  const versionMatch = rubricText.match(/^Version:\s*(\d+)\s*$/m);
  if (!versionMatch || rubric.rubricVersion !== Number(versionMatch[1])) {
    return `${rubric.total}/10 STALE`;
  }
  const pass = rubric.total >= 8 && !criteria.includes(0);
  return `${rubric.total}/10 ${pass ? 'PASS' : 'FAIL'}`;
}

// Returns one row per run/model/case found under resultsDir.
function artifactNameFor(spec, fixture) {
  if (fixture.artifactFile) return fixture.artifactFile;
  return path.basename(spec.artifactPath)
    .replace(/\{N\}/g, '1')
    .replace(/\{source\}/g, 'review');
}

function summarize(resultsDir, fixturesDir, defaultStage = 'story-analyst') {
  const rows = [];
  for (const run of listDirs(resultsDir)) {
    for (const model of listDirs(path.join(resultsDir, run))) {
      for (const caseId of listDirs(path.join(resultsDir, run, model))) {
        const caseDir = path.join(resultsDir, run, model, caseId);
        const fixturePath = path.join(fixturesDir, caseId, 'input.json');
        const fixture = fs.existsSync(fixturePath) ? parseJson(fs.readFileSync(fixturePath, 'utf8')) : null;
        const stage = fixture && fixture.stage ? fixture.stage : defaultStage;
        const spec = loadContract(stage);
        const artifactPath = path.join(caseDir, artifactNameFor(spec, fixture || {}));
        const row = { run, model, caseId, stage, grade: 'MISSING', failures: [], rubric: readRubricTotal(caseDir, stage) };
        if (fixture && fs.existsSync(artifactPath)) {
          const artifact = parseJson(fs.readFileSync(artifactPath, 'utf8'));
          const result = gradeArtifact(artifact, fixture, spec);
          row.grade = result.pass ? 'PASS' : 'FAIL';
          row.failures = result.failures;
        }
        rows.push(row);
      }
    }
  }
  return rows;
}

function formatTable(rows) {
  const header = '| Run | Model | Stage | Case | Grader | Rubric | Failures |';
  const divider = '|---|---|---|---|---|---|---|';
  const lines = rows.map((row) =>
    `| ${row.run} | ${row.model} | ${row.stage} | ${row.caseId} | ${row.grade} | ${row.rubric} | ${row.failures.join('; ') || '-'} |`);
  return [header, divider, ...lines].join('\n');
}

function main() {
  const rows = summarize(RESULTS_DIR, FIXTURES_DIR);
  if (!rows.length) {
    console.log(`No results found under ${path.relative(ROOT, RESULTS_DIR)}.`);
    return 0;
  }
  console.log(formatTable(rows));
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { summarize, formatTable, artifactNameFor };
