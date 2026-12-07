---
description: "QA - Generate Test Cases: Process-agnostic, deterministic test case generation from ADO user stories with schema validation, AC coverage enforcement, and platform metadata enrichment."
agent: agent
---

<!--
  Prompt ID:    QA-001-U
  Category:     QA — Test Case Generation
  Tags:         test-case, generation, llm, schema, coverage, deterministic, d365, metadata
  Author:       Anusha Shadagonda
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Kanban, Basic
-->

# QA — Generate Test Cases from User Story

## Category
QA — Test Case Generation

## Purpose
Generate **deterministic, schema-validated test case designs** from an ADO user story using platform metadata providers, producing comprehensive `TestCaseDesign[]` output with **AC coverage enforcement**, **idempotent keying**, and **structured error reporting** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No process template assumptions** — works with Scrum, Agile, CMMI, Kanban, Basic
- **No platform assumptions** — metadata provider abstraction supports D365, Canvas, Power Pages, Flow, API
- **Deterministic by design** — same input always produces same output (temperature + seed + canonical keying)
- **Coverage-enforced** — rejects output if any AC lacks positive or negative test coverage
- **Schema-strict** — output MUST pass JSON Schema validation before returning
- **Graceful degradation** — missing metadata triggers fallbacks (with `@metadata-missing` tag), not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `storyId` | CLI arg or caller | ADO work item ID (positive integer) |
| `project` | Config `ADO_PROJECT` | ADO project name for work item resolution |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `platform` | `"d365"` | Target platform: `d365`, `canvas`, `power-pages`, `flow`, `api` |
| `locale` | `"en-US"` | BCP-47 locale for normalization |
| `llm.model` | Config model | LLM model identifier |
| `llm.temperature` | `0.1` | Must be 0.0–0.3 for determinism |
| `llm.seed` | `12345` | Required for reproducibility |
| `llm.maxRetries` | `2` | Max LLM re-generation attempts on validation failure |
| `limits.maxTestCases` | `40` | Cap on generated test cases |
| `limits.maxStepsPerCase` | `70` | Max steps per individual test case |
| `metadata.provider` | `"d365"` | Metadata source: `d365`, `none`, `custom` |
| `metadata.entityHints` | `[]` | Entity names to fetch metadata for |
| `metadata.includeBusinessRules` | `true` | Include business rules in prompt context |
| `metadata.includeOptionSets` | `true` | Include option set values in prompt context |

### User Prompt
```
Generate comprehensive test cases for user story US{storyId} in project {project}.
Ensure full AC coverage with at least 1 positive and 1 negative test per acceptance criterion.
```

---

## Execution Instructions

### PRECHECK: Validate Required Parameters
1. Verify `storyId` is a positive integer
2. Verify `project` is non-empty
3. Verify `llm.temperature` is within 0.0–0.3
4. Verify `llm.seed` is provided (required for determinism)
5. If `platform` is specified, verify it's a valid enum value

---

### PHASE 1: Schema Discovery — Read User Story

1. Call `readUserStory(storyId, project)` to fetch ADO work item
2. Extract: title, description, acceptance criteria, design references, tags
3. Resolve `areaPath` and `iterationPath` from the work item

---

### PHASE 2: Data Retrieval — Normalize Story

1. Call `normalizeStory(rawWorkItem, locale)` to produce normalized spec:

```json
{
  "storyId": 3385,
  "title": "Account creation with primary contact",
  "description": "As a user...",
  "acceptanceCriteria": [
    { "id": "AC1", "text": "...", "normalizedText": "..." }
  ],
  "designReferences": [{ "type": "FDD|TDD|Wiki|Link", "url": "..." }],
  "tags": ["account", "contact"],
  "areaPath": "Project\\Team",
  "iterationPath": "Project\\Sprint 5",
  "entities": ["account", "contact"],
  "language": "en-US"
}
```

2. Validate against `NormalizedStorySpec` schema — stop with structured error if invalid

---

### PHASE 3: Metadata Resolution

1. Use `MetadataProvider` interface for platform portability:
   - `getEntityMetadata(entityName, summary)` → field definitions, types, constraints
   - `getFormLayout(entityName, summary)` → form tabs, sections, field positions
   - `getBusinessRules(entityName)` → conditions, actions, affected fields
   - `getOptionSetValues(entityName, fields)` → valid option set choices

2. Detect **all relevant entities** from AC text (not just one)
3. If metadata unavailable: proceed with story text only, add `@metadata-missing` tag

---

### PHASE 4: LLM Generation & Validation

1. **Build generation request:**
   - Payload = NormalizedStorySpec + metadataContext + schema + few-shot examples
   - Set `temperature` and `seed` from input config
   - Require pure JSON output only (no prose)

2. **Generate and validate (retry loop):**
   - Generate `TestCaseDesign[]` from LLM
   - Validate against JSON Schema (`src/models/test-case-design.schema.json`)
   - If invalid: return errors to model, retry up to `maxRetries`
   - Reject output if still invalid after retries

3. **Enforce coverage rules:**
   - Every AC must have ≥1 `type: "positive"` test
   - Every AC must have ≥1 `type: "negative"` test
   - No duplicate `externalKey` values

4. **Assign deterministic idempotency key:**
   ```
   externalKey = SHA256(storyId + "|" + sorted(AC IDs) + "|" + type + "|" + priority + "|" + canonicalTitle)
   ```
   - Canonical title = trimmed, lowercased, whitespace-normalized
   - Truncate to first 32 hex chars if needed

5. **Return finalized output** — only validated `TestCaseDesign[]`

---

## Output Schema: `TestCaseDesign[]`

Every generated test case MUST conform to `src/models/test-case-design.schema.json`:

```json
{
  "externalKey": "a1b2c3d4e5f67890abcdef1234567890",
  "title": "Verify account creation with valid data saves successfully",
  "type": "positive",
  "priority": "P1",
  "executionMode": "ui",
  "automationFeasibility": "high",
  "tags": ["account", "creation", "positive"],
  "preconditions": ["User is logged into D365 CE", "Account entity form is accessible"],
  "steps": [
    { "order": 1, "action": "Navigate to Account entity list", "expected": "Account list view is displayed" },
    { "order": 2, "action": "Click New button", "expected": "New Account form opens" },
    { "order": 3, "action": "Fill Account Name field", "expected": "Field accepts input", "data": "Test Account 001" }
  ],
  "expectedResult": "Account record is created and saved successfully with all fields populated",
  "traceability": { "storyId": 3385, "acceptanceCriteriaIds": ["AC1"] }
}
```

---

## Error Handling

| Error Type | Response |
|-----------|----------|
| Schema validation failure | `{ "error": "SchemaValidationFailed", "details": ["items[2].priority must be P1/P2/P3"] }` |
| Coverage threshold not met | `{ "error": "CoverageThresholdNotMet", "details": ["AC3 has no negative test"] }` |
| Metadata provider failure | `{ "error": "MetadataProviderUnavailable", "details": ["getFormLayout failed for 'lead'"] }` — proceed with degraded mode |
| LLM generation failure | `{ "error": "GenerationFailed", "details": ["Max retries exceeded"] }` |

---

## Security, Privacy, and RAI

- Never log secrets, tokens, connection strings, or raw auth headers
- Scrub potential PII from prompts/logs (emails, phones, real record IDs)
- Do not include production record identifiers in generated examples
- Keep generated data synthetic unless explicitly required
- Validate all inputs at system boundaries

---

## Cross-Platform Notes

| Platform | Metadata Source | Notes |
|----------|----------------|-------|
| D365 CE | D365 metadata adapter | First-class support: entities, forms, business rules, option sets |
| Canvas Apps | Canvas adapter | Form controls, data sources |
| Power Pages | Power Pages adapter | Site settings, entity forms |
| Flow/API | None/Custom | Story text only, `@metadata-missing` tag added |
