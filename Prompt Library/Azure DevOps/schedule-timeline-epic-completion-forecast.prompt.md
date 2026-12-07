---
description: "Schedule & Timeline - Epic Completion Forecast: Process-agnostic cumulative burnup modelling per Epic, velocity-based completion forecasting, scope creep detection, effort concentration risk analysis, and at-risk delivery flagging across any ADO template."
agent: agent
---

<!--
  Prompt ID:    ST-002-U
  Category:     Schedule & Timeline Insights
  Tags:         burnup, epic-forecast, completion, schedule, deadline, scope-creep, velocity, forecast, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Schedule & Timeline — Epic Completion Forecast

## Category
Schedule & Timeline Insights

## Purpose
Build **cumulative burnup models** for each user-specified Epic based on leaf-level effort data, forecast the completion sprint using observed velocity, detect scope creep across the sprint timeline, identify **fragile effort concentration** patterns (single-resource dependencies, Feature bottlenecks, decelerating burn rates), flag Epics at risk of missing their delivery window, and surface early-completion candidates whose capacity can be reallocated — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive resource detection** — extracts resource identity from AssignedTo with parent fallback
- **Multi-dimensional risk analysis** — combines velocity trends, scope growth, effort concentration, and completion trajectory
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`). User must explicitly provide this value every time. The full sprint range defines the project timeline for burnup and forecasting. |
| `epicIds` | **Always ask user** | Comma-separated Epic IDs to analyze (e.g., `2502, 2503, 2505`). User must explicitly provide this value every time. Only these Epics and their descendant work items will be analyzed. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `completionThreshold` | 100% | Percentage of effort considered "complete" for forecast purposes (e.g., 90% for MVP milestone) |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations or Epics were mentioned earlier):
> Please provide:
> 1. **Sprints to analyze** — list all sprint names in the project timeline, separated by commas.
>    The full range defines the burnup and forecasting horizon.
>    Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`
> 2. **Epic IDs** — comma-separated list of Epic work item IDs to forecast.
>    Example: `2502, 2503, 2505`

Ask only if relevant:
> - **Completion threshold** (optional — defaults to 100%; set lower for MVP milestones, e.g., 90%)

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
- **Epic-level type** — the top-level work item type being forecast (typically Epic)
- **Feature-level type** — the mid-level child grouping under Epics (typically Feature)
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

Additionally, detect if **Completed Work** and **Remaining Work** fields are populated — these provide richer burnup accuracy when available.

Record as `CONFIG.effortField`, `CONFIG.effortUnit`, and `CONFIG.hasCompletedWork` (true/false).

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

Assign each sprint a **sequential index** (1-based) for timeline calculations. Record the total sprint count as `CONFIG.totalSprintCount`.

Compute sprint duration in days from the date ranges. Classify sprints as completed (end date < today), in-progress (start ≤ today ≤ end), or future (start > today).

Determine:
- `CONFIG.completedSprintCount` — number of completed sprints in scope
- `CONFIG.currentSprint` — the in-progress sprint (if any)
- `CONFIG.remainingSprintCount` — number of future sprints (including current if in-progress)
- `CONFIG.elapsedPercent` — completedSprintCount / totalSprintCount × 100

#### Step 1.5: Retrieve Epic Details

Fetch each Epic from the user-provided `epicIds` list to obtain:
- Title, State, Area Path, Assigned To
- Any target date field if populated (e.g., Target Date, Due Date)
- Validate all IDs exist; report any invalid/missing IDs

#### Step 1.6: Build Runtime Configuration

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
  hasCompletedWork: true | false,
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  completedSprintCount: {count},
  currentSprint: "{name or null}",
  remainingSprintCount: {count},
  elapsedPercent: {%},
  epicIds: ["{user-provided Epic IDs}"],
  epicNames: { "{id}": "{title}", ... },
  completionThreshold: {value}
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
- Completed Work — if available, actual effort completed
- Remaining Work — if available, remaining effort estimate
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

#### Step 2.5: Detect Scope Changes Across Sprints

To track scope creep, determine when leaf items were **added to scope**:
- Use `Created Date` to identify which sprint the item was first available
- If `Created Date` falls within a sprint's date range, that sprint is the "scope-add" sprint
- Items created before the first sprint in scope are considered "original scope"
- Items created during or after the first sprint are "scope additions"

#### Step 2.6: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, completedWork, remainingWork, areaPath, scopeAddSprint}` records.

---

### PHASE 3: Burnup Model Construction

For each Epic in `epicIds`, build a cumulative burnup model across all sprints in scope.

#### Step 3.1: Per-Sprint Aggregation

For each sprint (in chronological order), compute:

| Metric | Formula |
|--------|---------|
| **Sprint Scope** | Total effort of all leaf items under this Epic that existed by the end of this sprint (cumulative — includes items added in previous sprints and this sprint) |
| **Scope Added This Sprint** | Effort of leaf items whose `scopeAddSprint` = this sprint (excluding items in original scope) |
| **Completed This Sprint** | Effort of leaf items with normalized state = Done AND Iteration Path = this sprint |
| **Cumulative Completed** | Running total of completed effort through this sprint |
| **Completion %** | (Cumulative Completed / Sprint Scope) × 100 |
| **Remaining** | Sprint Scope − Cumulative Completed |
| **In Progress** | Effort of leaf items with normalized state = InProgress in this sprint |

#### Step 3.2: Scope Trajectory

Track how total scope evolves sprint-over-sprint:

| Metric | Formula |
|--------|---------|
| **Initial Scope** | Total effort as of the first sprint in scope |
| **Final Scope** | Total effort as of the latest completed sprint |
| **Scope Growth** | Final Scope − Initial Scope |
| **Scope Growth %** | (Scope Growth / Initial Scope) × 100 |
| **Scope-Adjusted Growth** | If growth > 15%, flag as ⚠️ "Significant scope creep" |

#### Step 3.3: Velocity Calculation

For each sprint with completed work, record the burn rate:

| Metric | Formula |
|--------|---------|
| **Sprint Velocity** | Completed effort in that sprint |
| **Average Velocity** | Mean of all sprint velocities (sprints with activity only) |
| **Last-3 Average** | Mean of last 3 completed sprints (more recent trend) |
| **Velocity Trend** | Accelerating (last-3 > average) / Stable (within ±10%) / Decelerating (last-3 < average) |
| **Min Velocity** | Lowest sprint velocity (pessimistic scenario) |
| **Max Velocity** | Highest sprint velocity (optimistic scenario) |

#### Step 3.4: Completion Forecast

For each Epic, project when it will reach the `completionThreshold`:

| Metric | Formula |
|--------|---------|
| **Remaining to Threshold** | (Sprint Scope × completionThreshold / 100) − Cumulative Completed |
| **Sprints to Complete (Avg)** | ceil(Remaining to Threshold / Average Velocity) |
| **Sprints to Complete (Last-3)** | ceil(Remaining to Threshold / Last-3 Average) |
| **Sprints to Complete (Pessimistic)** | ceil(Remaining to Threshold / Min Velocity) |
| **Sprints to Complete (Optimistic)** | ceil(Remaining to Threshold / Max Velocity) |
| **Forecast Sprint (Avg)** | Current Sprint Index + Sprints to Complete (Avg) |
| **Forecast Sprint (Last-3)** | Current Sprint Index + Sprints to Complete (Last-3) |
| **Forecast Sprint (Pessimistic)** | Current Sprint Index + Sprints to Complete (Pessimistic) |
| **Forecast Sprint (Optimistic)** | Current Sprint Index + Sprints to Complete (Optimistic) |

If Average Velocity = 0, set Forecast = "∞ — No completed work" and flag as 🔴.

#### Step 3.5: Delivery Risk Classification

For each Epic, determine risk status by comparing forecast to the last sprint in `iterationScope`:

| Forecast vs Last Sprint | Status | Indicator |
|------------------------|--------|-----------|
| Avg Forecast ≤ Last Sprint Index | **On Track** | 🟢 |
| Avg Forecast = Last Sprint Index + 1 | **At Risk** | 🟡 |
| Avg Forecast > Last Sprint Index + 1 | **Will Miss** | 🔴 |
| Already 100% complete | **Complete** | ✅ |

---

### PHASE 4: Concentration & Fragility Analysis

#### Analysis 4.1: Resource Concentration

For each Epic, analyze who is doing the work:

| Metric | Formula |
|--------|---------|
| **Resource Count** | Distinct resources contributing to this Epic |
| **Top Contributor** | Resource with the highest completed effort |
| **Top Contributor %** | (Top Contributor's completed effort / Total completed) × 100 |
| **Single-Resource Risk** | true if Top Contributor % > 50% |

Flag: ⚠️ "Single-resource dependency — {resource} has done {%}% of completed work on {Epic}"

#### Analysis 4.2: Feature Bottleneck Detection

For each Epic, analyze effort distribution across its child Features:

| Metric | Formula |
|--------|---------|
| **Feature Count** | Distinct Features under this Epic |
| **Remaining by Feature** | Remaining effort grouped by Feature |
| **Top Remaining Feature** | Feature with the most remaining effort |
| **Top Remaining %** | (Top Feature Remaining / Epic Remaining) × 100 |
| **Feature Bottleneck** | true if Top Remaining % > 60% |

Flag: ⚠️ "Feature bottleneck — {Feature} holds {%}% of remaining effort on {Epic}"

#### Analysis 4.3: Burn Rate Trend Analysis

For each Epic, evaluate whether the velocity is stable, accelerating, or decelerating:

| Condition | Flag |
|-----------|------|
| Last sprint velocity < 50% of average | 🔴 "Decelerating — burn rate dropped significantly" |
| Last sprint velocity < average (but ≥50%) | 🟡 "Slowing — burn rate below average" |
| Last sprint velocity ≥ average | 🟢 "Stable/accelerating" |
| No completed work in last sprint | 🔴 "Stalled — no progress in most recent sprint" |

#### Analysis 4.4: Completion Trajectory Consistency

For each Epic, check if the completion % progression is consistent or erratic:

| Metric | Formula |
|--------|---------|
| **Expected Progress** | CONFIG.elapsedPercent × (completionThreshold / 100) |
| **Actual Progress** | Current Completion % |
| **Progress Gap** | Expected Progress − Actual Progress |
| **Behind Schedule** | true if Progress Gap > 15 percentage points |

Flag: ⚠️ "Behind schedule — expected {expected}% but only at {actual}% ({gap}pp gap)"

#### Analysis 4.5: Early Completion Candidates

Identify Epics that are ahead of schedule:

| Condition | Flag |
|-----------|------|
| Completion % > 80% AND Forecast Sprint < Last Sprint Index − 1 | ✅ "Ahead of schedule — potential resource reallocation opportunity" |
| Already complete (100%) | ✅ "Complete — resources available for reallocation" |

For each early-completion candidate, identify their resources and calculate available capacity hours for reallocation to at-risk Epics.

#### Analysis 4.6: Sprint-Level Effort Distribution

For each Epic, analyze how remaining effort is distributed across future sprints:

| Metric | Formula |
|--------|---------|
| **Remaining Items per Sprint** | Count of ToDo/InProgress items assigned to each remaining sprint |
| **Remaining Effort per Sprint** | Effort of ToDo/InProgress items per remaining sprint |
| **Unassigned to Sprint** | Items/effort not assigned to any future sprint |
| **Overloaded Sprints** | Sprints where assigned effort exceeds average velocity |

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
| Has Completed Work Field | Yes / No |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Iteration Scope | {user-provided sprint list} |
| Total Sprints | {count} |
| Completed Sprints | {count} |
| Current Sprint | {name or "None"} |
| Remaining Sprints | {count} |
| Timeline Elapsed | {%} |
| Epic IDs | {user-provided IDs} |
| Completion Threshold | {value}% |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Epic Burnup Summary

| Epic | S1 Scope | S1 Done | S2 Scope | S2 Done | ... | Total Scope | Cumulative Done | Completion % | Remaining | Status |
|------|----------|---------|----------|---------|-----|------------|-----------------|-------------|-----------|--------|

One row per Epic. Sprint columns show scope and completed per sprint. Status: 🟢 / 🟡 / 🔴 / ✅

---

### Table 2: Completion Forecast

| Epic | Scope ({Unit}) | Done ({Unit}) | Remaining | Avg Velocity | Last-3 Velocity | Trend | Sprints Left (Avg) | Sprints Left (Last-3) | Forecast Sprint (Avg) | Forecast Sprint (Pessimistic) | Forecast Sprint (Optimistic) | Last Sprint | Variance | Status |
|------|---------------|--------------|-----------|-------------|-----------------|-------|-------------------|-----------------------|-----------------------|-------------------------------|-----------------------------|-----------|---------| --------|

Sorted by Status severity (🔴 first), then by Variance descending. Column headers dynamically reflect detected effort unit.

---

### Table 3: Scope Creep Tracker

| Epic | Initial Scope ({Unit}) | Current Scope ({Unit}) | Growth | Growth % | Sprint(s) with Scope Additions | Items Added | Flag |
|------|----------------------|----------------------|--------|----------|-------------------------------|-------------|------|

Flag: ⚠️ if Growth % > 15%, 🔴 if Growth % > 30%

---

### Table 4: Concentration Risk

| Epic | Resources | Top Contributor | Their % of Done | Remaining Bottleneck Feature | Feature's % of Remaining | Resource Risk | Feature Risk |
|------|-----------|----------------|-----------------|-----------------------------|--------------------------|--------------| -------------|

Resource Risk: 🔴 if Top Contributor % > 70%, 🟡 if > 50%, 🟢 otherwise
Feature Risk: 🔴 if Feature % > 80%, 🟡 if > 60%, 🟢 otherwise

---

### Table 5: Burn Rate Trend

| Epic | S1 Velocity | S2 Velocity | ... | Avg Velocity | Last-3 Avg | Min | Max | Trend | Flag |
|------|------------|------------|-----|-------------|-----------|-----|-----|-------|------|

Trend: 🟢 Accelerating / 🟡 Stable / 🔴 Decelerating / 🔴 Stalled

---

### Table 6: Early Completion & Reallocation

| Epic | Completion % | Forecast Sprint | Last Sprint | Sprints Ahead | Available Resources | Available Capacity ({Unit}) | Suggested Reallocation Target |
|------|-------------|-----------------|-------------|---------------|--------------------|-----------------------------|------------------------------|

Only Epics that are ahead of schedule or complete. Lists resources and capacity that could be reallocated to at-risk Epics.

---

### Table 7: Per-Feature Breakdown (within each Epic)

| Epic | Feature | Total Effort ({Unit}) | Done | InProgress | ToDo | Completion % | Remaining | Bottleneck? |
|------|---------|----------------------|------|-----------|------|-------------|-----------|------------|

Sorted by Epic then by Remaining descending. Bottleneck: ⚠️ if Feature holds >60% of Epic's remaining effort.

---

### Table 8: Sprint-Level Remaining Effort

| Epic | Sprint | Assigned Items | Assigned Effort ({Unit}) | Avg Velocity | Load vs Velocity | Flag |
|------|--------|---------------|------------------------|--------------|-----------------| ------|

Flag: 🔴 "Overloaded" if assigned effort > 1.2× avg velocity, 🟡 if > 1.0×, 🟢 otherwise. Include "Unassigned" row for items with no future sprint.

---

### Table 9: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Assess the following risk indicators:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Avg Forecast > Last Sprint + 1 | 🔴 Critical | `WILL_MISS_DEADLINE` |
| 2 | Scope Growth > 30% | 🔴 Critical | `SEVERE_SCOPE_CREEP` |
| 3 | Top contributor > 70% + At Risk Epic | 🔴 Critical | `CRITICAL_SINGLE_RESOURCE` |
| 4 | Stalled — no progress in last sprint | 🔴 Critical | `STALLED` |
| 5 | Avg Forecast = Last Sprint + 1 | 🟡 At Risk | `AT_RISK_DEADLINE` |
| 6 | Scope Growth 15–30% | 🟡 At Risk | `SCOPE_CREEP` |
| 7 | Top contributor > 50% | 🟡 At Risk | `RESOURCE_CONCENTRATION` |
| 8 | Decelerating burn rate | 🟡 At Risk | `DECELERATING` |
| 9 | Feature bottleneck > 60% remaining | 🟡 At Risk | `FEATURE_BOTTLENECK` |
| 10 | Behind schedule (>15pp gap) | 🟡 At Risk | `BEHIND_SCHEDULE` |
| 11 | Already complete | 🟢 Healthy | `COMPLETE` |
| 12 | On track + stable/accelerating velocity | 🟢 Healthy | `ON_TRACK` |

Recommended actions by flag:
- `WILL_MISS_DEADLINE` → "Epic will not complete within the sprint timeline. Options: (1) reduce scope by deferring low-priority Features, (2) add resources from early-completion Epics, (3) negotiate deadline extension with stakeholders."
- `SEVERE_SCOPE_CREEP` → "Scope has grown >30% since baseline. Freeze scope additions immediately. Review recently added items for deferral. Establish a scope change approval gate."
- `CRITICAL_SINGLE_RESOURCE` → "An at-risk Epic depends heavily on one person. Cross-train a second contributor immediately. Pair-program on critical deliverables."
- `STALLED` → "No progress in the most recent sprint. Investigate root cause (blockers? reassignment? competing priorities?). Escalate to delivery management."
- `AT_RISK_DEADLINE` → "Epic is borderline for the deadline. Monitor closely. Consider scope trim of lowest-priority Features."
- `SCOPE_CREEP` → "Scope growth is notable (15-30%). Review new additions for necessity. Track scope trajectory weekly."
- `RESOURCE_CONCENTRATION` → "Significant work concentration on one person. Redistribute tasks to reduce bus factor risk."
- `DECELERATING` → "Burn rate is declining. Investigate impediments. Check if team capacity has decreased."
- `FEATURE_BOTTLENECK` → "Remaining effort is concentrated in one Feature. Ensure that Feature has adequate resources and no blockers."
- `BEHIND_SCHEDULE` → "Completion % trails the expected timeline progress. Review if the gap is recoverable or requires scope adjustment."
- `COMPLETE` → "Epic is done. Identify available resources for reallocation to at-risk Epics."
- `ON_TRACK` → "Epic is progressing well. Continue current approach and velocity."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\epic-completion-forecast.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall forecast health badge (🟢🟡🔴)
- Summary KPI cards: Epics Analyzed | On Track | At Risk | Will Miss | Complete | Total Scope ({Unit}) | Avg Completion % | Avg Scope Growth %

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Status Filter**: Checkboxes — On Track / At Risk / Will Miss / Complete. Default: all checked
- **Completion Range Slider**: Filter to show only Epics within a specific completion % range (0–100)

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Epic Burnup Charts**
- **One line chart per Epic** (or combined overlay if ≤5 Epics):
  - X-axis: Sprint names (chronological)
  - Y-axis: Effort ({unit})
  - **Solid gray line** = Total Scope (may step up with scope additions)
  - **Solid blue line** = Cumulative Completed
  - **Dotted blue projection line** = Forecast extension (average velocity)
  - **Shaded blue band** = Optimistic–Pessimistic forecast range
  - **Shaded pink area** = Gap between Scope and Completed (remaining work)
  - **Dashed vertical line** = Last sprint in scope (delivery deadline)
  - **Green marker** = Forecast completion sprint (average)
  - Title: "Burnup — {epicName}"
- **Combined mini burnup row**: Compact sparkline-style burnup for all Epics side-by-side for quick comparison
- Table below with columns from Table 1

**4. Section: Completion Forecast Summary**
- **Horizontal bar chart**: Epics sorted by forecast variance. Bar shows completed (green) + remaining projected (orange). Vertical dashed line at last sprint (deadline).
- **Color-coded by status**: 🟢 On Track / 🟡 At Risk / 🔴 Will Miss / ✅ Complete
- **Annotation labels**: Forecast sprint name on each bar
- Table below with columns from Table 2

**5. Section: Velocity Trend**
- **Multi-line chart**: One line per Epic showing sprint velocity over time
- **Horizontal reference line**: Average velocity per Epic (dashed)
- **Trend indicators**: Arrow icons showing accelerating/stable/decelerating
- Table below with columns from Table 5

**6. Section: Scope Creep Tracker**
- **Stacked area chart**: Per Epic showing original scope (base) + scope additions by sprint (stacked increments)
- **Growth % annotations** on each Epic's area
- Highlight Epics with >15% scope growth
- Table below with columns from Table 3

**7. Section: Concentration Risk**
- **Grouped bar chart**: Per Epic showing Top Contributor % (resource concentration) and Top Feature % (Feature bottleneck) side by side
- **Threshold lines**: 50% (warning) and 70% (critical) horizontal markers
- Color bars red when exceeding critical threshold, yellow when exceeding warning
- Table below with columns from Table 4

**8. Section: Per-Feature Breakdown**
- **Stacked horizontal bar per Epic**: Each Epic shows its Features as stacked bars, colored by completion status (done=green, in-progress=blue, todo=gray)
- **Bottleneck marker**: ⚠️ icon on Features holding >60% of remaining effort
- Table below with columns from Table 7

**9. Section: Resource Reallocation Opportunities**
- **Sankey-style or flow diagram** (or grouped card layout): Shows resources from early-completion Epics that could be moved to at-risk Epics
- **From** (green Epic cards) → **Resource** (capacity hours available) → **To** (red/yellow Epic cards)
- Table below with columns from Table 6

**10. Section: Sprint Load Distribution**
- **Grouped bar chart**: Per sprint showing assigned effort vs average velocity per Epic
- **Overload markers**: Red shading on sprints exceeding velocity
- **Unassigned effort bar**: Separate bar showing effort not assigned to any future sprint
- Table below with columns from Table 8

**11. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 9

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
4. Show a "Showing X of Y Epics" counter that updates with filters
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
- `epics`: array of Epic objects with burnup data, forecast, scope growth, velocity, concentration, status, flags
- `burnupTimeline`: Epic × Sprint matrix with scope, completed, cumulative values
- `forecasts`: per-Epic forecast scenarios (avg, last-3, pessimistic, optimistic)
- `scopeCreep`: per-Epic scope change tracking with growth %, sprint additions
- `concentration`: per-Epic resource and Feature concentration data
- `velocityTrend`: per-Epic sprint velocities, averages, trends
- `featureBreakdown`: per-Epic per-Feature effort/completion breakdown
- `earlyCompletion`: resources available for reallocation from ahead-of-schedule Epics
- `sprintLoad`: per-Epic per-Sprint remaining effort vs velocity
- `riskFlags`: array of all detected risk flags with Epic, severity, detail, mitigation
- `risks`: array of risk assessment objects with status, details, recommendations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, completion threshold

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data on items | Group all under "Unassigned Sprint"; log: "⚠️ No iteration data — sprint-level analysis limited" |
| Epic with no leaf items | Report Epic with 0 effort, 0 velocity, Forecast = "∞"; log: "⚠️ Epic '{name}' has no child items" |
| No Parent field on items | Cannot resolve Feature/Epic ancestry; log: "⚠️ No Parent links — Feature breakdown limited" |
| Average velocity = 0 | Forecast = "∞ — No completed work"; flag as 🔴 Stalled; log: "⚠️ Epic '{name}' has zero velocity" |
| Epic ID not found | Report as invalid; log: "⚠️ Epic ID '{id}' not found in project" |
| No AssignedTo on items | Fall back to parent's AssignedTo; if still empty, label "Unassigned"; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Single sprint in scope | Velocity trend not meaningful; forecast based on single data point; log: "ℹ️ Only 1 sprint — trend analysis limited" |
| Completed Work field absent | Use effort field + state mapping for burnup (effort counted as "done" when state = Done); log: "ℹ️ No Completed Work field — using state-based completion" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Total sprint count (timeline) | {count} |
| Completed sprints | {count} |
| Timeline elapsed | {%} |
| Epics analyzed | {count} |
| Epic IDs requested | {user-provided list} |
| Invalid Epic IDs | {list or "None"} |
| Features detected | {count} |
| Leaf-level items analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Completed Work field available | Yes / No |
| Items with Assigned To | {%} |
| Items with Parent link | {%} |
| Items with Iteration Path | {%} |
| Unique resources detected | {count} |
| Epics on track (🟢) | {count} |
| Epics at risk (🟡) | {count} |
| Epics will miss (🔴) | {count} |
| Epics complete (✅) | {count} |
| Scope creep detected (>15%) | {count} Epics |
| Single-resource risks | {count} Epics |
| Feature bottlenecks | {count} Epics |
| Decelerating Epics | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Deadline Risks** — Epics projected to miss the last sprint with effort/sprints gap. Quantify the shortfall: "{remaining} {unit} remaining at {velocity} {unit}/sprint — needs {N} more sprints beyond timeline."
2. **Early Finishers & Reallocation** — Epics ahead of schedule with resources that could be moved to at-risk Epics. Quantify available capacity: "{resource} has ~{hours} available from Sprint {N}."
3. **Scope Creep Impact** — Epics with growing scope undermining forecasts. Quantify: "Scope grew by {%}% ({added} {unit}) since Sprint 1 — this shifted the forecast by {N} sprints."
4. **Fragile Epics** — Single-resource dependencies, Feature bottlenecks, or decelerating burn rates. Specific person × Epic combinations at risk.
5. **Velocity Trends** — Epics with concerning velocity patterns. Contrast accelerating vs decelerating Epics.
6. **Sprint Load Balance** — Future sprints that are overloaded or underloaded relative to velocity. Opportunities to level-load.
7. **Feature-Level Bottlenecks** — Features holding disproportionate remaining effort within at-risk Epics.
8. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Resource reallocation (move capacity from early-completion to at-risk Epics)
   - Scope negotiation (defer low-priority Features on will-miss Epics)
   - Velocity recovery (investigate and remove impediments for decelerating Epics)
   - Cross-training (reduce single-resource concentration on fragile Epics)
   - Sprint load balancing (redistribute remaining effort across future sprints)

### Executive Summary

Generate a concise executive summary block:

```
EPIC COMPLETION FORECAST — {projectName}
Generated: {date}
Sprint Timeline: {first sprint} → {last sprint} ({total} sprints, {elapsed}% elapsed)
Completion Threshold: {threshold}%

• {onTrack} of {total} Epics are ON TRACK for delivery within the sprint timeline
• {atRisk} Epic(s) are AT RISK — projected to complete {N} sprint(s) late
• {willMiss} Epic(s) WILL MISS — projected shortfall of {N}+ sprints
• Top risk: "{epicName}" — {remaining} {unit} remaining at {velocity} {unit}/sprint
• Scope growth: {avgGrowth}% average across analyzed Epics
• Resource reallocation opportunity: {resource(s)} from "{earlyEpic}" → "{atRiskEpic}"
• Action required: {specific top-priority recommendation}
```
