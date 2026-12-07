---
description: "Delivery Analytics - Resource Load Balancing Index: Process-agnostic statistical workload distribution analysis with Gini coefficient, Coefficient of Variation, Lorenz Curve, sprint-level balance scoring, and actionable rebalancing recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    DA-005-U
  Category:     Delivery Analytics
  Tags:         load-balancing, gini, lorenz, coefficient-of-variation, workload-distribution, resource-equity, rebalancing, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Delivery Analytics — Resource Load Balancing Index

## Category
Delivery Analytics

## Purpose
Calculate a comprehensive **Resource Load Balancing Index** using statistical measures to quantify how evenly effort is distributed across team members. The analysis computes the **Gini coefficient** (overall and per sprint), **Coefficient of Variation** per sprint, constructs a **Lorenz Curve** comparing actual distribution against perfect equality, calculates a **Sprint-Level Balance Score** (max/min ratio), identifies overloaded and underutilized resources relative to the ideal equal-share distribution, and generates **specific task-level rebalancing recommendations** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive resource detection** — extracts resource identity from AssignedTo field with parent fallback; additionally checks Task Description for embedded resource names when AssignedTo is empty
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. Minimum 2 sprints recommended for trend analysis. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all work items in the specified sprints are included. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for the Resource Load Balancing Index.
> List the sprint names separated by commas (minimum 2 for trend analysis).
> Example: `Sprint 1, Sprint 2, Sprint 3`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all work in the sprints)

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
- **Leaf-level type** — the work item type where effort is tracked and assigned (typically Task)
- **Epic-level type** — the top-level parent for scoping (typically Epic)
- **Feature-level type** — the mid-level type for grouping (typically Feature)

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

Collect distinct State values observed across leaf-level work items.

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

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based).

#### Step 1.5: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  leafLevelType: "{detected type, e.g., Task}",
  epicLevelType: "{detected type, e.g., Epic}",
  featureLevelType: "{detected type, e.g., Feature}",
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
  totalSprintCount: {count},
  sprintDurationDays: {days},
  epicIds: ["{user-provided Epic IDs or 'All'}"]
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (effort-bearing) work items across the sprints in `iterationScope`, filtered by the project. If `epicIds` was provided, scope to those Epics only.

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
- Description — fallback resource extraction (check for embedded resource names)
- Area Path — component/module
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created

#### Step 2.2: Extract Resource Name

For each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If still empty, fall back to the parent work item's `AssignedTo`
3. If still empty, label as "Unassigned" and log a warning

Normalize resource names to consistent display format (e.g., "First Last").

#### Step 2.3: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.

If `epicIds` was provided, discard items whose resolved Epic ID is not in the list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.4: Map Sprint Indices

For each leaf-level item, resolve its Iteration Path to the sprint index from `CONFIG.sprintIndices`.

#### Step 2.5: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, areaPath}` records for analysis.

---

### PHASE 3: Load Distribution Analysis

#### Analysis 3.1: Overall Effort Distribution

Compute for each unique resource:

| Metric | Formula |
|--------|---------|
| **Total Effort** | Sum of effort across all sprints for this resource |
| **Effort %** | (Resource Total / Grand Total) × 100 |
| **Ideal Share** | Grand Total / Number of Resources |
| **Deviation from Ideal** | Resource Total − Ideal Share |
| **Deviation %** | ((Resource Total − Ideal Share) / Ideal Share) × 100 |
| **Load Status** | Overloaded (>+25%) / Balanced (±25%) / Underloaded (<−25%) |

Sort by Total Effort descending.

#### Analysis 3.2: Per-Sprint Effort Distribution

For each sprint, compute the same metrics per resource within that sprint:

| Metric | Formula |
|--------|---------|
| **Sprint Effort** | Sum of effort for this resource in this sprint |
| **Sprint Effort %** | (Resource Sprint Effort / Sprint Total) × 100 |
| **Sprint Ideal Share** | Sprint Total / Number of Active Resources in Sprint |
| **Sprint Deviation** | Resource Sprint Effort − Sprint Ideal Share |

#### Analysis 3.3: Gini Coefficient

The Gini coefficient measures inequality of distribution (0 = perfectly equal, 1 = one person does everything).

**Overall Gini:**

1. Sort all resource total efforts in ascending order: $x_1 \leq x_2 \leq \ldots \leq x_n$
2. Calculate: $G = \frac{\sum_{i=1}^{n} (2i - n - 1) \cdot x_i}{n \cdot \sum_{i=1}^{n} x_i}$

**Per-Sprint Gini:**

For each sprint, calculate the Gini coefficient using only the effort values of resources active in that sprint.

**Gini Trend:**

Compare Gini across sprints chronologically:
- **Improving** — Gini is decreasing across sprints (distribution becoming more equal)
- **Worsening** — Gini is increasing (distribution becoming more unequal)
- **Stable** — Gini change within ±0.05

| Gini Value | Interpretation |
|-----------|---------------|
| 0.00–0.15 | 🟢 Highly Equal — effort well-distributed |
| 0.15–0.30 | 🟡 Moderate Inequality — some imbalance |
| 0.30–0.50 | 🟠 High Inequality — significant imbalance |
| > 0.50 | 🔴 Severe Inequality — dangerous concentration |

#### Analysis 3.4: Coefficient of Variation (CV) per Sprint

For each sprint:

$CV = \frac{\sigma}{\mu} \times 100$

Where:
- $\sigma$ = standard deviation of resource effort values within the sprint
- $\mu$ = mean of resource effort values within the sprint

| CV Value | Interpretation |
|---------|---------------|
| < 25% | 🟢 Well-Balanced — resources carry similar loads |
| 25–50% | 🟡 Moderate Variation — some workload spread |
| 50–75% | 🟠 High Variation — significant imbalance |
| > 75% | 🔴 Extreme Variation — severe imbalance |

Also calculate:
- **CV Trend** — Is CV increasing (worsening), decreasing (improving), or stable across sprints?
- **Overall CV** — CV of total effort across all resources

#### Analysis 3.5: Lorenz Curve Data

Construct Lorenz Curve data for the overall distribution:

1. Sort resources by total effort ascending
2. Calculate cumulative % of resources (X-axis): $\frac{i}{n} \times 100$ for $i = 1, 2, \ldots, n$
3. Calculate cumulative % of effort (Y-axis): $\frac{\sum_{j=1}^{i} x_j}{\sum_{j=1}^{n} x_j} \times 100$
4. The 45-degree equality line represents perfect distribution (every resource carries equal share)

The area between the Lorenz Curve and the equality line visually represents the Gini coefficient.

Also compute Lorenz Curve data **per sprint** for sprint-level comparison.

#### Analysis 3.6: Sprint-Level Balance Score

For each sprint, compute a Balance Score:

$\text{Balance Ratio} = \frac{\text{max resource effort in sprint}}{\text{min resource effort in sprint}}$

**IMPORTANT:** For balance ratio calculation, only include resources who are **active** in the sprint (effort > 0). If a resource has zero effort in a sprint, they are excluded from the min calculation.

| Balance Ratio | Interpretation |
|--------------|---------------|
| 1.0–1.5 | 🟢 Excellent — nearly equal distribution |
| 1.5–2.0 | 🟡 Good — acceptable variance |
| 2.0–3.0 | 🟠 Imbalanced — notable disparity |
| > 3.0 | 🔴 Severely Imbalanced — critical disparity requiring immediate action |

Also compute:
- **Overall Balance Score** — using total effort across all sprints
- **Best Sprint** — sprint with lowest balance ratio
- **Worst Sprint** — sprint with highest balance ratio

---

### PHASE 4: Rebalancing Recommendations

#### Analysis 4.1: Overloaded & Underloaded Resources

For each resource, determine relative load status:

| Metric | Formula |
|--------|---------|
| **Team Average** | Grand Total Effort / Number of Resources |
| **Overloaded** | Resource whose total effort > Team Average × 1.25 |
| **Underloaded** | Resource whose total effort < Team Average × 0.75 |
| **Overload Severity** | (Resource Effort − Team Average) / Team Average × 100 |
| **Slack Available** | Team Average − Resource Effort (for underloaded resources) |

Rank overloaded resources by severity descending.

#### Analysis 4.2: Sprint-Level Imbalance Identification

For each sprint, identify:
- The **most overloaded** resource (highest effort relative to sprint average)
- The **most underloaded** resource (lowest effort relative to sprint average)
- **Effort gap** — difference between max and min resource effort
- **Potential redistribution** — how many effort units should move from overloaded to underloaded to achieve balance

#### Analysis 4.3: Task-Level Rebalancing Actions (Top 5)

Generate the **top 5 specific rebalancing actions** with highest impact:

For each overloaded resource:
1. List their assigned tasks with effort values, sorted by effort descending
2. Identify tasks that could be reassigned to an underloaded resource:
   - Prefer tasks in the same Epic/Feature as the underloaded resource's existing work (to minimize context switching)
   - Prefer tasks not yet in progress (state = ToDo) over in-progress tasks
   - Prefer smaller tasks for reassignment (less disruption)
3. Calculate the **impact** of each reassignment: how much would it reduce the overall Gini coefficient?

Each action should specify:
- **From Resource** — the overloaded person
- **To Resource** — the suggested recipient
- **Task** — specific work item(s) to reassign (ID + Title)
- **Effort** — effort value of the task(s)
- **Impact** — estimated reduction in Gini coefficient and improvement in balance ratio
- **Rationale** — why this reassignment makes sense (shared Epic, skill overlap, capacity available)

#### Analysis 4.4: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Overall Gini > 0.50 | 🔴 Critical | `SEVERE_INEQUALITY` |
| 2 | Any sprint Balance Ratio > 5.0 | 🔴 Critical | `EXTREME_IMBALANCE` |
| 3 | Overall CV > 75% | 🔴 Critical | `EXTREME_VARIATION` |
| 4 | One resource carries > 40% of total effort | 🔴 Critical | `SINGLE_RESOURCE_DOMINANCE` |
| 5 | Gini trend worsening across 3+ sprints | 🔴 Critical | `WORSENING_INEQUALITY` |
| 6 | Overall Gini 0.30–0.50 | 🟡 At Risk | `HIGH_INEQUALITY` |
| 7 | Any sprint Balance Ratio 3.0–5.0 | 🟡 At Risk | `SIGNIFICANT_IMBALANCE` |
| 8 | Overall CV 50–75% | 🟡 At Risk | `HIGH_VARIATION` |
| 9 | One resource carries 25–40% of total effort | 🟡 At Risk | `CONCENTRATION_RISK` |
| 10 | Any resource has zero effort in 2+ sprints | 🟡 At Risk | `RESOURCE_IDLE` |
| 11 | Overall Gini < 0.15 and all sprint CVs < 25% | 🟢 Healthy | `WELL_BALANCED` |
| 12 | Gini trend improving across sprints | 🟢 Healthy | `IMPROVING_BALANCE` |

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Iteration Scope | {user-provided sprint list} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Sprints Analyzed | {count} ({date range}) |
| Epic Scope | {Epic IDs or "All"} |
| Resources Detected | {count} ({names}) |
| Total Items | {count} |
| Grand Total Effort | {sum} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Overall Load Distribution

| Resource | Total Effort ({Unit}) | Effort % | Ideal Share ({Unit}) | Deviation ({Unit}) | Deviation % | Load Status |
|----------|----------------------|----------|---------------------|-------------------|-------------|-------------|

Sorted by Total Effort descending.

Load Status indicators:
- 🔴 Overloaded — deviation > +25%
- 🟢 Balanced — deviation within ±25%
- 🔵 Underloaded — deviation < −25%

Bottom row: **Team Total** with ideal share and overall balance health indicator.

---

### Table 2: Sprint-Level Load Distribution

| Resource | {Sprint 1} ({Unit}) | {Sprint 2} ({Unit}) | {Sprint 3} ({Unit}) | ... | Total ({Unit}) |
|----------|---------------------|---------------------|---------------------|-----|---------------|

Cell formatting:
- 🔴 Red background for cells where resource effort > sprint average × 1.5
- 🔵 Blue background for cells where resource effort < sprint average × 0.5
- Regular for balanced values
- `—` for zero/no allocation

Bottom row: Sprint totals. Second-to-last row: Sprint averages.

---

### Table 3: Gini Coefficient Summary

| Scope | Gini Coefficient | Interpretation | Trend |
|-------|-----------------|---------------|-------|

Rows:
- **Overall** — Gini across all resources and sprints
- One row per sprint — per-sprint Gini
- **Trend** — Improving / Worsening / Stable (with delta value)

---

### Table 4: Coefficient of Variation per Sprint

| Sprint | Mean Effort ({Unit}) | Std Dev ({Unit}) | CV (%) | Interpretation |
|--------|---------------------|-----------------|--------|---------------|

Bottom row: **Overall** CV across all resources.

---

### Table 5: Sprint Balance Score

| Sprint | Max Effort (Resource) | Min Effort (Resource) | Balance Ratio | Interpretation |
|--------|----------------------|----------------------|--------------|---------------|

Bottom row: **Overall** balance ratio.
Highlight: Best sprint (lowest ratio) and Worst sprint (highest ratio).

---

### Table 6: Overloaded & Underloaded Resources

| Resource | Total Effort ({Unit}) | Team Average ({Unit}) | Deviation % | Status | Severity Rank |
|----------|----------------------|----------------------|-------------|--------|--------------|

Sorted by deviation descending (most overloaded first, then most underloaded).

---

### Table 7: Top 5 Rebalancing Actions

| # | From Resource | To Resource | Task ID | Task Title | Effort ({Unit}) | Impact (Gini Δ) | Rationale |
|---|--------------|------------|---------|-----------|----------------|-----------------|-----------|

Sorted by Impact descending (highest Gini reduction first).

---

### Table 8: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `SEVERE_INEQUALITY` → "Overall Gini is {value} — effort distribution is dangerously unequal. Immediately redistribute upcoming work items from overloaded to underloaded resources."
- `EXTREME_IMBALANCE` → "Sprint '{name}' has a Balance Ratio of {value} — one person is doing {X}× more than the least-loaded person. Rebalance tasks within this sprint."
- `EXTREME_VARIATION` → "Overall CV is {value}% — resource workloads vary wildly. Standardize task allocation in sprint planning."
- `SINGLE_RESOURCE_DOMINANCE` → "{resource} carries {%}% of total effort. This creates bus-factor risk and burnout. Redistribute their tasks across the team."
- `WORSENING_INEQUALITY` → "Gini has increased from {value1} to {value2} over {N} sprints. Workload distribution is getting worse over time. Review sprint planning process."
- `HIGH_INEQUALITY` → "Overall Gini is {value} — moderate inequality. Begin redistributing work to bring Gini below 0.30."
- `SIGNIFICANT_IMBALANCE` → "Sprint '{name}' has Balance Ratio {value}. Consider splitting large tasks or reassigning between resources."
- `HIGH_VARIATION` → "Overall CV is {value}% — notable workload spread. Aim for CV < 50% through more even task distribution."
- `CONCENTRATION_RISK` → "{resource} carries {%}% of effort. While not critical, reduce concentration to below 25% per resource."
- `RESOURCE_IDLE` → "{resource} has zero effort in {N} sprints. Investigate — are they blocked, unassigned, or working on untracked items?"
- `WELL_BALANCED` → "Team workload is well-distributed (Gini < 0.15, all CVs < 25%). Maintain current allocation practices."
- `IMPROVING_BALANCE` → "Gini trend is improving — workload distribution is becoming more equal over time. Continue current practices."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\resource-load-balancing-index.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall balance health badge (🟢🟡🟠🔴)
- Summary KPI cards: Total Resources | Grand Total Effort ({Unit}) | Overall Gini Coefficient | Overall CV (%) | Overall Balance Ratio | Gini Trend (Improving/Worsening/Stable) | Most Overloaded Resource

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Load Status Filter**: Checkboxes — 🔴 Overloaded / 🟢 Balanced / 🔵 Underloaded. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Overall Load Distribution**
- **Horizontal bar chart**: Per-resource total effort, sorted descending
  - Color-coded by load status (red = overloaded, green = balanced, blue = underloaded)
  - Vertical dashed line at Ideal Share (Grand Total / Resource Count)
  - Each bar annotated with deviation %
- **Donut chart**: Effort share by resource — shows concentration at a glance
- Table below with columns from Table 1

**4. Section: Sprint-Level Distribution**
- **Stacked bar chart**: Per-sprint total effort, segmented by resource
  - Shows which resources carry each sprint
  - Sprint average line overlay
- **Grouped bar chart**: Per-resource effort by sprint (side-by-side bars per sprint)
  - Highlights imbalance within each sprint
- Table below with columns from Table 2

**5. Section: Gini Coefficient Analysis**
- **Line chart**: Gini coefficient per sprint (X-axis = sprint, Y-axis = Gini 0–1)
  - Threshold bands: green zone (0–0.15), yellow (0.15–0.30), orange (0.30–0.50), red (>0.50)
  - Overall Gini as horizontal dashed reference line
  - Trend direction annotation
- **KPI card**: Overall Gini with interpretation and trend arrow
- Table below with columns from Table 3

**6. Section: Lorenz Curve**
- **Area chart**: Lorenz Curve for overall distribution
  - X-axis: Cumulative % of Resources (0–100)
  - Y-axis: Cumulative % of Effort (0–100)
  - 45-degree equality line (dashed gray)
  - Actual Lorenz curve (solid blue fill with opacity)
  - Shaded area between curves = visual Gini representation
- **Dropdown selector**: Switch between overall Lorenz and per-sprint Lorenz curves
- Annotation: Gini coefficient value displayed on the chart

**7. Section: Coefficient of Variation**
- **Bar chart**: CV per sprint with threshold coloring (green < 25%, yellow 25–50%, orange 50–75%, red > 75%)
- **Trend line overlay**: CV trend across sprints
- Overall CV as horizontal dashed reference
- Table below with columns from Table 4

**8. Section: Sprint Balance Score**
- **Bar chart**: Balance Ratio per sprint, sorted chronologically
  - Color-coded by interpretation (green 1.0–1.5, yellow 1.5–2.0, orange 2.0–3.0, red > 3.0)
  - Threshold line at 3.0 (severe imbalance)
  - Best and worst sprints highlighted
- **Annotations**: Max resource name and min resource name per sprint
- Table below with columns from Table 5

**9. Section: Rebalancing Recommendations**
- **Action cards**: Top 5 rebalancing actions, each as a styled card showing:
  - From → To resource with arrow
  - Task title and ID
  - Effort value
  - Estimated Gini improvement
  - Rationale
  - Color-coded by impact (high impact = green border, low = gray)
- **Before/After comparison**: Side-by-side horizontal bar charts showing current vs projected distribution after all 5 actions are applied
- Table below with columns from Table 7

**10. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 8

**11. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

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
4. Show a "Showing X of Y resources across N items" counter that updates with filters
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
- `overallDistribution`: per-resource total effort, %, ideal share, deviation, load status
- `sprintDistribution`: per-resource per-sprint effort matrix
- `gini`: overall Gini, per-sprint Gini array, trend direction and delta
- `lorenzCurve`: overall Lorenz data points (cumulative % resources, cumulative % effort); per-sprint Lorenz arrays
- `cv`: per-sprint CV values with mean, stddev; overall CV; trend
- `balanceScore`: per-sprint balance ratio with max/min resource names; overall; best/worst sprint
- `overloadedResources`: array of overloaded resources with deviation and severity
- `underloadedResources`: array of underloaded resources with slack
- `rebalancingActions`: top 5 actions with from/to/task/effort/impact/rationale
- `projectedDistribution`: estimated distribution after all 5 rebalancing actions
- `risks`: array of risk assessment objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy for load distribution" |
| No iteration data on items | Group all under a single "All Sprints" bucket; log: "⚠️ No iteration data — sprint-level analysis limited. Gini trend and per-sprint CV not available." |
| Single resource detected | Cannot compute Gini, CV, or balance ratio meaningfully; report Gini = 0, CV = 0, Balance Ratio = 1; log: "⚠️ Only 1 resource detected — load balancing analysis requires multiple resources" |
| Only 1 sprint in scope | Skip trend analysis; report single-sprint Gini and CV; log: "ℹ️ Single sprint — trend analysis requires ≥2 sprints" |
| Resource with 0 effort in all sprints | Exclude from statistical calculations; log: "⚠️ {resource} has zero effort across all sprints — excluded from balance calculations" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| All items in Done state | Include in distribution analysis (historical balance still valuable); log: "ℹ️ All items Done — rebalancing recommendations not applicable" |
| No AssignedTo and no Description resource | Label as "Unassigned"; exclude from per-resource calculations; log count |
| Sprint with only 1 active resource | Balance Ratio = N/A (cannot compute min/max ratio with 1 person); Gini = 0 for that sprint; log: "ℹ️ Sprint '{name}' has only 1 active resource — balance metrics not applicable" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No items found for specified Epic IDs" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Epic scope | {Epic IDs or "All"} |
| Total leaf-level items analyzed | {count} |
| Unique resources detected | {count} ({names}) |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Resource extraction method | AssignedTo: {count} / Description: {count} / Parent fallback: {count} / Unassigned: {count} |
| Items with iteration assignment | {%} |
| Grand total effort | {sum} {unit} |
| Ideal share per resource | {value} {unit} |
| Overall Gini coefficient | {value} |
| Overall CV | {value}% |
| Overall Balance Ratio | {value} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Most Overloaded Resource** — Which person carries the most disproportionate load? Quantify: "{resource} carries {%}% of total effort — {deviation}% above ideal share ({idealShare} {unit}). This is equivalent to doing the work of {X} average team members."
2. **Most Underloaded Resource** — Which person has the most slack? Quantify: "{resource} carries only {%}% of total effort — {slack} {unit} below team average. They have capacity to absorb {N} more tasks."
3. **Gini Assessment** — Is the team's workload fairly distributed? "Overall Gini of {value} indicates {interpretation}. Compared to industry benchmark of 0.20 for healthy teams, this team is {above/below/at} target."
4. **Balance Trend** — Is distribution getting better or worse? "Gini has {increased/decreased} from {value1} to {value2} over {N} sprints. CV trend is {improving/worsening/stable}."
5. **Worst Sprint** — Which sprint had the worst balance? "Sprint '{name}' had the highest imbalance with Balance Ratio = {value} — {maxResource} carried {maxEffort} {unit} while {minResource} had only {minEffort} {unit}."
6. **Rebalancing Opportunity** — What is the highest-impact rebalancing action? "Moving Task #{id} '{title}' ({effort} {unit}) from {fromResource} to {toResource} would reduce the Gini coefficient by {delta} and improve overall balance by {%}%."
7. **Actionable Recommendations** — Top 5 rebalancing actions (from Table 7) with implementation guidance:
   - Specific task reassignments with rationale
   - Sprint planning adjustments for future sprints
   - Process improvements to prevent recurring imbalance
