# tdd-enforcer — Hook Script

**Event:** `PreToolUse`  
**Matcher:** `Write|Edit`  
**Purpose:** Block writes to `src/` files when no corresponding test file exists. Enforces RED → GREEN.

## Logic

1. Parse stdin JSON `{ tool_name, tool_input: { file_path } }`
2. If `tool_name` is `Write` or `Edit` AND `file_path` matches `src/**` (not `.test.`)
3. Check if a test file exists: sibling `foo.test.ts` or `tests/foo.test.ts`
4. If none found → exit 2 with TDD violation message
5. If found → exit 0 (allow)

## File to create: `tdd-enforcer.js`

```js
#!/usr/bin/env node
/**
 * PreToolUse Hook: TDD Enforcer
 * Block Write/Edit on src files when no test exists.
 * Exit 0 = allow | Exit 2 = block
 */
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_STDIN = 512 * 1024;
let raw = '';

const SRC_PATTERNS = [
  /[/\\]src[/\\](?!.*\.test\.)(?!.*\.spec\.).*\.(ts|tsx|js|jsx|py)$/,
  /[/\\]lib[/\\](?!.*\.test\.)(?!.*\.spec\.).*\.(ts|tsx|js|jsx|py)$/,
  /[/\\]services[/\\](?!.*\.test\.)(?!.*\.spec\.).*\.(ts|tsx|js|jsx|py)$/,
  /[/\\]commands[/\\](?!.*\.test\.)(?!.*\.spec\.).*\.(ts|tsx|js|jsx|py)$/,
];
const TEST_SUFFIXES = ['.test.ts', '.test.tsx', '.test.js', '.spec.ts', '.spec.js', '_test.py'];
const TEST_DIRS = ['tests', '__tests__', 'test', 'spec'];

function isSrcFile(fp) {
  const p = fp.replace(/\\/g, '/');
  return SRC_PATTERNS.some(rx => rx.test(p));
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

function findTest(filePath) {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const stem = path.basename(filePath, ext);

  for (const s of TEST_SUFFIXES) {
    if (fs.existsSync(path.join(dir, stem + s))) return true;
  }
  const root = findProjectRoot(dir);
  const rel = path.relative(root, dir).replace(/\\/g, '/').replace(/^(src|lib|services|commands|app)\/?/, '');
  for (const td of TEST_DIRS) {
    for (const s of TEST_SUFFIXES) {
      if (fs.existsSync(path.join(root, td, rel, stem + s))) return true;
    }
  }
  return false;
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

  if (findTest(fp)) { process.stdout.write(raw); return; }

  const stem = path.basename(fp).replace(/\.(ts|tsx|js|jsx|py)$/, '');
  process.stderr.write([
    `TDD VIOLATION — ${path.basename(fp)}`,
    ``,
    `No test file found. Required steps before writing implementation:`,
    `  1. Create  tests/${stem}.test.ts`,
    `  2. Write   one failing assertion`,
    `  3. Run     bun test  — verify RED (failing)`,
    `  4. Now write ${path.basename(fp)}`,
    ``,
    `RED → GREEN. Not the other way around.`,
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
          {
            "type": "command",
            "command": "node /path/to/tdd-enforcer.js"
          }
        ]
      }
    ]
  }
}
```
