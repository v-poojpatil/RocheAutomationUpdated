---
description: "Resource Management - Resource Capacity vs Allocation Gap Analysis: Process-agnostic comparison of available team capacity against planned work allocation to detect over/under-utilization, capacity gaps, and rebalancing opportunities across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RM-001-U
  Category:     Resource Management
  Tags:         capacity, allocation, gap-analysis, over-allocation, under-utilization, workload-balance, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Resource Management — Resource Capacity vs Allocation Gap Analysis

## Category
Resource Management

## Purpose
Provide a consolidated, **process-agnostic** comparison of each team member's available capacity against their allocated and remaining work across sprints, detect over-allocation and under-utilization patterns, identify unassigned work representing unplanned capacity needs, surface capacity gaps that threaten delivery, and recommend specific rebalancing actions — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive capacity detection** — discovers team capacity configuration at runtime; falls back to effort-based estimation if capacity not configured
- **Multi-dimensional breakdown** — analyzes capacity gaps across resource, sprint, Epic, and component dimensions
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 2, Sprint 3, Sprint 4`). User must explicitly provide this value every time. Include current and/or upcoming sprints for capacity planning. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Capacity vs Allocation Gap Analysis.
> List the sprint names separated by commas — include current and/or upcoming sprints.
> Example: `Sprint 2, Sprint 3, Sprint 4`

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
- **Allocation-bearing level** — the leaf-level type where effort is tracked in hours (typically Task)
- **Velocity-bearing level** — the execution-level type where story points are tracked (typically User Story / PBI)

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level items and check which effort fields are populated:

| Priority | Field Name | Display Name | Purpose |
|----------|------------|-------------|---------|
| 1 | Original Estimate | Original Estimate (hours) | Planned allocation |
| 2 | Remaining Work | Remaining Work (hours) | Current remaining effort |
| 3 | Completed Work | Completed Work (hours) | Actual effort logged |
| 4 | Effort | Effort (points) | Alternative effort tracking |
| 5 | *(fallback)* | Work Item Count | Proxy when no effort data |

Select the **first field with >50% population rate** as the primary allocation metric. If none meet threshold, fall back to **work item count** and log a warning.

Record findings as:
- `CONFIG.allocationField` — primary field for measuring allocated work (typically Original Estimate)
- `CONFIG.remainingField` — field for remaining effort (typically Remaining Work)
- `CONFIG.completedField` — field for completed effort (typically Completed Work)
- `CONFIG.effortUnit` — Hours / Points / Count

#### Step 1.3: Detect State Model

Collect distinct State values observed across leaf-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing |
| **Done** | Done, Closed, Completed, Removed, Cut |

Log any unmapped states as warnings.

#### Step 1.4: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path (e.g., `Sprint 2` → `ProjectName\Sprint 2`).

Compute sprint duration in working days from the date ranges. Classify sprints as completed (end date < today), in-progress (start ≤ today ≤ end), or future (start > today).

#### Step 1.5: Detect Team Capacity

For each sprint in scope, attempt to retrieve team capacity data:
- Per-member daily capacity (hours per day)
- Days off / capacity adjustments per member
- Total available hours = (Sprint working days − Days off) × Daily capacity

If capacity data is not configured for a sprint, log: "⚠️ Team capacity not configured for {sprint} — capacity analysis will be limited to allocation-only view" and estimate capacity from total working days × standard 6 hrs/day.

Record per-member capacity per sprint.

#### Step 1.6: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  allocationBearingType: "{detected type, e.g., Task}",
  velocityBearingType: "{detected type, e.g., User Story}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type or null}",
    level3: "{execution-level type}",
    level4: "{leaf-level type or null}"
  },
  allocationField: "{Original Estimate or detected field}",
  remainingField: "{Remaining Work or detected field}",
  completedField: "{Completed Work or detected field}",
  effortUnit: "Hours | Points | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  iterationScope: ["{resolved iteration paths}"],
  sprintDurationWorkingDays: {count per sprint},
  sprintClassification: { "{sprint}": "past | current | future" },
  capacityConfigured: true | false,
  teamMembers: ["{detected members}"],
  capacityPerMemberPerSprint: { "{sprint}": { "{member}": {hours} } }
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

For each sprint in `iterationScope`, query all leaf-level (allocation-bearing) work items assigned to that sprint's Iteration Path.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — work item description
- Work Item Type — for classification
- State — current state
- Original Estimate — planned allocation (hours)
- Remaining Work — remaining effort (hours)
- Completed Work — actual effort logged (hours)
- Iteration Path — sprint assignment
- Assigned To — resource identity
- Area Path — component/module
- Parent — for Epic/Feature ancestry mapping
- Priority — for prioritization context
- Created Date — when item was created
- Changed Date — last modification

#### Step 2.2: Retrieve Velocity-Bearing Items (Context)

Additionally retrieve velocity-bearing items (User Stories / PBIs) for the same sprints to provide context on what the allocated work supports. This enables mapping tasks to their parent stories and Epics.

#### Step 2.3: Map Dimensional Attributes

For each leaf-level item, resolve:
- **Sprint** — from the Iteration Path field
- **Resource** — from AssignedTo. If empty, label as "Unassigned"
- **Epic** — walk up the Parent field chain to the top-level ancestor. Cache all parent lookups to avoid redundant calls. If the Parent field is empty or leads to a different project, label as "Unknown Epic"
- **Feature** — the mid-level ancestor (if present)
- **Parent Story** — the immediate parent velocity-bearing item
- **Area Path Component** — extract the leaf-level area path segment as the "component" name
- **State Category** — normalize to ToDo / InProgress / Done

#### Step 2.4: Build Dataset

Build a dataset of `{itemId, title, type, sprint, stateCategory, resource, epic, feature, parentStory, areaPath, component, originalEstimate, remainingWork, completedWork, priority, createdDate, isUnassigned}` records for multi-dimensional analysis.

---

### PHASE 3: Capacity vs Allocation Analysis

#### Analysis 3.1: Per-Resource Capacity Dashboard

For each team member, for each sprint:

| Metric | Formula |
|--------|---------|
| **Available Capacity** | From capacity configuration (hours) or estimated default |
| **Allocated Hours** | Sum of Original Estimate for their assigned non-Done items + Done items in that sprint |
| **Remaining Work** | Sum of Remaining Work for non-Done items |
| **Completed Work** | Sum of Completed Work for their items |
| **Allocation Rate** | (Allocated / Available) × 100 |
| **Remaining Rate** | (Remaining / Available) × 100 — shows current load status |
| **Gap (Hours)** | Available − Allocated (positive = slack, negative = overloaded) |

Status classification:

| Condition | Status | Indicator |
|-----------|--------|-----------|
| Allocation Rate > 120% | **Severely Over-allocated** | 🔴 Critical |
| Allocation Rate 110–120% | **Over-allocated** | 🟡 Warning |
| Allocation Rate 85–110% | **Optimal** | 🟢 Healthy |
| Allocation Rate 60–84% | **Under-utilized** | 🟡 Warning |
| Allocation Rate < 60% | **Significantly Under-utilized** | ⚠️ Flag |
| No capacity data | **Unknown** | ⚪ Unassessed |

#### Analysis 3.2: Team-Level Capacity Summary

For each sprint, aggregate:

| Metric | Formula |
|--------|---------|
| **Total Team Capacity** | Sum of all members' available capacity |
| **Total Allocated Work** | Sum of all Original Estimates in the sprint |
| **Total Remaining Work** | Sum of all Remaining Work |
| **Total Completed Work** | Sum of all Completed Work |
| **Team Allocation Rate** | (Total Allocated / Total Capacity) × 100 |
| **Unassigned Work** | Sum of Original Estimate for items with no Assigned To |
| **Net Capacity Gap** | Total Capacity − (Total Allocated + Unassigned Work) |
| **Effective Utilization** | (Completed Work / Available Capacity) × 100 — for past/current sprints |

#### Analysis 3.3: Sprint-over-Sprint Capacity Trend

Compare capacity metrics across sprints:
- Is the team becoming more or less over-allocated over time?
- Is the capacity gap growing or shrinking?
- Are specific resources consistently over-allocated or under-utilized?
- Is unassigned work increasing (planning gap) or decreasing?

#### Analysis 3.4: Per-Epic Allocation Distribution

For each Epic, aggregate allocated hours across team members:
- Which Epics consume the most team capacity?
- Are high-priority Epics adequately resourced?
- Is capacity spread too thin across too many Epics?

#### Analysis 3.5: Resource × Sprint Allocation Matrix

Build a pivot matrix:
- **Rows** = Resource names (sorted alphabetically)
- **Columns** = Sprint names (sorted chronologically)
- **Values** = Allocation Rate (%) with color coding

Identify:
- Resources with consistently high allocation (burnout risk)
- Resources with consistently low allocation (available capacity)
- Allocation spikes (sudden increases that may indicate unrealistic planning)

---

### PHASE 4: Gap Identification & Risk Assessment

#### Analysis 4.1: Unassigned Work Analysis

Identify all work items with no Assigned To:

| Metric | Formula |
|--------|---------|
| **Unassigned Count** | Number of items without an assignee |
| **Unassigned Hours** | Sum of Original Estimate for unassigned items |
| **% of Sprint Allocation** | (Unassigned Hours / Total Allocated) × 100 |
| **Priority Distribution** | Count of unassigned items by priority level |
| **Parent Story Coverage** | Which stories have unassigned child tasks |

Flag if unassigned work exceeds 10% of total sprint allocation — indicates planning gap.

#### Analysis 4.2: Allocation Balance Assessment

Evaluate workload distribution evenness:
- **Gini coefficient** or spread indicator for allocation fairness
- Identify the most over-allocated vs most under-utilized resource pair
- Calculate **rebalancing potential** — hours that could theoretically shift from under-utilized to over-allocated members (constrained by skill/domain)
- Flag sprints where one resource carries >40% of total allocation (concentration risk)

#### Analysis 4.3: Capacity Risk Indicators

Evaluate across the analysis window:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any resource >130% allocated | 🔴 Critical | `SEVERE_OVERALLOCATION` |
| 2 | Team-level allocation >110% of capacity | 🔴 Critical | `TEAM_OVERCOMMITTED` |
| 3 | Unassigned work >20% of sprint capacity | 🔴 Critical | `PLANNING_GAP` |
| 4 | Any resource >120% for 2+ consecutive sprints | 🟡 At Risk | `CHRONIC_OVERALLOCATION` |
| 5 | Any resource <50% allocated | 🟡 At Risk | `SIGNIFICANT_SLACK` |
| 6 | Allocation variance across team >2× (max/min ratio) | 🟡 At Risk | `WORKLOAD_IMBALANCE` |
| 7 | >30% of items have no Remaining Work populated | 🟡 At Risk | `TRACKING_GAP` |
| 8 | Single resource handles >40% of sprint allocation | 🟡 At Risk | `CONCENTRATION_RISK` |
| 9 | Team allocation 85–110% + balanced distribution | 🟢 Healthy | `CAPACITY_HEALTHY` |
| 10 | All resources within 60–120% allocation range | 🟢 Healthy | `TEAM_BALANCED` |
| 11 | No capacity configuration available | ⚪ Unassessed | `CAPACITY_UNKNOWN` |

Assign the **highest severity** flag if multiple conditions match. List all active flags.

#### Analysis 4.4: Rebalancing Recommendations

For each over-allocated resource, suggest specific rebalancing:
- Identify under-utilized resources in the same sprint
- Match by Epic/Feature/Area Path overlap (skill compatibility)
- Calculate hours to shift to bring both within optimal range
- List specific task candidates for reassignment (lowest priority first, or smallest effort first)

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Allocation-Bearing Type | {detected type, e.g., Task} |
| Allocation Field | {field} ({unit}) |
| Remaining Work Field | {field or "Not available"} |
| Completed Work Field | {field or "Not available"} |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Iteration Scope | {user-provided sprint list} |
| Sprints Analyzed | {count} ({date ranges}) |
| Team Capacity Configured | Yes / No / Partial |
| Team Members Detected | {count} |
| Total Items in Scope | {count} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Resource Capacity vs Allocation (Per Sprint)

| Resource | Sprint | Available (hrs) | Allocated (hrs) | Completed (hrs) | Remaining (hrs) | Allocation % | Gap (hrs) | Status |
|----------|--------|----------------|-----------------|-----------------|-----------------|-------------|-----------|--------|

Status indicators:
- 🔴 >120% (Severely Over-allocated)
- 🟡 110–120% (Over-allocated)
- 🟢 85–110% (Optimal)
- 🟡 60–84% (Under-utilized)
- ⚠️ <60% (Significantly Under-utilized)

---

### Table 2: Team Capacity Summary (Per Sprint)

| Sprint | Status | Total Capacity (hrs) | Total Allocated (hrs) | Completed (hrs) | Remaining (hrs) | Team Alloc % | Unassigned (hrs) | Net Gap (hrs) | Balance |
|--------|--------|---------------------|----------------------|-----------------|-----------------|-------------|-----------------|--------------|---------|

Balance: 🟢 Even / 🟡 Uneven / 🔴 Skewed

---

### Table 3: Resource × Sprint Allocation Matrix

| Resource | Sprint 1 (Alloc %) | Sprint 2 (Alloc %) | Sprint 3 (Alloc %) | ... | Avg | Trend | Risk |
|----------|--------------------|--------------------|--------------------|----|-----|-------|------|

Trend: ↗ Increasing / → Stable / ↘ Decreasing
Risk: 🔴 Chronic overallocation / 🟡 Spiky / 🟢 Stable

---

### Table 4: Per-Epic Allocation Distribution

| Epic | Total Allocated (hrs) | % of Team Capacity | Resources Assigned | Top Resource (hrs) | Concentration |
|------|----------------------|-------------------|--------------------|--------------------|---------------|

Concentration: 🔴 Single-person dependency / 🟡 2 resources / 🟢 Well-distributed

---

### Table 5: Unassigned Work Items

| Sprint | Item ID | Title | Original Estimate (hrs) | Priority | Parent Story | Area Path | Suggested Assignee |
|--------|---------|-------|------------------------|----------|-------------|-----------|-------------------|

Suggested Assignee: Resource with most available capacity in the same sprint + matching Epic/Area Path context.

---

### Table 6: Rebalancing Recommendations

| From (Over-allocated) | To (Under-utilized) | Task ID | Task Title | Hours | Rationale |
|-----------------------|---------------------|---------|-----------|-------|-----------|

Rationale: Shared Epic/Feature, Area Path overlap, or skill match indicator.

---

### Table 7: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `SEVERE_OVERALLOCATION` → "Immediately redistribute work from over-allocated resources. Remove or defer lowest-priority items."
- `TEAM_OVERCOMMITTED` → "Total planned work exceeds team capacity. Descope, defer, or negotiate deadline extension."
- `PLANNING_GAP` → "Significant unassigned work exists. Assign owners during sprint planning or remove from sprint."
- `CHRONIC_OVERALLOCATION` → "Resource consistently over-allocated. Review allocation upstream; add capacity or reduce scope."
- `SIGNIFICANT_SLACK` → "Resource has significant available capacity. Assign unowned work or redistribute from over-allocated peers."
- `WORKLOAD_IMBALANCE` → "Allocation is unevenly distributed. Review task assignments for fairness and skill fit."
- `TRACKING_GAP` → "Remaining Work not maintained. Encourage daily updates for accurate capacity tracking."
- `CONCENTRATION_RISK` → "One resource carries majority of sprint load. Cross-train and redistribute to mitigate bus-factor risk."
- `CAPACITY_HEALTHY` → "Team capacity and allocation are well-balanced. Maintain current planning approach."
- `TEAM_BALANCED` → "All resources are within healthy allocation range. Continue current assignment practices."
- `CAPACITY_UNKNOWN` → "Team capacity not configured in ADO. Configure sprint capacity settings for accurate analysis."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\capacity-gap-analysis.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall capacity health badge (🟢🟡🔴)
- Summary KPI cards: Team Members | Sprints Analyzed | Team Allocation Rate | Net Capacity Gap (hrs) | Unassigned Work (hrs) | Over-allocated Count | Under-utilized Count

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Epic Filter**: Multi-select dropdown — filter by specific Epic(s). Default: all selected
- **Status Filter**: Checkboxes — Over-allocated / Optimal / Under-utilized / Unassigned. Default: all checked
- **Allocation Range Slider**: Filter to show only resources within a specific allocation % range (e.g., 0–200%)

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Capacity Overview**
- **Horizontal bar chart**: Each resource as a row, with overlapping bars showing Available Capacity (light gray background) vs Allocated Work (blue/green/red based on allocation %). Vertical reference line at 100%.
- **Gauge chart**: Team-level utilization percentage with green/yellow/red zones
- KPI summary: Total Capacity, Total Allocated, Gap, Unassigned
- Table below with columns from Table 2

**4. Section: Resource Allocation Details**
- **Stacked horizontal bar chart**: Per resource showing Completed (green) + Remaining (blue) + Gap-to-capacity (gray) = total capacity bar
- Color-coded resource cards with allocation %, status badge, and hours breakdown
- Table below with columns from Table 1

**5. Section: Sprint Comparison**
- **Grouped bar chart**: Per sprint showing Total Capacity vs Total Allocated vs Unassigned
- **Line chart**: Team allocation rate across sprints with 85% and 110% threshold lines
- Highlight sprints exceeding capacity
- Table below with columns from Table 3

**6. Section: Per-Epic Allocation**
- **Treemap chart**: Epics sized by allocated hours, colored by resource concentration (green=distributed, red=concentrated)
- **Stacked bar chart**: allocation per Epic broken down by resource
- Table below with columns from Table 4

**7. Section: Unassigned Work**
- **Summary card**: Total unassigned hours, count of items, % of sprint capacity
- **Priority-colored list**: Unassigned items grouped by priority, with suggested assignee
- Table below with columns from Table 5

**8. Section: Rebalancing Recommendations**
- **Sankey-style flow diagram** (or arrow diagram): showing recommended task flows from over-allocated → under-utilized resources
- Each recommendation card shows: task title, hours, from/to resource, rationale
- Table below with columns from Table 6

**9. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 7

**10. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Grouped into: Immediate Actions / Planning Improvements / Positive Observations

**11. Section: Data Quality Report**
- Compact table with all Data Quality metrics
- Color-coded confidence badge

### Filter Implementation Requirements

```
Filters must:
1. Be rendered at the top of the page in a sticky/collapsible bar
2. Apply instantly via JavaScript (no server round-trips)
3. Update all charts (via Chart.js .update()), tables (via row visibility toggle),
   and KPI cards (via recalculation from filtered dataset)
4. Show a "Showing X of Y resources" counter that updates with filters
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
- `capacity`: per-member per-sprint capacity data (available, allocated, remaining, completed, gap, allocationRate, status)
- `teamSummary`: per-sprint team-level aggregates (total capacity, allocated, remaining, unassigned, gap, balance)
- `allocationMatrix`: resource × sprint allocation rate matrix with trends
- `epicAllocation`: per-Epic allocation breakdown with resource distribution
- `unassignedWork`: array of unassigned items with suggested assignees
- `rebalancing`: array of rebalancing recommendation objects
- `risks`: array of risk factor objects with status, details, recommendations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint dates, team members

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No capacity configuration | Estimate capacity at 6 hrs/day × working days; log: "⚠️ Team capacity not configured — using 6 hrs/day default" |
| No Original Estimate on items | Fall back to Remaining Work; if also empty, use item count; log: "⚠️ No Original Estimate — using Remaining Work / item count" |
| No Assigned To on items | Include in "Unassigned" bucket; log count |
| No iteration data on items | Group under "Unassigned Sprint"; log: "⚠️ No iteration data — sprint-level analysis limited" |
| No Parent field on items | Skip Epic/Feature mapping; log: "⚠️ No Parent links — per-Epic allocation unavailable" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Empty sprint (no items) | Include sprint row with zero values; log: "⚠️ Sprint '{name}' has no assigned items" |
| Capacity configured for some members only | Report configured members accurately; estimate others; log: "⚠️ Partial capacity data — {n} of {total} members configured" |
| Future sprint with no capacity | Use previous sprint's capacity as estimate; log: "ℹ️ Future sprint '{name}' — using prior sprint capacity as estimate" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Sprint classification | {past: n, current: n, future: n} |
| Total items analyzed | {count} |
| Items with Original Estimate | {%} |
| Items with Remaining Work | {%} |
| Items with Completed Work | {%} |
| Items with Assigned To | {%} |
| Unassigned items | {count} ({hrs}) |
| Unique resources detected | {count} |
| Team capacity configured | Yes / No / Partial ({n}/{total}) |
| Capacity data source | Configured / Estimated (6 hrs/day) |
| Items with Parent link | {%} |
| Unique Epics | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Over-allocated Resources** — Names, hours over capacity, and which sprints are most impacted. Immediate rebalancing needed.
2. **Under-utilized Resources** — Names, available slack hours, and which Epics/Areas they work in. These are rebalancing targets.
3. **Unassigned Work Risk** — Count and hours of unowned work items. Impact on delivery if not assigned promptly.
4. **Capacity Trend** — Is team utilization trending toward healthy, or is over-allocation becoming chronic?
5. **Epic Concentration** — Are critical Epics single-person dependent? Bus-factor risks.
6. **Sprint Planning Quality** — How well does allocation match capacity? Is planning becoming more or less accurate?
7. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Task reassignment suggestions (specific items from over-allocated → under-utilized)
   - Scope negotiation (items to defer or descope if team is over-committed)
   - Capacity configuration improvements (if data is missing or incomplete)
   - Planning process improvements (address root cause of chronic over/under-allocation)
   - Cross-training needs (identified from concentration risk patterns)
