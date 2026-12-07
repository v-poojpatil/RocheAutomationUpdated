---
description: "[CATEGORY] - [Prompt Title]: Process-agnostic, [brief one-line description of what this prompt achieves — include key analysis outputs and coverage] across any ADO template."
agent: agent
---

<!--
  ╔══════════════════════════════════════════════════════════════════╗
  ║  AZURE DEVOPS MCP — PROMPT TEMPLATE v2.0                       ║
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
    DA   = Delivery Analytics
    DOI  = Delivery Optimization Insights
    QR   = Quality & Risk Analysis
    RM   = Resource Management
    RMI  = Risk Management Insights
    RV   = Reporting & Visualization
    SCI  = Scope & Complexity Insights
    SER  = Stakeholder & Executive Reporting
    SI   = Sprint & Iteration Insights
    ST   = Schedule & Timeline Insights
    WM   = Work Item Management

  File Naming Convention:
    {category-prefix}-{descriptive-name}.prompt.md
    Examples:
      delivery-analytics-velocity-trend.prompt.md
      risk-mgmt-epic-risk-scorecard.prompt.md
      stakeholder-weekly-status-report.prompt.md
      scope-complexity-story-complexity-distribution.prompt.md

  CRITICAL RULES — All prompts MUST follow these:
    1. NO explicit MCP tool names anywhere in the prompt
    2. NO WIQL or SQL query syntax
    3. TeamName is MANDATORY — resolve from context or ask user if missing
    4. NO hardcoded field names, state names, or hierarchy types
    5. Process-agnostic — must work with Scrum, Agile, CMMI, or Custom templates
    6. 3-phase execution: Schema Discovery → Data Retrieval → Analysis
    7. Query pagination: max 50 IDs per query call, paginate with ID > lastId
    8. Batch fetch limit: max 200 IDs per batch retrieval call
    9. Task-type detection: cascading Discipline → Activity/TaskType → Title/Description
    10. Output: markdown tables + interactive HTML dashboard with Chart.js 4.x CDN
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
  - Delivery Analytics
  - Delivery Optimization Insights
  - Quality & Risk Analysis
  - Resource Management
  - Risk Management Insights
  - Reporting & Visualization
  - Scope & Complexity Insights
  - Stakeholder & Executive Reporting
  - Sprint & Iteration Insights
  - Schedule & Timeline Insights
  - Work Item Management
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
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. [Add minimum sprint guidance if applicable, e.g., "Minimum 2 sprints recommended for trend analysis."] |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope. If omitted, all Epics in the specified sprints are included. |
| [Add prompt-specific optional params with sensible defaults] | [default] | [description] |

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

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for [Prompt Title].
> List the sprint names separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope; blank for all Epics in the sprints)
> - [Any other optional params relevant to this prompt]

---

## Execution Instructions

### PRECHECK: Validate Required Parameters

Before proceeding, confirm all mandatory parameters are resolved:

| Parameter | Status |
|-----------|--------|
| `projectName` | ✅ Resolved / ❌ Missing — ask user |
| `orgName` | ✅ Resolved / ❌ Missing — ask user |
| `TeamName` | ✅ Resolved / ❌ Missing — ask user |
| `iterationScope` | ✅ Provided / ❌ Missing — ask user |

If any parameter is missing, prompt the user and **do not proceed** until all are resolved.

---

### PHASE 1: Schema Discovery (MANDATORY FIRST STEP)

Before executing any analysis, **detect the project's ADO schema dynamically**.

#### Step 1.1: Detect Work Item Types & Hierarchy

Retrieve a sample of work items from the project to discover the distinct work item types, hierarchy levels, and iteration structure in use.

Classify discovered types:

| Classification | Likely Types |
|---------------|-------------|
| **Top-level** (Level 1) | Epic, Initiative, Objective, Theme |
| **Mid-level** (Level 2) | Feature, Requirement, Capability |
| **Execution-level** (Level 3) | User Story, Product Backlog Item, Requirement |
| **Leaf-level** (Level 4) | Task, Bug |

Determine:
- **Epic-level type** — the top-level grouping type (typically Epic)
- **Feature-level type** — the mid-level grouping type (typically Feature)
- **Story-level type** — the execution-level work item (typically User Story or Product Backlog Item)
- **Leaf-level type** — the child task type where effort is tracked (typically Task)

<!-- Add if bug analysis is needed:
- **Bug type** — the defect tracking work item type (typically Bug)
-->

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level (Task) items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Original Estimate | Original Estimate (hours) |
| 2 | Effort | Effort (points) |
| 3 | Story Points | Story Points |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

Record as `CONFIG.effortField` and `CONFIG.effortUnit`.

<!-- Add if actual/remaining effort tracking is needed:
Additionally, detect if **Completed Work** and **Remaining Work** fields are populated
on leaf-level items — these provide actual vs planned variance data.
-->

#### Step 1.3: Detect State Model

Collect distinct State values observed across story-level and leaf-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

<!-- Add if bug-specific state mapping is needed:
For bug work items, additionally map:
| **New** | New, Proposed, Open |
| **Active** | Active, In Progress, Investigation |
| **Resolved** | Resolved, Fixed, Testing, Verified |
| **Closed** | Closed, Done, Completed |
-->

Log any unmapped states as warnings.

#### Step 1.4: Detect Task Type Categories

Determine task-type categories using a **cascading detection strategy**. Try each method in priority order and use the **first method that achieves ≥50% population rate** across sampled leaf-level items:

**Method 1 — Discipline Field (highest priority)**

Check if sampled leaf-level items have a populated `Discipline` field. If ≥50% of sampled items have a non-empty Discipline value:
- Use the distinct Discipline values as task-type categories directly (e.g., Development, Testing, Configuration, Documentation)
- Record `CONFIG.taskTypeSource = "Discipline"`

**Method 2 — Activity / Task Type Field**

If Discipline is unavailable or below threshold, check for a populated `Activity` or custom `Task Type` field. If ≥50% of sampled items have a non-empty value:
- Use the distinct field values as task-type categories directly
- Record `CONFIG.taskTypeSource = "Activity"` or `CONFIG.taskTypeSource = "TaskType"`

**Method 3 — Infer from Title / Description (fallback)**

If neither dedicated field is available, infer task-type from work item Title (and Description if accessible) using keyword matching:

| Category | Title/Description Patterns (case-insensitive) |
|----------|-----------------------------------------------|
| **Configuration** | config, setup, configure, environment, infrastructure |
| **Development** | develop, implement, code, build, create, custom dev |
| **Testing** | test, QA, verify, validate, UAT, regression |
| **Integration** | integrate, deploy, release, merge, API, connect |
| **Documentation** | document, wiki, guide, readme |
| **Other** | anything not matching above |

- Record `CONFIG.taskTypeSource = "Inferred (Title/Description)"`

**Post-detection:** Record the detected categories and their item counts. If the selected method yields <30% classification coverage, fall back to treating all items as "General" and log a warning.

**Dev vs Test Classification:**

Classify each detected task-type category into a Dev or Test group:

| Group | Typical Categories |
|-------|-------------------|
| **Dev** | Configuration, Development, Custom, Integration, Documentation, Other |
| **Test** | Testing, QA, Verification, Validation, UAT |

Record as `CONFIG.devCategories` and `CONFIG.testCategories`.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based).

<!-- Add if specific sprint identification is needed (e.g., reporting prompts):
Identify:
- **Reporting Sprint** — the last chronological sprint in the user-provided list
- **Prior Sprint** — the second-to-last sprint (for trend comparison)
- **Sprint elapsed percentage** — if reporting sprint is in progress
-->

#### Step 1.6: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  epicLevelType: "{detected type, e.g., Epic}",
  featureLevelType: "{detected type, e.g., Feature}",
  storyLevelType: "{detected type, e.g., User Story}",
  leafLevelType: "{detected type, e.g., Task}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type}",
    level3: "{execution-level type}",
    level4: "{leaf-level type}"
  },
  effortField: "{best available field}",
  effortUnit: "Hours | SP | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  taskTypeSource: "{Discipline | Activity | TaskType | Inferred (Title/Description)}",
  taskTypeCategories: ["{detected categories}"],
  taskTypeCoverage: "{%}",
  devCategories: ["{Dev group categories}"],
  testCategories: ["{Test group categories}"],
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  sprintDurationDays: {days},
  epicIds: ["{user-provided Epic IDs or 'All'}"],
  teamName: "{resolved Team name}"
  // [Add prompt-specific config fields here]
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (Task) work items across the sprints in `iterationScope`, filtered by the project.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration scope, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — task description (for type inference if needed)
- Work Item Type — for classification
- State — current state
- Effort field (as detected in Phase 1) — effort value
- Iteration Path — sprint assignment
- Area Path — component/module
- Assigned To — resource identity
- Parent — for Story/Feature/Epic ancestry mapping
- Discipline / Activity / Task Type — if detected in Phase 1 Step 1.4
- Tags — supplementary classification

<!-- Add additional fields as needed by the prompt:
- Created Date — when item was created
- Closed Date — when item was closed
- Changed Date — last modification
- Completed Work — actual effort logged (hours)
- Remaining Work — remaining effort (hours)
- Severity — for bugs
-->

#### Step 2.2: Classify Task Types

For each leaf-level work item, assign a task-type category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.taskTypeSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title using the category patterns from Step 1.4.

Also classify each task into the **Dev or Test group** based on `CONFIG.devCategories` / `CONFIG.testCategories`.

#### Step 2.3: Traverse Hierarchy to Stories, Features & Epics

For each leaf-level work item, resolve the parent chain:
- **Story** — the direct parent (execution-level ancestor). Cache all parent lookups to avoid redundant calls.
- **Feature** — walk up from Story via Parent field. Cache lookups.
- **Epic** — walk up from Feature via Parent field. Cache lookups.

If `epicIds` was provided, discard tasks whose resolved Epic ID is not in the list.

If the Parent field is empty at any level, label as "Unknown Story" / "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.4: Retrieve Epic, Feature & Story Metadata

For each unique Epic, Feature, and Story discovered, fetch:
- Title — display name
- Work Item Type — for type confirmation
- State — current state

Cache to avoid redundant lookups.

#### Step 2.5: Build Aggregated Datasets

<!-- Describe the prompt-specific data structures needed for analysis.
Follow this pattern:

**Task-Level Dataset:**
```
{
  taskId, taskTitle, taskType, devOrTest,
  effort, sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, normalizedState, areaPath
}
```

**Per-Sprint Aggregation:**
```
{
  sprint, sprintIndex, startDate, endDate,
  totalEffort, taskCount, storyCount, featureCount, epicCount,
  resourceCount, devEffort, testEffort, devTestRatio
  // [Add prompt-specific aggregation fields]
}
```
-->

[Define the data structures that will feed into Phase 3 analysis.]

---

### PHASE 3: [Analysis Name]

<!-- This is the core analysis phase. Structure as sequential steps.
Each step should produce a specific output table or analysis component. -->

#### Step 3.1: [First Analysis Step]

[Describe the calculation, logic, or transformation.]

<!-- Follow this pattern for each step:
- Describe the input data (which aggregated dataset from Step 2.5)
- Describe the computation / algorithm
- Define thresholds and classification rules
- Specify the output format (table columns, data structure)
-->

#### Step 3.2: [Second Analysis Step]

[Continue with additional analysis steps as needed.]

#### Step 3.N: Risk Assessment

<!-- Every prompt should end with a Risk Assessment step.
Standard format is 12 indicators with 3 tiers: -->

Evaluate overall risk:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | [Critical condition 1] | 🔴 Critical | `FLAG_NAME_1` |
| 2 | [Critical condition 2] | 🔴 Critical | `FLAG_NAME_2` |
| 3 | [Critical condition 3] | 🔴 Critical | `FLAG_NAME_3` |
| 4 | [Critical condition 4] | 🔴 Critical | `FLAG_NAME_4` |
| 5 | [At-risk condition 1] | 🟡 At Risk | `FLAG_NAME_5` |
| 6 | [At-risk condition 2] | 🟡 At Risk | `FLAG_NAME_6` |
| 7 | [At-risk condition 3] | 🟡 At Risk | `FLAG_NAME_7` |
| 8 | [At-risk condition 4] | 🟡 At Risk | `FLAG_NAME_8` |
| 9 | [At-risk condition 5] | 🟡 At Risk | `FLAG_NAME_9` |
| 10 | [Healthy condition 1] | 🟢 Healthy | `FLAG_NAME_10` |
| 11 | [Healthy condition 2] | 🟢 Healthy | `FLAG_NAME_11` |
| 12 | [Healthy condition 3] | 🟢 Healthy | `FLAG_NAME_12` |

---

## Output Format

> **PRIMARY OUTPUT**: [Describe the main output format — e.g., "Generate markdown tables with analysis results." or "Generate one complete cheat sheet per sprint." or "Generate a pre-filled status report with placeholders for manual input."]

### Schema Summary

| Setting | Value |
|---------|-------|
| Project | {projectName} ({orgName}) |
| Team | {TeamName} |
| Iteration Scope | {sprint list} |
| Effort Field | {field} ({unit}) |
| Task Type Source | {source} |
| [Add prompt-specific settings] | {value} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

<!-- Define output tables. Aim for ~10 tables.
Use this format for each table: -->

### Table 1: [Table Name]

| Column A | Column B | Column C | Metric | Status |
|----------|----------|----------|--------|--------|
| {value} | {value} | {value} | {value} | 🟢/🟡/🔴 |

### Table 2: [Table Name]

[Continue for all output tables...]

### Table 10: Risk Assessment

| # | Indicator | Value | Status |
|---|-----------|-------|--------|
| 1–12 | {indicators per Step 3.N} | {value} | 🔴/🟡/🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\[descriptive-name].html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

<!-- Define 12 sections for the HTML dashboard.
Standard sections include: -->

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: [List 6–8 key metrics as KPI cards]

**2. Global Filter Bar** (applies to all sections below)
<!-- Define exactly 5 global filters. Common filter patterns: -->
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **[Filter 4]**: [Checkboxes or multi-select — describe filter]. Default: [default]
- **[Filter 5]**: [Checkboxes or multi-select — describe filter]. Default: [default]

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: [First Visualization]**
- [Chart type]: [Description of what the chart shows]
- [Additional chart or sub-visualization]
- Table below with columns from Table [N]

**4. Section: [Second Visualization]**
- [Continue for sections 4–11...]

**11. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Actionable recommendations

**12. Section: Data Quality Report**
- Compact table with all Data Quality metrics
- Color-coded confidence badge

### Filter Implementation Requirements

```
Filters must:
1. Be rendered at the top of the page in a sticky/collapsible bar
2. Apply instantly via JavaScript (no server round-trips)
3. Update all charts (via Chart.js .update()), tables (via row visibility toggle),
   and KPI cards (via recalculation from filtered dataset)
4. Show a "Viewing: {filterSummary}" counter
5. Include a "Reset Filters" button to restore defaults
6. Persist filter state in the URL hash (so refreshing keeps filters)
```

### Styling Requirements
- Clean, professional design
- Responsive layout (works on 1024px+ screens)
- Sticky header with filter bar
- Collapsible sections (click section header to expand/collapse)
- Hover effects on table rows and chart elements
- Smooth transitions on filter changes
- **Print layout**: `@media print` styles with clean section breaks
- Print-friendly: Hide filters, expand relevant sections, use print-safe colors

### Chart Rendering Requirements
Every Chart.js chart in the dashboard **must** include:
- **Chart title** — descriptive title above the chart
- **Axis labels** — labeled x-axis and y-axis with units where applicable
- **Legend** — visible legend identifying each data series
- **Tooltips** — interactive tooltips showing exact values on hover
- **Color scheme** — consistent color palette across all charts; use `borderColor` and `backgroundColor` on datasets
- **Data validation** — chart data arrays must match the corresponding source metrics table; no fabricated data points

### Data Embedding

Embed ALL analysis data in a single `const DATA = {...}` object containing:
- `config`: resolved schema configuration from Phase 1
- [List all data sections that need to be embedded for the dashboard to function]
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, team name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy." |
| No iteration data on items | Cannot generate sprint-based analysis; log: "⚠️ No iteration data — sprint-based analysis requires sprint assignments." |
| No Assigned To on tasks | Skip resource-related analysis; log: "⚠️ No resource assignments — resource analysis not available." |
| Task type classification < 30% | Skip Dev:Test ratio and related analysis; log: "⚠️ Task type classification insufficient — Dev:Test analysis not available." |
| No Parent links on tasks | Cannot resolve hierarchy; show flat task list; log: "⚠️ No Parent links — hierarchy-based grouping not available." |
| Only 1 sprint provided | Skip trend/comparison analysis; log: "ℹ️ Single sprint — trend analysis requires at least 2 sprints." |
| Sprint has 0 tasks | Generate empty section; log: "ℹ️ {sprint} has no tasks assigned." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo." |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs." |
| [Add prompt-specific error conditions] | [Behavior] |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Team | {TeamName} |
| Epic scope | {Epic IDs or "All"} |
| Epics analyzed | {count} ({names}) |
| Features analyzed | {count} |
| Stories analyzed | {count} |
| Tasks analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} (across tasks) |
| Task type source | {Discipline / Activity / TaskType / Inferred} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Dev categories | {list} |
| Test categories | {list} |
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} |
| [Add prompt-specific quality metrics] | {value} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables and analysis, provide:

<!-- Generate 5–7 numbered insights. Each should follow this pattern:
1. **[Topic]** — "[Observation with data]. {Assessment}."
-->

1. **[Insight 1 Topic]** — "[Data-driven observation]. {Assessment and implication}."
2. **[Insight 2 Topic]** — "[Data-driven observation]. {Assessment and implication}."
3. **[Insight 3 Topic]** — "[Data-driven observation]. {Assessment and implication}."
4. **[Insight 4 Topic]** — "[Data-driven observation]. {Assessment and implication}."
5. **[Insight 5 Topic]** — "[Data-driven observation]. {Assessment and implication}."
6. **[Insight 6 Topic]** — "[Data-driven observation]. {Assessment and implication}."
7. **Top 3 Actions** — "(1) {action1} (impact: {impact1}), (2) {action2} (impact: {impact2}), (3) {action3} (impact: {impact3})."
