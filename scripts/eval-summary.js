'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { gradeArtifact, parseJson } = require('./eval-grade');

const ROOT = path.resolve(__dirname, '..');
const RESULTS_DIR = path.join(ROOT, 'evals', 'results');
const FIXTURES_DIR = path.join(ROOT, 'evals', 'fixtures');
const ARTIFACT_NAME = 'story-analysis.json';
const RUBRIC_NAME = 'rubric.json';

function listDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function readRubricTotal(caseDir) {
  const rubricPath = path.join(caseDir, RUBRIC_NAME);
  if (!fs.existsSync(rubricPath)) return '-';
  const rubric = parseJson(fs.readFileSync(rubricPath, 'utf8'));
  return `${rubric.total}/10`;
}

// Returns one row per run/model/case found under resultsDir.
function summarize(resultsDir, fixturesDir, spec) {
  const rows = [];
  for (const run of listDirs(resultsDir)) {
    for (const model of listDirs(path.join(resultsDir, run))) {
      for (const caseId of listDirs(path.join(resultsDir, run, model))) {
        const caseDir = path.join(resultsDir, run, model, caseId);
        const artifactPath = path.join(caseDir, ARTIFACT_NAME);
        const fixturePath = path.join(fixturesDir, caseId, 'input.json');
        const row = { run, model, caseId, grade: 'MISSING', failures: [], rubric: readRubricTotal(caseDir) };
        if (fs.existsSync(artifactPath) && fs.existsSync(fixturePath)) {
          const artifact = parseJson(fs.readFileSync(artifactPath, 'utf8'));
          const fixture = parseJson(fs.readFileSync(fixturePath, 'utf8'));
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
  const header = '| Run | Model | Case | Grader | Rubric | Failures |';
  const divider = '|---|---|---|---|---|---|';
  const lines = rows.map((row) =>
    `| ${row.run} | ${row.model} | ${row.caseId} | ${row.grade} | ${row.rubric} | ${row.failures.join('; ') || '-'} |`);
  return [header, divider, ...lines].join('\n');
}

function main() {
  const spec = parseJson(fs.readFileSync(path.join(ROOT, 'evals', 'stages', 'story-analyst.json'), 'utf8'));
  const rows = summarize(RESULTS_DIR, FIXTURES_DIR, spec);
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

module.exports = { summarize, formatTable };
