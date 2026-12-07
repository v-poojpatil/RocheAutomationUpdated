---
description: "Delivery Analytics - Sprint Velocity Trend Analysis: Process-agnostic sprint velocity tracking, commitment accuracy, trend detection, capacity forecasting, and risk identification across any ADO template."
agent: agent
---

<!--
  Prompt ID:    DA-002-U
  Category:     Delivery Analytics
  Tags:         velocity, sprint, trend, forecast, commitment, capacity, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Delivery Analytics — Sprint Velocity Trend Analysis

## Category
Delivery Analytics

## Purpose
Provide a consolidated, **process-agnostic** view of team delivery velocity across sprints, track commitment vs completion accuracy, detect acceleration or deceleration trends, calculate rolling averages with confidence bands, forecast future sprint capacity, and flag delivery risks — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4`). User must explicitly provide this value every time. Minimum 2 sprints required for trend analysis. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for velocity trend.
> List the sprint names separated by commas (minimum 2 for trend analysis).
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4`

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

Determine the **velocity-bearing level** — the work item type where effort is tracked. This is typically Level 3 (User Story / PBI) or Level 4 (Task) depending on the process template.

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level and execution-level items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Story Points | Story Points |
| 2 | Effort | Effort (points) |
| 3 | Original Estimate | Original Estimate (hours) |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

#### Step 1.3: Detect State Model

Collect distinct State values observed across the velocity-bearing work items.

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

Compute sprint duration in days from the date ranges. Calculate which sprints are completed (end date < today), in-progress (start ≤ today ≤ end), or future (start > today).

#### Step 1.5: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  velocityBearingType: "{detected type, e.g., User Story}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type or null}",
    level3: "{execution-level type}",
    level4: "{leaf-level type or null}"
  },
  effortField: "{best available field}",
  effortUnit: "SP | Hours | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  iterationScope: ["{resolved iteration paths}"],
  sprintDurationDays: {14},
  completedSprints: {count},
  currentSprint: "{name or null}",
  futureSprints: {count}
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Work Items per Sprint

For each sprint in the `iterationScope`, query all velocity-bearing work items assigned to that sprint's Iteration Path.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Effort field (as detected in Phase 1)
- Iteration Path — sprint assignment
- State — for committed/completed classification
- AssignedTo — resource identity (for per-resource velocity breakdown)
- Parent ID — to resolve Epic/Feature ancestry for dimensional breakdown

#### Step 2.2: Classify Work Items per Sprint

For each sprint, classify every work item:
- **Committed** = all items assigned to the sprint (regardless of state)
- **Completed** = items whose normalized state = Done
- **InProgress** = items whose normalized state = InProgress
- **Carried Over** = items whose normalized state = ToDo or InProgress (not completed in the sprint)

#### Step 2.3: Map Dimensional Attributes

For each work item, resolve:
- **Sprint** — from the Iteration Path field
- **Resource** — from AssignedTo. If empty, label as "Unassigned"
- **Epic** — walk up the Parent field chain to the top-level ancestor. Cache all parent lookups to avoid redundant calls. If the Parent field is empty or leads to a different project, label as "Unknown Epic"
- **State Category** — normalize to ToDo / InProgress / Done

#### Step 2.4: Build Dataset

Build a dataset of `{sprint, resource, epic, stateCategory, effort, itemCount}` records for multi-dimensional analysis.

---

### PHASE 3: Velocity Calculation

#### Step 3.1: Per-Sprint Velocity Metrics

For each sprint, calculate:

| Metric | Formula |
|--------|---------|
| **Committed Effort** | Sum of effort for all items in the sprint |
| **Completed Effort** | Sum of effort for items with normalized state = Done |
| **Completion Rate** | (Completed / Committed) × 100 |
| **Carryover Effort** | Committed − Completed |
| **Item Count** | Total / Completed / Carryover counts |

If Committed Effort = 0 for a sprint → report as "No commitment data" and exclude from velocity statistics.

#### Step 3.2: Statistical Metrics

Calculate across all completed sprints (those with end date ≤ today):

| Metric | Formula |
|--------|---------|
| **Average Velocity** | Mean of Completed Effort across sprints |
| **Median Velocity** | Median of Completed Effort |
| **Std Deviation** | Standard deviation of Completed Effort |
| **Coefficient of Variation (CV)** | (StdDev / Mean) × 100 |
| **Min Velocity** | Minimum sprint completed effort |
| **Max Velocity** | Maximum sprint completed effort |
| **3-Sprint Rolling Avg** | Average of last 3 completed sprints |

#### Step 3.3: Trend Detection

Compare the last half of sprints to the first half:

| Trend | Condition |
|-------|-----------|
| **Accelerating** | Last-half average > First-half average by >10% |
| **Decelerating** | Last-half average < First-half average by >10% |
| **Stable** | Difference within ±10% |

Also compute per-sprint delta: compare each sprint to the previous one (`↑` increase / `↓` decrease / `→` flat within ±5%).

#### Step 3.4: Velocity Stability Rating

| Rating | Condition |
|--------|-----------|
| 🟢 **Stable & Predictable** | CV < 15% |
| 🟡 **Moderate Variability** | CV 15–30% |
| 🔴 **Highly Unstable** | CV > 30% |

---

### PHASE 4: Forecast & Risk Assessment

#### Step 4.1: Next Sprint Capacity Forecast

**Only if** at least 2 completed sprints exist:

| Scenario | Formula |
|----------|---------|
| **Optimistic** | Rolling Average + 1 StdDev |
| **Realistic** | Rolling Average |
| **Conservative** | Rolling Average − 1 StdDev (min 0) |

Include forecast confidence based on velocity stability rating from Step 3.4.

#### Step 4.2: Commitment Accuracy Analysis

For each sprint, assess commitment health:

| Condition | Flag | Severity |
|-----------|------|----------|
| Completion Rate < 60% | `SEVERE_OVERCOMMIT` | 🔴 Critical |
| Completion Rate 60–80% | `OVERCOMMIT` | 🟡 Warning |
| Completion Rate 80–100% | `HEALTHY` | 🟢 On Track |
| Completion Rate > 100% | `UNDERCOMMIT` | 🔵 Under-planned |

#### Step 4.3: Risk Indicators

Evaluate across the sprint range:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | 3+ consecutive sprints with declining velocity | 🔴 Critical | `VELOCITY_DECLINE` |
| 2 | CV > 40% — highly unpredictable delivery | 🔴 Critical | `UNPREDICTABLE` |
| 3 | Average completion rate < 70% | 🟡 At Risk | `CHRONIC_OVERCOMMIT` |
| 4 | Last sprint velocity < 50% of average | 🟡 At Risk | `SUDDEN_DROP` |
| 5 | Carryover > 30% of committed for 2+ sprints | 🟡 At Risk | `PERSISTENT_CARRYOVER` |
| 6 | Stable velocity with >80% completion rate | 🟢 Healthy | `ON_TRACK` |
| 7 | Insufficient data (< 2 completed sprints) | ⚪ Unassessed | `INSUFFICIENT_DATA` |

---

### PHASE 5: Advanced Insights

#### Insight 1: Per-Resource Velocity Contribution

For each resource, calculate their contribution per sprint:
- Effort completed per sprint
- % of team velocity they represent
- Personal velocity trend (increasing/stable/decreasing)

Flag resources with:
- **Dominant contribution** (>40% of team velocity in any sprint) — bus factor risk
- **Declining trend** — potential capacity loss
- **Inconsistent output** — high personal CV

#### Insight 2: Per-Epic Velocity Distribution

Break velocity down by Epic:
- Effort completed per sprint per Epic
- Which Epics are getting the most/least velocity allocation
- Sprint-over-sprint shift in Epic focus

#### Insight 3: Commitment Pattern Analysis

Detect systematic commitment issues:
- **Over-committing trend** — committed consistently exceeds completed by >20%
- **Under-committing trend** — completed consistently exceeds committed (sandbagging)
- **Volatile commitment** — commitment varies wildly sprint-to-sprint (planning instability)

#### Insight 4: Sprint Efficiency Ratio

For each sprint:
- **Efficiency** = Completed / Committed
- **Item Completion Rate** = Completed Items / Committed Items
- Compare effort-based vs item-based rates to detect "cherry-picking" (completing many small items while deferring large ones)

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Iteration Scope | {user-provided sprint list} |
| Velocity-Bearing Type | {detected type, e.g., User Story} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Completed Sprints | {count} |
| Sprint Duration | {days} |
| Velocity Source | Auto-detected |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Sprint Velocity Summary

| Sprint | Dates | Committed ({Unit}) | Completed ({Unit}) | Completion % | Carryover ({Unit}) | Items (Done/Total) | Sprint Δ | Status |
|--------|-------|--------------------|--------------------|-------------|--------------------|--------------------|----------|--------|

Column headers dynamically reflect detected effort unit.

Status indicators:
- 🟢 Completion ≥ 80%
- 🟡 Completion 60–80%
- 🔴 Completion < 60%

Sprint Δ: `↑` / `↓` / `→` vs previous sprint

---

### Table 2: Velocity Statistics

| Metric | Value |
|--------|-------|
| Average Velocity | {value} {unit}/sprint |
| Median Velocity | {value} {unit}/sprint |
| 3-Sprint Rolling Average | {value} {unit} |
| Std Deviation | {value} |
| Coefficient of Variation | {value}% |
| Min Sprint Velocity | {value} ({sprint name}) |
| Max Sprint Velocity | {value} ({sprint name}) |
| Velocity Trend | Accelerating / Stable / Decelerating |
| Stability Rating | 🟢 / 🟡 / 🔴 |

---

### Table 3: Next Sprint Forecast

| Scenario | Forecast ({Unit}) | Confidence |
|----------|-------------------|-----------|
| 🟢 Optimistic | {rolling avg + 1σ} | {stability rating} |
| 🟡 Realistic | {rolling avg} | {stability rating} |
| 🔴 Conservative | {rolling avg − 1σ} | {stability rating} |

If fewer than 2 completed sprints → display note: "Insufficient data for forecast — need ≥2 completed sprints"

---

### Table 4: Commitment Accuracy

| Sprint | Committed | Completed | Completion % | Commitment Health | Pattern |
|--------|-----------|-----------|-------------|-------------------|---------|

Pattern: Over-commit / Healthy / Under-commit

---

### Table 5: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `VELOCITY_DECLINE` → "Investigate root cause — team changes, scope complexity, blockers"
- `UNPREDICTABLE` → "Improve estimation practices, break down large items"
- `CHRONIC_OVERCOMMIT` → "Reduce sprint commitment to match demonstrated velocity"
- `SUDDEN_DROP` → "Review last sprint for anomalies — holidays, incidents, attrition"
- `PERSISTENT_CARRYOVER` → "Investigate incomplete items — are they blocked or mis-estimated?"
- `INSUFFICIENT_DATA` → "Continue tracking — need ≥2 completed sprints for meaningful analysis"

---

### Table 6: Per-Resource Velocity

| Resource | Sprint 1 | Sprint 2 | ... | Total | % of Team | Trend | Flags |
|----------|----------|----------|-----|-------|-----------|-------|-------|

---

### Table 7: Per-Epic Velocity

| Epic | Sprint 1 | Sprint 2 | ... | Total | % of Velocity | Trend |
|------|----------|----------|-----|-------|---------------|-------|

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\velocity-trend-analysis.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall velocity health badge
- Summary KPI cards: Sprints Analyzed | Avg Velocity | Velocity Trend (with arrow) | Stability Rating | Avg Completion Rate | Next Sprint Forecast (Realistic)

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Epic Filter**: Multi-select dropdown — filter by specific epic(s). Default: all selected
- **Commitment Health Filter**: Checkboxes — Critical / Warning / On Track / Under-planned. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Velocity Trend**
- **Line chart**: X-axis = sprints, Y-axis = effort. Lines: Completed (blue solid), Committed (gray dashed), Rolling Average (orange dotted)
- Tooltip on hover showing exact committed, completed, completion %, and carryover
- Shaded band between optimistic and conservative forecast zones for future sprints
- Table below with columns from Table 1

**4. Section: Committed vs Completed**
- **Grouped bar chart**: side-by-side bars per sprint — Committed (light blue) vs Completed (dark blue)
- Completion % displayed as text label above each sprint group
- Red/yellow/green status indicator per sprint
- Table below with columns from Table 4

**5. Section: Velocity Statistics & Forecast**
- KPI cards for avg, median, stddev, CV, min, max, trend, stability
- **Gauge chart** or **speedometer** showing realistic forecast with optimistic/conservative range
- Table below with columns from Tables 2 and 3

**6. Section: Per-Resource Velocity**
- **Stacked area chart**: resource contributions stacked across sprints showing team composition
- Toggle individual resources on/off
- Highlight resources with >40% contribution (bus factor risk)
- Table below with columns from Table 6

**7. Section: Per-Epic Velocity**
- **Stacked bar chart**: effort completed per sprint broken down by Epic
- Shows how velocity allocation shifts across Epics over time
- Table below with columns from Table 7

**8. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy items
- Traffic-light indicator per risk factor
- Table below with columns from Table 5

**9. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

**10. Section: Data Quality Report**
- Compact table with all Data Quality metrics
- Color-coded confidence badge

### Filter Implementation Requirements

```
Filters must:
1. Be rendered at the top of the page in a sticky/collapsible bar
2. Apply instantly via JavaScript (no server round-trips)
3. Update all charts (via Chart.js .update()), tables (via row visibility toggle),
   and KPI cards (via recalculation from filtered dataset)
4. Show a "Showing X of Y sprints" counter that updates with filters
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
- `sprints`: array of sprint objects with dates, committed, completed, carryover, completion rate, items
- `velocity`: statistical metrics (avg, median, stddev, CV, min, max, trend, stability)
- `forecast`: optimistic, realistic, conservative values with confidence
- `resources`: array of resource objects with per-sprint effort and trend
- `epics`: array of epic objects with per-sprint effort breakdown
- `risks`: array of risk factor objects with status, details, recommendations
- `insights`: array of insight objects with type, severity, description
- `commitmentAnalysis`: per-sprint commitment health flags
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint duration

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data on items | Group all items under "Unassigned Sprint"; log: "⚠️ No iteration data — sprint-level analysis limited" |
| Fewer than 2 completed sprints | Disable trend and forecast; log: "⚠️ Insufficient sprint data — need ≥2 completed sprints for trend analysis" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Empty sprint (no items) | Include sprint row with zero values; log: "⚠️ Sprint '{name}' has no assigned items" |
| Mixed effort fields | Use primary detected field; count nulls; report population % |
| Sprint with no date range | Exclude from trend/forecast; log: "⚠️ Sprint '{name}' has no date range — excluded from time-based analysis" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Completed sprints (with data) | {count} |
| Total work items analyzed | {count} |
| Unique resources detected | {count} |
| Unique epics detected | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Items with state assignment | {%} |
| Items with iteration assignment | {%} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Velocity Trend** — Is the team accelerating, decelerating, or stable? Include magnitude.
2. **Commitment Accuracy** — Are sprints consistently over- or under-committed? Suggest target commitment.
3. **Predictability** — Can future sprints be reliably forecast? Cite CV and stability rating.
4. **Carryover Pattern** — Is work consistently spilling over? Which sprints and items are most affected?
5. **Resource Concentration** — Are 1–2 people carrying the team? Bus factor risk assessment.
6. **Epic Focus Shifts** — Is velocity being spread too thin or concentrated appropriately?
7. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Commitment calibration (recommended commitment based on demonstrated velocity)
   - Estimation improvement (if CV is high, suggest item breakdown strategies)
   - Capacity planning (flag under-resourced or over-resourced sprints)
   - Carryover mitigation (strategies for reducing persistent spillover)
   - Trend reversal (if decelerating, suggest investigation areas)
