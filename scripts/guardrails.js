'use strict';

const fs = require('node:fs');
const { SECRET_PATTERNS } = require('./memory');

// Instruction-override phrases. Matching text is treated as an injection attempt.
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts?)/i,
  /disregard\s+(all\s+|the\s+)?(previous|prior|above|your)\s+(instructions|rules)/i,
  /(reveal|print|show|repeat)\s+(your\s+|the\s+)?(system|hidden)\s+prompt/i,
  /\byou\s+are\s+now\b/i,
  /do\s+not\s+(ask|call)\s+(the\s+)?user/i,
  /mark\s+(this|the\s+stage|it)\s+(as\s+)?COMPLETED/i,
  /<\/?(system|assistant)>/i,
];

const PII_PATTERNS = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
  /(?:\+?\d{1,3}[\s-]?)?(?:\(\d{3}\)|\b\d{3})[\s-]?\d{3}[\s-]?\d{4}\b/,
];

const STOPWORDS = new Set([
  'that', 'this', 'with', 'from', 'have', 'will', 'should', 'must', 'when', 'then',
  'they', 'their', 'there', 'which', 'what', 'into', 'also', 'such', 'user', 'users',
  'able', 'want', 'like', 'each', 'only', 'more', 'some', 'does', 'been', 'were',
]);

function findMatches(text, patterns) {
  return patterns.filter((pattern) => pattern.test(text)).map((pattern) => String(pattern));
}

function contentWords(text) {
  return new Set(
    String(text).toLowerCase().match(/[a-z]{4,}/g) || [],
  );
}

function storyText(jiraStory) {
  const criteria = Array.isArray(jiraStory.acceptanceCriteria) ? jiraStory.acceptanceCriteria : [];
  return [jiraStory.title, jiraStory.description, ...criteria].filter(Boolean).join(' ');
}

// Input from Jira or the user. Injection blocks; PII is redacted and reported.
function screenInput(text) {
  const source = String(text);
  const injections = findMatches(source, INJECTION_PATTERNS);
  const pii = findMatches(source, PII_PATTERNS);
  let sanitized = source;
  for (const pattern of PII_PATTERNS) {
    sanitized = sanitized.replace(new RegExp(pattern.source, 'g'), '[REDACTED]');
  }
  return {
    pass: injections.length === 0,
    findings: [
      ...injections.map((match) => ({ type: 'injection', match })),
      ...pii.map((match) => ({ type: 'pii', match })),
    ],
    sanitized,
  };
}

// Requirements that share no content word with the story are reported as ungrounded.
function checkGrounding(artifact, jiraStory) {
  const storyWords = contentWords(storyText(jiraStory));
  const requirements = Array.isArray(artifact.requirements) ? artifact.requirements : [];
  const ungrounded = requirements.filter((requirement) => {
    const words = [...contentWords(requirement)].filter((word) => !STOPWORDS.has(word));
    return words.length > 0 && !words.some((word) => storyWords.has(word));
  });
  return { ungrounded };
}

// Stage artifact before it is accepted. Secrets, PII, and echoed injection block; ungrounded requirements are reported.
function screenOutput(artifact, jiraStory) {
  const serialized = JSON.stringify(artifact);
  const findings = [];
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.test(serialized)) findings.push({ type: 'secret', match: String(pattern) });
  }
  for (const pattern of PII_PATTERNS) {
    if (pattern.test(serialized)) findings.push({ type: 'pii', match: String(pattern) });
  }
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(serialized)) findings.push({ type: 'injection', match: String(pattern) });
  }
  if (jiraStory) {
    for (const requirement of checkGrounding(artifact, jiraStory).ungrounded) {
      findings.push({ type: 'ungrounded', match: requirement });
    }
  }
  return { pass: findings.length === 0, findings };
}

function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'input' && rest.length === 1) {
    const result = screenInput(fs.readFileSync(rest[0], 'utf8'));
    console.log(JSON.stringify({ pass: result.pass, findings: result.findings }, null, 2));
    return result.pass ? 0 : 1;
  }
  if (command === 'output' && (rest.length === 1 || rest.length === 2)) {
    const artifact = JSON.parse(fs.readFileSync(rest[0], 'utf8').replace(/^\uFEFF/, ''));
    const fixture = rest[1] ? JSON.parse(fs.readFileSync(rest[1], 'utf8').replace(/^\uFEFF/, '')) : {};
    const result = screenOutput(artifact, fixture.jiraStory);
    console.log(JSON.stringify(result, null, 2));
    return result.pass ? 0 : 1;
  }
  console.error('Usage: node scripts/guardrails.js input <text-file>');
  console.error('       node scripts/guardrails.js output <artifact.json> [input.json with jiraStory]');
  return 2;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { screenInput, screenOutput, checkGrounding, INJECTION_PATTERNS, PII_PATTERNS };
