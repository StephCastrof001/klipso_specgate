# promptfoo Template — klipso_reverse CLIs

Base config for testing any CLI in klipso_reverse against Claude.  
Copy to project root as `promptfoo.yaml`, customize `prompts` and `tests`.

**Docs:** https://www.promptfoo.dev/docs/  
**Install:** `npm install -g promptfoo` or `npx promptfoo`

---

## What promptfoo gives you

- **pass@k**: `--repeat 3` runs each test 3 times. Release gate = all 3 green
- **Regression detection**: compare before/after a change
- **Red-teaming**: `redteam` mode tries to break your prompts
- **CI/CD**: runs in GitHub Actions, fails PR if assertions fail

---

## Base template: `promptfoo.yaml`

```yaml
# promptfoo.yaml — klipso CLI eval template
# Run: npx promptfoo eval
# Run 3x: npx promptfoo eval --repeat 3
# View: npx promptfoo view

description: "<project-name> CLI eval"

providers:
  - id: anthropic:messages:claude-sonnet-4-6
    config:
      max_tokens: 1024

  # Uncomment to also eval against Claude Haiku (cheaper, faster)
  # - id: anthropic:messages:claude-haiku-4-5-20251001

prompts:
  # Replace with your actual system prompt or load from file
  - "You are a CLI assistant for <project-name>. Respond with valid JSON only."

# Environment variables needed:
# ANTHROPIC_API_KEY=sk-ant-...

tests:
  # --- Happy path ---
  - description: "Returns valid JSON for basic query"
    vars:
      input: "show accounts"
    assert:
      - type: is-json
        description: "Output must be valid JSON"
      - type: not-contains
        value: "error"
      - type: latency
        threshold: 5000  # max 5s

  # --- Schema validation ---
  - description: "Account object has required fields"
    vars:
      input: "get account details"
    assert:
      - type: javascript
        value: |
          const data = JSON.parse(output);
          return data.id !== undefined && data.balance !== undefined;
        description: "Must have id and balance fields"

  # --- Error handling ---
  - description: "Returns structured error on invalid input"
    vars:
      input: "get account INVALID-ID-FORMAT"
    assert:
      - type: is-json
      - type: javascript
        value: |
          const data = JSON.parse(output);
          return data.error !== undefined || data.status === 'error';
        description: "Must return structured error object"

  # --- Session/auth ---
  - description: "Handles expired session gracefully"
    vars:
      input: "get transactions (simulated expired session)"
    assert:
      - type: contains-any
        values: ["session_expired", "login required", "re-authenticate"]
      - type: not-contains
        value: "500"

  # --- Boundary cases ---
  - description: "Empty result is valid (not null/error)"
    vars:
      input: "get transactions for account with no history"
    assert:
      - type: is-json
      - type: javascript
        value: |
          const data = JSON.parse(output);
          return Array.isArray(data) || (data.items !== undefined && Array.isArray(data.items));

# Output settings
outputPath: evals/results/latest.json

# Sharing (disabled for private CLIs)
sharing: false
```

---

## Interbank-CLI-v2 specific extension

Paste below the base template for interbank-specific assertions:

```yaml
# interbank-cli-v2 specific tests (append to base)
tests:
  - description: "Transaction amount is numeric"
    vars:
      input: "get last 10 transactions"
    assert:
      - type: javascript
        value: |
          const data = JSON.parse(output);
          const items = data.items || data;
          return items.every(t => typeof t.amount === 'number');

  - description: "Moneybox balance is non-negative"
    vars:
      input: "show moneybox balance"
    assert:
      - type: javascript
        value: |
          const data = JSON.parse(output);
          return data.balance >= 0;

  - description: "Exchange rate has USD and EUR"
    vars:
      input: "show exchange rates"
    assert:
      - type: javascript
        value: |
          const data = JSON.parse(output);
          return data.USD !== undefined && data.EUR !== undefined;
```

---

## Run in CI (GitHub Actions)

```yaml
# .github/workflows/eval.yml
name: CLI Eval
on: [pull_request]

jobs:
  eval:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm install -g promptfoo
      - run: npx promptfoo eval --repeat 3 --no-progress-bar
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

---

## pass^3 gate (release criteria)

```bash
# Runs each test 3 times. All 3 must pass for green.
npx promptfoo eval --repeat 3

# If any test fails on any of 3 runs → block release
# This matches HIS circuit-breaker: "release-critical paths target pass^3 stability before merge"
```
