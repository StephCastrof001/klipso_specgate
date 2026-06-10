# confidence-gate — Hook Script

**Event:** `PreToolUse`  
**Matcher:** `Write`  
**Purpose:** Block file writes when the content is missing a `@confidence` annotation. Forces the agent to self-rate certainty before committing code to disk.

## Why this works

The hook reads the *content* the agent is about to write. If no `// @confidence: XX` line exists in the first 10 lines, the write is blocked. The agent must revise its output to include a score before the file can be created.

This is not a prompt suggestion — the file literally cannot be written without the annotation.

## Annotation format

```ts
// @confidence: 85
// @reason: endpoints confirmed from RESEARCH.md, pagination tested manually
```

Score guide:
- **90-100** — Confirmed from real traffic / tests
- **70-89** — High confidence, minor unknowns  
- **50-69** — Working hypothesis, needs verification
- **< 50** — Spike / experimental — flag explicitly

## File to create: `confidence-gate.js`

```js
#!/usr/bin/env node
/**
 * PreToolUse Hook: Confidence Gate
 * Block Write when content is missing @confidence annotation in first 10 lines.
 * Exit 0 = allow | Exit 2 = block
 */
'use strict';

const MAX_STDIN = 512 * 1024;
let raw = '';

// File types that must carry @confidence
const ANNOTATED_EXTS = /\.(ts|tsx|js|jsx|py)$/;

// Skip test files, config, generated files
const SKIP_PATTERNS = [
  /\.test\.(ts|tsx|js)$/,
  /\.spec\.(ts|js)$/,
  /_test\.py$/,
  /\.config\.(ts|js|mjs)$/,
  /biome\.json$/,
  /package\.json$/,
];

function needsAnnotation(filePath) {
  if (!ANNOTATED_EXTS.test(filePath)) return false;
  return !SKIP_PATTERNS.some(p => p.test(filePath));
}

function hasConfidenceAnnotation(content) {
  const lines = content.split('\n').slice(0, 15);
  return lines.some(l =>
    /\/\/\s*@confidence\s*:\s*\d+/.test(l) ||  // JS/TS style
    /#\s*@confidence\s*:\s*\d+/.test(l)         // Python style
  );
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', c => { if (raw.length < MAX_STDIN) raw += c.substring(0, MAX_STDIN - raw.length); });
process.stdin.on('end', () => {
  let parsed;
  try { parsed = JSON.parse(raw.trim()); } catch { process.stdout.write(raw); return; }

  if (parsed.tool_name !== 'Write') { process.stdout.write(raw); return; }

  const fp = parsed.tool_input?.file_path || '';
  const content = parsed.tool_input?.content || '';

  if (!fp || !needsAnnotation(fp)) { process.stdout.write(raw); return; }

  if (hasConfidenceAnnotation(content)) { process.stdout.write(raw); return; }

  process.stderr.write([
    `CONFIDENCE GATE — ${require('path').basename(fp)}`,
    ``,
    `File must include a @confidence annotation in the first 15 lines.`,
    ``,
    `Add at the top of the file:`,
    `  // @confidence: 85`,
    `  // @reason: <one line explaining your certainty level>`,
    ``,
    `Score guide:`,
    `  90-100  Confirmed from real tests/traffic`,
    `  70-89   High confidence, minor unknowns`,
    `  50-69   Working hypothesis`,
    `  < 50    Experimental — mark explicitly`,
  ].join('\n') + '\n');
  process.exit(2);
});
```

## Wire into settings.json

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Write",
        "hooks": [
          {
            "type": "command",
            "command": "node /path/to/confidence-gate.js"
          }
        ]
      }
    ]
  }
}
```
