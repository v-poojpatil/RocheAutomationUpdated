---
description: "[CATEGORY] - [Prompt Title]: Process-agnostic, [brief one-line description of what this prompt achieves — include key input, output and coverage]."
agent: agent
---

<!--
  ╔══════════════════════════════════════════════════════════════════╗
  ║  Dataverse — PROMPT TEMPLATE v2.0                       ║
  ║  Copy this file and replace all [PLACEHOLDER] values.          ║
  ║  Delete this comment block and all guidance notes when done.    ║
  ╚══════════════════════════════════════════════════════════════════╝

  YAML Frontmatter Rules:
    - Use `agent: agent` only — do NOT add `tools:` or `mode:` fields
    - description: Must start with "Category - Title:" followed by a brief
      comma-separated list of key analysis outputs

  Prompt ID Convention:
    Format: {CategoryPrefix}-{NNN}-U
    The -U suffix indicates Universal / process-agnostic design.

  Category Prefixes:
    TC   = Table Configuration
    VC  = View Configuration
    FC   = Form Configuration
    BR   = Business Rule Configuration
    

  File Naming Convention:
    {category-prefix}-{descriptive-name}.prompt.md
    Examples:
      tc-createtable.prompt.md
      tc-updatetable.prompt.md
      vc-configureview.prompt.md
      

  CRITICAL RULES — All prompts MUST follow these:
    1. NO explicit MCP tool names anywhere in the prompt
    
-->

<!--
  Prompt ID:    [PREFIX]-[NNN]-U
  Category:     [Category Name]
  Tags:         [comma-separated lowercase tags for discoverability]
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# [Category Name] — [Prompt Title]

## Category
[Category Name]

<!-- Categories (pick one):
  - C1
  
-->

## Purpose
[1–3 sentences describing the business value. Start with a verb. Describe the key analysis outputs separated by commas. End with "— across **any Azure DevOps process template** without requiring structural changes."]

<!-- Example Purpose:
Analyze **Effort Efficiency by Task Type** to determine whether effort estimates are
**consistent, calibrated, and proportionate to complexity**. Produces per-task-type
**distribution statistics**, a **Consistency Score** per task type, an **Effort vs
Complexity Cross-Check**, **Estimation Anti-Pattern Detection**, and **Calibration
Recommendations** — across **any Azure DevOps process template** without requiring
structural changes.
-->

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test groups
- [Add any prompt-specific design principle, e.g., "**Executive-grade output**", "**One-page-per-sprint output**", "**Pre-filled + placeholder hybrid**"]
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|


### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|

<!-- Common optional parameters used across prompts:
| `capacityPerResourcePerSprint` | 60 | Assumed available capacity per resource per sprint (in effort-field units). |
| `overloadThresholdPct` | 80 | Utilization percentage above which a resource is flagged as at-risk. |
| `preparedBy` | `[Your Name]` | Name of the person preparing the report. |
| `reportDate` | Today's date | Date the report is generated. |
| `complexityThresholdPct` | 70 | Percentile threshold for complexity classification. |
| `cvWarningThreshold` | 0.5 | Coefficient of Variation threshold for estimation consistency. |
| `testingBenchmark` | 35 | Target testing effort percentage relative to dev effort. |
| `demoReadyThreshold` | 80 | Completion percentage above which a module is considered demo-ready. |
| `topGoalsCount` | 3 | Number of auto-generated goals to display. |
-->

### User Prompt


---

## Execution Instructions

### PRECHECK: Validate Required Parameters


---

### PHASE 1: Schema Discovery (MANDATORY FIRST STEP)


### PHASE 2: Data Retrieval


### PHASE 3: [Analysis Name]

