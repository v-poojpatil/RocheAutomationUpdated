---
description: "QA - Validate Test Cases: Process-agnostic schema validation, deterministic key verification, and AC coverage enforcement for generated TestCaseDesign[] before ADO mapping."
agent: agent
---

<!--
  Prompt ID:    QA-005-U
  Category:     QA — Test Case Validation
  Tags:         validation, schema, coverage, determinism, externalKey, quality-gate
  Author:       Anusha Shadagonda
  Version:      v2.0.0
  Complexity:   Intermediate
  Compatibility: Scrum, Agile, CMMI, Kanban, Basic
-->

# QA — Validate Generated Test Cases

## Category
QA — Test Case Validation

## Purpose
Validate generated `TestCaseDesign[]` output against **JSON Schema**, enforce **deterministic keying** integrity, and verify **acceptance criteria coverage rules** before downstream ADO mapping — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **Quality gate** — no test cases pass to ADO mapping unless fully validated
- **Schema-strict** — every field checked against `test-case-design.schema.json`
- **Deterministic** — externalKey computation is verified for reproducibility
- **Coverage-enforced** — minimum positive + negative per AC is mandatory
- **Structured errors** — failures return machine-readable error objects, not exceptions

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `storyId` | From generation pipeline | ADO user story ID for traceability check |
| `acceptanceCriteriaCount` | From normalized story | Number of ACs to validate coverage against |
| `testCases` | `TestCaseDesign[]` | Generated test cases to validate |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `minPositivePerAC` | `1` | Minimum positive tests required per AC |
| `minNegativePerAC` | `1` | Minimum negative tests required per AC |
| `allowDuplicateKeys` | `false` | Whether to allow duplicate externalKey values |
| `strictMode` | `true` | Reject on any validation failure (vs. warn-only) |

### User Prompt
```
Validate generated test cases for US{storyId} before pushing to ADO.
Check schema compliance, key determinism, and AC coverage.
```

---

## Execution Instructions

### PRECHECK: Validate Required Parameters
1. Verify `testCases` is a non-empty array
2. Verify `storyId` is a positive integer
3. Verify `acceptanceCriteriaCount` is a positive integer

---

### PHASE 1: Schema Validation

1. Validate each item in `testCases` against `src/models/test-case-design.schema.json`
2. Check all required fields: `externalKey`, `title`, `type`, `priority`, `executionMode`, `automationFeasibility`, `tags`, `preconditions`, `steps`, `expectedResult`, `traceability`
3. Validate field constraints:
   - `externalKey`: 16–128 chars
   - `title`: 10–180 chars
   - `type`: one of `positive`, `negative`, `boundary`, `security`, `integration`
   - `priority`: one of `P1`, `P2`, `P3`
   - `steps[].order`: sequential integers starting at 1
   - `traceability.acceptanceCriteriaIds`: matches `^AC[0-9]+$`
4. **If any item fails**: reject entire payload with itemized errors

---

### PHASE 2: Deterministic Key Verification

1. For each test case, verify `externalKey` matches the deterministic computation:
   ```
   expected = SHA256(storyId + "|" + sorted(AC IDs) + "|" + type + "|" + priority + "|" + canonicalTitle)
   ```
   - Canonical title: trimmed, lowercased, whitespace-normalized
   - Truncated to first 32 hex chars

2. Check for duplicate `externalKey` values across the array
3. **If duplicates found**: reject with `DuplicateExternalKey` error

---

### PHASE 3: Coverage Validation

1. Build coverage matrix: `{ AC_ID → { positive: count, negative: count } }`
2. For each AC (AC1 through AC{acceptanceCriteriaCount}):
   - Verify ≥ `minPositivePerAC` tests with `type: "positive"`
   - Verify ≥ `minNegativePerAC` tests with `type: "negative"`
3. **If any AC lacks coverage**: reject with `CoverageThresholdNotMet` error

---

## Output Schema: `ValidationResult`

**Success:**
```json
{
  "valid": true,
  "storyId": 3385,
  "totalTestCases": 8,
  "coverageMatrix": {
    "AC1": { "positive": 2, "negative": 1, "boundary": 1 },
    "AC2": { "positive": 1, "negative": 2 },
    "AC3": { "positive": 1, "negative": 1, "security": 1 }
  },
  "validatedTestCases": [ "...TestCaseDesign[]..." ]
}
```

**Failure:**
```json
{
  "valid": false,
  "storyId": 3385,
  "errors": [
    {
      "error": "SchemaValidationFailed",
      "details": ["items[1].priority must be equal to one of the allowed values (P1, P2, P3)"]
    },
    {
      "error": "DuplicateExternalKey",
      "details": ["af13b9d7f6a44ddf8f2a12c56f0f1879 appears 2 times"]
    },
    {
      "error": "CoverageThresholdNotMet",
      "details": ["AC2 has no negative test", "AC3 has no positive test"]
    }
  ]
}
```

---

## Validation Sources

| Source | Path | Purpose |
|--------|------|---------|
| JSON Schema | `src/models/test-case-design.schema.json` | Field-level validation |
| Runtime validator | `src/utils/validator.js` | Schema compilation and execution |
| Generator contract | `src/generator/test-case-generator.js` | Coverage enforcement logic |

---

## Error Handling

| Error Type | Behavior |
|-----------|----------|
| Schema validation failure | Return all field-level errors in `details[]` array |
| Duplicate externalKey | Return all duplicate key values |
| Coverage gap | Return all ACs missing required test types |
| Empty input array | Return `{ "error": "EmptyInput", "details": ["testCases array is empty"] }` |
| Invalid storyId | Return `{ "error": "InvalidParameter", "details": ["storyId must be positive integer"] }` |

---

## Security & Privacy

- Validation is a pure function — no external calls, no side effects
- No credentials required for this skill
- Error messages never contain sensitive data
- externalKey values are SHA256 hashes — contain no PII
