---
description: "Delivery Optimization Insights - Parallel Workstream Map: Process-agnostic workstream identification from resource-Epic affinity clustering, Epic concurrency matrix, Feature dependency analysis (intra-Epic sequential/parallel, cross-Epic shared-type coupling), automated workstream definition, workstream timeline with Feature-level Gantt, resource conflict detection, merge/synchronization point identification, Mermaid swim-lane diagrams, and optimal workstream recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    DOI-001-U
  Category:     Delivery Optimization Insights
  Tags:         workstream, parallel, concurrency, dependency, gantt, swimlane, conflict, merge, resource-affinity, mermaid, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Delivery Optimization Insights — Parallel Workstream Map

## Category
Delivery Optimization Insights

## Purpose
Build a **Parallel Workstream Map** by analyzing resource-to-Epic affinity, Feature-level execution patterns, and sprint-level concurrency to define **independent delivery workstreams** that can execute in parallel. Produces an **Epic Concurrency Matrix** (which Epics run simultaneously per sprint and which resources are shared), **Feature Dependency Analysis** (intra-Epic sequential vs parallel Features, cross-Epic coupling via shared task types and integration tasks), **automated workstream definitions** (3–4 resource-affinity-based workstreams), a **workstream timeline** with Feature-level Gantt visualization, **resource conflict detection** (sprints where workstreams compete for the same resource), **merge/synchronization points** (where workstreams must coordinate), and a **Mermaid swim-lane diagram** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test groups
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. Minimum 2 sprints recommended. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all Epics in the specified sprints are included. |
| `targetWorkstreamCount` | 3 | Target number of parallel workstreams to define (3–5). The algorithm will optimize for this count but may adjust based on natural clustering. |
| `conflictThresholdPct` | 30 | Percentage of a resource's sprint effort split across workstreams above which a conflict is flagged. Default: 30% means a resource spending >30% of their sprint effort in a second workstream is a conflict. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for the Parallel Workstream Map.
> List the sprint names separated by commas (minimum 2 recommended).
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all Epics in the sprints)
> - **Target workstream count** (optional — default: 3; how many parallel workstreams to define)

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
- **Epic-level type** — the top-level grouping type (typically Epic)
- **Feature-level type** — the mid-level grouping type (typically Feature)
- **Story-level type** — the execution-level work item (typically User Story or Product Backlog Item)
- **Leaf-level type** — the child task type where effort is tracked (typically Task)

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level (Task) items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Original Estimate | Original Estimate (hours) |
| 2 | Effort | Effort (points) |
| 3 | Story Points | Story Points |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

Record as `CONFIG.effortField` and `CONFIG.effortUnit`.

#### Step 1.3: Detect State Model

Collect distinct State values observed across story-level and leaf-level work items.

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

**Dev vs Test Classification:**

Classify each detected task-type category into a Dev or Test group:

| Group | Typical Categories |
|-------|-------------------|
| **Dev** | Configuration, Development, Custom, Integration, Documentation, Other |
| **Test** | Testing, QA, Verification, Validation, UAT |

Record as `CONFIG.devCategories` and `CONFIG.testCategories`.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based).

#### Step 1.6: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  epicLevelType: "{detected type, e.g., Epic}",
  featureLevelType: "{detected type, e.g., Feature}",
  storyLevelType: "{detected type, e.g., User Story}",
  leafLevelType: "{detected type, e.g., Task}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type}",
    level3: "{execution-level type}",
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
  devCategories: ["{Dev group categories}"],
  testCategories: ["{Test group categories}"],
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  targetWorkstreamCount: {value},
  conflictThresholdPct: {value},
  epicIds: ["{user-provided Epic IDs or 'All'}"]
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (Task) work items across the sprints in `iterationScope`, filtered by the project.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration scope, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — task description (for type inference if needed)
- Work Item Type — for classification
- State — current state
- Effort field (as detected in Phase 1) — effort value
- Iteration Path — sprint assignment
- Area Path — component/module
- Assigned To — resource identity
- Parent — for Story/Feature/Epic ancestry mapping
- Discipline / Activity / Task Type — if detected in Phase 1 Step 1.4
- Tags — supplementary classification

#### Step 2.2: Classify Task Types

For each leaf-level work item, assign a task-type category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.taskTypeSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title (and Description if fetched):
  1. Check Title for keyword match (case-insensitive) using the category patterns from Step 1.4
  2. Check Tags for keyword match
  3. Assign first matching type; default to "Other"

Also classify each task into the **Dev or Test group** based on `CONFIG.devCategories` / `CONFIG.testCategories`.

#### Step 2.3: Traverse Hierarchy to Stories, Features & Epics

For each leaf-level work item, resolve the parent chain:
- **Story** — the direct parent (execution-level ancestor). Cache all parent lookups to avoid redundant calls.
- **Feature** — walk up from Story via Parent field. Cache lookups.
- **Epic** — walk up from Feature via Parent field. Cache lookups.

If `epicIds` was provided, discard tasks whose resolved Epic ID is not in the list.

If the Parent field is empty at any level, label as "Unknown Story" / "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.4: Retrieve Epic & Feature Metadata

For each unique Epic and Feature discovered, fetch:
- Title — display name
- Work Item Type — for type confirmation
- State — current state

Cache to avoid redundant lookups.

#### Step 2.5: Build Aggregated Datasets

**Task-Level Dataset:**
```
{
  taskId, taskTitle, taskType, devOrTest,
  effort, sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, areaPath
}
```

**Resource × Epic × Sprint Matrix:**
For each resource × Epic × sprint combination:
```
{ resource, epicId, epicTitle, sprint, sprintIndex, effort, taskCount, taskTypes }
```

**Resource × Sprint Summary:**
For each resource × sprint:
```
{
  resource, sprint, sprintIndex,
  totalEffort,
  epics: [ { epicId, epicTitle, effort, effortPct } ],
  epicCount,
  primaryEpic,       // Epic with the most effort for this resource in this sprint
  primaryEpicPct,    // % of effort on primary Epic
  isShared           // true if epicCount > 1
}
```

**Epic × Sprint Summary:**
For each Epic × sprint:
```
{
  epicId, epicTitle, sprint, sprintIndex,
  totalEffort, taskCount, storyCount,
  resources: [ { resource, effort, effortPct } ],
  resourceCount,
  features: [ { featureId, featureTitle, effort } ],
  featureCount,
  taskTypes: [ ...unique task types ]
}
```

**Feature × Sprint Summary:**
For each Feature × sprint:
```
{
  featureId, featureTitle, epicId, epicTitle,
  sprint, sprintIndex,
  totalEffort, taskCount,
  resources: [ ...unique resources ],
  taskTypes: [ ...unique task types ]
}
```

**Feature Timeline:**
For each Feature:
```
{
  featureId, featureTitle, epicId, epicTitle,
  firstSprintIndex, lastSprintIndex, sprintSpan,
  sprintsActive: [ ...sprint indices with effort ],
  totalEffort,
  resources: [ ...unique resources ],
  taskTypes: [ ...unique task types ]
}
```

---

### PHASE 3: Parallel Workstream Analysis

#### Step 3.1: Epic Concurrency Matrix

For each sprint, determine which Epics have active work and which resources are shared across them.

**Per-Sprint Concurrency Record:**

| Sprint | Concurrent Epics | Epic Names | Total Effort | Resources | Shared Resources | Shared Resource Names | Concurrency Level |
|--------|-----------------|-----------|-------------|----------|-----------------|---------------------|------------------|

A resource is "shared" in a sprint if they have effort in 2+ Epics during that sprint.

Concurrency Level classification:
- **Isolated**: 1 Epic active
- **Low**: 2 Epics active, 0 shared resources
- **Moderate**: 2–3 Epics active with 1–2 shared resources
- **High**: 3+ Epics active with 2+ shared resources
- **Extreme**: 4+ Epics active with >50% resources shared

**Shared Resource Detail:**
For each shared resource in each sprint:
```
{
  resource, sprint,
  epics: [ { epicId, epicTitle, effort, effortPct } ],
  epicCount,
  totalEffort,
  splitPattern    // e.g., "60/40", "50/30/20"
}
```

#### Step 3.2: Feature Dependency Analysis

##### Step 3.2.1: Intra-Epic Feature Relationships

For each Epic, analyze how its Features relate to each other:

**Sequential vs Parallel Detection:**

For each pair of Features within the same Epic:
- **Parallel**: Features have overlapping sprint ranges (both active in at least one common sprint)
- **Sequential**: Features do not overlap — one finishes before the other starts
- **Handoff**: Features are adjacent — Feature A's last sprint is Feature B's first sprint (potential dependency)

Compute:
```
{
  epicId, epicTitle,
  featurePairs: [
    {
      featureA: { id, title, sprints },
      featureB: { id, title, sprints },
      relationship: "Parallel" | "Sequential" | "Handoff",
      overlapSprints: [ ...common sprint indices ],
      sharedResources: [ ...resources working on both features ],
      sharedTaskTypes: [ ...task types present in both features ]
    }
  ],
  parallelCount,
  sequentialCount,
  handoffCount,
  executionPattern: "Fully Parallel" | "Mostly Parallel" | "Mixed" | "Mostly Sequential" | "Fully Sequential"
}
```

##### Step 3.2.2: Cross-Epic Feature Coupling

Detect potential dependencies between Features in different Epics based on:

1. **Shared Resources**: Features in different Epics that share the same resource(s) in the same sprint — resource contention implies implicit coupling
2. **Shared Task Types**: Features in different Epics with the same Integration-type tasks — suggests integration dependencies
3. **Sprint Overlap + Shared Resources**: Features in different Epics that run concurrently with shared resources and shared Integration task types — strongest coupling signal

For each cross-Epic Feature pair with detected coupling:
```
{
  featureA: { id, title, epicId, epicTitle },
  featureB: { id, title, epicId, epicTitle },
  couplingType: "Resource Contention" | "Integration Coupling" | "Strong Coupling",
  sharedResources: [ ... ],
  sharedTaskTypes: [ ... ],
  overlapSprints: [ ... ],
  couplingStrength: "Weak" | "Moderate" | "Strong"
}
```

Coupling Strength:
- **Strong**: Shared resources AND shared Integration tasks in overlapping sprints
- **Moderate**: Shared resources in overlapping sprints (no shared Integration tasks), OR shared Integration tasks only
- **Weak**: Shared resources but in different sprints

#### Step 3.3: Workstream Definition

Define `targetWorkstreamCount` parallel workstreams based on **resource-to-Epic affinity clustering**.

**Step 3.3.1: Resource-Epic Affinity Matrix**

For each resource, compute affinity to each Epic:
```
affinityScore(resource, epic) = effortOnEpic / totalResourceEffort × 100
```

Build the affinity matrix:

| Resource | {Epic 1} Affinity | {Epic 2} Affinity | ... | Primary Epic | Secondary Epic |
|----------|------------------|------------------|-----|-------------|---------------|

Primary Epic = Epic with highest affinity. Secondary = second highest (if ≥20% affinity).

**Step 3.3.2: Workstream Clustering Algorithm**

1. **Seed**: Assign each Epic as a potential workstream seed
2. **Merge**: If two Epics share >50% of their resources, merge them into a single workstream candidate
3. **Assign Resources**: Each resource is assigned to the workstream containing their primary Epic. If a resource is split (secondary affinity ≥ 30%), flag as "shared resource"
4. **Consolidate**: If the number of workstream candidates exceeds `targetWorkstreamCount`, merge the two smallest (by total effort) workstreams until the target is reached. If fewer candidates exist than the target, keep the natural clustering.
5. **Name**: Auto-name each workstream based on the dominant Epic(s): e.g., "WS-1: {EpicTitle}" or "WS-2: {Epic1Title} + {Epic2Title}"

**Workstream Definition Output:**

For each workstream:
```
{
  workstreamId: "WS-{N}",
  workstreamName: "{auto-generated name}",
  epics: [ { epicId, epicTitle } ],
  primaryResources: [ ...resources with >70% affinity to this workstream's Epics ],
  sharedResources: [ ...resources with 30–70% affinity — split across workstreams ],
  features: [ { featureId, featureTitle, epicId } ],
  totalEffort,
  effortPct,  // % of project total
  sprintRange: { first, last },
  taskTypes: [ ...unique task types ],
  storyCount,
  taskCount
}
```

**Step 3.3.3: Workstream Independence Score**

For each workstream, compute:
- **Resource Independence** = % of workstream effort from primary (non-shared) resources. Higher = more independent.
- **Schedule Independence** = 1 − (overlapping sprints with other workstreams / total sprints). Higher = less schedule coupling.
- **Type Independence** = 1 − (shared Integration task types with other workstreams / total task types). Higher = fewer integration dependencies.
- **Composite Independence** = (Resource Independence × 0.5) + (Schedule Independence × 0.25) + (Type Independence × 0.25)

Score: 0–100%. Classify:
- ≥80%: 🟢 Highly Independent
- 60–80%: 🟡 Moderately Independent
- 40–60%: 🔴 Weakly Independent
- <40%: ⚫ Tightly Coupled

#### Step 3.4: Workstream Timeline

Build a sprint-by-sprint timeline for each workstream showing which Features are delivered each sprint.

**Step 3.4.1: Feature-to-Sprint Mapping per Workstream**

For each workstream × sprint:
```
{
  workstreamId, sprint, sprintIndex,
  features: [ { featureId, featureTitle, epicId, effort, resources, state } ],
  totalEffort,
  resources: [ ...active resources ],
  resourceCount,
  isActive: totalEffort > 0
}
```

**Step 3.4.2: Workstream Gantt Data**

For each Feature within each workstream, produce Gantt bar data:
```
{
  featureId, featureTitle, epicId, epicTitle,
  workstreamId,
  startSprintIndex, endSprintIndex,
  sprintSpan,
  totalEffort,
  effortPerSprint: { "{sprint}": effort, ... },
  primaryResource,
  state
}
```

**Step 3.4.3: Workstream Load Profile**

Per workstream × sprint, compute:
- Total effort
- Resource count
- Feature count
- Load relative to workstream average: `sprintLoad / avgLoad × 100`
- Load classification: Underloaded (<60%), Balanced (60–120%), Overloaded (>120%)

#### Step 3.5: Conflict Detection

Identify sprints where workstreams compete for the same resource.

**Step 3.5.1: Resource Conflict Identification**

For each resource × sprint, check if the resource has effort in Features belonging to 2+ different workstreams.

A **conflict** exists when:
- Resource has effort in ≥2 workstreams in the same sprint, AND
- The effort in the secondary workstream exceeds `conflictThresholdPct`% of their total sprint effort

**Conflict Record:**
```
{
  resource, sprint, sprintIndex,
  workstreams: [
    { workstreamId, workstreamName, effort, effortPct, features }
  ],
  workstreamCount,
  totalEffort,
  conflictSeverity: "Low" | "Medium" | "High" | "Critical",
  primaryWorkstream,    // workstream with most effort
  contendingWorkstream  // second workstream
}
```

Conflict Severity:
- **Critical**: Resource split 40–60% across 2 workstreams (near-equal split, neither gets full attention)
- **High**: Resource split 30–40% in secondary workstream (significant distraction)
- **Medium**: Resource split 20–30% in secondary workstream
- **Low**: Resource in 3+ workstreams (spread thin)

**Step 3.5.2: Conflict Summary per Sprint**

| Sprint | Total Conflicts | Critical | High | Medium | Low | Resources in Conflict | Workstreams Affected | Top Conflict |
|--------|---------------|---------|------|--------|-----|---------------------|--------------------|-|

**Step 3.5.3: Conflict Resolution Suggestions**

For each Critical/High conflict:
- **Option A — Reassign**: Move {N} tasks ({effort} {unit}) from {contendingWorkstream} to {alternativeResource} who has capacity in that sprint
- **Option B — Reschedule**: Move {N} tasks from {sprint} to {adjacentSprint} where the resource is less loaded
- **Option C — Accept**: If no alternative resource exists, document the split and plan for reduced velocity

#### Step 3.6: Merge/Synchronization Point Detection

Identify sprints where workstreams must coordinate.

**Step 3.6.1: Merge Point Detection**

A merge point exists when:
1. **Integration Convergence**: Multiple workstreams have Integration-type tasks in the same sprint — they may need coordinated deployment/testing
2. **Shared Feature Handoff**: A Feature's tasks are split across workstreams (resources from different workstreams contribute) — handoff required
3. **Cross-Epic Testing**: Test tasks for one workstream's Epic are performed by resources primarily assigned to another workstream — cross-team testing dependency
4. **Sprint Boundary Sync**: When a Feature in Workstream A depends on a Feature in Workstream B completing in the same or prior sprint (detected via shared resources + sequential Feature relationship)

**Merge Point Record:**
```
{
  mergePointId: "MP-{seq}",
  sprint, sprintIndex,
  mergeType: "Integration Convergence" | "Shared Feature Handoff" | "Cross-Epic Testing" | "Sprint Boundary Sync",
  workstreamsInvolved: [ { workstreamId, workstreamName } ],
  description,
  affectedFeatures: [ { featureId, featureTitle } ],
  affectedResources: [ ... ],
  syncRisk: "Low" | "Medium" | "High",
  recommendation
}
```

Sync Risk:
- **High**: 3+ workstreams converge, or integration tasks + testing tasks both merge, or Critical resource conflict at same point
- **Medium**: 2 workstreams converge with shared resources
- **Low**: Minimal overlap, easy to coordinate

#### Step 3.7: Optimal Workstream Recommendations

Synthesize all analysis into recommendations:

**Step 3.7.1: Workstream Quality Assessment**

| Workstream | Independence Score | Resource Conflicts | Merge Points | Avg Load Balance | Overall Grade |
|-----------|-------------------|-------------------|-------------|-----------------|-------------|

Overall Grade: A (independent, balanced), B (mostly independent, minor conflicts), C (moderate coupling), D (significant coupling), F (tightly coupled, effectively not parallel).

**Step 3.7.2: Alternative Configurations**

If the defined workstreams have low independence or high conflict:
- Propose an alternative configuration (different Epic grouping or resource reassignment)
- Compare original vs alternative on: independence score, conflict count, merge points

**Step 3.7.3: Recommendations**

Generate 5–7 specific, actionable recommendations:
1. Workstream structure validation or restructuring
2. Resource reassignment to reduce conflicts
3. Sprint rescheduling to avoid merge points
4. Integration coordination strategy
5. Buffer sprint recommendations for synchronization
6. Cross-training recommendations to reduce shared-resource bottlenecks
7. Scope resequencing to maximize parallel execution

#### Step 3.8: Risk Assessment

Evaluate across all workstreams:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any workstream independence < 40% (Tightly Coupled) | 🔴 Critical | `TIGHTLY_COUPLED_WS` |
| 2 | >50% of sprints have Critical resource conflicts | 🔴 Critical | `PERVASIVE_CONFLICTS` |
| 3 | >3 High/Critical merge points across the timeline | 🔴 Critical | `HEAVY_SYNC_BURDEN` |
| 4 | Any single resource appears in ≥3 workstreams | 🔴 Critical | `EXTREME_RESOURCE_SPLIT` |
| 5 | Average workstream independence 40–60% | 🟡 At Risk | `MODERATE_COUPLING` |
| 6 | Resource conflicts in ≥3 sprints | 🟡 At Risk | `RECURRING_CONFLICTS` |
| 7 | Any workstream has >2× effort of the smallest workstream | 🟡 At Risk | `UNBALANCED_WORKSTREAMS` |
| 8 | Merge points concentrated in final 2 sprints | 🟡 At Risk | `LATE_SYNC_RISK` |
| 9 | Cross-Epic testing detected (test resources split across workstreams) | 🟡 At Risk | `CROSS_WS_TESTING` |
| 10 | All workstream independence ≥ 80% | 🟢 Healthy | `HIGHLY_PARALLEL` |
| 11 | Zero Critical/High resource conflicts | 🟢 Healthy | `CLEAN_RESOURCE_SEPARATION` |
| 12 | ≤1 merge point across timeline | 🟢 Healthy | `MINIMAL_SYNC` |

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Iteration Scope | {user-provided sprint list} |
| Epic-Level Type | {detected type, e.g., Epic} |
| Feature-Level Type | {detected type, e.g., Feature} |
| Story-Level Type | {detected type, e.g., User Story} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Task Type Source | {Discipline / Activity / TaskType / Inferred} |
| Task Type Categories | {list with item counts} |
| Dev Categories | {list} |
| Test Categories | {list} |
| Sprints Analyzed | {count} ({date range}) |
| Sprint Indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Target Workstream Count | {value} |
| Conflict Threshold | {value}% |
| Epic Scope | {Epic IDs or "All"} |
| Epics Detected | {count} ({names}) |
| Features Detected | {count} |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Epic Concurrency Matrix

| Sprint | Concurrent Epics | Epic Names | Total Effort | Resources | Shared Resources | Shared % | Concurrency Level |
|--------|-----------------|-----------|-------------|----------|-----------------|---------|------------------|

Concurrency Level: 🟢 Isolated / 🟡 Low–Moderate / 🔴 High–Extreme.

---

### Table 2: Shared Resource Detail

| Sprint | Resource | Epics | Split Pattern | Total Effort | Primary Epic | Primary % | Context Switch Risk |
|--------|----------|-------|-------------|-------------|-------------|----------|-------------------|

Context Switch Risk: 🔴 High (3+ Epics or primary <50%), 🟡 Medium (2 Epics, primary 50–70%), 🟢 Low (primary >70%).

---

### Table 3: Feature Dependency Analysis (Intra-Epic)

| Epic | Feature A | Feature B | Relationship | Overlap Sprints | Shared Resources | Shared Task Types | Coupling |
|------|----------|----------|-------------|----------------|-----------------|------------------|---------|

Relationship: Parallel / Sequential / Handoff.

---

### Table 4: Cross-Epic Feature Coupling

| Feature A (Epic) | Feature B (Epic) | Coupling Type | Shared Resources | Shared Task Types | Overlap Sprints | Coupling Strength |
|-----------------|-----------------|-------------|-----------------|------------------|----------------|------------------|

Sorted by Coupling Strength descending (Strong first).

---

### Table 5: Workstream Definition

| Workstream | Epics | Primary Resources | Shared Resources | Features | Total Effort | Effort % | Sprint Range | Independence Score | Classification |
|-----------|-------|------------------|-----------------|---------|-------------|---------|-------------|-------------------|---------------|

---

### Table 6: Resource-Epic Affinity Matrix

| Resource | {Epic 1} % | {Epic 2} % | ... | Primary Epic | Secondary Epic | Workstream Assignment |
|----------|-----------|-----------|-----|-------------|---------------|---------------------|

---

### Table 7: Workstream Timeline

| Workstream | {Sprint 1} | {Sprint 2} | {Sprint 3} | ... |
|-----------|-----------|-----------|-----------|-----|
| WS-1: {name} | {Feature A, Feature B} ({effort}) | {Feature B} ({effort}) | {Feature C} ({effort}) | ... |
| WS-2: {name} | {Feature D} ({effort}) | {Feature D, E} ({effort}) | {Feature E} ({effort}) | ... |
| ... | ... | ... | ... | ... |

Each cell lists active Features with effort. Empty cells indicate no work for that workstream in that sprint.

---

### Table 8: Resource Conflict Summary

| Sprint | Conflicts | Critical | High | Medium | Low | Resources Affected | Workstreams Affected | Top Conflict Description |
|--------|----------|---------|------|--------|-----|-------------------|--------------------|-|

---

### Table 9: Merge/Synchronization Points

| ID | Sprint | Merge Type | Workstreams | Description | Affected Features | Affected Resources | Sync Risk | Recommendation |
|----|--------|-----------|-----------|------------|------------------|-------------------|----------|---------------|

Sorted by Sync Risk descending (High first), then by Sprint Index.

---

### Table 10: Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | Tightly Coupled WS | Any independence < 40% | {min independence} | 🔴 / 🟢 |
| 2 | Pervasive Conflicts | >50% sprints have Critical conflicts | {pct}% | 🔴 / 🟢 |
| 3 | Heavy Sync Burden | >3 High/Critical merge points | {count} | 🔴 / 🟢 |
| 4 | Extreme Resource Split | Any resource in ≥3 workstreams | {max} | 🔴 / 🟢 |
| 5 | Moderate Coupling | Avg independence 40–60% | {avg}% | 🟡 / 🟢 |
| 6 | Recurring Conflicts | Conflicts in ≥3 sprints | {count} sprints | 🟡 / 🟢 |
| 7 | Unbalanced Workstreams | Max/min effort ratio >2× | {ratio}× | 🟡 / 🟢 |
| 8 | Late Sync Risk | Merge points in final 2 sprints | {count} | 🟡 / 🟢 |
| 9 | Cross-WS Testing | Test resources split across WS | {count} | 🟡 / 🟢 |
| 10 | Highly Parallel | All independence ≥ 80% | {status} | 🟢 |
| 11 | Clean Resource Separation | Zero Critical/High conflicts | {status} | 🟢 |
| 12 | Minimal Sync | ≤1 merge point | {count} | 🟢 |

---

### Mermaid Swim-Lane Diagram

After the tables, render a **Mermaid Gantt diagram** showing parallel workstream swim lanes:

```mermaid
gantt
    title Parallel Workstream Map
    dateFormat YYYY-MM-DD
    axisFormat %b %d

    section WS-1: {workstreamName}
    {Feature1Title}  :f1, {startDate}, {endDate}
    {Feature2Title}  :f2, {startDate}, {endDate}

    section WS-2: {workstreamName}
    {Feature3Title}  :f3, {startDate}, {endDate}
    {Feature4Title}  :f4, after f3, {endDate}

    section WS-3: {workstreamName}
    {Feature5Title}  :f5, {startDate}, {endDate}
```

Use sprint start/end dates for feature bars. Show:
- Each workstream as a **section** (swim lane)
- Each Feature as a bar within its workstream section
- Feature bars spanning from first sprint start date to last sprint end date
- Dependencies (`after`) where sequential Features exist

Additionally, render a **Mermaid flowchart** showing resource flow between workstreams:

```mermaid
graph LR
    subgraph "WS-1: {name}"
        E1["{Epic1}"]
        F1["{Feature1}"]
        F2["{Feature2}"]
        E1 --> F1
        E1 --> F2
    end
    subgraph "WS-2: {name}"
        E2["{Epic2}"]
        F3["{Feature3}"]
        E2 --> F3
    end
    R1(("{SharedResource}")) -.->|"conflict: {sprint}"| F2
    R1 -.->|"conflict: {sprint}"| F3

    style R1 fill:#ff6b6b,stroke:#c0392b
```

Style shared/conflicting resources with red/warning colors. Mark merge points with distinctive markers.

If the diagram would exceed 50 nodes, limit to top workstreams and highest-conflict resources. Log: "ℹ️ Mermaid diagram limited for readability."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\parallel-workstream-map.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: Workstreams Defined | Epics Analyzed | Features | Avg Independence Score | Total Resource Conflicts | Merge Points | Shared Resources | Sprints Covered

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Workstream Filter**: Multi-select checkboxes — filter by workstream(s). Default: all selected
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **Conflict Severity Filter**: Checkboxes — Critical / High / Medium / Low. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Epic Concurrency Matrix**
- **Stacked bar chart**: Per sprint — one segment per active Epic (stacked), colored by Epic
  - Hover tooltip: sprint, Epic name, effort, resources
  - Shared resources count overlaid as markers
- **Heatmap**: Sprints (columns) × Epics (rows), cell color = effort intensity
  - Darker = more effort; empty = no work
  - Shared resource dots overlaid on cells
- Table below with columns from Table 1

**4. Section: Feature Dependency Network**
- **Network/graph diagram** (custom HTML/CSS or simplified with Chart.js):
  - Nodes = Features (colored by Epic)
  - Edges = dependency relationships (solid = Parallel overlap, dashed = Sequential, dotted = Handoff)
  - Cross-Epic edges in red
  - Node size = total effort
  - If native network is not feasible with Chart.js, use a **matrix heatmap**: Features (rows) × Features (columns), cell color = coupling strength
- Table below combining columns from Tables 3 and 4

**5. Section: Workstream Definition**
- **Donut chart**: Effort distribution across workstreams
  - Color per workstream
  - Hover tooltip: workstream name, Epics, effort, % of total
- **Grouped bar chart**: Per workstream — primary resources vs shared resources (counts)
  - Independence score overlay as a line
- Table below with columns from Table 5

**6. Section: Resource-Epic Affinity Heatmap**
- **Heatmap**: Resources (rows) × Epics (columns), cell color = affinity %
  - Darker = higher affinity; border highlight on primary Epic assignment
  - Workstream color-coded row grouping
  - Hover tooltip: resource, Epic, affinity %, effort, workstream assignment
- Table below with columns from Table 6

**7. Section: Workstream Timeline (Gantt)**
- **Horizontal Gantt chart**: One swim lane per workstream, Feature bars spanning sprint columns
  - Feature bar color by Epic (consistent with other charts)
  - Sprint gridlines as vertical lines
  - Conflict markers (⚠️ icons) at sprints with resource conflicts
  - Merge point markers (🔗 icons) at synchronization sprints
  - Hover tooltip: Feature name, Epic, effort, resources, sprint range
- Table below with columns from Table 7

**8. Section: Resource Conflicts**
- **Grouped bar chart**: Per sprint — conflict count by severity (Critical/High/Medium/Low stacked)
  - Sprint with most conflicts highlighted
- **Sankey-style flow** (or styled HTML bars): Resources flowing between workstreams per sprint
  - Width = effort proportion, color = conflict severity
- **Conflict cards**: One card per Critical/High conflict
  - Card header: Sprint, resource name, severity badge
  - Card body: Workstream split percentages, affected features
  - Card footer: Resolution suggestion (Reassign/Reschedule/Accept)
- Table below with columns from Table 8

**9. Section: Merge/Synchronization Points**
- **Timeline markers**: Horizontal sprint timeline with merge point icons at relevant sprints
  - Icon color by Sync Risk (red/yellow/green)
  - Hover tooltip: merge type, workstreams involved, description
- **Detail cards**: One card per merge point
  - Card header: ID, sprint, merge type, sync risk badge
  - Card body: Workstreams involved, affected features and resources
  - Card footer: Recommendation
- Table below with columns from Table 9

**10. Section: Workstream Independence & Quality**
- **Radar chart**: One polygon per workstream, axes = Resource Independence, Schedule Independence, Type Independence
  - Scale 0–100%
  - Each workstream as a differently colored polygon
- **Bar chart**: Composite independence score per workstream
  - Color by classification (green ≥80%, yellow 60–80%, red 40–60%, dark-red <40%)
  - Threshold lines

**11. Section: Key Insights & Recommendations**
- **Recommendation cards**: Sorted by impact (highest first)
  - Card header: Priority number, category icon (Restructure/Reassign/Reschedule/Buffer/Cross-train)
  - Card body: Description, supporting data, expected impact
  - Color-coded by severity
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)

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
4. Show a "Showing X of Y workstreams across N sprints" counter that updates with filters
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
- `epicConcurrency`: per-sprint concurrency records (concurrentEpics, sharedResources, concurrencyLevel)
- `sharedResourceDetail`: per-sprint × per-resource Epic split data
- `intraEpicFeatureDeps`: per-Epic Feature pair relationships (parallel/sequential/handoff)
- `crossEpicCoupling`: cross-Epic Feature coupling records (couplingType, strength, sharedResources)
- `workstreamDefinitions`: per-workstream data (epics, resources, features, effort, independence)
- `resourceAffinityMatrix`: per-resource × per-Epic affinity percentages and workstream assignment
- `workstreamTimeline`: per-workstream × per-sprint Feature activity (features, effort, resources)
- `ganttBars`: per-Feature Gantt bar data (startSprint, endSprint, workstream, epic, effort)
- `resourceConflicts`: per-sprint conflict records (resource, workstreams, severity, resolution)
- `mergePoints`: merge/synchronization point records (type, workstreams, risk, recommendation)
- `workstreamQuality`: per-workstream independence scores and overall grades
- `riskAssessment`: 12 risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy." |
| No iteration data on items | Group all under single sprint; skip concurrency/timeline analysis; log: "⚠️ No iteration data — sprint-based analysis not available." |
| No Assigned To on tasks | Cannot compute resource affinity or conflicts; define workstreams by Epic only (1 Epic = 1 workstream); log: "⚠️ No resource assignments — workstreams defined by Epic grouping only." |
| Task type classification < 30% | Skip Integration coupling detection in Step 3.2.2; log: "⚠️ Task type classification insufficient — cross-Epic integration coupling not available." |
| No Parent links on tasks | Cannot resolve hierarchy; skip all analysis; log: "⚠️ No Parent links — cannot build Epic/Feature hierarchy for workstream analysis." |
| Only 1 Epic in scope | Only 1 workstream possible; skip parallelism analysis; report Feature-level timeline only; log: "ℹ️ Single Epic — parallel workstream analysis not applicable." |
| Only 1 sprint in scope | No timeline analysis; skip concurrency matrix; log: "ℹ️ Single sprint — timeline and concurrency analysis not applicable." |
| Only 1 resource in scope | All workstreams share the same resource; flag as tightly coupled; log: "ℹ️ Single resource — all workstreams are resource-coupled." |
| Fewer Epics than target workstream count | Set workstream count = Epic count; log: "ℹ️ Only {N} Epics found — workstream count adjusted to {N}." |
| No cross-Epic coupling detected | Report clean separation; log: "✅ No cross-Epic Feature coupling detected." |
| No resource conflicts detected | Report clean separation; log: "✅ No resource conflicts detected across workstreams." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo." |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs." |
| Mermaid diagram too large (>50 nodes) | Limit to top workstreams and key conflicts; log: "ℹ️ Mermaid diagram limited for readability." |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Sprint indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Epic scope | {Epic IDs or "All"} |
| Epics analyzed | {count} ({names}) |
| Features analyzed | {count} |
| Stories analyzed | {count} |
| Tasks analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} (across tasks) |
| Task type source | {Discipline / Activity / TaskType / Inferred} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Dev categories | {list} |
| Test categories | {list} |
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} |
| Target workstream count | {value} |
| Actual workstream count | {value} |
| Conflict threshold | {value}% |
| Workstreams defined | {count} ({names}) |
| Avg independence score | {value}% |
| Resource conflicts detected | {count} (Critical: {c}, High: {h}, Medium: {m}, Low: {l}) |
| Merge points detected | {count} (High: {h}, Medium: {m}, Low: {l}) |
| Shared resources | {count} ({names}) |
| Intra-Epic Feature pairs | {count} (Parallel: {p}, Sequential: {s}, Handoff: {h}) |
| Cross-Epic couplings | {count} (Strong: {s}, Moderate: {m}, Weak: {w}) |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables and the Mermaid diagram, provide:

1. **Workstream Structure** — "{wsCount} workstreams defined: {wsList}. Average independence score is {avg}% ({classification}). {structureAssessment}."
2. **Epic Concurrency** — "Across {sprintCount} sprints, the project runs {avgConcurrent} Epics concurrently on average (max {maxConcurrent} in {sprint}). {sharedCount} resources are shared across Epics. {concurrencyAssessment}."
3. **Feature Execution Pattern** — "Within Epics, {parallelPct}% of Feature pairs execute in parallel, {sequentialPct}% are sequential, and {handoffPct}% have handoff dependencies. {patternAssessment}."
4. **Cross-Epic Coupling** — "{couplingCount} cross-Epic Feature couplings detected ({strongCount} Strong). The strongest coupling is between {featureA} ({epicA}) and {featureB} ({epicB}) via {couplingType}. {couplingAssessment}."
5. **Resource Conflicts** — "{conflictCount} resource conflicts detected across {conflictSprints} sprints. {criticalCount} are Critical severity. The most contested resource is {resource} (conflicts in {sprints}). {conflictAssessment}."
6. **Merge Points** — "{mergeCount} synchronization points identified. {highRiskCount} are High risk, concentrated in {sprints}. {mergeAssessment}."
7. **Optimization Opportunities** — "Top 3 actions to improve parallel execution: (1) {rec1} (expected improvement: {impact1}), (2) {rec2} (expected improvement: {impact2}), (3) {rec3} (expected improvement: {impact3})."
