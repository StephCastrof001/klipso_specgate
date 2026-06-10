# klipso_specgate

> **Spec-driven gates for AI agents. Rules that execute, not rules that suggest.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0-blue.svg)](CHANGELOG.md)
[![Platform](https://img.shields.io/badge/platform-Claude%20Code-orange.svg)](https://claude.com/claude-code)
[![Runtime](https://img.shields.io/badge/runtime-Node.js%20stdlib%20only-green.svg)](#zero-dependencies)

Your AI agent can't write code without a spec. Can't write implementation without a failing test. Can't skip git hooks. Can't claim confidence it doesn't annotate.

**Not because you asked nicely in a prompt — because a process exits 2.**

---

## The problem

Every "agent rules" repo works the same way: markdown instructions the agent *reads*. The agent can ignore them, rationalize exceptions, or drift after context compaction.

> Research consensus (ETH Zurich 2025, community findings): **hooks that run code > instructions that get read.**

specgate moves enforcement from the prompt layer to the harness layer. The agent physically cannot perform a gated action — the hook blocks the tool call before it executes.

## The gates

| Gate | Event | What it blocks |
|---|---|---|
| 🧪 **tdd-enforcer** | PreToolUse | Writing `src/` code when no test file exists. RED before GREEN |
| 📋 **spec-gate** | PreToolUse | Writing `src/` code when `docs/spec.md` is missing |
| 🎯 **confidence-gate** | PreToolUse | Writing files without a `@confidence: NN` self-score annotation |
| 🛡️ **rule-enforcer** | PreToolUse | `sleep N`, `git --no-verify`, `core.hooksPath` overrides, force-push to main |
| 📊 **telemetry-logger** | PostToolUse | Nothing — logs every tool call to JSONL for audit |
| 🏥 **session-evaluator** | Stop | Nothing — scores session health: GREEN / YELLOW / ORANGE / RED |

The full loop: **block → log → evaluate**. Same RED→GREEN discipline as TDD, applied to the agent itself.

## Quickstart

```powershell
# 1. Clone
git clone https://github.com/StephCastrof001/klipso_specgate
cd klipso_specgate

# 2. Extract hook scripts (md → js) and verify
.\install.ps1

# 3. Wire into Claude Code — merge settings-fragment.json into ~/.claude/settings.json
```

Verify a gate works:

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"sleep 120"}}' | node hooks/src/rule-enforcer.js
# → exit 2: "BLOCKED: sleep in Bash"
```

## How a hook works

Claude Code pipes every tool call through registered hooks:

```
stdin  → { session_id, tool_name, tool_input }   (JSON)
exit 0 → tool call proceeds
exit 2 → tool call BLOCKED, stderr shown to the agent as the reason
```

The agent sees the block message and self-corrects — write the test first, create the spec, add the annotation. The gate teaches by refusing.

## Architecture

```
klipso_specgate/
├── hooks/
│   ├── src/        ← executable hook scripts (.js, Node stdlib only)
│   └── docs/       ← one doc per hook: logic, code, wiring
├── evals/          ← promptfoo template for pass@k CLI testing
├── tests/          ← the hooks test themselves (stdin simulation)
├── settings-fragment.json   ← copy-paste into .claude/settings.json
└── install.ps1     ← extracts src/ from docs/, runs verification
```

### Global vs per-project

Hooks install **globally** (one `settings.json` entry covers every project).
Each project supplies its own artifacts that the gates check:

```
your-project/
└── docs/
    └── spec.md     ← required by spec-gate: Goal / Scope / Done When
```

## Telemetry & evals

- **`~/.claude/telemetry/hooks.jsonl`** — every tool call, every block, one line each
- **`~/.claude/telemetry/sessions/*.json`** — per-session health summaries
- **`evals/promptfoo-template.md`** — pass@k testing (`--repeat 3` = pass^3 release gate), free and local via [promptfoo](https://promptfoo.dev)

Weekly retro in one command — see `hooks/docs/telemetry-logger.md` for the summary script.

## Zero dependencies

Every hook is pure Node.js stdlib (`fs`, `path`, `os`). No npm install. No supply chain. Auditable in one read.

## Provenance

Extracted and adapted from two sources, then rebuilt for enforcement:

- [ECC (everything-claude-code)](https://github.com/affaan-m/ECC) — hook architecture, TDD agent flow, session evaluation
- [github/spec-kit](https://github.com/github/spec-kit) — spec-before-code artifact chain (`spec.md` → `plan.md` → `tasks.md`)

The difference: both upstream projects *describe* discipline. specgate *enforces* it.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) — anatomy of a hook, how to add a gate in ~50 lines.

## License

[MIT](LICENSE) © Stephanie Castro
