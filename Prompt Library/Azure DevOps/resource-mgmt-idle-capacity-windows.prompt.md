---
description: "Resource Management - Idle Capacity Windows: Process-agnostic identification of unused resource hours per sprint, capacity utilization matrix, total available slack quantification, skill-aware rebalancing opportunities, and best-case rebalanced schedule simulation across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RM-003-U
  Category:     Resource Management
  Tags:         idle-capacity, capacity-planning, slack, utilization, rebalancing, scheduling, overflow, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Resource Management — Idle Capacity Windows

## Category
Resource Management

## Purpose
Identify **idle capacity windows** — unused resource hours per sprint — by comparing each resource's planned effort against their available capacity. Build a **capacity utilization matrix** showing planned vs capacity vs free/overload per resource per sprint, quantify the **total available slack** (the rebalancing budget), detect which resources are idle in which sprints, generate **skill-aware rebalancing recommendations** that match task types to resource capabilities when moving work from overloaded sprints into idle windows, and simulate a **best-case rebalanced schedule** showing the before vs after sprint loading — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive resource detection** — extracts resource identity from AssignedTo field; additionally checks Task Description for embedded resource names when AssignedTo is empty; parent fallback as last resort
- **Skill-aware rebalancing** — task-type classification ensures recommendations respect resource capabilities
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`). User must explicitly provide this value every time. Minimum 2 sprints required for rebalancing analysis. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `capacityPerResourcePerSprint` | 60 | Available capacity in hours per resource per sprint. Applied uniformly unless overridden by ADO team capacity data. |
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all work items in the specified sprints are included. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Idle Capacity Windows.
> List the sprint names separated by commas (minimum 2 for rebalancing analysis).
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Capacity per resource per sprint** (optional — default: 60 hours; overridden by ADO team capacity if available)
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

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based).

Record:
- `CONFIG.totalSprintCount` — total sprints in scope
- `CONFIG.completedSprints` — sprints already finished
- `CONFIG.currentSprint` — the in-progress sprint (if any)
- `CONFIG.lastSprint` — the final sprint in scope
- `CONFIG.sprintDurationDays` — average sprint length in days

#### Step 1.6: Resolve Capacity

Attempt to retrieve **team capacity data** from ADO for the sprints in scope. If team capacity data is available, use per-resource per-sprint capacity values. If unavailable, apply the `capacityPerResourcePerSprint` parameter uniformly (default: 60 hours).

Record as `CONFIG.capacitySource` ("ADO Team Capacity" or "Uniform Default: {value}h").

#### Step 1.7: Build Runtime Configuration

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
  taskTypeSource: "{Discipline | Activity | TaskType | Inferred (Title/Description)}",
  taskTypeCategories: ["{detected categories}"],
  taskTypeCoverage: "{%}",
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  completedSprints: {count},
  currentSprint: "{name or null}",
  lastSprint: "{name}",
  sprintDurationDays: {days},
  capacitySource: "{source}",
  capacityPerResourcePerSprint: {value},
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
- Description — fallback resource extraction
- Discipline / Activity / Task Type — if detected in Phase 1 Step 1.4
- Area Path — component/module
- Tags — supplementary classification
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created

#### Step 2.2: Extract Resource Name

For each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If still empty, fall back to the parent work item's `AssignedTo`
3. If still empty, label as "Unassigned" and log a warning

Normalize resource names to consistent display format (e.g., "First Last").

#### Step 2.3: Classify Task Types

For each item, assign a task-type category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.taskTypeSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title (and Description if fetched):
  1. Check Title for keyword match (case-insensitive) using the category patterns from Step 1.4
  2. Check Tags for keyword match
  3. Assign first matching type; default to "Other"

#### Step 2.4: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.

If `epicIds` was provided, discard items whose resolved Epic ID is not in the list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.5: Map Sprint Indices

For each leaf-level item, resolve its Iteration Path to the sprint index from `CONFIG.sprintIndices`.

#### Step 2.6: Build Resource × Task Type Skill Profile

From the collected data, build a **skill profile** for each resource by aggregating the task types they have been assigned:

| Resource | Task Types Worked | Primary Type | Effort per Type |
|----------|-------------------|-------------|----------------|

A resource is considered **skilled** in a task type if they have ≥1 item of that type assigned. Primary type = the type with the highest total effort.

#### Step 2.7: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, taskType, areaPath}` records for analysis.

---

### PHASE 3: Capacity Utilization Analysis

#### Analysis 3.1: Capacity Utilization Matrix

For each resource × sprint combination, compute:

| Metric | Formula |
|--------|---------|
| **Planned (Plan)** | Sum of effort for all items assigned to this resource in this sprint |
| **Capacity (Cap)** | Resource's capacity for this sprint (from ADO team capacity or default) |
| **Free Capacity** | Cap − Plan (if positive: idle capacity available) |
| **Overload** | Plan − Cap (if positive: resource is over-committed) |
| **Utilization %** | (Plan / Cap) × 100 |

**Utilization Rating:**

| Utilization % | Rating | Interpretation |
|--------------|--------|---------------|
| 0% | ⚪ Idle | No work assigned — full sprint available |
| 1–60% | 🔵 Underutilized | Significant free capacity |
| 61–85% | 🟢 Healthy | Good utilization with buffer |
| 86–100% | 🟡 High | Near capacity — limited flexibility |
| > 100% | 🔴 Overloaded | Over-committed — risk of spillover |

#### Analysis 3.2: Total Available Slack

Aggregate all free capacity across all resources and sprints:

| Metric | Formula |
|--------|---------|
| **Total Free Capacity** | Sum of all (Cap − Plan) where Cap > Plan across all resource × sprint cells |
| **Total Overload** | Sum of all (Plan − Cap) where Plan > Cap across all resource × sprint cells |
| **Net Slack** | Total Free Capacity − Total Overload |
| **Rebalancing Budget** | Total Free Capacity (the maximum effort that could theoretically be absorbed by idle windows) |
| **Rebalancing Feasibility** | (Total Overload / Total Free Capacity) × 100 — if < 100%, overload can be fully absorbed; if > 100%, some overload will remain |

#### Analysis 3.3: Idle Windows by Resource

Identify specific idle capacity windows — resource × sprint combinations where free capacity exists:

| Metric | Description |
|--------|-------------|
| **Resource** | The idle resource |
| **Sprint** | The sprint with free capacity |
| **Free Hours** | Available capacity in this window |
| **Resource Skill Types** | Task types this resource can handle (from Step 2.6) |
| **Window Size Rating** | Large (>30h) / Medium (15–30h) / Small (<15h) |

Sort by Free Hours descending (largest idle windows first).

#### Analysis 3.4: Overloaded Sprints & Resources

Identify resource × sprint combinations where overload exists:

| Metric | Description |
|--------|-------------|
| **Resource** | The overloaded resource |
| **Sprint** | The overloaded sprint |
| **Overload Hours** | Plan − Cap |
| **Overloaded Task Types** | Task types contributing to overload |
| **Overloaded Tasks** | List of tasks in overload (those beyond capacity, by effort descending) |

Sort by Overload Hours descending (worst overloads first).

---

### PHASE 4: Rebalancing Simulation

#### Analysis 4.1: Skill-Aware Rebalancing Opportunities

For each overloaded resource × sprint, attempt to find matching idle windows:

**Matching Rules:**
1. **Task-type match** — The idle resource must have demonstrated skill in the task type of the overloaded task (based on Step 2.6 skill profile)
2. **Capacity fit** — The idle window must have enough free hours to absorb the task's effort
3. **Sprint proximity** — Prefer moving tasks to earlier sprints (pull work forward) over later sprints (push work back)
4. **State eligibility** — Only tasks in ToDo state are candidates for reassignment. InProgress tasks should not be moved unless they have 0 completed work.

For each potential rebalancing action, record:

| Field | Description |
|-------|-------------|
| **Task ID** | Work item ID of the task to move |
| **Task Title** | Description of the task |
| **Task Type** | Configuration, Development, Testing, etc. |
| **Effort** | Hours to be moved |
| **From Resource** | Currently assigned (overloaded) resource |
| **From Sprint** | Current sprint assignment |
| **To Resource** | Receiving (idle) resource |
| **To Sprint** | Target sprint with free capacity |
| **Skill Match** | Whether the receiving resource has demonstrated this task type |
| **Capacity Fit** | Remaining free capacity in the target window after absorption |

**Partial Rebalancing:** If no single idle window can absorb a full task, consider splitting across multiple windows (same resource, different sprints OR different resources, same sprint). Flag these as "Partial — requires task splitting or coordination."

#### Analysis 4.2: Best-Case Rebalanced Schedule

Simulate the optimal rebalanced schedule by applying all feasible rebalancing actions from Analysis 4.1:

**Step 1: Apply rebalancing actions in priority order**
1. Move tasks with exact skill match first
2. Then tasks with partial skill match (resource has related types)
3. Fill largest idle windows first (maximize utilization)

**Step 2: Build the rebalanced Capacity Utilization Matrix**
- Same structure as Analysis 3.1 but reflecting the new assignments
- Compare Plan_Before vs Plan_After for each resource × sprint cell

**Step 3: Calculate improvement metrics**

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| **Total Overload Hours** | {sum} | {sum} | {delta} ({%} reduction) |
| **Max Single-Resource Overload** | {value} ({resource}, {sprint}) | {value} | {delta} |
| **Total Idle Hours** | {sum} | {sum} | {delta} ({%} reduction) |
| **Overloaded Cells** | {count} of {total} | {count} | {delta fewer} |
| **Sprint with Most Overload** | {sprint}: {hours} | {sprint}: {hours} | {delta} |
| **Remaining Unschedulable Hours** | N/A | {hours that cannot be moved due to no skill match or no capacity} | — |

**Step 4: Identify remaining unresolvable overload**
- Tasks that could NOT be moved due to no skill match available
- Tasks that could NOT be moved due to no remaining free capacity
- Recommend: external resource needs, scope reduction, or sprint extension

#### Analysis 4.3: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any resource > 150% utilization in any sprint | 🔴 Critical | `SEVERE_OVERLOAD` |
| 2 | Total overload > total free capacity (rebalancing insufficient) | 🔴 Critical | `OVERLOAD_EXCEEDS_SLACK` |
| 3 | Any task type has 0 skilled resources with free capacity | 🔴 Critical | `NO_SKILL_COVERAGE` |
| 4 | Last sprint has >30% of total project effort | 🔴 Critical | `BACK_LOADED_SCHEDULE` |
| 5 | Any resource is idle (0% utilization) for 2+ consecutive sprints | 🟡 At Risk | `SUSTAINED_IDLE` |
| 6 | Any resource > 100% utilization in 3+ sprints | 🟡 At Risk | `CHRONIC_OVERLOAD` |
| 7 | Total free capacity < 20% of total capacity | 🟡 At Risk | `LOW_BUFFER` |
| 8 | Rebalancing resolves < 50% of overload | 🟡 At Risk | `LIMITED_REBALANCING` |
| 9 | Rebalancing resolves > 80% of overload | 🟢 Healthy | `REBALANCING_EFFECTIVE` |
| 10 | All resources between 61–100% utilization in all sprints | 🟢 Healthy | `WELL_UTILIZED` |
| 11 | Total free capacity 20–40% of total capacity | 🟢 Healthy | `HEALTHY_BUFFER` |
| 12 | No resource exceeds 100% in any sprint | 🟢 Healthy | `NO_OVERLOAD` |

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
| Task Type Source | {Discipline / Activity / TaskType / Inferred (Title/Description)} |
| Task Type Categories | {list with item counts} |
| Sprints Analyzed | {count} ({date range}) |
| Capacity Source | {ADO Team Capacity / Uniform Default: Xh} |
| Capacity per Resource per Sprint | {value} {unit} |
| Epic Scope | {Epic IDs or "All"} |
| Resources Detected | {count} ({names}) |
| Total Items | {count} |
| Grand Total Planned Effort | {sum} {unit} |
| Grand Total Capacity | {resources × sprints × capacity} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Capacity Utilization Matrix

| Resource | {Sprint 1} Plan / Cap / Free | {Sprint 2} Plan / Cap / Free | ... | Total Plan | Total Cap | Total Free | Utilization % |
|----------|------------------------------|------------------------------|-----|-----------|----------|-----------|--------------|

Per-cell display: `Plan / Cap / Free` (positive Free = idle capacity; negative = overload, shown as `−Xh OVER`)

Cell color-coding:
- ⚪ 0% utilization (idle)
- 🔵 1–60% (underutilized)
- 🟢 61–85% (healthy)
- 🟡 86–100% (high)
- 🔴 >100% (overloaded)

Bottom row: **Sprint Totals** — team-level Plan / Cap / Free per sprint.

---

### Table 2: Total Available Slack

| Metric | Value ({Unit}) |
|--------|---------------|
| Total Free Capacity (all idle windows) | {sum} |
| Total Overload (all overloaded cells) | {sum} |
| Net Slack | {net} |
| Rebalancing Budget | {free capacity} |
| Rebalancing Feasibility | {%} — {interpretation} |

---

### Table 3: Idle Windows by Resource

| Resource | Sprint | Free Hours ({Unit}) | Resource Skill Types | Window Size | Potential Use |
|----------|--------|--------------------|--------------------|------------|---------------|

Sorted by Free Hours descending. Potential Use: suggested task types that could fill this window based on resource skills.

---

### Table 4: Overloaded Sprints & Resources

| Resource | Sprint | Planned ({Unit}) | Capacity ({Unit}) | Overload ({Unit}) | Overloaded Tasks (ID, Title, Effort) | Task Types |
|----------|--------|-----------------|------------------|------------------|--------------------------------------|-----------|

Sorted by Overload descending.

---

### Table 5: Rebalancing Recommendations

| # | Task ID | Task Title | Effort ({Unit}) | Type | From (Resource, Sprint) | To (Resource, Sprint) | Skill Match | Capacity Fit ({Unit} remaining) |
|---|---------|-----------|----------------|------|------------------------|----------------------|------------|-------------------------------|

Sorted by impact — largest effort moves first. Include all feasible rebalancing actions.

---

### Table 6: Best-Case Rebalanced Schedule (Before vs After)

| Resource | {Sprint 1} Before → After | {Sprint 2} Before → After | ... | Total Before → After |
|----------|--------------------------|--------------------------|-----|---------------------|

Per-cell: `Before_Plan → After_Plan` with delta indicator (↓ reduced / ↑ increased / → unchanged).

Bottom row: **Improvement Summary** — total overload before vs after, total idle before vs after.

---

### Table 7: Rebalancing Impact Summary

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| Total Overload Hours | {sum} | {sum} | {delta} ({%} reduction) |
| Max Single-Resource Overload | {value} | {value} | {delta} |
| Total Idle Hours | {sum} | {sum} | {delta} ({%} utilized) |
| Overloaded Resource × Sprint Cells | {count} | {count} | {delta fewer} |
| Remaining Unschedulable Hours | — | {hours} | — |

---

### Table 8: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `SEVERE_OVERLOAD` → "{resource} is at {%}% utilization in {sprint} ({overload}h over capacity). Immediately reassign {N} tasks to available resources or negotiate scope reduction."
- `OVERLOAD_EXCEEDS_SLACK` → "Total overload ({overload}h) exceeds total free capacity ({free}h). Cannot fully resolve through rebalancing alone. Options: add resources, extend timeline, or reduce scope by {delta}h."
- `NO_SKILL_COVERAGE` → "No resource with free capacity has demonstrated skill in '{taskType}'. {N} tasks ({effort}h) cannot be reassigned. Consider cross-training or external support."
- `BACK_LOADED_SCHEDULE` → "{lastSprint} contains {%}% of total effort. This creates high risk of spillover. Pull work forward into earlier sprints with idle capacity."
- `SUSTAINED_IDLE` → "{resource} has 0% utilization in {sprints}. Verify assignment status — they have {freeHours}h of unused capacity that could absorb overloaded tasks."
- `CHRONIC_OVERLOAD` → "{resource} exceeds capacity in {N} sprints. Sustained overload leads to burnout and quality degradation. Redistribute {effort}h to underutilized resources."
- `LOW_BUFFER` → "Only {%}% buffer across all resources. Team has minimal flexibility for unplanned work or estimation errors. Consider reducing sprint commitments."
- `LIMITED_REBALANCING` → "Rebalancing can resolve only {%}% of overload due to skill mismatches or insufficient capacity windows. Address remaining {hours}h through scope negotiation."
- `REBALANCING_EFFECTIVE` → "Rebalancing can resolve {%}% of overload. Apply the recommended {N} task moves to reduce overload from {before}h to {after}h."
- `WELL_UTILIZED` → "All resources between 61–100% utilization. Team is well-utilized with appropriate buffer. No action needed."
- `HEALTHY_BUFFER` → "Team has {%}% buffer capacity ({hours}h). Sufficient flexibility for unplanned work and estimation variance."
- `NO_OVERLOAD` → "No resource exceeds capacity in any sprint. Team is well-planned. Monitor for emerging overloads as scope changes."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\idle-capacity-windows.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall capacity health badge (🟢🟡🟠🔴)
- Summary KPI cards: Total Resources | Grand Total Planned ({Unit}) | Grand Total Capacity ({Unit}) | Total Free Capacity ({Unit}) | Total Overload ({Unit}) | Rebalancing Feasibility (%) | Remaining Unschedulable After Rebalancing ({Unit})

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Utilization Status Filter**: Checkboxes — ⚪ Idle / 🔵 Underutilized / 🟢 Healthy / 🟡 High / 🔴 Overloaded. Default: all checked
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Capacity Utilization Matrix (Heatmap)**
- **Heatmap/grid chart**: Resource (rows) × Sprint (columns)
  - Cell color intensity based on utilization % (white = idle, blue = underutilized, green = healthy, yellow = high, red = overloaded)
  - Cell content: Plan / Cap with utilization %
  - Hover tooltip: Plan, Cap, Free/Overload, task count, task types
- **Summary bar per sprint** (bottom row): total team utilization %
- **Summary bar per resource** (right column): overall utilization %
- Table below with columns from Table 1

**4. Section: Total Slack & Rebalancing Budget**
- **KPI cards**: Total Free Capacity, Total Overload, Net Slack, Rebalancing Feasibility
- **Stacked bar chart**: Per-sprint breakdown of Free Capacity vs Overload (dual axis — free as positive bars, overload as negative bars below zero line)
- **Gauge chart**: Rebalancing Feasibility % — can overload be absorbed?
- Table below with columns from Table 2

**5. Section: Idle Capacity Windows**
- **Bubble chart**: X-axis = Sprint, Y-axis = Resource, Bubble size = Free Hours
  - Color = resource skill type (primary)
  - Only bubbles where free capacity > 0
  - Hover: free hours, skill types, suggested uses
- **Ranked list**: Idle windows sorted by free hours descending, styled as cards with resource name, sprint, hours, and skill icons
- Table below with columns from Table 3

**6. Section: Overloaded Sprints & Resources**
- **Horizontal bar chart**: Overload hours per resource, segmented by sprint (stacked)
  - Red gradient intensity by overload severity
  - Capacity threshold line
- **Task-level drilldown**: Expandable list per overloaded cell showing specific tasks contributing to overload
- Table below with columns from Table 4

**7. Section: Rebalancing Recommendations**
- **Flow/Sankey-style visualization**: Arrows from overloaded (Resource, Sprint) to idle windows (Resource, Sprint) with effort values
  - Arrow thickness = effort being moved
  - Color = task type
- **Action cards**: Each recommendation as a styled card showing From → To with task details, skill match badge, and capacity fit indicator
- Table below with columns from Table 5

**8. Section: Before vs After Comparison**
- **Side-by-side grouped bar charts**: Per-resource sprint loading — Before (left) vs After (right)
  - Capacity line overlay on both
  - Red cells that turned green highlighted
- **Improvement KPI cards**: Overload reduction %, idle reduction %, cells resolved
- Table below with columns from Tables 6 and 7

**9. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 8

**10. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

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
- `utilizationMatrix`: per-resource per-sprint plan/cap/free/utilization% values
- `totalSlack`: free capacity, overload, net slack, rebalancing budget and feasibility
- `idleWindows`: array of idle capacity windows with resource, sprint, freeHours, skillTypes, windowSize
- `overloadedCells`: array of overloaded resource × sprint cells with overload hours, tasks, task types
- `rebalancingActions`: array of recommended task moves with from/to/task/effort/skillMatch/capacityFit
- `beforeAfter`: per-resource per-sprint plan values before and after rebalancing
- `improvementSummary`: overload/idle/cells before vs after with deltas
- `remainingUnschedulable`: tasks that cannot be moved with reasons
- `resourceSkillProfiles`: per-resource task type capabilities
- `risks`: array of risk assessment objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, capacity source

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy. Capacity comparison requires hours; results may be less meaningful with counts." |
| No iteration data on items | Group all under a single "All Sprints" bucket; log: "⚠️ No iteration data — sprint-level capacity analysis not possible" |
| ADO team capacity unavailable | Use uniform default capacity; log: "ℹ️ ADO team capacity not available — using default {value}h per resource per sprint" |
| Single resource detected | Report utilization for that resource only; skip rebalancing (no one to rebalance to); log: "⚠️ Only 1 resource — rebalancing analysis requires multiple resources" |
| Only 1 sprint in scope | Report single-sprint utilization; skip trend; rebalancing limited to within-sprint resource swaps; log: "ℹ️ Single sprint — cross-sprint rebalancing not available" |
| No overload detected | Skip rebalancing simulation; report healthy utilization; log: "✅ No resource is overloaded — no rebalancing needed" |
| No idle capacity detected | Skip idle window analysis; report full utilization; log: "⚠️ No idle capacity windows found — team is fully utilized. Overloads cannot be absorbed without adding capacity." |
| Task type classification < 30% | Rebalancing skips skill-match constraint (any resource can absorb any task); log: "⚠️ Task type classification insufficient — skill matching disabled for rebalancing" |
| No AssignedTo and no Description resource | Label as "Unassigned"; exclude from capacity calculations; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| All items in Done state | Report historical utilization but skip rebalancing (nothing to move); log: "ℹ️ All items Done — rebalancing not applicable" |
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
| Task type source | {Discipline / Activity / TaskType / Inferred (Title/Description)} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Resource extraction method | AssignedTo: {count} / Description: {count} / Parent fallback: {count} / Unassigned: {count} |
| Items with iteration assignment | {%} |
| Capacity source | {ADO Team Capacity / Uniform Default: Xh} |
| Grand total planned effort | {sum} {unit} |
| Grand total capacity | {sum} {unit} |
| Total free capacity (idle) | {sum} {unit} |
| Total overload | {sum} {unit} |
| Rebalancing feasibility | {%} |
| Rebalancing actions generated | {count} |
| Remaining unschedulable after rebalancing | {hours} {unit} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Biggest Idle Window** — Which resource has the most unused capacity, and in which sprint? Quantify: "{resource} has {hours}h free in {sprint} — this is the single largest rebalancing opportunity."
2. **Most Overloaded Resource** — Which person is most over-committed? Quantify: "{resource} is at {%}% utilization in {sprint} with {overload}h over capacity. They have {N} tasks ({effort}h) that should be redistributed."
3. **Rebalancing Budget** — How much total slack exists? "The team has {freeHours}h of free capacity across {N} idle windows. Total overload is {overloadHours}h. {Rebalancing can/cannot} fully absorb the overload."
4. **Skill Bottleneck** — Are there task types with no available backup? "'{taskType}' tasks totaling {effort}h are assigned to overloaded resources, but no other resource with free capacity has demonstrated this skill. This is the primary rebalancing blocker."
5. **Schedule Shape** — Is the schedule front-loaded, even, or back-loaded? "The last sprint ({name}) contains {%}% of total effort. {This is well-balanced / This creates risk of end-of-project crunch}."
6. **Best-Case Outcome** — What does the rebalanced schedule look like? "After applying {N} rebalancing actions, overload reduces from {before}h to {after}h ({%}% improvement). {Remaining}h remain unschedulable due to {reason}."
7. **Actionable Recommendations** — Top rebalancing actions prioritized by impact:
   - Specific task reassignments (task ID, from → to resource, from → to sprint)
   - Skill gaps to address through cross-training
   - Scope negotiation recommendations for unresolvable overload
   - Sprint planning adjustments for future sprints
