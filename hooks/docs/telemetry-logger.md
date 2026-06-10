# telemetry-logger — Hook Script

**Event:** `PostToolUse`  
**Matcher:** `.*` (all tools)  
**Purpose:** Append structured JSONL to `~/.claude/telemetry/hooks.jsonl` after every tool call. Zero infra — pure local file. Powers weekly retro and session evaluator.

## Output format (one line per tool call)

```jsonl
{"ts":"2026-06-10T14:23:01Z","session":"abc123","tool":"Write","file":"src/auth.ts","blocked":false,"rule":null,"project":"interbank-cli-v2"}
{"ts":"2026-06-10T14:23:05Z","session":"abc123","tool":"Bash","file":null,"blocked":true,"rule":"sleep-blocked","project":"interbank-cli-v2"}
```

## What to derive from this log

- **Violations per session** → `grep blocked:true hooks.jsonl | wc -l`
- **TDD violations** → `grep tdd-enforcer hooks.jsonl`
- **Confidence trend** → separate pass from confidence-gate hook
- **Most blocked rule** → frequency count by `rule` field
- **Weekly retro input** → last 7 days, group by project

## File to create: `telemetry-logger.js`

```js
#!/usr/bin/env node
/**
 * PostToolUse Hook: Telemetry Logger
 * Appends JSONL record to ~/.claude/telemetry/hooks.jsonl.
 * Never blocks (always exit 0).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const MAX_STDIN = 256 * 1024;
let raw = '';

function getTelemetryPath() {
  const dir = path.join(os.homedir(), '.claude', 'telemetry');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'hooks.jsonl');
}

function getProjectName(filePath) {
  if (!filePath) return null;
  const parts = filePath.replace(/\\/g, '/').split('/');
  // Find meaningful project segment (skip users/home/etc)
  const skipSegments = new Set(['users', 'hp support', 'home', 'ubuntu', 'src', 'lib', '']);
  for (let i = parts.length - 2; i >= 0; i--) {
    const seg = parts[i].toLowerCase();
    if (!skipSegments.has(seg) && seg.length > 2) return parts[i];
  }
  return null;
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', c => { if (raw.length < MAX_STDIN) raw += c.substring(0, MAX_STDIN - raw.length); });
process.stdin.on('end', () => {
  let parsed;
  try { parsed = JSON.parse(raw.trim()); } catch { process.exit(0); }

  const fp = parsed.tool_input?.file_path || parsed.tool_input?.path || parsed.tool_input?.command || null;
  const record = {
    ts: new Date().toISOString(),
    session: parsed.session_id || null,
    tool: parsed.tool_name || null,
    file: fp ? path.basename(fp) : null,
    filePath: fp || null,
    blocked: false, // PostToolUse = already ran. blocked=true set by separate error-capture hook
    rule: null,
    project: getProjectName(fp),
  };

  // Detect if this was a hook-blocked call (read from tool_response if available)
  const response = parsed.tool_response || parsed.output || '';
  if (typeof response === 'string' && response.includes('BLOCKED')) {
    record.blocked = true;
    const ruleMatch = response.match(/^(TDD VIOLATION|SPEC GATE|CONFIDENCE GATE|BLOCKED: [\w-]+)/);
    if (ruleMatch) record.rule = ruleMatch[1].toLowerCase().replace(/\s+/g, '-');
  }

  try {
    fs.appendFileSync(getTelemetryPath(), JSON.stringify(record) + '\n', 'utf8');
  } catch {
    // Never fail silently blocking the agent
  }

  process.exit(0);
});
```

## Companion: weekly summary script

Run manually or via cron to get retro input:

```bash
node - <<'EOF'
const fs = require('fs');
const path = require('path');
const os = require('os');

const file = path.join(os.homedir(), '.claude', 'telemetry', 'hooks.jsonl');
const lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
const records = lines.map(l => JSON.parse(l));

const week = Date.now() - 7 * 24 * 60 * 60 * 1000;
const recent = records.filter(r => new Date(r.ts) > week);
const blocked = recent.filter(r => r.blocked);

const byRule = blocked.reduce((acc, r) => { acc[r.rule || 'unknown'] = (acc[r.rule || 'unknown'] || 0) + 1; return acc; }, {});
const byProject = blocked.reduce((acc, r) => { acc[r.project || 'unknown'] = (acc[r.project || 'unknown'] || 0) + 1; return acc; }, {});

console.log(`\n=== Weekly Telemetry ===`);
console.log(`Total calls: ${recent.length} | Blocked: ${blocked.length} (${Math.round(blocked.length/recent.length*100)}%)`);
console.log(`\nBy rule:`, byRule);
console.log(`By project:`, byProject);
EOF
```

## Wire into settings.json

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": ".*",
        "hooks": [
          { "type": "command", "command": "node /path/to/telemetry-logger.js" }
        ]
      }
    ]
  }
}
```
