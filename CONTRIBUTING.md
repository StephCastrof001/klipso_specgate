# Contributing to klipso_specgate

## Philosophy

One rule above all: **gates execute, they don't suggest**.
If your contribution is a markdown instruction the agent reads, it belongs somewhere else.
If it's a process that exits 2, it belongs here.

## Anatomy of a hook

Every hook follows the same contract:

```js
// stdin: { session_id, tool_name, tool_input } JSON from Claude Code
// exit 0 → allow (echo stdin to stdout)
// exit 2 → block (write reason to stderr — the agent sees it)

process.stdin.setEncoding('utf8');
let raw = '';
process.stdin.on('data', c => raw += c);
process.stdin.on('end', () => {
  const parsed = JSON.parse(raw.trim());

  if (/* violation detected */) {
    process.stderr.write('GATE NAME — reason + how to fix\n');
    process.exit(2);
  }

  process.stdout.write(raw); // pass through
});
```

## Rules for new gates

1. **Node.js stdlib only** — no npm dependencies, ever. Auditable in one read
2. **Fail open on parse errors** — if stdin isn't valid JSON, exit 0. Never brick the agent on a malformed input
3. **Block message must teach** — include the exact steps to satisfy the gate, not just "BLOCKED"
4. **One gate, one concern** — don't bundle TDD + spec checks in one script
5. **Windows + Unix paths** — normalize `\` → `/` before regex matching
6. **Doc first** — every hook ships as `hooks/docs/<name>.md` containing: event, matcher, logic summary, full source, settings wiring

## Adding a gate (checklist)

- [ ] `hooks/docs/<name>.md` — doc with embedded source
- [ ] `hooks/src/<name>.js` — extracted via `install.ps1` or manually
- [ ] `tests/` entry — stdin simulation proving allow + block paths
- [ ] `settings-fragment.json` — wiring entry
- [ ] `README.md` gates table — one row
- [ ] `CHANGELOG.md` — entry under Unreleased

## Testing a hook locally

```bash
# Block path
echo '{"tool_name":"Write","tool_input":{"file_path":"src/foo.ts","content":"x"}}' | node hooks/src/tdd-enforcer.js
# expect: exit 2

# Allow path
echo '{"tool_name":"Read","tool_input":{"file_path":"src/foo.ts"}}' | node hooks/src/tdd-enforcer.js
# expect: exit 0
```

## Commit style

Conventional commits: `feat:`, `fix:`, `docs:`, `refactor:`.
One gate = one commit.
