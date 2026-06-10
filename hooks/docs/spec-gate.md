# spec-gate — Hook Script

**Event:** `PreToolUse`  
**Matcher:** `Write|Edit`  
**Purpose:** Block writes to `src/` when `docs/spec.md` doesn't exist in the project. Enforces spec-before-code discipline at the harness level.

## Logic

1. Parse stdin JSON `{ tool_name, tool_input: { file_path } }`
2. If writing to `src/` (any source file, not test/config)
3. Walk up from `file_path` to find project root (package.json / bun.lockb)
4. Check if `docs/spec.md` exists at root
5. If missing → exit 2 with spec requirement message
6. If exists → exit 0

## Relationship to PM Gate

Your `CLAUDE.md` already requires `docs/problem-statement.md` (QUIÉN/QUÉ/POR QUÉ/MÉTRICA).  
`spec-gate` enforces a separate artifact: `docs/spec.md` covers WHAT to build technically.

Minimum `docs/spec.md` content to pass gate:
```markdown
# Spec: <project name>

## Goal
One sentence — what changes for the user/system.

## Scope
What is IN. What is explicitly OUT.

## Done When
Verifiable condition: grep / curl / test command that proves it works.
```

## File to create: `spec-gate.js`

```js
#!/usr/bin/env node
/**
 * PreToolUse Hook: Spec Gate
 * Block src/ writes when docs/spec.md missing.
 * Exit 0 = allow | Exit 2 = block
 */
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_STDIN = 256 * 1024;
let raw = '';

const SRC_PATTERNS = [
  /[/\\]src[/\\]/,
  /[/\\]lib[/\\]/,
  /[/\\]services[/\\]/,
  /[/\\]commands[/\\]/,
];

const SKIP_PATTERNS = [
  /\.test\.(ts|tsx|js)$/,
  /\.spec\.(ts|js)$/,
  /_test\.py$/,
  /\.md$/,
  /\.json$/,
];

function isSrcFile(fp) {
  const p = fp.replace(/\\/g, '/');
  if (SKIP_PATTERNS.some(r => r.test(p))) return false;
  return SRC_PATTERNS.some(r => r.test(p));
}

function findProjectRoot(startDir) {
  let dir = startDir;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(dir, 'package.json')) || fs.existsSync(path.join(dir, 'bun.lockb'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return startDir;
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', c => { if (raw.length < MAX_STDIN) raw += c.substring(0, MAX_STDIN - raw.length); });
process.stdin.on('end', () => {
  let parsed;
  try { parsed = JSON.parse(raw.trim()); } catch { process.stdout.write(raw); return; }

  const tool = parsed.tool_name;
  if (tool !== 'Write' && tool !== 'Edit') { process.stdout.write(raw); return; }

  const fp = parsed.tool_input?.file_path || parsed.tool_input?.path || '';
  if (!fp || !isSrcFile(fp)) { process.stdout.write(raw); return; }

  const root = findProjectRoot(path.dirname(fp));
  const specPath = path.join(root, 'docs', 'spec.md');

  if (fs.existsSync(specPath)) { process.stdout.write(raw); return; }

  process.stderr.write([
    `SPEC GATE — ${path.basename(fp)}`,
    ``,
    `No docs/spec.md found at project root: ${root}`,
    ``,
    `Create docs/spec.md with minimum fields:`,
    `  ## Goal      — what changes for user/system (1 sentence)`,
    `  ## Scope     — what is IN / what is OUT`,
    `  ## Done When — verifiable condition (grep/curl/test)`,
    ``,
    `Spec before code. Always.`,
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
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "node /path/to/spec-gate.js" }
        ]
      }
    ]
  }
}
```
