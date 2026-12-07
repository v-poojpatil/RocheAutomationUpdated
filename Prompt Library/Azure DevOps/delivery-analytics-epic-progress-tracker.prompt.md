---
description: "Delivery Analytics - Epic Progress & Completion Forecast (Universal): Process-agnostic Epic-level progress tracking, adaptive forecasting, and risk analysis across any ADO template."
agent: agent
---

<!--
  Prompt ID:    DA-003-U
  Category:     Delivery Analytics
  Tags:         epic-progress, forecast, completion, risk, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Delivery Analytics — Epic Progress & Completion Forecast (Universal)

## Category
Delivery Analytics

## Purpose
Provide a consolidated, **process-agnostic** view of top-level work item progress (Epic, Initiative, or equivalent), estimate remaining effort using adaptive field resolution, project completion dates based on velocity, and flag deliveries at risk — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **Zero hardcoded field names** — all fields resolved dynamically
- **No hierarchy assumptions** — traverses Parent/Child links at runtime
- **No state name assumptions** — maps states to normalized categories
- **No estimation method assumptions** — cascading fallback logic
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Description |
|-----------|-------------|
| `projectName` | Azure DevOps project name |
| `orgName` | Azure DevOps organization name |
| `TeamName` | Azure DevOps Team name — resolve from context or ask user |
| `epicIds` | Comma-separated IDs of the top-level items (Epics/Initiatives) to analyze |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `topLevelType` | Auto-detect | Top-level work item type (Epic, Initiative, Objective, etc.) |
| `leafLevelTypes` | Auto-detect | Execution-level types (User Story, PBI, Task, Bug, etc.) |
| `workItemHierarchy` | Auto-detect | Ordered list of hierarchy levels, e.g., `["Epic", "Feature", "User Story"]` |
| `effortFieldPriority` | `["StoryPoints", "Effort", "OriginalEstimate", "Count"]` | Ordered list — first available field wins |
| `stateCategoryMapping` | Auto-detect | Map of state names → `ToDo` / `InProgress` / `Done` |
| `targetDateField` | Auto-detect | Custom field for deadline (e.g., `Microsoft.VSTS.Scheduling.TargetDate`) |
| `chartType` | `bar` | `bar` / `stacked` / `line` |
| `showTargetLine` | `true` | Show time-elapsed target line on charts |

### User Prompt

Ask the user or use from context (Project Name, Organization Name, and Team Name):
> Please provide:
> 1. **Project Name** (required)
> 2. **Organization Name** (required)
> 3. **Team Name** (required — resolve from context or ask if unavailable)

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

Ask the user each time (do not use from context):
> 4. **Epic/Initiative IDs (Comma Separated)** (required)

Ask only if relevant:
> 5. **Any known overrides**: effort field, velocity, hierarchy, state mappings (optional)

---

## Execution Instructions

### PRECHECK: Validate Required Parameters

Before proceeding, confirm all mandatory parameters are resolved:

| Parameter | Status |
|-----------|--------|
| `projectName` | ✅ Resolved / ❌ Missing — ask user |
| `orgName` | ✅ Resolved / ❌ Missing — ask user |
| `TeamName` | ✅ Resolved / ❌ Missing — ask user |
| `epicIds` | ✅ Provided / ❌ Missing — ask user |

If any parameter is missing, prompt the user and **do not proceed** until all are resolved.

---

### PHASE 1: Schema Discovery (MANDATORY FIRST STEP)

Before executing any analysis, **detect the project's ADO schema dynamically**.

#### Step 1.1: Detect Work Item Types

Fetch the provided top-level items by ID and inspect related items in the project to enumerate the distinct work item types in use.

Deduplicate the discovered work item type values.

Classify discovered types into hierarchy levels:

| Classification | Likely Types |
|---------------|-------------|
| **Top-level** (Level 1) | Epic, Initiative, Objective, Theme |
| **Mid-level** (Level 2) | Feature, Requirement, Capability |
| **Mid-level** (Level 3) | User Story, Requirement |
| **Leaf-level** (Level 3) | Task, Bug |

If user provided `topLevelType` or `workItemHierarchy`, use those instead of auto-detection.

#### Step 1.2: Detect Available Effort Fields

Sample 5–10 work items of each leaf-level type. For each, check which effort fields are populated:

| Priority | Field Reference | Display Name |
|----------|----------------|-------------|
| 1 |  `Microsoft.VSTS.Scheduling.OriginalEstimate` | Original Estimate |
| 2 | `Microsoft.VSTS.Scheduling.Effort` | Effort |
| 3 |  `Microsoft.VSTS.Scheduling.StoryPoints` | Story Points |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across items. If none meet threshold, fall back to **work item count** and log a warning.

Record the selected field as `CONFIG.effortField` and the unit label as `CONFIG.effortUnit` (SP / Hours / Count).

#### Step 1.3: Detect State Model

Collect distinct `State` values observed across the leaf-level work items retrieved during traversal (or via a small sample lookup of leaf-level types).

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

If user provided `stateCategoryMapping`, use that instead. Log any unmapped states as warnings.

#### Step 1.4: Detect Target Date Field

Check leaf-level work items for date fields:
- `Microsoft.VSTS.Scheduling.TargetDate`
- `Microsoft.VSTS.Scheduling.FinishDate`
- `Microsoft.VSTS.Scheduling.DueDate`
- Any custom date field on the leaf-level type

If none found, set `CONFIG.targetDateField = null` and proceed without deadline variance analysis.

#### Step 1.5: Build Runtime Configuration

Assemble the resolved configuration:

```
CONFIG = {
  hierarchy: {
    level1: "{detected or provided top-level type}",
    level2: "{detected mid-level type or null}",
    level4: "{detected mid-level type or null}",
    level3: "{detected leaf-level type}"
  },
  effortField: "{best available field reference}",
  effortUnit: "SP | Hours | Count",
  effortFallbackChain: ["StoryPoints", "Effort", "OriginalEstimate", "Count"],
  stateMapping: {
    toDo: ["New", "Proposed", ...],
    inProgress: ["Active", "Committed", ...],
    done: ["Done", "Closed", ...]
  },
  targetDateField: "{detected or null}",
  iterationField: "System.IterationPath",
  velocitySource: "{Auto | Provided | Hybrid}",
  sprintDurationDays: {14},
  lookbackSprints: {6},
  staleSprints: {2}
}
```

**Output the CONFIG summary** so the user can see what was detected and override if needed.

---

### PHASE 2: Data Retrieval (Adaptive)

#### Step 2.1: Retrieve Top-Level Work Items

Fetch the top-level items for the provided `epicIds`, retrieving relevant fields for each:
- `CONFIG.targetDateField` value if it is not null

Sort results by Title for stable presentation.

#### Step 2.2: Traverse Hierarchy Dynamically

For each top-level item, traverse **Parent/Child links** recursively to find all leaf-level descendants, regardless of hierarchy depth or structure.:


### PHASE 3: Velocity Calculation (Adaptive)

#### Mode A: Auto (velocitySource = "Auto")

From completed sprints, calculate:

- For each of the completed sprints:
  - Sum `CONFIG.effortField` for all leaf-level items in `CONFIG.stateMapping.done` states within that sprint's iteration path
- **Average Velocity** = mean of sprint totals
- **Velocity Trend** = is velocity increasing, stable, or decreasing? (compare last 3 to prior 3)
- **Min / Max Velocity** = from the sprint totals (for confidence bands)

If fewer than 2 completed sprints available → switch to Hybrid mode automatically.

#### Mode C: Hybrid (velocitySource = "Hybrid")

- If historical data available (≥2 sprints) → use Auto calculation
- Else → estimate as `(total completed effort / number of elapsed sprints)` if any data exists
- Else → disable forecasting, show warning: "Insufficient data for velocity calculation"

Record the velocity source and value in output.

---

### PHASE 4: Progress & Forecast Calculation

#### Step 4.1: Per-Epic Progress Metrics

For each top-level item, compute:

| Metric | Formula |
|--------|---------|
| **Total Effort** | Sum of `CONFIG.effortField` across all leaf-level descendants |
| **Completed Effort** | Sum where normalized state = `Done` |
| **In-Progress Effort** | Sum where normalized state = `InProgress` |
| **ToDo Effort** | Sum where normalized state = `ToDo` |
| **Remaining Effort** | Total − Completed |
| **% Complete** | (Completed / Total) × 100 |
| **Item Count** | Total / Done / InProgress / ToDo counts |

If `Total Effort = 0` (no effort data at all) → report as "No effort data — using item count" and recalculate all metrics using item counts.

#### Step 4.2: Forecast Calculation

**Only if** velocity > 0:

**Sprint-based forecast** (with confidence band):
- **Optimistic** = Remaining Effort / Max(historical sprint velocities)
- **Expected** = Remaining Effort / Average Velocity
- **Pessimistic** = Remaining Effort / Min(historical sprint velocities)
- Round up to whole sprints

**Date-based forecast:**
- **Projected Completion Date** = Current Date + (Expected Remaining Sprints × `sprintDurationDays`)
- If `CONFIG.targetDateField` is not null and target date exists:
  - **Variance (days)** = Target Date − Projected Completion Date
  - Positive → ✅ Ahead of schedule
  - Negative → ⚠️ Behind schedule

**Handle partial sprint allocations:**
- If current sprint is in progress, prorate remaining capacity based on elapsed days

#### Step 4.3: Forecast Confidence Indicator

| Confidence | Condition |
|------------|-----------|
| 🟢 **High** | ≥4 sprints of velocity data, consistent velocity (CV < 30%), effort fields >80% populated |
| 🟡 **Medium** | 2–3 sprints of data, OR moderate velocity variance (CV 30–50%), OR effort fields 50–80% populated |
| 🔴 **Low** | <2 sprints, OR high variance (CV > 50%), OR effort fields <50% populated, OR using count fallback |

---

### PHASE 5: Risk Assessment (Multi-Factor)

Evaluate each top-level item against these conditions:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Projected completion date > target date | 🔴 **Critical** | `DEADLINE_MISS` |
| 2 | Required velocity > current velocity × 1.25 (25% gap) | 🟡 **At Risk** | `VELOCITY_GAP` |
| 3 | % Complete < 30% AND % time elapsed > 50% | 🔴 **Critical** | `LOW_PROGRESS` |
| 4 | No state changes in last `{staleSprints}` sprints | 🟡 **Stalled** | `STALLED` |
| 5 | Total effort increased >10% vs initial scope | 🟡 **Scope Creep** | `SCOPE_GROWTH` |
| 6 | % Complete ≥ 80% AND on track for deadline | 🟢 **On Track** | `ON_TRACK` |
| 7 | No target date AND no iteration data | ⚪ **Unassessed** | `NO_DATA` |

Assign the **highest severity** flag if multiple conditions match. List all active flags.

---

### PHASE 6: Advanced Insights

#### Insight 1: Velocity Gap Analysis

For each top-level item with a target date:
- **Required Velocity** = Remaining Effort / Remaining Sprints to deadline
- **Current Velocity** = calculated from PHASE 3
- **Gap** = Required − Current
- **Gap %** = (Gap / Current) × 100
- Flag if Gap % > 25%

#### Insight 2: Time Elapsed vs Work Completed

- **% Time Elapsed** = (Today − Created Date or Start Date) / (Target Date − Created Date) × 100
- **% Work Completed** = from PHASE 4
- **Efficiency Ratio** = % Work Completed / % Time Elapsed
  - \> 1.0 → ahead of pace
  - = 1.0 → on pace
  - < 1.0 → behind pace

#### Insight 3: Stale Work Detection

Flag leaf-level items where:
- Normalized state = `InProgress`
- `System.ChangedDate` older than (`staleSprints` × `sprintDurationDays`) days ago

Report: count and total effort of stale items per top-level item.

#### Insight 4: Scope Growth Detection

Compare current total effort to the effort snapshot from the earliest available data:
- If total effort increased by >10% → flag as scope growth
- Report: original scope estimate, current scope, delta, % change

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify and override:

| Setting | Resolved Value |
|---------|---------------|
| Process Template | {detected or "Unknown"} |
| Top-Level Type | {CONFIG.hierarchy.level1} |
| Mid-Level Type | {CONFIG.hierarchy.level2 or "N/A"} |
| Leaf-Level Type | {CONFIG.hierarchy.level3} |
| Effort Field | {CONFIG.effortField} ({CONFIG.effortUnit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Target Date Field | {CONFIG.targetDateField or "Not available"} |
| Velocity Source | {mode used} |
| Velocity Value | {value} {CONFIG.effortUnit}/sprint |
| Forecast Enabled | {yes/no + reason if no} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Progress Summary

| # | {Level 1 Type} | Total ({Unit}) | Done ({Unit}) | In Progress ({Unit}) | Remaining ({Unit}) | % Complete | Status |
|---|----------------|---------------|--------------|---------------------|-------------------|-----------|--------|

Column headers dynamically reflect `CONFIG.hierarchy.level1` and `CONFIG.effortUnit`.

---

### Table 2: Forecast & Variance

| {Level 1 Type} | Target Date | Projected Date | Variance (days) | Sprints Remaining (Opt / Exp / Pess) | Confidence |
|----------------|-------------|----------------|-----------------|--------------------------------------|-----------|

- If `CONFIG.targetDateField = null` → omit Target Date and Variance columns; show note: "ℹ️ No target date field detected"
---

### Table 3: Risk Breakdown

| {Level 1 Type} | Risk Level | Active Flags | Key Factor | Recommended Action |
|----------------|-----------|-------------|-----------|-------------------|

Recommended actions by flag:
- `DEADLINE_MISS` → "Consider scope reduction or deadline extension"
- `VELOCITY_GAP` → "Increase capacity or re-prioritize backlog"
- `LOW_PROGRESS` → "Escalate — delivery fundamentally at risk"
- `STALLED` → "Investigate blockers, reassign or unblock"
- `SCOPE_GROWTH` → "Freeze scope or renegotiate timeline"
- `NO_DATA` → "Add target dates and iteration assignments"

---

### Table 4: State Distribution

| {Level 1 Type} | ToDo (items / {Unit}) | InProgress (items / {Unit}) | Done (items / {Unit}) | Total Items | Completion Rate |
|----------------|----------------------|----------------------------|----------------------|------------|----------------|

---

### Table 5: Advanced Insights

| {Level 1 Type} | Velocity Gap (%) | Efficiency Ratio | Stale Items (count / {Unit}) | Scope Change (%) |
|----------------|-----------------|------------------|-----------------------------|----|

---

## Visualization Requirements

### Chart: Progress Overview

- **Type**: `{chartType}` (default: horizontal stacked bar)
- **Y-axis**: Top-level item names
- **X-axis**: Percentage (0–100%)
- **Segments**: Done (green) | InProgress (amber) | ToDo (gray)
- **Target line**: If `showTargetLine = true`, draw vertical line at `% time elapsed` for each item
- **Title**: "{CONFIG.hierarchy.level1} Progress Overview — {projectName}"

If Python/matplotlib available → generate as PNG.
Otherwise → present as formatted text table with bar indicators (e.g., `████████░░░░ 67%`).

---

### Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\epic-progress-tracker.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

#### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

#### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall health indicator (colored badge)
- Summary KPI cards: Total Epics | Total Leaf Items | Overall % Complete | Avg Velocity | Forecast Confidence

**2. Global Filter Bar** (applies to all sections below)
- **Epic Filter**: Multi-select dropdown — filter by specific epic(s). Default: all selected
- **Risk Level Filter**: Checkboxes — Critical / At Risk / Stalled / On Track / Unassessed. Default: all checked
- **State Filter**: Checkboxes — ToDo / InProgress / Done. Default: all checked
- **Completion Range**: Min–Max slider (0–100%) to filter epics by % complete

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Progress Overview**
- Horizontal stacked bar chart (Done=green / InProgress=amber / ToDo=gray) per epic
- Target line overlay if `showTargetLine = true` and time-elapsed % is available
- Tooltip on hover showing exact values and percentages
- Table below chart with columns from Table 1 (Progress Summary)

**4. Section: Forecast & Variance**
- Grouped bar chart: Optimistic / Expected / Pessimistic sprints remaining per epic
- If target dates exist: timeline chart showing target date vs projected date per epic (horizontal lollipop or Gantt-style)
- Variance displayed with color coding: green (ahead), red (behind), gray (no target)
- Table below with columns from Table 2

**5. Section: Risk Dashboard**
- Risk heatmap grid: epics on Y-axis, risk factors on X-axis, colored cells (🟢🟡🔴⚪)
- Risk summary cards: count of Critical / At Risk / Stalled / On Track items
- Table below with columns from Table 3 (Risk Breakdown)

**6. Section: State Distribution**
- Donut chart showing aggregate ToDo / InProgress / Done breakdown (effort-weighted)
- Per-epic mini donut or segmented bar for individual breakdowns
- Table below with columns from Table 4

**7. Section: Advanced Insights**
- Velocity Gap: bar chart showing current vs required velocity per epic
- Efficiency Ratio: scatter plot (x = % time elapsed, y = % work completed) with diagonal pace line
- Stale work: highlighted table rows for items with no changes in `{staleSprints}` sprints
- Scope Growth: before/after bar comparison per epic
- Table below with columns from Table 5

**8. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red=critical, amber=warning, green=positive)
- Each card shows: title, description, affected epic(s), recommended action
- Cards are also filterable by the global filters

**9. Section: Data Quality Report**
- Compact table with all Data Quality metrics
- Color-coded confidence badge

#### Filter Implementation Requirements

```
Filters must:
1. Be rendered at the top of the page in a sticky/collapsible bar
2. Apply instantly via JavaScript (no server round-trips)
3. Update all charts (via Chart.js .update()), tables (via row visibility toggle), 
   and KPI cards (via recalculation from filtered dataset)
4. Show a "Showing X of Y epics" counter that updates with filters
5. Include a "Reset Filters" button to restore defaults
6. Persist filter state in the URL hash (so refreshing keeps filters)
```

#### Styling Requirements
- Clean, professional design with a cohesive color palette
- Responsive layout (works on 1024px+ screens)
- Sticky header with filter bar
- Collapsible sections (click section header to expand/collapse)
- Hover effects on table rows
- Smooth transitions on filter changes
- Print-friendly: `@media print` styles that expand all sections and hide filters

#### Data Embedding

Embed ALL analysis data in a single `const DATA = {...}` object containing:
- `config`: resolved schema configuration from Phase 1
- `epics`: array of epic objects with all progress metrics, forecasts, risk flags
- `velocity`: velocity data (avg, min, max, trend, per-sprint history)
- `stateDistribution`: aggregate and per-epic state breakdowns
- `insights`: array of insight objects with type, severity, description, affected epics
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint duration

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data | Disable forecasting; log: "⚠️ No iteration data — forecast unavailable, showing static progress only" |
| No velocity data (< 2 sprints) | If `velocityOverride` provided → use it; else disable forecast; log: "⚠️ Insufficient velocity data" |
| No target date field | Skip variance analysis; log: "ℹ️ No target date field — deadline variance unavailable" |
| Unknown/unmapped states | Classify as `ToDo` by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Empty hierarchy (no children) | Report top-level item with 0 effort; log: "⚠️ No child items found for {item}" |
| Mixed effort fields across items | Use primary detected field; count nulls; report population % |
| Hierarchy levels missing | Skip absent level, traverse directly; log: "ℹ️ Level 2 ({type}) not found — traversing Level 1 → Level 3 directly" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Total top-level items analyzed | {count} |
| Total leaf-level items analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Items using fallback effort | {count} ({%}) |
| Unmapped states encountered | {list or "None"} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **At-Risk Deliveries** — Top-level items projected to miss their target dates, with gap severity
2. **Stalled Work** — Items with no progress in the last `{staleSprints}` sprints, with effort at risk
3. **Velocity Gap** — Items requiring higher velocity than current average, with gap magnitude
4. **Scope Growth** — Items where total effort has grown, with % change
5. **Efficiency Outliers** — Items significantly ahead or behind pace (Efficiency Ratio)
6. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Scope reduction candidates (which items to descope)
   - Resource reallocation suggestions (where to shift capacity)
   - Deadline renegotiation needs (which targets are unrealistic)
   - Blocker resolution priorities (stalled items requiring intervention)

---

## Configuration Guide

### Process Template Mappings

Below are example configurations for common ADO process templates. Users can provide these as overrides or let auto-detection handle them.

#### Scrum

```
topLevelType: "Epic"
workItemHierarchy: ["Epic", "Feature", "Product Backlog Item"]
leafLevelTypes: ["Product Backlog Item", "Bug"]
effortFieldPriority: ["Effort", "StoryPoints", "OriginalEstimate", "Count"]
stateCategoryMapping:
  toDo: ["New", "Approved"]
  inProgress: ["Committed", "Done"]  # Note: "Done" in Scrum can mean "in sprint" depending on config
  done: ["Done", "Removed"]
```

#### Agile

```
topLevelType: "Epic"
workItemHierarchy: ["Epic", "Feature", "User Story"]
leafLevelTypes: ["User Story", "Bug", "Task"]
effortFieldPriority: ["StoryPoints", "Effort", "OriginalEstimate", "Count"]
stateCategoryMapping:
  toDo: ["New"]
  inProgress: ["Active", "Resolved"]
  done: ["Closed", "Removed"]
```

#### CMMI

```
topLevelType: "Epic"
workItemHierarchy: ["Epic", "Feature", "Requirement"]
leafLevelTypes: ["Requirement", "Bug", "Task"]
effortFieldPriority: ["OriginalEstimate", "StoryPoints", "Effort", "Count"]
stateCategoryMapping:
  toDo: ["Proposed"]
  inProgress: ["Active", "Resolved"]
  done: ["Closed"]
```

#### Custom (Hours-based, no Story Points)

```
topLevelType: "Epic"
workItemHierarchy: ["Epic", "Feature", "User Story", "Task"]
leafLevelTypes: ["Task"]
effortFieldPriority: ["OriginalEstimate", "Count"]
stateCategoryMapping:
  toDo: ["Open", "New"]
  inProgress: ["In Progress", "Active"]
  done: ["Completed", "Closed"]
targetDateField: "Custom.Deadline"
```
