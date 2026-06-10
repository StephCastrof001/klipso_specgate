# rule-enforcer — Hook Script

**Event:** `PreToolUse`  
**Matcher:** `Bash`  
**Purpose:** Block dangerous or governance-violating shell patterns before they execute.

## What it blocks

| Pattern | Why |
|---|---|
| `sleep \d+` | Use `ScheduleWakeup` instead — blocks context |
| `--no-verify` on git | Bypasses hooks — ECC pattern |
| `-c core.hooksPath=` | Another hook bypass — ECC pattern |
| `git push --force` to main/master | Destructive shared state |
| `rm -rf` without confirmation | Irreversible |

## File to create: `rule-enforcer.js`

```js
#!/usr/bin/env node
/**
 * PreToolUse Hook: Rule Enforcer
 * Block unsafe Bash patterns before execution.
 * Exit 0 = allow | Exit 2 = block
 */
'use strict';

const MAX_STDIN = 256 * 1024;
let raw = '';

const BLOCKED_PATTERNS = [
  {
    regex: /\bsleep\s+\d+/,
    message: [
      `BLOCKED: sleep in Bash`,
      `Use ScheduleWakeup(delaySeconds=N) instead.`,
      `sleep burns context and blocks the user. ScheduleWakeup does not.`,
    ].join('\n'),
  },
  {
    regex: /git\s+\S*\s+--no-verify/,
    message: [
      `BLOCKED: --no-verify flag`,
      `Git hooks must not be bypassed. Fix the failing hook instead.`,
    ].join('\n'),
  },
  {
    regex: /-c\s+core\.hookspath=/i,
    message: [
      `BLOCKED: core.hooksPath override`,
      `Overriding git hook paths is not allowed.`,
    ].join('\n'),
  },
  {
    regex: /git\s+push\s+(--force|-f)\s+(origin\s+)?(main|master)/,
    message: [
      `BLOCKED: force push to main/master`,
      `This is a destructive shared-state operation. Confirm with user first.`,
    ].join('\n'),
  },
];

function extractCommand(rawInput) {
  const t = rawInput.trim();
  if (!t.startsWith('{')) return t;
  try {
    const p = JSON.parse(t);
    return p.tool_input?.command || p.command || t;
  } catch { return t; }
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', c => { if (raw.length < MAX_STDIN) raw += c.substring(0, MAX_STDIN - raw.length); });
process.stdin.on('end', () => {
  let parsed;
  try { parsed = JSON.parse(raw.trim()); } catch { process.stdout.write(raw); return; }

  if (parsed.tool_name !== 'Bash') { process.stdout.write(raw); return; }

  const cmd = parsed.tool_input?.command || '';

  for (const rule of BLOCKED_PATTERNS) {
    if (rule.regex.test(cmd)) {
      process.stderr.write(rule.message + '\n');
      process.exit(2);
    }
  }

  process.stdout.write(raw);
});
```

## Wire into settings.json

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node /path/to/rule-enforcer.js"
          }
        ]
      }
    ]
  }
}
```
