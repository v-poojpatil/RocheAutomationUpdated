---
description: "Resource Management - Bus Factor Analysis: Process-agnostic resource dependency risk analysis with blast radius quantification, substitutability scoring, single-resource absence impact simulation, per-Epic bus factor calculation, and cross-training mitigation recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RM-002-U
  Category:     Resource Management
  Tags:         bus-factor, resource-risk, blast-radius, substitutability, impact-simulation, dependency, cross-training, knowledge-transfer, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Resource Management — Bus Factor Analysis

## Category
Resource Management

## Purpose
Quantify **resource dependency risk** by calculating the **blast radius** of losing any single team member (effort, tasks, Features, and Epics impacted), compute a **substitutability score** per resource based on observed task-type overlap with other team members, simulate the **cascading impact** of a 1-sprint absence for each person (delayed tasks, slipping Features, downstream testing delays, projected schedule shift), calculate a **bus factor per Epic** (minimum resources whose absence would halt the Epic), and generate **prioritized mitigation recommendations** including knowledge transfer priorities, cross-training opportunities, and backup assignment suggestions — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No role hardcoding** — discovers task-type specializations from titles, tags, and Area Paths at runtime
- **Adaptive resource detection** — extracts resource identity from AssignedTo with parent fallback
- **Data-driven substitutability** — computes overlap from observed task-type assignments, not manual role definitions
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `sprintList` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. All work items assigned to these sprints will be included in the bus factor analysis. |
| `epicIds` | **Always ask user** | Comma-separated Epic IDs to scope the analysis (e.g., `2502, 2503, 2505`). User must explicitly provide this value every time. Only work items under these Epics will be included. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `absenceSprintDuration` | 1 sprint | Number of sprints to simulate absence for each resource. Default is 1 sprint. |
| `criticalBusFactorThreshold` | 1 | Bus factor value at or below which an Epic is flagged as critical. Default is 1 (single point of failure). |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if previously mentioned):
> Please provide:
> 1. **Sprints to analyze** — list all sprint names to include in the bus factor analysis, separated by commas. These define the scope of work items assessed for resource dependency.
>    Example: `Sprint 1, Sprint 2, Sprint 3`
> 2. **Epic IDs** — comma-separated list of Epic work item IDs to scope the analysis.
>    Example: `2502, 2503, 2505`

Ask only if relevant:
> - **Absence simulation duration** (optional — number of sprints to simulate each resource being unavailable; default: 1)
> - **Critical bus factor threshold** (optional — Epics at or below this bus factor are flagged critical; default: 1)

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
| **Mid-level** (Level 2) | Feature,  Capability |
| **Execution-level** (Level 3) | User Story,  Product Backlog Item, Requirement |
| **Leaf-level** (Level 4) | Task, Bug |

Determine:
- **Epic-level type** — the top-level parent for scoping (typically Epic)
- **Feature-level type** — the mid-level type for grouping (typically Feature)
- **Leaf-level type** — where effort is tracked (typically Task)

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

Check if sampled leaf-level items have a populated `Discipline` field (common in CMMI and customized Agile templates). If ≥50% of sampled items have a non-empty Discipline value:
- Use the distinct Discipline values as task-type categories directly (e.g., Development, Testing, Configuration, Documentation)
- Record `CONFIG.taskTypeSource = "Discipline"`
- No further detection needed

**Method 2 — Task Type / Activity Field**

If Discipline is unavailable or below threshold, check for a populated `Activity` or custom `Task Type` field. If ≥50% of sampled items have a non-empty value:
- Use the distinct field values as task-type categories directly
- Record `CONFIG.taskTypeSource = "Activity"` or `CONFIG.taskTypeSource = "TaskType"`
- No further detection needed

**Method 3 — Infer from Title / Description (fallback)**

If neither dedicated field is available, infer task-type from work item Title (and Description if accessible) using keyword matching:

| Category | Title/Description Patterns (case-insensitive) |
|----------|-----------------------------------------------|
| **Configuration** | config, setup, configure, environment, configuration, infrastructure |
| **Development** | develop, implement, code, build, create, custom dev, customization |
| **Testing** | test, QA, verify, validate, UAT, regression |
| **Integration** | integrate, deploy, release, merge, API, connect |
| **Documentation** | document, wiki, guide, readme |
| **Other** | anything not matching above |

- Record `CONFIG.taskTypeSource = "Inferred (Title/Description)"`

**Post-detection:** Record the detected categories and their item counts. If the selected method yields <30% classification coverage, fall back to treating all items as "General" and log a warning.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Sprint List:** Cross-check the user-provided `sprintList` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Assign each sprint a **sequential index** (1-based). Record:
- `CONFIG.totalSprintCount` — total sprints in scope
- `CONFIG.completedSprints` — sprints already finished
- `CONFIG.currentSprint` — the in-progress sprint
- `CONFIG.lastSprint` — the final sprint in scope (used as deadline for simulations)
- `CONFIG.sprintDurationDays` — average sprint length in days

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
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  taskTypeSource: "{Discipline | Activity | TaskType | Inferred (Title/Description)}",
  taskTypeCategories: ["{detected categories}"],
  taskTypeCoverage: "{%}",
  sprintList: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  completedSprints: {count},
  currentSprint: "{name or null}",
  lastSprint: "{name}",
  sprintDurationDays: {days},
  epicIds: ["{user-provided Epic IDs}"],
  absenceSprintDuration: {value},
  criticalBusFactorThreshold: {value}
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (effort-bearing) work items across the sprints in `sprintList`, filtered by the project and scoped to the user-provided `epicIds`.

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
- Discipline — task type category (if available per Phase 1 Step 1.4)
- Activity / Task Type — task type category (if available per Phase 1 Step 1.4)
- Tags — supplementary classification
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created
- Changed Date — last modification

#### Step 2.2: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **User Story / Requirement** — the execution-level parent (if applicable)
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.

Discard items whose resolved Epic ID is not in the user-provided `epicIds` list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.3: Classify Task Types

For each item, assign a task-type category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.taskTypeSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title (and Description if fetched):
  1. Check Title for keyword match (case-insensitive) using the category patterns from Step 1.4
  2. Check Tags for keyword match
  3. Assign first matching type; default to "Other"

#### Step 2.4: Extract Resource Names

For each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If `AssignedTo` is empty, fall back to the parent work item's `AssignedTo`
3. If still empty, label as "Unassigned"

Normalize resource names to consistent display format (e.g., "First Last").

#### Step 2.5: Map Sprint Indices

For each leaf-level item, resolve its Iteration Path to the sprint index from `CONFIG.sprintIndices`.

#### Step 2.6: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, taskType, areaPath}` records.

---

### PHASE 3: Blast Radius & Substitutability Analysis

#### Analysis 3.1: Per-Resource Blast Radius

For each unique resource, compute:

| Metric | Formula |
|--------|---------|
| **Total Effort Assigned** | Sum of effort for all items assigned to this resource (all states) |
| **Remaining Effort** | Sum of effort for items NOT in Done state |
| **Task Count** | Total items assigned |
| **Open Task Count** | Items NOT in Done state |
| **Features Impacted** | Count of distinct Features containing items assigned to this resource |
| **Epics Impacted** | Count of distinct Epics containing items assigned to this resource |
| **% of Total Project Effort** | (Resource Total Effort / Grand Total Effort) × 100 |
| **% of Remaining Project Effort** | (Resource Remaining Effort / Total Remaining Effort) × 100 |
| **Sprint Spread** | Count of distinct sprints with assigned work |
| **Primary Task Type** | Task type with highest effort for this resource |
| **Task Type Distribution** | Per-type effort breakdown for this resource |

**Blast Radius Rating:**

| % of Total Effort | Rating | Interpretation |
|-------------------|--------|---------------|
| > 35% | 🔴 Critical | Single point of failure — loss would severely impact project |
| 20–35% | 🟡 High | Significant dependency — loss would cause notable disruption |
| 10–20% | 🟢 Moderate | Manageable dependency — loss would require adjustment |
| < 10% | ⚪ Low | Minimal impact — easily absorbed by team |

#### Analysis 3.2: Substitutability Score (0–10)

For each resource, compute a data-driven substitutability score based on observed task-type overlap with other team members.

**Step 1: Build Resource × Task Type Matrix**

| Resource | Config | Development | Testing | Integration | Other |
|----------|--------|-------------|---------|-------------|-------|
| Person A | 40h | 0h | 0h | 0h | 0h |
| Person B | 0h | 60h | 0h | 0h | 0h |
| Person C | 10h | 50h | 0h | 0h | 0h |
| Person D | 0h | 0h | 45h | 0h | 0h |
| Person E | 0h | 0h | 0h | 35h | 0h |

**Step 2: For each resource, calculate substitutability factors**

| Factor | Weight | Calculation |
|--------|--------|------------|
| **Task Type Overlap** | 40% | For each task type this resource works on, count how many OTHER resources also work on that type. Average across types. Normalize to 0–10. |
| **Effort Concentration** | 25% | How concentrated is this resource's effort in a single task type? Higher concentration = harder to replace. Herfindahl index of type distribution, inverted. 0–10. |
| **Potential Substitutes** | 20% | Count of other resources who share ≥1 task type with this resource AND have demonstrated capacity (effort > 0) in that type. Normalize to 0–10. |
| **Unique Type Monopoly** | 15% | Is this resource the ONLY person working on any task type? If yes, reduce score significantly. Binary penalty: sole owner of a type = −3 points. |

**Substitutability Score** = Σ(Factor × Weight), clamped to 0–10.

| Score Range | Rating | Interpretation |
|------------|--------|---------------|
| 8–10 | 🟢 Highly Substitutable | Multiple team members can cover this role |
| 5–7 | 🟡 Partially Substitutable | Some coverage exists but with gaps |
| 2–4 | 🟠 Difficult to Replace | Limited overlap — significant ramp-up needed |
| 0–1 | 🔴 Irreplaceable | Sole owner of critical task types — highest risk |

For each resource, list the **potential substitutes** (other resources who share task types) with their overlap percentage.

#### Analysis 3.3: Dependency Risk Score

Combine Blast Radius and Substitutability into a single **Dependency Risk Score**:

**Dependency Risk** = (Blast Radius % × 0.5) + ((10 − Substitutability Score) × 5 × 0.5)

Normalize to 0–100. Higher = more dangerous.

| Score Range | Risk Level | Interpretation |
|------------|-----------|---------------|
| > 70 | 🔴 Critical | Immediate mitigation required |
| 40–70 | 🟡 High | Plan mitigation within current sprint cycle |
| 20–40 | 🟢 Moderate | Monitor and address in medium term |
| < 20 | ⚪ Low | Acceptable risk level |

---

### PHASE 4: Impact Simulation

#### Simulation 4.1: Single-Resource Absence Scenario

For EACH resource, simulate their unavailability for `absenceSprintDuration` sprint(s):

**Step 1: Identify affected items**
- All items assigned to this resource that are NOT in Done state
- Filter to items in remaining sprints (current sprint and future sprints in scope)

**Step 2: Assess immediate impact**

| Metric | Formula |
|--------|---------|
| **Tasks Delayed** | Count of open items assigned to absent resource |
| **Effort Delayed** | Sum of effort for those items |
| **Features Directly Impacted** | Distinct Features containing delayed items |
| **Epics Directly Impacted** | Distinct Epics containing delayed items |

**Step 3: Assess cascading impact**

For each delayed item, check if other items in the same Feature or Sprint have **dependency patterns** (based on task-type sequencing):
- Configuration/Development tasks delayed → downstream Testing tasks in the same Feature cannot start
- Testing tasks delayed → Integration tasks in the same Feature cannot complete
- Any task delayed → the parent Feature/User Story cannot be marked Done

Count:
- **Downstream tasks blocked** — items by other resources that depend on the absent resource's work (same Feature, later task-type in the sequence Config → Dev → Test → Integration)
- **Total cascading delay** — effort of downstream blocked items
- **Features slipping** — Features where ≥1 item is delayed or blocked, preventing Feature completion within the sprint scope

**Step 4: Schedule impact**

| Metric | Formula |
|--------|---------|
| **Sprint capacity lost** | Absent resource's effort in the affected sprint(s) |
| **Remaining team capacity** | Total team effort in affected sprint(s) minus absent resource |
| **Effort overflow** | Delayed effort that cannot be absorbed by remaining capacity |
| **Sprints of delay** | ceil(Effort overflow / Remaining team capacity per sprint) |
| **Projected new end date** | Original last sprint end date + (Sprints of delay × sprint duration) |

**Step 5: Reallocation feasibility**

For the absent resource's open items, check if any potential substitute (from Analysis 3.2) has available capacity in the affected sprint(s):
- **Reallocatable items** — items whose task type matches a substitute's capabilities AND the substitute has capacity
- **Non-reallocatable items** — items with no substitute or all substitutes at capacity
- **Reallocation coverage** — (Reallocatable effort / Total delayed effort) × 100

---

### PHASE 5: Bus Factor & Mitigation

#### Analysis 5.1: Bus Factor per Epic

For each Epic, compute:

| Metric | Formula |
|--------|---------|
| **Distinct Resources** | Count of unique resources with items assigned under this Epic |
| **Resource Effort Distribution** | Per-resource effort breakdown within this Epic |
| **Dominant Resource** | Resource with highest % of Epic effort |
| **Dominant Resource %** | (Dominant resource effort / Epic total effort) × 100 |
| **Bus Factor** | Minimum number of resources whose combined absence would leave >50% of remaining Epic effort unassigned or uncoverable |
| **Single-Point-of-Failure Types** | Task types within this Epic where only 1 resource contributes |

**Bus Factor Calculation Logic:**
1. List all resources contributing to the Epic, sorted by remaining effort descending.
2. Starting from the most critical resource, simulate removal one by one.
3. After each removal, check: can the remaining resources cover >50% of the removed effort (based on task-type overlap)?
4. Bus Factor = the number of resources that must be removed before coverage drops below 50%.

| Bus Factor | Rating | Interpretation |
|-----------|--------|---------------|
| 1 | 🔴 Critical | Single person can halt this Epic — highest risk |
| 2 | 🟡 At Risk | Loss of any one of two key people disrupts Epic |
| 3+ | 🟢 Resilient | Multiple contributors — healthy distribution |

Flag all Epics where Bus Factor ≤ `criticalBusFactorThreshold`.

#### Analysis 5.2: Bus Factor per Feature

For each Feature with remaining work, compute the same metrics as per-Epic but at Feature granularity. This identifies specific Features that are single-resource dependent even if the parent Epic has a healthy bus factor.

#### Analysis 5.3: Cross-Training Gap Analysis

Build a **Resource × Task Type Coverage Matrix** showing:
- Current primary practitioners per task type
- Potential cross-training candidates (resources who have done related types or have capacity)
- Coverage gaps (task types with only 1 practitioner)

#### Analysis 5.4: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any resource owns >35% of total project effort | 🔴 Critical | `CRITICAL_SINGLE_DEPENDENCY` |
| 2 | Any resource has substitutability score 0–1 | 🔴 Critical | `IRREPLACEABLE_RESOURCE` |
| 3 | Any Epic has Bus Factor = 1 | 🔴 Critical | `EPIC_SINGLE_POINT_FAILURE` |
| 4 | Dependency Risk Score > 70 for any resource | 🔴 Critical | `EXTREME_DEPENDENCY_RISK` |
| 5 | Any task type has only 1 practitioner | 🔴 Critical | `TASK_TYPE_MONOPOLY` |
| 6 | Resource absence causes >2 sprints of delay | 🔴 Critical | `SEVERE_ABSENCE_IMPACT` |
| 7 | Any resource owns 20–35% of total project effort | 🟡 At Risk | `HIGH_CONCENTRATION` |
| 8 | Any resource has substitutability score 2–4 | 🟡 At Risk | `LOW_SUBSTITUTABILITY` |
| 9 | Any Epic has Bus Factor = 2 | 🟡 At Risk | `EPIC_FRAGILE` |
| 10 | Reallocation coverage < 50% for any resource absence | 🟡 At Risk | `LOW_REALLOCATION_COVERAGE` |
| 11 | All resources have substitutability ≥ 5 | 🟢 Healthy | `GOOD_CROSS_TRAINING` |
| 12 | All Epics have Bus Factor ≥ 3 | 🟢 Healthy | `RESILIENT_TEAM` |

#### Analysis 5.5: Mitigation Recommendations

Generate prioritized mitigation actions based on the analysis:

**Priority 1 — Knowledge Transfer (Immediate)**
For each resource with substitutability score < 5:
- Identify their exclusive task types (types no one else does)
- Recommend specific knowledge transfer sessions: "{Resource A} should train {Resource B} on {Task Type} — {N} items, {effort} {unit} at risk"
- Suggest documentation of processes/procedures for monopoly task types

**Priority 2 — Cross-Training (Short-term)**
For each task type with only 1 practitioner:
- Identify the best cross-training candidate (resource with related skills or most capacity)
- Recommend: "Train {Candidate} on {Task Type} to provide backup for {Current Owner}"
- Estimate training effort based on task complexity

**Priority 3 — Backup Assignments (Medium-term)**
For each critical Epic (Bus Factor ≤ threshold):
- Recommend assigning a secondary resource to shadow the dominant resource
- Suggest splitting upcoming work items to include the backup resource
- Recommend: "Assign {Backup} to co-own {N} items in Epic '{name}' currently owned solely by {Primary}"

**Priority 4 — Structural Improvements (Long-term)**
- Recommend pair-work or mob-programming for complex items
- Suggest rotation policies for specialized task types
- Recommend automated documentation or runbook creation for critical processes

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
| Task Type Source | {Discipline / Activity / TaskType / Inferred (Title/Description)} |
| Task Type Categories | {list with item counts} |
| Task Type Coverage | {%} of items classified |
| Sprint List | {user-provided list} |
| Total Sprints | {count} |
| Epic IDs | {user-provided IDs} |
| Unique Resources | {count} ({names}) |
| Total Items | {count} |
| Grand Total Effort | {sum} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Resource Blast Radius

| Resource | Total Effort ({Unit}) | Remaining Effort | Tasks (Open/Total) | Features Impacted | Epics Impacted | % of Total Effort | % of Remaining Effort | Primary Task Type | Sprint Spread | Blast Rating |
|----------|----------------------|------------------|--------------------|-------------------|----------------|-------------------|-----------------------|-------------------|---------------|-------------|

Sorted by % of Total Effort descending.

---

### Table 2: Substitutability Analysis

| Resource | Primary Type | Type Overlap | Potential Substitutes | Monopoly Types | Substitutability Score (0–10) | Rating |
|----------|-------------|-------------|----------------------|---------------|-------------------------------|--------|

For each resource, list potential substitutes with their overlap % in a sub-row or tooltip.

---

### Table 3: Dependency Risk Ranking

| Resource | Blast Radius % | Substitutability (0–10) | Dependency Risk Score (0–100) | Risk Level | Top Concern |
|----------|---------------|------------------------|------------------------------|-----------|-------------|

Sorted by Dependency Risk Score descending. Top Concern: the single most critical risk factor for this resource.

---

### Table 4: Impact Simulation — 1-Sprint Absence

| Resource | Tasks Delayed | Effort Delayed ({Unit}) | Features Impacted | Downstream Blocked | Cascading Effort ({Unit}) | Sprints of Delay | Reallocation Coverage | Severity |
|----------|-------------|------------------------|-------------------|--------------------|--------------------------|------------------|-----------------------|----------|

Sorted by Sprints of Delay descending, then Effort Delayed descending.

Severity:
- 🔴 Sprints of Delay > 2 OR Reallocation Coverage < 30%
- 🟡 Sprints of Delay 1–2 OR Reallocation Coverage 30–60%
- 🟢 Sprints of Delay 0 OR Reallocation Coverage > 60%

---

### Table 5: Impact Simulation — Feature Slip Details

| Resource Absent | Feature | Epic | Delayed Items | Delayed Effort ({Unit}) | Blocked Items (other resources) | Blocked Effort ({Unit}) | Feature Completion Risk |
|----------------|---------|------|--------------|------------------------|---------------------------------|------------------------|------------------------|

One row per affected Feature per resource absence scenario. Feature Completion Risk: 🔴 Cannot complete / 🟡 Delayed / 🟢 Unaffected.

---

### Table 6: Bus Factor per Epic

| Epic | Total Effort ({Unit}) | Remaining Effort | Resources | Dominant Resource | Dominant % | Bus Factor | Single-Point Types | Rating |
|------|----------------------|------------------|-----------|--------------------|-----------|-----------|-------------------|--------|

Rating based on Bus Factor: 🔴 = 1 / 🟡 = 2 / 🟢 = 3+

---

### Table 7: Bus Factor per Feature

| Feature | Epic | Remaining Effort ({Unit}) | Resources | Dominant Resource | Dominant % | Bus Factor | Rating |
|---------|------|--------------------------|-----------|-------------------|-----------|-----------|--------|

Only Features with remaining work. Sorted by Bus Factor ascending (worst first).

---

### Table 8: Resource × Task Type Coverage Matrix

| Resource | {Type 1} | {Type 2} | {Type 3} | ... | Total ({Unit}) | Types Covered | Versatility |
|----------|----------|----------|----------|-----|---------------|---------------|------------|

Cell values: effort in that type. Empty = no experience. Bottom row: practitioners count per type.
Versatility: 🟢 3+ types / 🟡 2 types / 🔴 1 type only.

---

### Table 9: Cross-Training Gap & Mitigation Plan

| Priority | Action Type | From | To | Task Type | Items at Risk | Effort at Risk ({Unit}) | Recommended Action |
|----------|------------|------|-----|-----------|-------------|------------------------|--------------------|

Sorted by Priority (1 = immediate, 4 = long-term).

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `CRITICAL_SINGLE_DEPENDENCY` → "{resource} owns {%}% of total project effort. Immediately begin redistributing upcoming work items. Assign a shadow resource to co-own their most critical items."
- `IRREPLACEABLE_RESOURCE` → "{resource} is the sole practitioner for {types}. Schedule knowledge transfer sessions within the current sprint. Document all processes and configurations this person owns."
- `EPIC_SINGLE_POINT_FAILURE` → "Epic '{name}' has Bus Factor = 1 — it depends entirely on {resource}. Assign a secondary contributor to this Epic immediately. Split upcoming items to include a backup resource."
- `EXTREME_DEPENDENCY_RISK` → "{resource} has Dependency Risk Score of {score}/100. Combination of high effort ownership and low substitutability creates critical project risk. Prioritize cross-training and work redistribution."
- `TASK_TYPE_MONOPOLY` → "{type} work is performed by only {resource}. If this person is unavailable, {N} items ({effort} {unit}) have no backup. Train at least one other team member on {type} tasks."
- `SEVERE_ABSENCE_IMPACT` → "If {resource} is absent for 1 sprint, the project would be delayed by {N} sprints. This is unacceptable single-resource risk. Redistribute work and cross-train immediately."
- `HIGH_CONCENTRATION` → "{resource} owns {%}% of project effort. While not critical yet, this concentration should be reduced over the next 2–3 sprints by redistributing new work items."
- `LOW_SUBSTITUTABILITY` → "{resource} has substitutability score of {score}/10. Limited overlap with other team members. Begin cross-training with {candidates} on {types}."
- `EPIC_FRAGILE` → "Epic '{name}' has Bus Factor = 2. While not immediately critical, loss of either {resources} would significantly disrupt this Epic. Consider adding a third contributor."
- `LOW_REALLOCATION_COVERAGE` → "If {resource} is absent, only {%}% of their work can be reallocated to others. The remaining {%}% has no substitute. Address the coverage gap through cross-training."
- `GOOD_CROSS_TRAINING` → "All resources have substitutability ≥ 5. Team has healthy cross-training coverage. Continue rotating task assignments to maintain flexibility."
- `RESILIENT_TEAM` → "All Epics have Bus Factor ≥ 3. No single point of failure at the Epic level. This indicates a well-distributed, resilient team structure."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\bus-factor-analysis.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall bus factor health badge (🟢🟡🔴)
- Summary KPI cards: Total Resources | Grand Total Effort | Highest Blast Radius (% + name) | Lowest Substitutability (score + name) | Epics with Bus Factor = 1 | Avg Dependency Risk Score | Most Critical Resource

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Risk Level Filter**: Checkboxes — 🔴 Critical / 🟡 High / 🟢 Moderate / ⚪ Low. Default: all checked
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Blast Radius Overview**
- **Horizontal bar chart**: Per-resource blast radius (% of total effort), sorted descending
  - Color-coded by blast rating (red > 35%, yellow 20–35%, green 10–20%, gray < 10%)
  - Project average as vertical dashed line
- **Donut chart**: Effort share by resource (shows team concentration at a glance)
- Table below with columns from Table 1

**4. Section: Substitutability Analysis**
- **Radar/spider chart**: One axis per task type, one line per resource — shows task-type coverage overlap
  - Resources with similar shapes = high substitutability
  - Resources with unique spikes = low substitutability (monopoly risk)
- **Horizontal bar chart**: Substitutability score per resource (0–10), sorted ascending (worst first)
  - Color-coded by rating
- **Network graph** (or adjacency matrix): Resource-to-resource substitutability links
  - Thicker lines = higher overlap, thin/missing = no overlap
- Table below with columns from Table 2

**5. Section: Dependency Risk Ranking**
- **Scatter plot**: X-axis = Blast Radius %, Y-axis = Substitutability Score (inverted: 10 at bottom, 0 at top)
  - Bubble size = total effort
  - Color = Dependency Risk Score (red gradient)
  - Top-right quadrant (high blast, low substitutability) = danger zone, highlighted with red background
- **Risk ranking bar chart**: Dependency Risk Score per resource, sorted descending
- Table below with columns from Table 3

**6. Section: Absence Impact Simulation**
- **Scenario cards**: One card per resource showing their absence impact summary
  - Color-coded border by severity (red/yellow/green)
  - Key metrics: tasks delayed, effort delayed, features impacted, sprints of delay
  - "Show Details" toggle to expand Feature-level impact
- **Grouped bar chart**: Per-resource — Direct delayed effort vs Cascading blocked effort (side-by-side)
- **Timeline visualization**: For the most critical resource, show a before/after sprint timeline with delayed Features
- Table below with columns from Tables 4 and 5

**7. Section: Bus Factor per Epic**
- **Horizontal bar chart**: Bus Factor per Epic (integer value), sorted ascending (worst first)
  - Color-coded: red = 1, yellow = 2, green = 3+
  - Threshold line at `criticalBusFactorThreshold`
- **Stacked bar per Epic**: Effort contribution by resource (shows concentration)
  - Dominant resource highlighted
- Table below with columns from Table 6

**8. Section: Bus Factor per Feature**
- **Heatmap**: Feature × Resource matrix showing effort allocation
  - Darker = more effort, white = no contribution
  - Row border colored by bus factor (red/yellow/green)
- Table below with columns from Table 7

**9. Section: Coverage Matrix & Cross-Training Gaps**
- **Heatmap/matrix chart**: Resource × Task Type with effort values
  - Color intensity = effort level
  - Mark cells with sole-practitioner status (⚠️ icon)
  - Empty cells = cross-training opportunity
- **Gap analysis visualization**: Task types on Y-axis, showing current practitioner count and target (≥2)
- Table below with columns from Table 8

**10. Section: Mitigation Action Plan**
- **Prioritized action cards**: Grouped by priority tier (Immediate → Short-term → Medium-term → Long-term)
  - Each card shows: action type, from/to resource, task type, items at risk, effort at risk
  - Color-coded by urgency
  - Progress tracker: "Addressing this would reduce dependency risk by ~{%}%"
- Table below with columns from Table 9

**11. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 10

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
- `blastRadius`: per-resource effort/tasks/features/epics/percentage/rating
- `substitutability`: per-resource score/overlap/substitutes/monopolyTypes
- `dependencyRisk`: per-resource combined risk score with ranking
- `impactSimulation`: per-resource absence scenario with delayed/blocked/cascading metrics
- `featureSlipDetails`: per-resource per-feature impact breakdown
- `epicBusFactor`: per-epic resource count/dominant/busFactor/rating
- `featureBusFactor`: per-feature resource count/dominant/busFactor/rating
- `coverageMatrix`: resource × taskType effort matrix
- `crossTrainingGaps`: task types with sole practitioners and recommended candidates
- `mitigationPlan`: prioritized action list with from/to/type/effort
- `riskFlags`: array of all detected risk flags with severity, detail, mitigation
- `risks`: array of risk assessment objects
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, absence duration

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy for blast radius" |
| No iteration data on items | Group all under a single "All Sprints" bucket; log: "⚠️ No iteration data — sprint-level analysis limited" |
| Single resource detected | Cannot compute substitutability or bus factor; report as Bus Factor = 1 for all Epics; log: "⚠️ Only 1 resource detected — all work is single-point-of-failure" |
| Task type classification < 30% | Use single "General" category; substitutability based on Feature-level overlap instead; log: "⚠️ Task type classification failed — using Feature-level overlap for substitutability" |
| No Parent field on items | Cannot resolve Feature/Epic; log: "⚠️ No Parent links — Epic/Feature-level bus factor cannot be calculated" |
| No AssignedTo on items | Label as "Unassigned"; exclude from blast radius/substitutability; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No items found for specified Epic IDs" |
| All items in Done state | Skip impact simulation (nothing remaining to delay); report blast radius on historical data only; log: "ℹ️ All items Done — impact simulation not applicable" |
| Only 1 sprint in scope | Run analysis but note simulation accuracy is limited; log: "ℹ️ Single sprint — absence simulation assumes 1-sprint impact" |
| Resource with 0 remaining effort | Include in blast radius (historical) but exclude from impact simulation; log as "No remaining work" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Sprint list provided | {user-provided list} |
| Epics analyzed | {count} |
| Epic IDs provided | {user-provided list} |
| Features detected | {count} |
| Leaf-level items analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Task type source | {Discipline / Activity / TaskType / Inferred (Title/Description)} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Unique resources detected | {count} ({names}) |
| Items with Assigned To | {%} |
| Items with Parent link | {%} |
| Items with Iteration Path | {%} |
| Grand total effort | {sum} {unit} |
| Remaining effort | {sum} {unit} |
| Highest blast radius | {resource} at {%}% |
| Lowest substitutability | {resource} at {score}/10 |
| Highest dependency risk | {resource} at {score}/100 |
| Epics with Bus Factor = 1 | {count} of {total} |
| Task types with sole practitioner | {count} ({list}) |
| Absence simulation coverage | {count} resources simulated |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Most Critical Resource** — Which person represents the highest project risk? Quantify: "{resource} owns {%}% of total effort with substitutability score {score}/10. If absent for 1 sprint, {N} tasks and {N} Features would be delayed by {N} sprints."
2. **Monopoly Task Types** — Which task types have only 1 practitioner? Quantify: "{type} is performed exclusively by {resource} — {N} items, {effort} {unit} with zero backup."
3. **Epic Vulnerability** — Which Epics are most at risk? List all Epics with Bus Factor ≤ threshold. Quantify dominant resource dependency.
4. **Team Concentration** — Is effort evenly distributed or dangerously concentrated? Provide Gini coefficient or top-heavy ratio.
5. **Cross-Training Opportunities** — Where can the team most efficiently reduce risk? Identify the highest-value cross-training investments (task types where one session could create a backup).
6. **Absence Impact Ranking** — Rank resources by the severity of their absence impact. Highlight the worst-case scenario.
7. **Actionable Recommendations** — Top 5 mitigation actions, ranked by risk reduction impact:
   - Knowledge transfer sessions (who trains whom, on what)
   - Work redistribution (specific items to reassign)
   - Shadow assignments (which resources should co-own critical items)
   - Documentation creation (processes that need runbooks)
   - Structural changes (rotation policies, pair work recommendations)
