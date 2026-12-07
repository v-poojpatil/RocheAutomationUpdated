---
description: "Schedule & Timeline - Spillover Simulation: Process-agnostic multi-scenario capacity simulation to forecast spillover risk, compare resource augmentation strategies, detect dependency-chain bottlenecks, and recommend the optimal staffing plan for on-time delivery across any ADO template."
agent: agent
---

<!--
  Prompt ID:    ST-005-U
  Category:     Schedule & Timeline Insights
  Tags:         spillover, simulation, capacity, scenario-planning, what-if, forecast, resource-strategy, dependency, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Schedule & Timeline — Spillover Simulation

## Category
Schedule & Timeline Insights

## Purpose
Simulate **multiple capacity and resource scenarios** to forecast whether remaining work under the specified Epics will spill beyond a target sprint, quantify additional sprints required under each scenario, detect **dependency-chain bottlenecks** that limit parallelism, identify **resource role constraints**, and provide a **cost-benefit recommendation** for the optimal staffing strategy — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive resource detection** — discovers resources, roles, and capacity from work item data
- **Scenario-driven analysis** — systematically explores baseline, augmentation, and redistribution strategies
- **Dependency-aware scheduling** — respects task-type ordering within Features (e.g., development before testing)
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names covering the simulation timeline (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`). User must explicitly provide this value every time. The **last sprint** in this list is treated as the **target deadline sprint**. |
| `epicIds` | **Always ask user** | Comma-separated Epic IDs to scope the simulation (e.g., `2502, 2503, 2505`). User must explicitly provide this value every time. Only incomplete work under these Epics will be simulated. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `sprintHoursPerPerson` | 40 | Default available hours per person per sprint (used when ADO capacity data is unavailable) |
| `resourceCapacityOverrides` | None | Optional overrides: comma-separated `ResourceName:HoursPerSprint` entries (e.g., `Alice:32, Bob:40`). Use when specific team members have non-standard availability. |
| `customScenarios` | None | Optional additional simulation scenarios beyond the built-in 4 (see Phase 4). User can describe custom resource additions or scope changes in plain text. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations or Epics were mentioned earlier):
> Please provide:
> 1. **Sprints for simulation** — list all sprint names from the current sprint through the target deadline, separated by commas.
>    The **last sprint** in the list is the delivery deadline.
>    Example: `Sprint 3, Sprint 4, Sprint 5` (deadline = Sprint 5)
> 2. **Epic IDs** — comma-separated list of Epic work item IDs to simulate.
>    Example: `2502, 2503, 2505`

Ask only if relevant:
> - **Hours per person per sprint** (optional — defaults to 40 hrs)
> - **Resource capacity overrides** (optional — for team members with non-standard availability, e.g., `Alice:32, Bob:24`)
> - **Custom scenarios** (optional — describe additional what-if scenarios to simulate)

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
- **Epic-level type** — the top-level parent for scoping (typically Epic)
- **Feature-level type** — the mid-level type for dependency grouping (typically Feature)
- **Leaf-level type** — where effort is tracked (typically Task)

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Remaining Work | Remaining Work (hours) — preferred for simulation accuracy |
| 2 | Original Estimate | Original Estimate (hours) |
| 3 | Effort | Effort (points) |
| 4 | Story Points | Story Points |
| 5 | *(fallback)* | Work Item Count |

For simulation purposes, prefer **Remaining Work** (most accurate for in-progress items). If unavailable, use **Original Estimate** for ToDo items and **0** for Done items.

Record as `CONFIG.effortField`, `CONFIG.effortUnit`, and `CONFIG.hasRemainingWork` (true/false).

#### Step 1.3: Detect State Model

Collect distinct State values observed across leaf-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

Log any unmapped states as warnings.

#### Step 1.4: Detect Task Type Classification

Analyze leaf-level work item titles, tags, and Area Paths to discover task type categories. Common patterns:

| Category | Title/Tag Patterns (case-insensitive) |
|----------|--------------------------------------|
| **Configuration** | config, setup, configure, environment, infrastructure |
| **Development** | develop, implement, code, build, create, custom dev |
| **Testing** | test, QA, verify, validate, UAT, regression |
| **Integration** | integrate, deploy, release, merge, API, connect |
| **Documentation** | document, wiki, guide, readme |
| **Other** | anything not matching above |

Record the detected categories and their distribution. If patterns yield poor classification (<30% coverage), fall back to treating all items as a single "General" category and log a warning.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Assign each sprint a **sequential index** (1-based). Identify:
- `CONFIG.targetSprint` — the **last sprint** in the user's `iterationScope` (this is the delivery deadline)
- `CONFIG.targetSprintIndex` — its sequential index
- `CONFIG.remainingSprintCount` — number of sprints from current to target (inclusive)
- `CONFIG.completedSprints` — sprints already finished
- `CONFIG.currentSprint` — the in-progress sprint

#### Step 1.6: Discover Resources & Capacity

From the retrieved work items, extract all distinct resources (AssignedTo values). For each resource:

1. Check if ADO team capacity data is available for the remaining sprints
2. If available, use the per-resource capacity (hours/sprint) from ADO
3. If not available, use `sprintHoursPerPerson` (default: 40)
4. Apply any `resourceCapacityOverrides` provided by the user
5. Detect each resource's **primary role** from the task types they are most frequently assigned to

Build resource profile:
```
{
  "name": "Resource Name",
  "role": "Development | Testing | Configuration | Integration | General",
  "capacityPerSprint": 40,
  "capacitySource": "ADO | Default | Override",
  "currentAssignedEffort": { "Sprint 3": 24, "Sprint 4": 16 },
  "taskTypeDistribution": { "Development": 60%, "Testing": 30%, "Configuration": 10% }
}
```

#### Step 1.7: Build Runtime Configuration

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
  hasRemainingWork: true | false,
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  taskTypeCategories: ["Configuration", "Development", "Testing", "Integration"],
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 3}": 1, "{Sprint 4}": 2, "{Sprint 5}": 3 },
  targetSprint: "{last sprint name}",
  targetSprintIndex: {index},
  remainingSprintCount: {count},
  currentSprint: "{name}",
  resources: [
    { name: "...", role: "...", capacityPerSprint: N, source: "..." },
    ...
  ],
  totalCapacityPerSprint: {sum of all resource capacities},
  epicIds: ["{user-provided Epic IDs}"],
  sprintHoursPerPerson: {value}
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Incomplete Leaf-Level Work Items

Query all leaf-level work items that are **not Done** across the sprints in `iterationScope` (and any items with no iteration assigned), filtered by the project and scoped to the user-provided `epicIds`.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and state ≠ Done/Closed, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — work item description
- Work Item Type — for classification
- State — current state
- Remaining Work — if available, remaining effort
- Effort field (as detected in Phase 1) — original effort value
- Iteration Path — sprint assignment
- Assigned To — resource identity
- Area Path — component/module
- Tags — for task type classification
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created
- Changed Date — last modification

#### Step 2.2: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.

Discard items whose resolved Epic ID is not in the user-provided `epicIds` list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.3: Compute Remaining Effort per Item

For each incomplete item, determine remaining effort:

| Condition | Remaining Effort |
|-----------|-----------------|
| Remaining Work field is populated and > 0 | Use Remaining Work value |
| Item state = InProgress, no Remaining Work | Use Original Estimate × 0.5 (assume 50% done) |
| Item state = ToDo, no Remaining Work | Use Original Estimate (full value) |
| No effort fields populated | Use 1 (count-based fallback) |

Log the estimation method used and the count of items using each method.

#### Step 2.4: Classify Task Types

For each item, classify into a task type category using the patterns detected in Phase 1 (Step 1.4). Analyze:
1. Title keywords
2. Tags
3. Area Path segments

Record as `taskType` on each item.

#### Step 2.5: Extract Resource Names & Map Sprints

For each item:
1. Extract `AssignedTo` as resource; fall back to parent's AssignedTo; then "Unassigned"
2. Resolve Iteration Path to sprint index
3. If no Iteration Path, mark as "Unscheduled"

#### Step 2.6: Build Simulation Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, remainingEffort, taskType, isScheduled}` records.

---

### PHASE 3: Baseline Analysis (Current State)

#### Step 3.1: Remaining Work Summary

| Metric | Formula |
|--------|---------|
| **Total Remaining Effort** | Sum of remaining effort across all incomplete items |
| **Remaining by Task Type** | Group remaining effort by detected task type category |
| **Remaining by Epic** | Group remaining effort by Epic |
| **Remaining by Feature** | Group remaining effort by Feature |
| **Remaining by Resource** | Group remaining effort by assigned resource |
| **Remaining by Sprint** | Group remaining effort by currently assigned sprint |
| **Unscheduled Effort** | Effort on items with no Iteration Path |

#### Step 3.2: Capacity Summary

| Metric | Formula |
|--------|---------|
| **Total Available Capacity** | Sum of (resource capacity × remaining sprints) across all resources |
| **Capacity per Sprint** | Sum of all resource capacities for a single sprint |
| **Capacity by Role** | Group capacity by detected resource role |
| **Capacity Gap** | Total Remaining Effort − Total Available Capacity |
| **Gap Status** | Positive = spillover likely, Negative = buffer available, Zero = tight fit |

#### Step 3.3: Dependency Chain Detection

Within each Feature, identify task-type dependency ordering:
- **Development/Configuration tasks** should logically precede **Testing tasks**
- **Testing tasks** should logically precede **Integration tasks**

For each Feature, compute:
- **Dependency Chain Length** — number of sequential task-type phases required
- **Minimum Sprints** — minimum sprints needed regardless of resources (based on sequential phases where each phase has enough effort for ≥1 sprint)
- **Longest Chain** — the Feature with the longest minimum sprint requirement

Flag: If longest chain > remaining sprint count → ⚠️ "Dependency chain exceeds timeline — spillover is inevitable regardless of capacity"

#### Step 3.4: Current Sprint Assignment Analysis

Evaluate how work is currently distributed across sprints:

| Metric | Formula |
|--------|---------|
| **Per-Sprint Load** | Assigned remaining effort per sprint |
| **Per-Sprint Capacity** | Total resource capacity for that sprint |
| **Sprint Utilization %** | (Load / Capacity) × 100 |
| **Overloaded Sprints** | Sprints where Load > Capacity |
| **Underloaded Sprints** | Sprints where Load < 50% of Capacity |

---

### PHASE 4: Scenario Simulation

Run 4 built-in scenarios plus any user-requested custom scenarios. Each scenario uses a **sprint-by-sprint scheduling algorithm**.

#### Scheduling Algorithm (used by all scenarios)

```
Input: list of incomplete items, resource pool with capacities, dependency rules
Output: sprint-by-sprint schedule, total sprints to complete

1. Sort items by dependency order within each Feature:
   - Phase 1: Configuration / Development items
   - Phase 2: Testing items (blocked until Phase 1 items in same Feature are done)
   - Phase 3: Integration items (blocked until Phase 2 items in same Feature are done)
   
2. For each sprint (starting from current):
   a. Build "eligible" list: items whose dependencies are satisfied (predecessor phases completed)
   b. For each resource (sorted by available capacity descending):
      - Find eligible items matching resource's role (or any item if role = General)
      - Assign items to resource up to their sprint capacity
      - Prefer items already assigned to this resource (continuity)
      - Prefer items on critical-path Features (longest remaining chain)
   c. Assign remaining eligible items to any resource with available capacity (cross-role)
   d. Mark completed items (effort fully consumed)
   e. Carry forward partially-completed items with reduced remaining effort
   f. Unlock dependent items for next sprint
   
3. Continue until all items are scheduled
4. Record: sprints needed, per-sprint load, per-resource utilization, completion sequence
```

#### Scenario A: Current Team — Baseline

- Use detected resources and capacities as-is
- Apply current sprint assignments where possible
- Re-schedule overflows using the scheduling algorithm
- This is the reference point for all comparisons

#### Scenario B: +1 Resource (Bottleneck Role)

- Identify the **bottleneck role** from Baseline (the role with the highest remaining effort relative to its capacity)
- Add one virtual resource with that role at `sprintHoursPerPerson` capacity
- Re-run scheduling algorithm
- Record improvement vs Baseline

#### Scenario C: +2 Resources (Top 2 Bottleneck Roles)

- Identify the **top 2 bottleneck roles**
- Add one virtual resource per bottleneck role at `sprintHoursPerPerson` capacity
- Re-run scheduling algorithm
- Record improvement vs Baseline

#### Scenario D: Optimal Redistribution (No New Resources)

- Keep current resource pool unchanged
- **Ignore** current sprint assignments entirely
- Let the scheduling algorithm optimally distribute all work from scratch
- This represents the best-case outcome with existing resources (front-loading)
- Record improvement vs Baseline

#### Custom Scenarios (if user provided)

Parse user's `customScenarios` text and construct additional simulations. Examples:
- "What if Alice increases to 48 hrs/sprint?" → modify Alice's capacity
- "What if we remove Epic 2505?" → exclude that Epic's items
- "What if we add 2 testers?" → add 2 resources with Testing role

#### Per-Scenario Output

For each scenario, record:

| Metric | Value |
|--------|-------|
| **Team Size** | Number of resources |
| **Total Capacity per Sprint** | Sum of all resource capacities |
| **Sprints to Complete** | Total sprints required |
| **End Sprint** | Name of the sprint when all work finishes |
| **Spillover (effort)** | Effort remaining after the target sprint (0 = on time) |
| **Spillover (sprints)** | Sprints beyond target needed (0 = on time) |
| **Status** | 🟢 On Time / 🟡 Tight (completes in target sprint) / 🔴 Spillover |
| **Per-Sprint Load** | Effort scheduled per sprint |
| **Per-Resource Utilization** | Hours used / capacity per resource per sprint |
| **Bottleneck** | The binding constraint (resource/role/dependency chain) |
| **Last Task to Complete** | The final item determining the end date |

---

### PHASE 5: Comparative Analysis & Recommendations

#### Analysis 5.1: Scenario Comparison

Side-by-side comparison of all scenarios on key metrics:

| Metric | Scenario A | Scenario B | Scenario C | Scenario D | Custom... |
|--------|-----------|-----------|-----------|-----------|-----------|
| Team Size | | | | | |
| Capacity/Sprint | | | | | |
| Sprints to Complete | | | | | |
| End Sprint | | | | | |
| Spillover Effort | | | | | |
| Spillover Sprints | | | | | |
| Status | | | | | |

#### Analysis 5.2: Cost-Benefit Assessment

For each scenario vs Baseline:

| Metric | Formula |
|--------|---------|
| **Sprints Saved** | Baseline sprints − Scenario sprints |
| **Resources Added** | Scenario resources − Baseline resources |
| **Cost (resource-sprints)** | Resources Added × Scenario sprints |
| **Benefit (sprints saved)** | Sprints Saved |
| **Efficiency** | Sprints Saved / Cost (higher = better ROI). Scenario D efficiency = ∞ (zero cost) |
| **Net Capacity Gain** | Additional capacity per sprint × remaining sprints |

#### Analysis 5.3: Bottleneck Analysis

For each scenario, identify:
- **Binding Constraint Type** — Capacity (not enough hours) or Dependency (sequential chain limits parallelism)
- **Bottleneck Role** — Which task type category is the constraint
- **Bottleneck Resource** — Which specific person is maxed out
- **Bottleneck Feature** — Which Feature's dependency chain determines the end date
- **Slack** — How many hours of capacity remain unused in the final sprint (wasted capacity due to dependencies)

#### Analysis 5.4: Sprint-by-Sprint Comparison

For each sprint, show the load across all scenarios:

| Sprint | Scenario A Load | Scenario B Load | Scenario C Load | Scenario D Load |
|--------|----------------|----------------|----------------|----------------|

Highlight the target sprint and any spillover sprints.

#### Analysis 5.5: Resource Utilization Comparison

For each resource × scenario, compute:
- Average utilization % across all sprints
- Peak sprint utilization
- Idle sprints (utilization < 20%)

Identify resources that are underutilized in the baseline but could absorb cross-role work.

#### Analysis 5.6: Feature Completion Sequence

For each scenario, determine the order in which Features complete:
- Which Features complete first/last
- Which Features are on the critical path (determine the overall end date)
- Which Features complete within the target sprint vs spill over

#### Analysis 5.7: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Dependency chain > remaining sprints (all scenarios) | 🔴 Critical | `CHAIN_EXCEEDS_TIMELINE` |
| 2 | Baseline spillover > 2 sprints | 🔴 Critical | `SEVERE_SPILLOVER` |
| 3 | No scenario achieves on-time delivery | 🔴 Critical | `NO_VIABLE_SCENARIO` |
| 4 | Only Scenario C achieves on-time | 🟡 At Risk | `REQUIRES_AUGMENTATION` |
| 5 | Baseline spillover 1–2 sprints | 🟡 At Risk | `MODERATE_SPILLOVER` |
| 6 | Single resource is bottleneck (>40% of critical work) | 🟡 At Risk | `SINGLE_RESOURCE_BOTTLENECK` |
| 7 | >30% of effort is unscheduled (no sprint assigned) | 🟡 At Risk | `UNSCHEDULED_WORK` |
| 8 | Scenario D achieves on-time (redistribution alone) | 🟢 Healthy | `REDISTRIBUTION_VIABLE` |
| 9 | Baseline achieves on-time | 🟢 Healthy | `ON_TRACK` |
| 10 | Capacity buffer > 20% after baseline | 🟢 Healthy | `CAPACITY_BUFFER` |

#### Analysis 5.8: Recommendation Engine

Generate a recommendation following this priority logic:

1. **If Baseline (A) achieves target** → Recommend maintaining current plan. Highlight any optimization from Scenario D.
2. **If Scenario D achieves target and A does not** → Recommend D (zero cost — redistribution only). Specify which items to reschedule to which sprints.
3. **If Scenario B achieves target and D does not** → Recommend B if efficiency > 0.5. Specify the role to hire for.
4. **If only Scenario C achieves target** → Recommend C with cost justification. Specify the roles needed.
5. **If no built-in scenario achieves target** → Recommend Scenario C + scope reduction. Quantify hours of effort to defer, suggest specific low-priority Features/items to cut.

Always include:
- **Primary recommendation** — the single best strategy
- **Fallback recommendation** — next-best option if primary is not feasible
- **Quick wins** — items that can be rescheduled immediately regardless of scenario choice
- **Scope lever** — if all else fails, how much scope needs to be cut and which Features to defer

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
| Has Remaining Work | Yes / No |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Task Type Categories | {list of detected categories} |
| Iteration Scope | {user-provided sprint list} |
| Target Sprint (Deadline) | {last sprint in scope} |
| Remaining Sprints | {count} |
| Current Sprint | {name} |
| Epic IDs | {user-provided IDs} |
| Resources Detected | {count} ({list}) |
| Total Capacity/Sprint | {sum} {unit} |
| Capacity Source | ADO / Default / Override |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Remaining Work Summary

| Epic | Feature | Task Type | Remaining Effort ({Unit}) | Assigned Resource | Assigned Sprint | State |
|------|---------|-----------|--------------------------|-------------------|----------------|-------|

Sorted by Epic → Feature → Task Type dependency order. Subtotals per Feature and per Epic.

---

### Table 2: Capacity vs Demand Baseline

| Resource | Role | Capacity/Sprint ({Unit}) | Assigned Remaining ({Unit}) | Sprints of Work | Utilization % |
|----------|------|--------------------------|-----------------------------|-----------------|--------------|

Plus totals row. Utilization: 🔴 > 100%, 🟡 80–100%, 🟢 < 80%

---

### Table 3: Scenario Comparison Matrix

| Metric | Scenario A (Baseline) | Scenario B (+1 {Role}) | Scenario C (+2 Resources) | Scenario D (Redistribute) | Custom... |
|--------|----------------------|----------------------|--------------------------|--------------------------|-----------|
| Team Size | | | | | |
| Capacity/Sprint | | | | | |
| Sprints to Complete | | | | | |
| End Sprint | | | | | |
| Spillover Effort | | | | | |
| Spillover Sprints | | | | | |
| Status | | | | | |

Status: 🟢 On Time / 🟡 Tight / 🔴 Spillover

---

### Table 4: Sprint-by-Sprint Schedule (Best Scenario)

| Sprint | Tasks Completed | Effort Used ({Unit}) | Capacity ({Unit}) | Utilization % | Remaining After Sprint ({Unit}) | Cumulative Completion % |
|--------|----------------|---------------------|-------------------|--------------|-------------------------------|------------------------|

For the recommended scenario. Show sprint-by-sprint progression.

---

### Table 5: Sprint Load Comparison (All Scenarios)

| Sprint | Scenario A ({Unit}) | Scenario B ({Unit}) | Scenario C ({Unit}) | Scenario D ({Unit}) | Capacity |
|--------|--------------------|--------------------|--------------------|--------------------|---------|

Highlights target sprint and spillover sprints.

---

### Table 6: Cost-Benefit Matrix

| Scenario | vs Baseline | Sprints Saved | Resources Added | Cost (resource-sprints) | Efficiency | Recommendation |
|----------|------------|---------------|-----------------|------------------------|------------|---------------|

Efficiency: higher = better ROI. Scenario D cost = 0, efficiency = ∞ if sprints saved > 0.

---

### Table 7: Bottleneck Register

| Scenario | Bottleneck Type | Constraint | Detail | Impact | Mitigation |
|----------|----------------|-----------|--------|--------|-----------|

One row per scenario. Bottleneck Type: Capacity / Dependency / Both.

---

### Table 8: Feature Completion Forecast (per Scenario)

| Feature | Epic | Remaining ({Unit}) | Baseline End Sprint | Scenario B End | Scenario C End | Scenario D End | Critical Path? |
|---------|------|--------------------|--------------------|---------------|---------------|---------------|---------------|

Shows when each Feature completes under each scenario. Critical Path: ✓ if this Feature determines the overall end date.

---

### Table 9: Resource Utilization Matrix (Best Scenario)

| Resource | Role | S1 Used/Cap | S2 Used/Cap | ... | Avg Utilization % | Peak Sprint | Idle Sprints |
|----------|------|-----------|-----------|-----|------------------|-----------| -------------|

Color-coded: 🔴 > 100%, 🟡 80–100%, 🟢 < 80%, ⚪ Idle

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `CHAIN_EXCEEDS_TIMELINE` → "The longest dependency chain requires more sprints than remain. No amount of parallel capacity can resolve this. Options: (1) overlap phases with risk acceptance, (2) reduce scope on the critical Feature, (3) extend the timeline."
- `SEVERE_SPILLOVER` → "Significant work will spill beyond the deadline. Implement recommended scenario immediately and begin scope negotiation for lowest-priority Features."
- `NO_VIABLE_SCENARIO` → "No tested scenario delivers on time. Combine Scenario C (max resources) + scope reduction. Identify and defer {X} {unit} of lowest-priority work."
- `REQUIRES_AUGMENTATION` → "On-time delivery requires adding resources. Begin recruitment/reassignment immediately for the identified roles."
- `MODERATE_SPILLOVER` → "Spillover is manageable (1–2 sprints). Redistribution (Scenario D) or +1 resource (Scenario B) may resolve it."
- `SINGLE_RESOURCE_BOTTLENECK` → "One person holds the critical path. Cross-train a backup or reassign non-critical work from that person."
- `UNSCHEDULED_WORK` → "Significant effort has no sprint assignment. Schedule immediately to avoid last-minute overload."
- `REDISTRIBUTION_VIABLE` → "Current team can deliver on time with better work distribution. No new resources needed — just reschedule items per Scenario D."
- `ON_TRACK` → "Current plan delivers within the target sprint. Continue monitoring velocity and dependencies."
- `CAPACITY_BUFFER` → "Healthy capacity buffer exists. Team can absorb minor scope increases or delays."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\spillover-simulation.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, target sprint badge, overall spillover risk badge (🟢🟡🔴)
- Summary KPI cards: Target Sprint | Remaining Effort ({Unit}) | Total Capacity | Capacity Gap | Baseline End Sprint | Best Scenario End Sprint | Resources | Features in Scope

**2. Global Filter Bar** (applies to all sections below)
- **Scenario Filter**: Checkboxes per scenario (A/B/C/D/Custom). Default: all selected. Controls which scenarios appear in comparison charts/tables
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Task Type Filter**: Checkboxes per detected task type category. Default: all checked
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Simulation Results Overview**
- **Comparison card row**: One card per scenario showing: team size, end sprint, spillover, status badge (🟢🟡🔴), and efficiency score
- **Highlighted recommendation card**: The recommended scenario with a star icon and rationale summary
- Table below with columns from Table 3

**4. Section: Sprint Load Comparison Chart**
- **Grouped bar chart**: X-axis = Sprints, Grouped bars = one color per scenario showing effort per sprint
- **Horizontal reference line**: Average capacity per sprint (dashed)
- **Vertical dashed line**: Target sprint deadline
- **Shaded area**: Spillover zone (sprints beyond target)
- Table below with columns from Table 5

**5. Section: Capacity vs Demand Waterfall**
- **Waterfall/stacked bar chart**: Starting with Total Remaining Effort, subtracting capacity sprint-by-sprint, showing remaining after each sprint
- One waterfall line per scenario (Baseline vs Recommended)
- Zero-crossing point indicates completion sprint
- Table below with columns from Table 2

**6. Section: Best Scenario Sprint Schedule**
- **Stacked bar per sprint**: Effort broken down by task type (color per category) within each sprint
- **Capacity overlay line**: Total capacity per sprint
- **Progress line**: Cumulative completion % over sprints
- Table below with columns from Table 4

**7. Section: Feature Completion Timeline**
- **Horizontal bar chart (Gantt-style)**: Features as rows, sprints as X-axis
- **Multiple bars per Feature**: One per scenario (thin, stacked vertically) showing when the Feature completes under each scenario
- **Color by scenario**: Baseline=gray, B=blue, C=green, D=orange
- **Vertical dashed line**: Target sprint
- Table below with columns from Table 8

**8. Section: Resource Utilization Heatmap**
- **Heatmap**: Resources (rows) × Sprints (columns). Cell color = utilization % (white→green→yellow→red)
- **Toggle**: Switch between scenarios to see how utilization changes
- Table below with columns from Table 9

**9. Section: Cost-Benefit Analysis**
- **Scatter/bubble chart**: X-axis = Cost (resource-sprints), Y-axis = Sprints Saved, Bubble size = Efficiency, Color = Status
- **Quadrant labels**: Top-left = high value (low cost, high benefit), Bottom-right = low value
- **Annotation**: Scenario labels on each bubble
- Table below with columns from Table 6

**10. Section: Bottleneck Analysis**
- **Sankey/flow diagram** (or grouped bars): Shows how work flows through dependency phases (Config → Dev → Testing → Integration) with bottleneck highlighting
- **Per-scenario bottleneck cards**: Type, constraint, impact
- Table below with columns from Table 7

**11. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 10

**12. Section: Key Insights & Recommendations**
- **Recommendation card** (prominent): Primary + Fallback recommendations with full rationale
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
4. Show a "Showing X of Y items" counter that updates with filters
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
- `remainingWork`: per-item remaining effort with Feature/Epic/resource/taskType/sprint
- `capacityBaseline`: per-resource capacity and current demand
- `scenarios`: array of scenario objects, each with schedule, load, utilization, end sprint, spillover, bottleneck
- `costBenefit`: per-scenario cost, benefit, efficiency
- `featureCompletion`: per-Feature per-scenario completion sprint
- `resourceUtilization`: per-resource per-sprint per-scenario utilization matrix
- `riskFlags`: array of all detected risk flags with severity, detail, mitigation
- `risks`: array of risk assessment objects
- `recommendation`: primary + fallback + quick wins + scope lever
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, target sprint, sprint range

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy. Simulation accuracy is limited." |
| No Remaining Work field | Use Original Estimate with state-based estimation; log: "ℹ️ No Remaining Work — using Original Estimate with 50% reduction for InProgress items" |
| No iteration data on items | Treat all as unscheduled; run scheduling from scratch; log: "⚠️ No iteration data — all items treated as unscheduled" |
| Feature with no leaf items | Skip in simulation; log: "⚠️ Feature '{name}' has no incomplete items — skipped" |
| No Parent field on items | Cannot resolve Feature/Epic; group under "Unknown Feature"; log: "⚠️ No Parent links — Feature dependency analysis limited" |
| No AssignedTo on items | Assign to a virtual "Unassigned Pool" with combined capacity; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no incomplete items | Report empty simulation; log: "ℹ️ No incomplete items for specified Epic IDs — all work may be complete" |
| Task type classification fails (< 30% coverage) | Use single "General" category; disable dependency-chain analysis; log: "⚠️ Task type classification failed — dependency ordering disabled" |
| ADO capacity data unavailable | Use `sprintHoursPerPerson` default; log: "ℹ️ ADO capacity data unavailable — using default {N} hrs/person/sprint" |
| Resource capacity override for unknown resource | Log warning and skip; log: "⚠️ Override for '{name}' ignored — resource not found in data" |
| Single sprint remaining | Limited simulation value; still run scenarios; log: "ℹ️ Only 1 sprint remaining — scenarios may show minimal differentiation" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints in scope | {count} |
| Iteration scope requested | {user-provided list} |
| Target sprint (deadline) | {name} |
| Remaining sprints | {count} |
| Current sprint | {name} |
| Epics analyzed | {count} |
| Epic IDs requested | {user-provided list} |
| Features with incomplete work | {count} |
| Total incomplete items | {count} |
| Effort field used | {field name} |
| Remaining Work field available | Yes / No |
| Effort estimation method breakdown | Remaining Work: {%}, Original Estimate: {%}, 50% estimate: {%}, Count fallback: {%} |
| Items with Assigned To | {%} |
| Items with Iteration Path | {%} |
| Task type classification coverage | {%} |
| Resources detected | {count} ({list}) |
| Capacity source | ADO / Default / Override |
| Total remaining effort | {sum} {unit} |
| Total available capacity | {sum} {unit} |
| Capacity gap | {value} {unit} (positive = shortfall) |
| Dependency chain max length | {sprints} |
| Scenarios simulated | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Spillover Risk Assessment** — Will the project spill beyond the target sprint under the current plan? By how much? Quantify: "{remaining} {unit} remaining, {capacity} {unit} capacity available, gap of {gap} {unit}."
2. **Cheapest Fix** — Can redistribution alone (Scenario D) solve it? If so, specify exactly which items to move to which sprints.
3. **Resource ROI** — Is adding resources justified? Which role provides the best return? Quantify: "Adding 1 {role} saves {N} sprints at a cost of {M} resource-sprints (efficiency: {E})."
4. **Dependency Bottleneck** — Is the constraint capacity-driven or dependency-chain-driven? If dependency-driven, adding resources won't help — need phase overlap or scope reduction.
5. **Resource Bottlenecks** — Which specific people are maxed out? Can cross-role work help?
6. **Feature Critical Path** — Which Features determine the overall end date? Can their scope be reduced?
7. **Scope Lever** — If no scenario works, how much scope needs to be cut? Which Features or items should be deferred? Quantify: "Deferring {Feature} ({effort} {unit}) would save {N} sprints."
8. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Work redistribution (reschedule items to earlier sprints)
   - Resource augmentation (add specific role if justified)
   - Scope reduction (defer specific low-priority Features)
   - Dependency management (overlap phases where risk is acceptable)
   - Cross-training (enable resources to work outside primary role)

### Executive Summary

Generate a concise executive summary block:

```
SPILLOVER SIMULATION — {projectName}
Generated: {date}
Target Deadline: {targetSprint}
Remaining Effort: {total} {unit} | Available Capacity: {capacity} {unit} | Gap: {gap} {unit}

SCENARIO RESULTS:
• Scenario A (Current):       {end sprint} — {status}
• Scenario B (+1 {role}):     {end sprint} — {status}
• Scenario C (+2 resources):  {end sprint} — {status}
• Scenario D (Redistribute):  {end sprint} — {status}

★ RECOMMENDED: Scenario {best} — {rationale}
  {1-2 sentence action plan}

QUICK WINS:
• {specific immediate action 1}
• {specific immediate action 2}

SCOPE LEVER (if needed):
• Defer {Feature} ({effort} {unit}) to save {N} sprint(s)
```
