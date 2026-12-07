---
description: "Schedule & Timeline - Feature Delivery Timeline (Gantt): Process-agnostic Feature-level start/end sprint derivation from leaf-level task data, effort-density Gantt timeline construction, scheduling risk detection, sprint load profiling, and resource overlap analysis across any ADO template."
agent: agent
---

<!--
  Prompt ID:    ST-001-U
  Category:     Schedule & Timeline Insights
  Tags:         gantt, feature-timeline, schedule, delivery, sprint-mapping, effort-density, load-balance, scheduling-risk, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Schedule & Timeline — Feature Delivery Timeline (Gantt)

## Category
Schedule & Timeline Insights

## Purpose
Derive each Feature's effective start and end sprint from its descendant leaf-level work items, build an **effort-density Gantt timeline** across the sprint horizon, compute sprint-level load profiles, detect scheduling risks (late-starting Features, long-span Features, single-sprint overloads, effort concentration imbalances, resource contention), and generate per-Epic groupings for delivery planning — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive resource detection** — extracts resource identity from AssignedTo with parent fallback
- **Multi-dimensional scheduling analysis** — combines timeline span, effort density, load balance, and resource overlap
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`). User must explicitly provide this value every time. The full sprint range defines the project timeline for Gantt construction. |
| `epicIds` | **Always ask user** | Comma-separated Epic IDs to scope analysis (e.g., `2502, 2503, 2505`). User must explicitly provide this value every time. Only Features under these Epics will be included in the timeline. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `effortDensityThresholds` | Light: 1–8, Medium: 9–20, Heavy: 21–40, Critical: 41+ | Customizable hour ranges for effort density classification |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations or Epics were mentioned earlier):
> Please provide:
> 1. **Sprints to analyze** — list all sprint names in the project timeline, separated by commas.
>    The full range defines the Gantt timeline horizon.
>    Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`
> 2. **Epic IDs** — comma-separated list of Epic work item IDs to scope the analysis.
>    Example: `2502, 2503, 2505`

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
- **Epic-level type** — the top-level parent for grouping (typically Epic)
- **Feature-level type** — the mid-level work item type forming Gantt rows (typically Feature)
- **Leaf-level type** — where effort is tracked in hours (typically Task)

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Original Estimate | Original Estimate (hours) |
| 2 | Effort | Effort (points) |
| 3 | Story Points | Story Points |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

Record as `CONFIG.effortField` and `CONFIG.effortUnit`.

#### Step 1.3: Detect State Model

Collect distinct State values observed across leaf-level and mid-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

Log any unmapped states as warnings.

#### Step 1.4: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path (e.g., `Sprint 1` → `ProjectName\Sprint 1`).

Assign each sprint a **sequential index** (1-based) for timeline positioning. Record:
- `CONFIG.totalSprintCount` — total sprints in scope
- `CONFIG.sprintDates` — start/end dates per sprint
- `CONFIG.sprintIndices` — name → index mapping
- `CONFIG.timelineMidpoint` — ceil(totalSprintCount / 2), for late-start detection

Classify sprints as completed (end date < today), in-progress (start ≤ today ≤ end), or future (start > today).

#### Step 1.5: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  epicLevelType: "{detected type, e.g., Epic}",
  featureLevelType: "{detected type, e.g., Feature}",
  leafLevelType: "{detected type, e.g., Task}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type}",
    level3: "{execution-level type or null}",
    level4: "{leaf-level type}"
  },
  effortField: "{best available field}",
  effortUnit: "Hours | SP | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  sprintDates: { "{Sprint 1}": { start: "...", end: "..." }, ... },
  totalSprintCount: {count},
  timelineMidpoint: {index},
  completedSprints: {count},
  currentSprint: "{name or null}",
  futureSprints: {count},
  epicIds: ["{user-provided Epic IDs}"],
  effortDensityThresholds: { light: [1,8], medium: [9,20], heavy: [21,40], critical: [41,Infinity] }
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (effort-bearing) work items across the sprints in `iterationScope`, filtered by the project and scoped to the user-provided `epicIds` (via hierarchy traversal).

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration scope, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — work item description
- Work Item Type — for classification
- State — current state
- Effort field (as detected in Phase 1) — effort value
- Iteration Path — sprint assignment
- Assigned To — resource identity
- Area Path — component/module
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created
- Changed Date — last modification

#### Step 2.2: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.
- **Parent Story** — the immediate execution-level parent (if present between Feature and Task)

Discard items whose resolved Epic ID is not in the user-provided `epicIds` list.

If the Parent field is empty or leads to a different project, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.3: Extract Resource Names

For each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If `AssignedTo` is empty, fall back to the parent work item's `AssignedTo`
3. If still empty, label as "Unassigned"

Normalize resource names to consistent display format (e.g., "First Last").

#### Step 2.4: Map Sprint Indices

For each leaf-level item, resolve its Iteration Path to the sprint index from `CONFIG.sprintIndices`.

#### Step 2.5: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, areaPath}` records.

---

### PHASE 3: Feature Timeline & Gantt Construction

For each detected Feature, aggregate its descendant leaf-level items and build timeline data.

#### Step 3.1: Feature Timeline Span

| Metric | Formula |
|--------|---------|
| **Start Sprint** | Lowest sprint index among the Feature's leaf items |
| **End Sprint** | Highest sprint index among the Feature's leaf items |
| **Span (sprints)** | End Sprint Index − Start Sprint Index + 1 |
| **Sprint Range** | "{Start Sprint Name} → {End Sprint Name}" |
| **Is Full-Span** | true if Span = `CONFIG.totalSprintCount` |

#### Step 3.2: Effort per Cell (Feature × Sprint)

For each Feature × Sprint combination, compute:

| Metric | Formula |
|--------|---------|
| **Cell Effort** | Sum of effort for all leaf items under this Feature assigned to this sprint |
| **Cell Item Count** | Count of leaf items in this Feature × Sprint cell |
| **Cell Resources** | Distinct resources working on this Feature in this sprint |

#### Step 3.3: Effort Density Classification

Classify each cell's effort level using the configured thresholds:

| Density | Range (default) | Indicator |
|---------|----------------|-----------|
| **None** | 0 | `·` (empty) |
| **Light** | 1–8 {unit} | `░` Light |
| **Medium** | 9–20 {unit} | `▒` Medium |
| **Heavy** | 21–40 {unit} | `▓` Heavy |
| **Critical** | 41+ {unit} | `█` Critical |

Display as: density indicator + numeric value (e.g., `▓ 32`).

#### Step 3.4: Feature Effort Summary

| Metric | Formula |
|--------|---------|
| **Total Effort** | Sum of effort across all sprints for the Feature |
| **Average Effort per Sprint** | Total Effort / Span |
| **Peak Sprint** | Sprint with the highest effort for this Feature |
| **Peak Effort** | Effort in the peak sprint |
| **Concentration Ratio** | Peak Effort / Total Effort |
| **Effort Distribution** | Front-heavy (>60% in first half) / Balanced / Back-heavy (>60% in second half) |

#### Step 3.5: Feature Completion Status

| Metric | Formula |
|--------|---------|
| **Total Items** | Count of leaf items under this Feature |
| **Done Items** | Items with normalized state = Done |
| **Completion %** | (Done / Total) × 100 |
| **Remaining Effort** | Effort of non-Done items |

#### Step 3.6: Feature Resource Profile

| Metric | Formula |
|--------|---------|
| **Resource Count** | Distinct resources contributing to this Feature |
| **Resource List** | Names of all contributing resources |
| **Primary Resource** | Resource with the most effort on this Feature |
| **Primary Resource %** | (Primary Resource Effort / Total Effort) × 100 |

---

### PHASE 4: Scheduling Risk & Load Analysis

#### Analysis 4.1: Late-Start Features

Identify Features whose Start Sprint index > `CONFIG.timelineMidpoint`:
- These Features begin in the second half of the timeline with limited delivery runway
- Flag: ⚠️ "Late start — begins in {sprint} ({remaining} sprints remaining) with {effort} {unit} effort"
- Calculate: remaining sprints vs effort-to-velocity ratio to assess feasibility

#### Analysis 4.2: Long-Span Features

Calculate the **median span** across all Features. Flag Features whose span exceeds median + 1:
- Extended span implies higher coordination overhead and integration risk
- Flag: ⚠️ "Long span — {span} sprints (median is {median}) — coordination overhead risk"
- Identify: how many resources are involved across the span

#### Analysis 4.3: Single-Sprint Overload

Identify any Feature × Sprint cell where effort exceeds the **critical threshold** (default: 41+ {unit}):
- Risk of sprint capacity breach for that Feature
- Flag: ⚠️ "Sprint overload — {effort} {unit} in {sprint} for {Feature}"
- Cross-reference: total sprint load to assess combined impact

#### Analysis 4.4: Effort Concentration Risk

For each Feature, evaluate if effort is unevenly distributed:
- **Concentration Ratio > 0.60** → ⚠️ "Effort concentrated — {ratio}% in {peak sprint}"
- **Front-heavy** (>60% in first half of span) → "Front-loaded — monitor early delivery quality"
- **Back-heavy** (>60% in second half of span) → ⚠️ "Back-loaded — compressed delivery risk"

#### Analysis 4.5: Sprint Load Profile

For each sprint, aggregate effort across ALL Features:

| Metric | Formula |
|--------|---------|
| **Total Sprint Effort** | Sum of all Feature effort in this sprint |
| **Active Features** | Count of Features with work in this sprint |
| **Active Resources** | Distinct resources with work in this sprint |
| **Average Sprint Effort** | Mean of Total Sprint Effort across all sprints |
| **Load Rating** | 🔴 Heavy (>150% of avg), 🟡 Moderate (100–150%), 🟢 Normal (<100%), ⚪ Idle (0) |
| **Load Variance %** | (Sprint Effort − Avg) / Avg × 100 |

#### Analysis 4.6: Resource Contention Across Features

Identify resources working on **multiple Features in the same sprint**:
- Flag: ⚠️ "Resource {name} is split across {N} Features in {sprint} — context-switching risk"
- Calculate total effort per resource per sprint
- Rank sprints by contention severity (most split resources)

#### Analysis 4.7: Per-Epic Timeline Summary

For each Epic, aggregate its Features' timeline data:

| Metric | Formula |
|--------|---------|
| **Epic Start Sprint** | Earliest start sprint across Epic's Features |
| **Epic End Sprint** | Latest end sprint across Epic's Features |
| **Epic Span** | End − Start + 1 |
| **Feature Count** | Number of Features under this Epic |
| **Total Effort** | Sum of all Feature effort under this Epic |
| **Parallel Features** | Maximum number of Features active in any single sprint |
| **Completion %** | (Done items / Total items) × 100 across all Features |

#### Analysis 4.8: Feature Risk Indicators

Evaluate across all Features:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Late start + back-heavy distribution | 🔴 Critical | `LATE_START_BACK_LOADED` |
| 2 | Sprint overload (>critical threshold) + single resource | 🔴 Critical | `OVERLOADED_SINGLE_RESOURCE` |
| 3 | Full-span Feature (zero slack) | 🔴 Critical | `FULL_SPAN_ZERO_SLACK` |
| 4 | Late start (begins after timeline midpoint) | 🟡 At Risk | `LATE_START` |
| 5 | Long span (> median + 1) | 🟡 At Risk | `LONG_SPAN` |
| 6 | Sprint overload (>critical threshold) | 🟡 At Risk | `SPRINT_OVERLOAD` |
| 7 | Back-heavy effort (>60% in second half) | 🟡 At Risk | `BACK_HEAVY` |
| 8 | Concentration ratio > 0.60 | 🟡 At Risk | `EFFORT_CONCENTRATED` |
| 9 | Resource split across 3+ Features in a sprint | 🟡 At Risk | `RESOURCE_CONTENTION` |
| 10 | Balanced distribution + multi-resource + on-time | 🟢 Healthy | `WELL_SCHEDULED` |

Assign the **highest severity** flag if multiple conditions match. List all active flags per Feature.

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Epic-Level Type | {detected type, e.g., Epic} |
| Feature-Level Type | {detected type, e.g., Feature} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Iteration Scope | {user-provided sprint list} |
| Total Sprints | {count} |
| Timeline Midpoint | Sprint {index} |
| Epic IDs | {user-provided IDs} |
| Features Detected | {count} |
| Total Effort in Scope | {sum} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Feature Delivery Gantt

| Epic | Feature | S1 | S2 | S3 | S4 | S5 | ... | Total ({Unit}) | Span | Completion % |
|------|---------|----|----|----|----|-----|-----|---------------|------|-------------|

Rows grouped by Epic. Sprint columns show effort density indicators + numeric values (e.g., `▓ 32`) or `·` for empty. **Sprint Totals** row at bottom summing effort per column.

Sorted by Epic then by Feature Start Sprint ascending.

---

### Table 2: Feature Timeline Summary

| Feature | Epic | Start Sprint | End Sprint | Span | Total Effort ({Unit}) | Avg/Sprint | Peak Sprint | Peak Effort | Distribution | Resources | Completion % | Status |
|---------|------|-------------|-----------|------|-----------------------|-----------|------------|------------|-------------|-----------|-------------|--------|

Status based on active risk flags. Sorted by Start Sprint ascending, then by Span descending.

---

### Table 3: Scheduling Risk Register

| Feature | Risk Flag | Severity | Detail | Sprint(s) Affected | Impact | Suggested Mitigation |
|---------|----------|----------|--------|-------------------|--------|---------------------|

One row per detected risk flag. Sorted by severity (🔴 first), then by Feature.

Recommended actions by flag:
- `LATE_START_BACK_LOADED` → "Feature starts late with most effort in final sprints. Pull work forward immediately or negotiate scope reduction."
- `OVERLOADED_SINGLE_RESOURCE` → "Sprint overload on a single person. Split work across resources or extend the Feature's span."
- `FULL_SPAN_ZERO_SLACK` → "Feature spans the entire timeline. Break into phases with intermediate milestones."
- `LATE_START` → "Feature begins in the second half of the timeline. Verify feasibility with remaining runway."
- `LONG_SPAN` → "Feature spans significantly more sprints than average. Review if scope can be decomposed into smaller deliverables."
- `SPRINT_OVERLOAD` → "Sprint has excessive effort for this Feature. Redistribute work to adjacent sprints."
- `BACK_HEAVY` → "Majority of effort concentrated in later sprints. Front-load effort to reduce late delivery risk."
- `EFFORT_CONCENTRATED` → "Most effort in a single sprint. Distribute more evenly to reduce sprint risk."
- `RESOURCE_CONTENTION` → "Resource is split across multiple Features in the same sprint. Minimize context-switching by focusing resources on fewer Features per sprint."
- `WELL_SCHEDULED` → "Feature has balanced effort, multi-resource support, and reasonable span. Continue current plan."

---

### Table 4: Sprint Load Profile

| Sprint | Status | Total Effort ({Unit}) | Active Features | Active Resources | Load Rating | Variance vs Avg | Top Feature |
|--------|--------|----------------------|-----------------|------------------|-------------|-----------------|------------|

Load Rating: 🔴 Heavy / 🟡 Moderate / 🟢 Normal / ⚪ Idle

---

### Table 5: Resource × Sprint Contention Matrix

| Resource | S1 Features | S1 Effort | S2 Features | S2 Effort | ... | Total Features (unique) | Total Effort | Max Concurrent | Contention Risk |
|----------|------------|-----------|------------|-----------|-----|------------------------|-------------|----------------|----------------|

Contention Risk: 🔴 if Max Concurrent ≥ 3, 🟡 if 2, 🟢 if 1

---

### Table 6: Per-Epic Timeline Summary

| Epic | Features | Start Sprint | End Sprint | Span | Total Effort ({Unit}) | Max Parallel Features | Completion % | Epic Status |
|------|---------|-------------|-----------|------|-----------------------|----------------------|-------------|------------|

---

### Table 7: Feature Detail Cards

For each Feature with any risk flag (severity 🔴 or 🟡), produce a detail summary:

```
Feature: {name} (ID: {id})
Epic:    {epic name}
Span:    {start sprint} → {end sprint} ({n} sprints)
Effort:  {total} {unit} across {n} sprints (avg {avg}/sprint, peak {peak} in {sprint})
Distribution: {pattern} (concentration ratio: {value})
Resources: {list} ({count} total, primary: {name} at {%}%)
Completion: {%} ({done}/{total} items, {remaining} {unit} remaining)
Flags:   {list of active risk flags}
Top Risk: {highest-severity flag description}
```

---

### Table 8: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Assess the following risk indicators across the portfolio:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any Feature with `LATE_START_BACK_LOADED` | 🔴 Critical | Schedule compression risk |
| 2 | Any Feature with `OVERLOADED_SINGLE_RESOURCE` | 🔴 Critical | Capacity bottleneck |
| 3 | Any Feature spanning full timeline | 🔴 Critical | Zero schedule slack |
| 4 | Sprint load variance > 50% above average | 🟡 At Risk | Uneven sprint loading |
| 5 | Resource on 3+ Features in same sprint | 🟡 At Risk | Context-switching overhead |
| 6 | >30% of Features are late-start | 🟡 At Risk | Timeline back-loading |
| 7 | Median Feature span > 60% of timeline | 🟡 At Risk | High coordination overhead |
| 8 | All Features balanced and on-time | 🟢 Healthy | Schedule is well-structured |
| 9 | Sprint load variance < 20% | 🟢 Healthy | Even sprint distribution |
| 10 | No resource contention detected | 🟢 Healthy | Clean resource allocation |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\feature-delivery-gantt.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall timeline health badge (🟢🟡🔴)
- Summary KPI cards: Features Tracked | Epics | Total Effort ({Unit}) | Avg Span | Late-Start Features | Overloaded Sprints | Resource Contention Count | Median Completion %

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Risk Level Filter**: Checkboxes — Critical / At Risk / Healthy. Default: all checked
- **Effort Range Slider**: Filter to show only Features within a specific total effort range

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Gantt Timeline Chart**
- **Horizontal bar chart (Gantt-style)**: Y-axis = Features (grouped by Epic with Epic labels as section dividers), X-axis = Sprints
  - Each Feature rendered as a horizontal bar from Start Sprint to End Sprint
  - Bar color by Epic (distinct color per Epic)
  - Bar segments shaded by effort density per sprint cell (darker = more effort)
  - Tooltip showing Feature name, Epic, sprint, effort, resources, completion %
  - Current sprint highlighted with a vertical dashed line
- Table below with columns from Table 1

**4. Section: Feature Timeline Summary**
- **Scatter/dot plot**: X-axis = Start Sprint, Y-axis = Span (sprints), Dot size = Total Effort, Color = Risk Level
  - Quadrant reference: top-right = long-span + late-start (highest risk)
  - Tooltip with Feature details
- Table below with columns from Table 2

**5. Section: Sprint Load Profile**
- **Bar chart**: One bar per sprint showing total effort, color-coded by load rating (red/yellow/green)
- **Horizontal reference line**: Average sprint load (dashed)
- **Stacked sub-bars** (optional): Effort split by Epic within each sprint
- **Line overlay**: Active Feature count per sprint
- Table below with columns from Table 4

**6. Section: Effort Density Heatmap**
- **Heatmap grid**: Features (rows, grouped by Epic) × Sprints (columns). Cell color intensity by effort value (light→dark gradient)
  - Use color scale: white (0) → light blue → blue → dark blue → red (critical)
  - Row labels include Feature name + total effort
  - Column totals at bottom
  - Distribution indicator at row end (front/balanced/back)
- Clickable cells to show detail (items, resources, states)

**7. Section: Resource Contention Analysis**
- **Grouped bar chart**: Per resource, showing number of concurrent Features per sprint
  - Highlight bars where concurrent count ≥ 3 (red), = 2 (yellow)
- **Heatmap alternative**: Resources (rows) × Sprints (columns), cell value = Feature count
- Table below with columns from Table 5

**8. Section: Per-Epic Timeline Summary**
- **Stacked horizontal bar per Epic**: Each Epic's Features displayed as stacked/overlapping bars across the sprint timeline
- **Epic progress donut**: Per-Epic completion % donut charts in a row
- Table below with columns from Table 6

**9. Section: Scheduling Risk Register**
- Risk summary cards: count of Critical / At Risk / Healthy flags
- Traffic-light indicator per risk type with severity badge
- Sortable/filterable risk table from Table 3

**10. Section: Feature Detail Cards**
- **Expandable cards** for each flagged Feature: mini Gantt bar, effort-per-sprint sparkline, resource list, completion progress bar, active risk flags
- Cards sorted by severity (🔴 first), then by start sprint
- Content from Table 7

**11. Section: Risk Assessment Dashboard**
- Portfolio-level risk summary from Table 8
- Traffic-light matrix: risk factors × status
- Trend indicators where historical data allows comparison

**12. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

**13. Section: Data Quality Report**
- Compact table with all Data Quality metrics
- Color-coded confidence badge

### Filter Implementation Requirements

```
Filters must:
1. Be rendered at the top of the page in a sticky/collapsible bar
2. Apply instantly via JavaScript (no server round-trips)
3. Update all charts (via Chart.js .update()), tables (via row visibility toggle),
   and KPI cards (via recalculation from filtered dataset)
4. Show a "Showing X of Y Features" counter that updates with filters
5. Include a "Reset Filters" button to restore defaults
6. Persist filter state in the URL hash (so refreshing keeps filters)
```

### Styling Requirements
- Clean, professional design with a cohesive color palette
- Responsive layout (works on 1024px+ screens)
- Sticky header with filter bar
- Collapsible sections (click section header to expand/collapse)
- Hover effects on table rows and chart elements
- Smooth transitions on filter changes
- Print-friendly: `@media print` styles that expand all sections and hide filters

### Data Embedding

Embed ALL analysis data in a single `const DATA = {...}` object containing:
- `config`: resolved schema configuration from Phase 1
- `features`: array of Feature objects with timeline, effort density, resources, completion, flags
- `ganttMatrix`: Feature × Sprint effort density matrix with indicators
- `sprintLoad`: per-sprint total effort, active features, resources, load rating
- `resourceContention`: per-resource per-sprint Feature count, effort, contention risk
- `epicTimeline`: per-Epic timeline summary with Feature spans, parallelism, completion
- `riskFlags`: array of all detected risk flags with Feature, severity, detail, mitigation
- `risks`: array of portfolio-level risk assessment objects
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, density thresholds

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data on items | Group all under "Unassigned Sprint"; log: "⚠️ No iteration data — Gantt timeline limited" |
| Feature with no leaf items | Report Feature with 0 effort, 0 span; log: "⚠️ Feature '{name}' has no child items" |
| No Parent field on items | Cannot resolve Feature/Epic; group under "Unknown Feature"; log: "⚠️ No Parent links — Feature mapping limited" |
| Single sprint in scope | Gantt collapses to a single column; span analysis not meaningful; log: "ℹ️ Only 1 sprint — timeline analysis limited" |
| No AssignedTo on items | Fall back to parent's AssignedTo; if still empty, label "Unassigned"; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No items found for specified Epic IDs" |
| Feature spans 0 sprints | Set Span = 1; log: "⚠️ Feature '{name}' has all items in a single sprint" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Total sprint count (timeline) | {count} |
| Timeline midpoint | Sprint {index} |
| Epics analyzed | {count} |
| Features detected | {count} |
| Features with effort data | {count} ({%}) |
| Leaf-level items analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Items with Assigned To | {%} |
| Items with Parent link | {%} |
| Items with Iteration Path | {%} |
| Unique resources detected | {count} |
| Median Feature span | {sprints} |
| Average sprint load | {effort} {unit} |
| Late-start Features | {count} |
| Long-span Features | {count} |
| Overloaded sprint cells | {count} |
| Resource contention instances | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Late-Start Risks** — Features with insufficient remaining sprints for their effort. Quantify: "{Feature} starts in Sprint {N} with {effort} {unit} — only {remaining} sprints of runway."
2. **Overloaded Sprints** — Sprints exceeding average load significantly. Identify which Features/Epics drive the overload.
3. **Long-Span Features** — Features requiring coordination across many sprints. Coordination overhead and integration risk.
4. **Effort Concentration** — Features with uneven effort distribution. Front-heavy vs back-heavy patterns and their scheduling implications.
5. **Resource Contention** — People split across multiple Features in the same sprint. Context-switching cost and quality risk.
6. **Load Balancing Opportunities** — Sprints with spare capacity that could absorb redistributed effort from overloaded sprints.
7. **Per-Epic Schedule Health** — Which Epics have well-structured timelines vs problematic ones.
8. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Effort redistribution (move work from overloaded to underloaded sprints)
   - Feature decomposition (break long-span Features into phased deliverables)
   - Resource focusing (reduce context-switching by assigning resources to fewer Features per sprint)
   - Late-start mitigation (pull work forward or reduce scope for Features starting in the second half)
   - Sprint leveling (balance total effort more evenly across sprints)
