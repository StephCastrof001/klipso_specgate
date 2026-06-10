# Changelog

All notable changes to klipso_specgate are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/) · Versioning: [SemVer](https://semver.org/)

## [0.1.0] — 2026-06-10

### Added
- **6 enforcement hooks** (docs + embedded source):
  - `tdd-enforcer` — block src/ writes without a corresponding test file (RED→GREEN)
  - `spec-gate` — block src/ writes when `docs/spec.md` missing at project root
  - `confidence-gate` — block writes missing `@confidence: NN` annotation
  - `rule-enforcer` — block `sleep`, `--no-verify`, `core.hooksPath` override, force-push to main
  - `telemetry-logger` — PostToolUse JSONL audit trail at `~/.claude/telemetry/hooks.jsonl`
  - `session-evaluator` — Stop-hook session health score (GREEN/YELLOW/ORANGE/RED)
- `evals/promptfoo-template.md` — pass@k eval template for CLI projects (pass^3 release gate)
- `settings-fragment.json` — ready-to-merge Claude Code hook wiring
- MIT license, contributing guide, framework structure

### Provenance
- Hook architecture and TDD/session-eval patterns extracted from [ECC](https://github.com/affaan-m/ECC) v2.0.0-rc.1
- Spec-before-code artifact chain from [github/spec-kit](https://github.com/github/spec-kit)
