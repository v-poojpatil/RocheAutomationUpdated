---
description: "Delivery Analytics - Resource Utilization Heatmap: Process-agnostic resource distribution analysis across sprints/iterations, workload balance detection, and capacity risk identification."
agent: agent
---

<!--
  Prompt ID:    DA-004-U
  Category:     Delivery Analytics
  Tags:         resource-utilization, heatmap, capacity, workload-balance, universal
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Delivery Analytics — Resource Utilization Heatmap

## Category
Delivery Analytics

## Purpose
Provide a consolidated, **process-agnostic** view of how resources are distributed across sprints/iterations, identify workload imbalances (overloaded or underutilized resources), detect concentration risks (single-point dependencies), and surface capacity gaps — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **Adaptive resource detection** — extracts resource identity from AssignedTo field with Parent Workitem's AssignedTo as fallback
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of iteration/sprint names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `areaPath` | All areas | Filter to specific area path |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **Iteration/Sprint scope** for this analysis.
> List the sprints you want to analyze, separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3`

Ask only if relevant:
> - **Area Path** (optional — blank for all areas)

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
| **Mid-level** (Level 3) | User Story, Requirement |
| **Leaf-level** (Level 4) | Task, Bug |

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Original Estimate | Original Estimate (hours) |
| 2 | Effort | Effort (points) |
| 3 | Story Points | Story Points |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

#### Step 1.3: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full `IterationPath` (e.g., `Sprint 1` → `ProjectName\Sprint 1`).

#### Step 1.4: Build Runtime Configuration

**Output the configuration summary** so the user can see what was detected and override if needed.

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query leaf-level work items filtered to the user-specified `iterationScope` iterations (and optionally `areaPath`). Filter the query so that only items whose Iteration Path matches one of the user-provided sprint names are returned.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration scope, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:

- Effort field (as detected in Phase 1) — effort value
- Iteration Path — sprint assignment
- State — for state-based analysis
- AssignedTo — resource identity
- Parent ID — to resolve Epic/Feature ancestry for dimensional breakdown

#### Step 2.2: Extract Resource Name

From each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If `AssignedTo` is empty, fall back to the parent work item's `AssignedTo` display name
3. If still empty, label as "Unassigned" and log a warning if resource name cannot be determined.


#### Step 2.3: Map Dimensional Attributes

For each leaf-level item, resolve:
- **Sprint** — from the Iteration Path field
- **Epic** — walk up the Parent field chain to the top-level ancestor. For each item, read the Parent ID, then read that parent's Parent ID, and repeat until a work item has no parent (that's the Epic/top-level). Cache all parent lookups to avoid redundant calls. If the Parent field is empty or leads to an item in a different project, label as "Unknown Epic".
- **Feature** — the mid-level ancestor (if present)
- **State category** — normalize to ToDo / InProgress / Done

Cache parent lookups to avoid redundant calls.

#### Step 2.4: Build Dataset

Build a dataset of `{resource, sprint, epic, feature, stateCategory, effort}` records for multi-dimensional analysis.

---

### PHASE 3: Analysis

#### Analysis 1: Resource × Sprint Matrix (Primary Heatmap)

Create a pivot matrix:
- **Rows** = Resource names (sorted alphabetically)
- **Columns** = Sprint names (sorted chronologically)
- **Values** = Sum of effort (using detected unit)
- **Row Total** = Total effort per resource across all sprints
- **Column Total** = Total effort per sprint across all resources

#### Analysis 2: Workload Balance per Sprint

For each sprint:
1. Calculate average effort per resource: `sprint_total / resource_count`
2. Identify overloaded resources: effort > sprint average × 1.5
3. Identify underutilized resources: effort < sprint average × 0.5
4. Calculate **Gini coefficient** or spread indicator for workload evenness

#### Analysis 3: Resource Load Trend

For each resource, track effort across sprints chronologically:
- Is their workload **increasing**, **stable**, or **decreasing**?
- Flag resources with **spike patterns** (>2× their average in any sprint)
- Flag resources with **cliff drops** (suddenly disappearing from a sprint)

#### Analysis 4: Concentration Risk

For each sprint:
1. Calculate each resource's percentage contribution: `(resource_effort / sprint_total) × 100`
2. Label risk levels:
   - `>70%` → 🔴 **Critical** — single-point dependency for that sprint
   - `50–70%` → 🟡 **Warning** — high concentration
   - `<50%` → 🟢 **Healthy** — well-distributed

#### Analysis 5: Resource × Epic Distribution

For each resource, aggregate effort by Epic to show how their time is split across deliverables:
- Count distinct Epics per resource per sprint
- Flag resources working across **4+ Epics** in a single sprint as context-switching risk

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Iteration Scope | {user-provided sprint list} |
| Leaf-Level Type | {detected type} |
| Effort Field | {field} ({unit}) |
| Resource Extraction | AssignedTo / Parent AssignedTo fallback |
| Sprints Analyzed | {count} ({date range}) |
| Resources Detected | {count} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Resource × Sprint Effort Matrix ({Unit})

| Resource | Sprint 1 | Sprint 2 | Sprint 3 | ... | **Total** |
|----------|----------|----------|----------|-----|-----------|
| Alice    | 40       | 32       | 24       |     | **96**    |
| Bob      | —        | 48       | 40       |     | **88**    |
| **Total**| **40**   | **80**   | **64**   |     | **184**   |

- Use `—` for zero/no allocation
- Bold row and column totals
- Column headers dynamically reflect detected effort unit

---

### Table 2: Workload Balance per Sprint

| Sprint | Resources | Total ({Unit}) | Avg/Resource | Max (Resource) | Min (Resource) | Balance |
|--------|-----------|---------------|-------------|----------------|----------------|---------|

Balance indicators:
- 🟢 Even — all resources within ±50% of average
- 🟡 Uneven — some resources >1.5× or <0.5× average
- 🔴 Skewed — one resource carries >70% of sprint load

---

### Table 3: Resource Load Trend

| Resource | Sprint 1 | Sprint 2 | Sprint 3 | ... | Avg | Trend | Flags |
|----------|----------|----------|----------|-----|-----|-------|-------|

Trend: ↗ Increasing / → Stable / ↘ Decreasing
Flags: ⚠️ Spike / ⚠️ Drop / 🟢 Steady

---

### Table 4: Sprint Concentration Risk

| Sprint | Top Contributor | Their % | Risk Level |
|--------|----------------|---------|------------|

---

### Table 5: Resource × Epic Distribution

| Resource | Epic A | Epic B | Epic C | ... | # Epics | Breadth |
|----------|--------|--------|--------|-----|---------|---------|

Breadth: `Specialist` (1 Epic) / `Balanced` (2–3) / `Spread Thin` (4+) ⚠️

---

## Interactive HTML Output

Generate a self-contained HTML file with embedded JavaScript for interactive exploration. The HTML should include:

### Dashboard Sections

1. **Resource × Sprint Heatmap** — Color-coded grid (light yellow → deep red) with hover tooltips showing exact values. Clickable cells to drill down.

2. **Resource Workload Timeline** — Line/area chart showing each resource's effort across sprints. Toggle individual resources on/off. Highlight overload threshold line.

3. **Sprint Workload Distribution** — Stacked bar chart per sprint, segmented by resource. Shows balance at a glance.

4. **Resource × Epic Breakdown** — Treemap or sunburst showing how each resource's time is distributed across Epics/Features. Drill from Resource → Epic → Feature.

5. **Filters & Controls**:
   - Filter by resource (multi-select)
   - Filter by sprint range
   - Filter by Epic
   - Toggle between effort units (hours / count)
   - Toggle between absolute values and percentages

### HTML Requirements
- **Self-contained** — single `.html` file, no external dependencies (inline CSS/JS)
- Use lightweight charting (e.g., inline SVG or HTML table-based heatmap with CSS gradients)
- Responsive layout
- Color scale legend
- Summary KPIs at the top: Total Resources, Total Sprints, Total Effort, Avg Effort/Resource/Sprint
- Save to the workspace as `resource-utilization-heatmap.html`

### Chart Rendering Requirements
Every chart or visualization in the dashboard **must** include:
- **Chart title** — descriptive title above each visualization
- **Axis labels** — labeled x-axis and y-axis with units where applicable
- **Legend** — visible legend identifying each data series or color scale
- **Tooltips** — interactive tooltips showing exact values on hover
- **Color scheme** — consistent color palette; color scale legend for heatmap gradients
- **Data validation** — visualization data must match the corresponding source metrics table; no fabricated data points

---

## Fallback Visualization (if HTML generation not feasible)

Present the matrix table with visual indicators:
- `░` (1–10), `▒` (11–30), `▓` (31–60), `█` (60+)

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No Description and no AssignedTo | Label resource as "Unassigned"; log: "⚠️ Resource name could not be extracted for {item}" |
| No iteration data on items | Group all items under "Unassigned Sprint"; log: "⚠️ No iteration data — sprint-level analysis limited" |
| Empty hierarchy (no children) | Report top-level item with 0 effort; log: "⚠️ No child items found for {item}" |
| Hierarchy levels missing | Skip absent level, traverse directly; log: "ℹ️ Intermediate level not found — traversing directly" |
| No active top-level items | Report project-wide resource view without Epic dimension; log: "ℹ️ No active Epics — showing flat resource view" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Total sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Total leaf-level items analyzed | {count} |
| Unique resources detected | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Resource extraction method | AssignedTo: {count} / Parent fallback: {count} / Unassigned: {count} |
| Items with iteration assignment | {%} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Overloaded Resources** — List any resource with total effort > team average × 1.5
2. **Underutilized Resources** — List resources with total effort < team average × 0.5
3. **Sprint Bottlenecks** — Sprints where workload is heavily concentrated on few resources
4. **Load Trend Concerns** — Resources with sharply increasing or spiking workloads
5. **Context-Switching Risks** — Resources spread across >3 Epics in any sprint
6. **Actionable Recommendations** — 3–5 specific, prioritized suggestions:
   - Workload redistribution (where to shift capacity between sprints)
   - Resource leveling (smooth out spikes across sprints)
   - Concentration risk mitigation (add backup contributors to critical sprints)
   - Capacity planning (flag sprints that may need additional resources)
