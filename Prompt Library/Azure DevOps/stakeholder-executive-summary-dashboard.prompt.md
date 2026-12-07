---
description: "Stakeholder & Executive Reporting - Executive Summary Dashboard: Process-agnostic steering-committee-ready project snapshot, scope-by-module breakdown, condensed Epic Gantt timeline with traffic-light status, resource summary with utilization and risk, top-3 critical risks, key delivery metrics (effort per requirement, Dev:Test ratio, schedule balance index, resource Gini coefficient), and decisions-needed section across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SER-001-U
  Category:     Stakeholder & Executive Reporting
  Tags:         executive, summary, dashboard, steering-committee, snapshot, gantt, resource, risk, metrics, gini, traffic-light, presentation, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Stakeholder & Executive Reporting — Executive Summary Dashboard

## Category
Stakeholder & Executive Reporting

## Purpose
Generate a **steering-committee-ready Executive Summary Dashboard** that condenses an entire Azure DevOps project into a single presentation-grade document. Produces a **Project Snapshot** (scope counts, planned effort, team size, sprint structure), a **Scope by Module** table (per-Epic/Feature completion and status), a **condensed Gantt Timeline** (one row per Epic with sprint span and traffic-light health), a **Resource Summary** (utilization, role detection, risk flags), **Top 3 Risks** (data-driven, with impact and mitigation), **Key Delivery Metrics** (effort per requirement, Dev:Test ratio, schedule balance index, resource Gini coefficient), and a **Decisions Needed** section — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test groups
- **Executive-grade output** — concise, traffic-light-driven, presentation-ready markdown and HTML
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope. If omitted, all Epics in the specified sprints are included. |
| `capacityPerResourcePerSprint` | 60 | Assumed available capacity per resource per sprint (in effort-field units). Used for utilization calculations. |
| `plannedEndDate` | Last sprint end date | Project planned end date. If omitted, derived from the last sprint's end date in `iterationScope`. |
| `projectStartDate` | First sprint start date | Project start date. If omitted, derived from the first sprint's start date in `iterationScope`. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for the Executive Summary Dashboard.
> List the sprint names separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope; blank for all Epics in the sprints)
> - **Capacity per resource per sprint** (optional — default: 60 hours)
> - **Project start / planned end dates** (optional — defaults to first/last sprint dates)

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

Determine:
- `projectStartDate` — start date of the first sprint (or user-provided value)
- `plannedEndDate` — end date of the last sprint (or user-provided value)
- Total project duration in weeks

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
  sprintDurationDays: {days},
  projectStartDate: "{date}",
  plannedEndDate: "{date}",
  projectDurationWeeks: {weeks},
  capacityPerResourcePerSprint: {value},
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

#### Step 2.4: Retrieve Epic, Feature & Story Metadata

For each unique Epic, Feature, and Story discovered, fetch:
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
  state, normalizedState, areaPath
}
```

**Epic Summary:**
For each Epic:
```
{
  epicId, epicTitle, state,
  features: [ { featureId, featureTitle, state } ],
  featureCount,
  stories: [ ...unique story IDs ],
  storyCount,
  tasks: [ ...unique task IDs ],
  taskCount,
  totalEffort,
  effortPct,             // % of project total effort
  doneEffort,            // effort in Done state
  inProgressEffort,      // effort in InProgress state
  todoEffort,            // effort in ToDo state
  completionPct,         // doneEffort / totalEffort × 100
  resources: [ ...unique resources ],
  resourceCount,
  sprints: [ ...sprint indices with effort ],
  firstSprintIndex,
  lastSprintIndex,
  sprintSpan,
  taskTypes: { "{type}": { count, effort } },
  devEffort,
  testEffort,
  devTestRatio            // devEffort : testEffort
}
```

**Feature Summary:**
For each Feature:
```
{
  featureId, featureTitle, epicId, epicTitle, state,
  storyCount, taskCount, totalEffort,
  doneEffort, completionPct,
  sprints: [ ...sprint indices ],
  resources: [ ...unique resources ]
}
```

**Resource Summary:**
For each unique resource:
```
{
  resource,
  totalEffort,
  sprints: { "{sprint}": effort },
  epics: { "{epicTitle}": effort },
  epicCount,
  taskCount,
  taskTypes: { "{type}": { count, effort } },
  devEffort,
  testEffort,
  primaryRole,           // inferred from dominant task type: "Dev" or "Test" or "Mixed"
  doneEffort,
  inProgressEffort,
  todoEffort
}
```

**Sprint Summary:**
For each sprint:
```
{
  sprint, sprintIndex, startDate, endDate,
  totalEffort, doneEffort, completionPct,
  taskCount, doneTaskCount,
  storyCount,
  resources: [ ...active resources ],
  resourceCount,
  epics: [ ...active Epics ],
  epicCount
}
```

**Project Totals:**
```
{
  totalEffort, totalTasks, totalStories, totalFeatures, totalEpics,
  doneEffort, inProgressEffort, todoEffort,
  overallCompletionPct,
  totalResources,
  devEffort, testEffort, devTestRatio,
  projectStartDate, plannedEndDate, projectDurationWeeks,
  sprintCount, sprintDurationDays
}
```

---

### PHASE 3: Executive Summary Analysis

#### Step 3.1: Project Snapshot

Compile the top-level project health summary:

| Metric | Value |
|--------|-------|
| **Project** | {projectName} |
| **Organization** | {orgName} |
| **Start Date** | {projectStartDate} |
| **Planned End Date** | {plannedEndDate} |
| **Duration** | {weeks} weeks ({sprintCount} sprints × {sprintDurationDays/7} weeks) |
| **Total Scope** | {epicCount} Epics, {featureCount} Features, {storyCount} Stories, {taskCount} Tasks |
| **Total Planned Effort** | {totalEffort} {unit} |
| **Team Size** | {resourceCount} resources |
| **Team Composition** | {devCount} Dev, {testCount} Test, {mixedCount} Mixed |
| **Overall Completion** | {completionPct}% (by effort) |
| **Overall Status** | 🟢 / 🟡 / 🔴 |

**Overall Status** determination:
- 🟢 **On Track**: Completion % is at or above the expected pace (sprintsCompleted / totalSprints × 100), AND no resource is >120% utilized, AND no Epic has 0% completion in a sprint where it should have started
- 🟡 **At Risk**: Completion % is 10–25% below expected pace, OR any resource is >120% utilized, OR any Epic shows slower-than-expected progress
- 🔴 **Off Track**: Completion % is >25% below expected pace, OR any resource is >150% utilized, OR any Epic has 0% completion past its midpoint sprint

**Expected Pace Calculation:**
```
expectedCompletionPct = (completedSprintCount / totalSprintCount) × 100
actualCompletionPct = doneEffort / totalEffort × 100
paceDelta = actualCompletionPct − expectedCompletionPct
```

Where `completedSprintCount` = number of sprints whose end date ≤ today (or the report generation date).

#### Step 3.2: Scope by Module

Build a consolidated scope table at Epic → Feature level:

For each Epic:
- List its Features as sub-rows
- Show requirement (Story) count, total effort, completion %, and status

**Completion % Calculation:**
- Per Feature: `doneEffort / totalEffort × 100`
- Per Epic: `sum(Feature doneEffort) / sum(Feature totalEffort) × 100`

**Status Determination per Epic/Feature:**

Compute `progressRate = completionPct / expectedCompletionPct` (where expectedCompletionPct is based on how many sprints containing this Epic/Feature have elapsed):

| progressRate | Status |
|-------------|--------|
| ≥ 0.90 | 🟢 On Track |
| 0.65 – 0.89 | 🟡 At Risk |
| < 0.65 | 🔴 Behind |
| No effort planned | ⚪ Not Started |

If an Epic/Feature has all effort in Done state, status = ✅ Complete regardless of pace.

#### Step 3.3: Timeline Overview (Condensed Gantt)

Build a condensed Gantt showing one row per Epic across sprints:

**Per-Epic Sprint Activity:**
For each Epic × sprint, determine if the Epic has effort allocated:
- **Active**: effort > 0 in this sprint → mark cell
- **Inactive**: no effort → empty cell

**Sprint Health Color per Epic per Sprint:**

For each active Epic × sprint, compute sprint-level completion for that Epic:
```
sprintEpicDoneEffort = effort of Done tasks for this Epic in this sprint
sprintEpicTotalEffort = total effort for this Epic in this sprint
sprintCompletionPct = sprintEpicDoneEffort / sprintEpicTotalEffort × 100
```

Color assignment:
- 🟢 **Green**: sprintCompletionPct ≥ 80% (most work done)
- 🟡 **Amber**: sprintCompletionPct 40–79% (partial completion)
- 🔴 **Red**: sprintCompletionPct < 40% AND the sprint's end date has passed (work is incomplete and the sprint is over)
- 🔵 **Blue**: Sprint is current or future (not yet due)

**Overall Epic Health (row-level):**
- 🟢 if all past sprints are green
- 🟡 if any past sprint is amber
- 🔴 if any past sprint is red

#### Step 3.4: Resource Summary

For each resource, compute:

**Utilization Calculation:**
```
totalCapacity = sprintsWithEffort × capacityPerResourcePerSprint
utilization = totalEffort / totalCapacity × 100
```

Where `sprintsWithEffort` = number of sprints in which the resource has any effort assigned.

**Role Detection:**
Based on Dev vs Test effort split:
- **Dev**: devEffort ≥ 70% of total → role = "Dev"
- **Test**: testEffort ≥ 70% of total → role = "Test"
- **Mixed**: neither Dev nor Test dominates → role = "Mixed" (show split %)

**Risk Flag per Resource:**

| Utilization | Risk |
|------------|------|
| > 120% | 🔴 Overloaded |
| 100–120% | 🟡 At Capacity |
| 60–100% | 🟢 Balanced |
| < 60% | 🔵 Underutilized |

Additional risk flags:
- Resource working on ≥ 3 Epics simultaneously → append "⚠️ Context Switching"
- Resource has >50% effort in a single sprint → append "⚠️ Front/Back-loaded"

#### Step 3.5: Top 3 Risks

Derive the **top 3 risks** from data analysis (not manually authored). Rank all detected risks by severity and select the top 3.

**Risk Detection Rules:**

| # | Risk Pattern | Detection Logic | Impact | Suggested Mitigation |
|---|-------------|----------------|--------|---------------------|
| 1 | **Resource Overload** | Any resource utilization > 120% | Burnout, quality degradation, delivery delay | Redistribute {effort} {unit} from {overloadedResource} to {underutilizedResource}; consider adding capacity |
| 2 | **Schedule Compression** | Overall completion pace < expected by >15% | Missed deadline | Extend timeline by {N} sprints or reduce scope by {effort} {unit} ({featureCount} Features) |
| 3 | **Epic Behind Schedule** | Any Epic progressRate < 0.65 | Module delivery risk | Prioritize {epicName} — reassign {N} resources from lower-priority Epics |
| 4 | **Testing Bottleneck** | Dev:Test ratio > 4:1 (testing effort critically low) | Quality risk, late defects | Increase testing allocation; target 20–30% test effort |
| 5 | **Single Point of Failure** | Any resource handles >40% of any Epic's effort | Key-person dependency | Cross-train {backupResource} on {epicName}; document critical knowledge |
| 6 | **Scope Imbalance** | Effort Gini coefficient > 0.4 across resources | Unequal distribution, bottlenecks | Rebalance {highEffortCount} tasks from {overloadedResources} to {underloadedResources} |
| 7 | **Late-Sprint Clustering** | >40% of total effort concentrated in the last 2 sprints | End-of-project crunch | Move {effort} {unit} from {lastSprints} to earlier sprints |
| 8 | **Low Test Coverage** | Any Epic with testEffort / totalEffort < 10% | Quality gaps in {epicName} | Add testing tasks for {epicName}; target minimum 15% test effort per Epic |
| 9 | **Idle Capacity** | Any resource utilization < 50% | Wasted capacity, potential misallocation | Assign {resource} to support {overloadedEpic} or reallocate to upcoming work |
| 10 | **No Effort Estimates** | Effort field population < 70% | Planning unreliability | Complete effort estimation for {unestimatedCount} tasks before next sprint |

**Risk Scoring:**
For each detected risk:
```
riskScore = likelihoodWeight × impactWeight
```

Where:
- `likelihoodWeight`: How far the metric exceeds the threshold (normalized 1–5)
- `impactWeight`: Based on affected scope percentage — affects >50% of project = 5, 30–50% = 4, 15–30% = 3, 5–15% = 2, <5% = 1

Sort by riskScore descending and select the **top 3** for the executive summary. Store all detected risks for the full report.

#### Step 3.6: Key Delivery Metrics

Compute the following executive metrics:

**Metric 1: Effort per Requirement**
```
effortPerRequirement = totalEffort / storyCount
```
Assessment: Compare to the project-wide median. Flag if any sprint deviates >50%.

**Metric 2: Dev:Test Ratio**
```
devTestRatio = devEffort / testEffort
```
Display as "X:1" (e.g., "3.5:1").

Benchmark interpretation:
| Ratio | Assessment |
|-------|------------|
| 1:1 – 2:1 | 🟢 Well-balanced — strong testing investment |
| 2:1 – 4:1 | 🟡 Acceptable — typical for configuration-heavy projects |
| > 4:1 | 🔴 Testing gap — insufficient test coverage |
| < 1:1 | 🟡 Test-heavy — validate that testing scope is necessary |

**Metric 3: Schedule Balance Index (SBI)**

Measures how evenly effort is distributed across sprints:
```
sprintEfforts = [ effort per sprint ]
meanSprintEffort = mean(sprintEfforts)
SBI = 1 − (stdDev(sprintEfforts) / meanSprintEffort)
```

SBI ranges from 0 to 1:
| SBI | Assessment |
|-----|------------|
| 0.80 – 1.00 | 🟢 Well-balanced — effort evenly distributed |
| 0.60 – 0.79 | 🟡 Moderately balanced — some sprint clustering |
| < 0.60 | 🔴 Poorly balanced — effort heavily concentrated in few sprints |

**Metric 4: Resource Balance Index (Gini Coefficient)**

Measures effort distribution inequality across resources:
```
sortedEfforts = sort(resourceEfforts ascending)
n = length(sortedEfforts)
Gini = (2 × Σ(i × sortedEfforts[i]) for i=1..n) / (n × Σ(sortedEfforts)) − (n + 1) / n
```

Gini ranges from 0 (perfect equality) to 1 (maximum inequality):
| Gini | Assessment |
|------|------------|
| 0.00 – 0.20 | 🟢 Equitable — effort well-distributed |
| 0.20 – 0.40 | 🟡 Moderate inequality — some resources carry disproportionate load |
| > 0.40 | 🔴 High inequality — significant imbalance, bottleneck risk |

**Metric 5: Completion Velocity**
```
completionVelocity = doneEffort / completedSprintCount  (effort per sprint)
projectedRemainingSprints = todoEffort + inProgressEffort) / completionVelocity
projectedEndSprint = currentSprintIndex + projectedRemainingSprints
```

Assessment: If projectedEndSprint > totalSprintCount → 🔴 "Projected to miss deadline by {N} sprints." Else → 🟢 "On pace to complete within timeline."

#### Step 3.7: Decisions Needed

Generate data-driven decision items that require steering-committee input. Only include decisions where data supports the need.

**Decision Generation Rules:**

| Trigger Condition | Decision Item |
|-------------------|---------------|
| Completion velocity projects beyond planned end date | "**Extend timeline or reduce scope?** Current velocity ({velocity} {unit}/sprint) projects completion at Sprint {N}, {delta} sprints past planned end. Options: (A) Extend timeline by {delta} sprints, (B) De-scope {effort} {unit} from lowest-priority Epic(s), (C) Add {N} resources." |
| Any resource utilization > 130% | "**Resource overload: Redistribute or accept risk?** {resource} is at {utilization}% utilization. Options: (A) Redistribute {effort} {unit} to {underutilizedResource}, (B) Accept velocity risk and monitor, (C) Bring in additional resource." |
| Dev:Test ratio > 4:1 | "**Testing gap: Increase testing investment?** Dev:Test ratio is {ratio}:1 (benchmark: 2–3:1). Options: (A) Add {effort} {unit} of testing effort, (B) Automate test execution to increase coverage without effort, (C) Accept quality risk." |
| Any Epic progressRate < 0.50 | "**{epicName} significantly behind: Reprioritize?** {epicName} is at {completionPct}% completion (expected: {expectedPct}%). Options: (A) Reassign {N} resources to {epicName}, (B) Reduce {epicName} scope, (C) Accept delay." |
| Resource Gini > 0.40 | "**Workload imbalance: Rebalance team?** Resource Gini coefficient is {gini} (target: <0.20). {overloadedCount} resources carry {overloadedPct}% of total effort. Options: (A) Redistribute tasks, (B) Cross-train for flexibility, (C) Accept current distribution." |
| Effort population < 70% | "**Estimation gaps: Mandate effort entry?** Only {populationPct}% of tasks have effort estimates. Planning reliability is compromised. Options: (A) Mandate estimates for all remaining tasks, (B) Use historical averages as defaults, (C) Accept estimation uncertainty." |

If no trigger conditions are met, output: "✅ No critical decisions required at this time. All metrics are within acceptable ranges."

Generate a maximum of **5 decision items**, prioritized by risk score.

#### Step 3.8: Risk Assessment

Evaluate across all findings:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Overall completion pace >25% below expected | 🔴 Critical | `SIGNIFICANTLY_BEHIND` |
| 2 | Any resource utilization > 150% | 🔴 Critical | `SEVERE_OVERLOAD` |
| 3 | Projected completion beyond planned end date | 🔴 Critical | `TIMELINE_BREACH` |
| 4 | Dev:Test ratio > 5:1 | 🔴 Critical | `CRITICAL_TESTING_GAP` |
| 5 | Overall completion pace 10–25% below expected | 🟡 At Risk | `MODERATE_DELAY` |
| 6 | Resource Gini > 0.40 | 🟡 At Risk | `WORKLOAD_IMBALANCE` |
| 7 | Schedule Balance Index < 0.60 | 🟡 At Risk | `SCHEDULE_CLUSTERING` |
| 8 | >40% effort in last 2 sprints | 🟡 At Risk | `LATE_LOADED` |
| 9 | Any Epic with 0% test effort | 🟡 At Risk | `UNTESTED_EPIC` |
| 10 | All resource utilizations 60–120% | 🟢 Healthy | `BALANCED_UTILIZATION` |
| 11 | Overall completion on pace or ahead | 🟢 Healthy | `ON_TRACK` |
| 12 | Gini < 0.20 and SBI > 0.80 | 🟢 Healthy | `WELL_BALANCED` |

---

## Output Format

> **PRIMARY OUTPUT**: The main output is a **concise, presentation-grade markdown document** suitable for direct conversion to PowerPoint slides. Keep tables tight, use traffic-light indicators, bold key numbers, and limit text to executive-level summaries.

### Schema Summary (Always First — Compact)

| Setting | Value |
|---------|-------|
| Project | {projectName} ({orgName}) |
| Iteration Scope | {sprint list} |
| Effort Field | {field} ({unit}) |
| Task Type Source | {source} |
| Sprint Structure | {count} sprints × {weeks} weeks ({startDate} – {endDate}) |
| Team | {resourceCount} resources |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Section 1: Project Snapshot (Table 1)

| Metric | Value |
|--------|-------|
| **Project** | {projectName} |
| **Timeline** | {startDate} → {endDate} ({weeks} weeks) |
| **Sprint Structure** | {sprintCount} sprints × {sprintWeeks} weeks |
| **Total Scope** | **{epicCount}** Epics · **{featureCount}** Features · **{storyCount}** Stories · **{taskCount}** Tasks |
| **Planned Effort** | **{totalEffort} {unit}** |
| **Team** | **{resourceCount}** resources ({devCount} Dev, {testCount} Test, {mixedCount} Mixed) |
| **Completion** | **{completionPct}%** ({doneEffort} / {totalEffort} {unit}) |
| **Expected Pace** | {expectedPct}% (Sprint {completedSprints} of {totalSprints}) |
| **Pace Delta** | {delta}% {direction} |
| **Overall Status** | **🟢 On Track / 🟡 At Risk / 🔴 Off Track** |

---

### Section 2: Scope by Module (Table 2)

| Module (Epic / Feature) | Requirements | Effort ({unit}) | % Complete | Status |
|------------------------|-------------|-----------------|-----------|--------|
| **{Epic 1 Title}** | **{storyCount}** | **{totalEffort}** | **{pct}%** | **🟢/🟡/🔴** |
| &nbsp;&nbsp;↳ {Feature 1a} | {storyCount} | {effort} | {pct}% | 🟢/🟡/🔴 |
| &nbsp;&nbsp;↳ {Feature 1b} | {storyCount} | {effort} | {pct}% | 🟢/🟡/🔴 |
| **{Epic 2 Title}** | **{storyCount}** | **{totalEffort}** | **{pct}%** | **🟢/🟡/🔴** |
| &nbsp;&nbsp;↳ {Feature 2a} | {storyCount} | {effort} | {pct}% | 🟢/🟡/🔴 |
| **Grand Total** | **{totalStories}** | **{totalEffort}** | **{pct}%** | **{status}** |

Epic rows in bold. Features indented with arrow prefix.

---

### Section 3: Timeline Overview — Condensed Gantt (Table 3)

| Epic | Overall | {Sprint 1} | {Sprint 2} | {Sprint 3} | ... |
|------|---------|-----------|-----------|-----------|-----|
| **{Epic 1}** | 🟢/🟡/🔴 | 🟢 {effort} | 🟢 {effort} | 🔵 {effort} | ... |
| **{Epic 2}** | 🟡 | — | 🟡 {effort} | 🔴 {effort} | ... |

Each cell shows the traffic-light indicator and effort for that Epic in that sprint. "—" = no effort. 🔵 = future sprint.

---

### Section 4: Resource Summary (Table 4)

| Resource | Role | Total Effort | Sprints Active | Utilization | Risk |
|----------|------|-------------|---------------|------------|------|
| {name} | Dev/Test/Mixed | {effort} {unit} | {count} | {pct}% | 🟢/🟡/🔴/🔵 |
| ... | ... | ... | ... | ... | ... |
| **Team Total** | — | **{totalEffort}** | **{sprintCount}** | **{avgUtilization}%** | — |

Sorted by Utilization descending. Risk flags appended (⚠️ Context Switching, ⚠️ Front/Back-loaded).

---

### Section 5: Top 3 Risks (Table 5)

| # | Risk | Impact | Severity | Mitigation |
|---|------|--------|---------|-----------|
| 1 | {riskDescription} | {impactDescription} | 🔴/🟡 | {mitigationAction} |
| 2 | {riskDescription} | {impactDescription} | 🔴/🟡 | {mitigationAction} |
| 3 | {riskDescription} | {impactDescription} | 🔴/🟡 | {mitigationAction} |

If fewer than 3 risks are detected, show only detected risks. If zero risks: "✅ No significant risks detected."

---

### Section 6: Key Metrics (Table 6)

| Metric | Value | Benchmark | Status |
|--------|-------|----------|--------|
| **Effort per Requirement** | **{value} {unit}** | Varies by project | {assessment} |
| **Dev:Test Ratio** | **{ratio}:1** | 2:1 – 3:1 | 🟢/🟡/🔴 |
| **Schedule Balance Index** | **{SBI}** | > 0.80 | 🟢/🟡/🔴 |
| **Resource Balance (Gini)** | **{gini}** | < 0.20 | 🟢/🟡/🔴 |
| **Completion Velocity** | **{velocity} {unit}/sprint** | {required} to finish on time | 🟢/🔴 |
| **Projected End** | **Sprint {N}** | Sprint {planned} | 🟢/🔴 |

---

### Section 7: Decisions Needed (Table 7)

| # | Decision | Context | Options |
|---|----------|---------|---------|
| 1 | {decisionTitle} | {supportingData} | (A) {option1} (B) {option2} (C) {option3} |
| 2 | {decisionTitle} | {supportingData} | (A) {option1} (B) {option2} |
| ... | ... | ... | ... |

If no decisions needed: "✅ No critical decisions required. All metrics within acceptable ranges."

---

### Table 8: All Detected Risks (Full List)

| # | Risk | Affected Scope | Metric Value | Threshold | Severity | Score | Mitigation |
|---|------|---------------|-------------|-----------|---------|-------|-----------|

All risks (not just top 3), sorted by score descending.

---

### Table 9: Sprint Progress Summary

| Sprint | Effort ({unit}) | Done ({unit}) | Completion % | Tasks | Stories | Resources | Epics Active | Status |
|--------|----------------|-------------|-------------|-------|---------|----------|-------------|--------|

One row per sprint. Status = traffic-light based on completion %.

---

### Table 10: Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | Significantly Behind | Pace >25% below expected | {delta}% | 🔴 / 🟢 |
| 2 | Severe Overload | Any resource >150% utilized | {max}% | 🔴 / 🟢 |
| 3 | Timeline Breach | Projected beyond planned end | Sprint {N} | 🔴 / 🟢 |
| 4 | Critical Testing Gap | Dev:Test > 5:1 | {ratio}:1 | 🔴 / 🟢 |
| 5 | Moderate Delay | Pace 10–25% below expected | {delta}% | 🟡 / 🟢 |
| 6 | Workload Imbalance | Gini > 0.40 | {gini} | 🟡 / 🟢 |
| 7 | Schedule Clustering | SBI < 0.60 | {SBI} | 🟡 / 🟢 |
| 8 | Late-Loaded | >40% effort in last 2 sprints | {pct}% | 🟡 / 🟢 |
| 9 | Untested Epic | Any Epic with 0% test effort | {count} | 🟡 / 🟢 |
| 10 | Balanced Utilization | All resources 60–120% | {status} | 🟢 |
| 11 | On Track | Completion on pace or ahead | {status} | 🟢 |
| 12 | Well Balanced | Gini < 0.20 and SBI > 0.80 | {status} | 🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\executive-summary-dashboard.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall status badge (large 🟢/🟡/🔴)
- Summary KPI cards: Overall Completion % | Planned Effort | Team Size | Sprint Progress ({completed}/{total}) | Completion Velocity | Projected End | Dev:Test Ratio | Resource Gini

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **Status Filter**: Checkboxes — 🟢 On Track / 🟡 At Risk / 🔴 Behind / ⚪ Not Started. Default: all checked
- **Role Filter**: Checkboxes — Dev / Test / Mixed. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Project Snapshot**
- Large status indicator (🟢/🟡/🔴) with explanation text
- KPI card grid: Total Effort, Completion %, Pace Delta, Team Size, Sprint Progress
- **Progress gauge**: Radial/donut gauge showing overall completion % with expected pace marker
- **Effort breakdown donut**: Done / In Progress / To Do proportions
- Table below with columns from Table 1

**4. Section: Scope by Module**
- **Stacked horizontal bar chart**: One bar per Epic showing Done (green) / In Progress (amber) / To Do (gray) effort
  - Feature-level bars nested below each Epic bar (indented, thinner)
  - Hover tooltip: Epic/Feature name, requirements, effort, completion %
- **Treemap**: Epics as large rectangles, Features as nested rectangles
  - Size = total effort, color intensity = completion %
  - Hover tooltip: name, requirements, effort, completion %, status
- Table below with columns from Table 2

**5. Section: Timeline Overview (Gantt)**
- **Horizontal Gantt chart**: One row per Epic, sprint columns
  - Cell color by traffic-light status (green/amber/red/blue)
  - Cell content = effort amount
  - Sprint gridlines as vertical separators
  - "Today" marker as a vertical dashed line (if applicable)
  - Hover tooltip: Epic, sprint, effort, completion %, status
- Table below with columns from Table 3

**6. Section: Resource Summary**
- **Horizontal bar chart**: One bar per resource showing utilization %
  - Bar color by risk level (green 60–100%, yellow 100–120%, red >120%, blue <60%)
  - Capacity line at 100%
  - Hover tooltip: resource, role, effort, utilization, risk flags
- **Pie chart**: Team composition by role (Dev / Test / Mixed)
- **Stacked bar**: Per resource — effort by Epic (showing how each resource's effort distributes across Epics)
  - Identifies context-switching resources visually
- Table below with columns from Table 4

**7. Section: Top Risks & Decisions**
- **Risk cards**: Top 3 risks as large styled cards
  - Card header: Risk number, severity badge (🔴/🟡)
  - Card body: Risk description, impact, supporting metric
  - Card footer: Mitigation recommendation
  - Red border for Critical, amber border for At Risk
- **Decision cards**: Each decision as a styled card
  - Card header: Decision title
  - Card body: Context data
  - Card footer: Options (A/B/C) as buttons/badges
- Table below with columns from Tables 5 and 7

**8. Section: Key Metrics Dashboard**
- **Metric cards**: 6 large cards arranged in 2×3 grid
  - Each card: metric name, large bold value, benchmark, status indicator, mini trend sparkline (if multi-sprint data available)
  - Color-coded border by status
- **Radar chart**: 4 axes — Dev:Test Balance (normalized), Schedule Balance (SBI), Resource Balance (1−Gini), Completion Pace (actual/expected)
  - Ideal zone as a filled background polygon
  - Actual values as an overlay polygon
  - Hover tooltip: axis label, value, benchmark

**9. Section: Sprint Progress**
- **Line chart**: Sprint-over-sprint completion % trend
  - Actual completion line (solid)
  - Expected pace line (dashed)
  - Gap shaded in red (behind) or green (ahead)
- **Grouped bar chart**: Per sprint — Done/InProgress/ToDo effort stacked
  - Resource count overlaid as a line
- Table below with columns from Table 9

**10. Section: Effort Distribution**
- **Donut chart**: Effort by task type (Development, Testing, Configuration, Integration, etc.)
  - Color per task type
- **Stacked bar**: Per Epic — effort by task type
  - Shows Dev:Test ratio visually per Epic
  - Hover tooltip: Epic, task type, effort, percentage

**11. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Prioritized recommendation list with expected impact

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
4. Show a "Showing X of Y items across N sprints" counter that updates with filters
5. Include a "Reset Filters" button to restore defaults
6. Persist filter state in the URL hash (so refreshing keeps filters)
```

### Styling Requirements
- Clean, professional, **executive-friendly** design with a cohesive color palette
- Responsive layout (works on 1024px+ screens)
- Sticky header with filter bar
- Collapsible sections (click section header to expand/collapse)
- Hover effects on table rows and chart elements
- Smooth transitions on filter changes
- **Large, bold KPI values** — scannable at a glance
- **Traffic-light color system** consistent throughout: 🟢 = #27ae60, 🟡 = #f39c12, 🔴 = #e74c3c, 🔵 = #3498db
- Print-friendly: `@media print` styles that expand all sections and hide filters

### Data Embedding

Embed ALL analysis data in a single `const DATA = {...}` object containing:
- `config`: resolved schema configuration from Phase 1
- `projectSnapshot`: project-level metrics (scope counts, effort totals, completion, status, pace delta)
- `scopeByModule`: per-Epic and per-Feature scope records (requirements, effort, completion, status)
- `timelineGantt`: per-Epic × per-sprint traffic-light Gantt data (effort, completion, color)
- `resourceSummary`: per-resource records (role, effort, utilization, risk, Epic breakdown)
- `topRisks`: top 3 risk records (description, impact, severity, score, mitigation)
- `allRisks`: complete risk list with scores
- `keyMetrics`: 6 metric records (value, benchmark, status, trend data)
- `decisionsNeeded`: decision records (title, context, options)
- `sprintProgress`: per-sprint progress records (effort, done, completion, tasks, stories, resources)
- `effortByTaskType`: per-task-type effort totals and per-Epic breakdown
- `riskAssessment`: 12 risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy." Adjust utilization calculations to use task counts. |
| No iteration data on items | Group all under single sprint; skip timeline/Gantt; log: "⚠️ No iteration data — sprint-based analysis not available." |
| No Assigned To on tasks | Skip resource summary (Section 4) and resource-related risks; log: "⚠️ No resource assignments — resource analysis not available." |
| Task type classification < 30% | Skip Dev:Test ratio; log: "⚠️ Task type classification insufficient — Dev:Test ratio not available." |
| No Parent links on tasks | Cannot resolve hierarchy; show flat task list only; log: "⚠️ No Parent links — scope-by-module breakdown not available." |
| Only 1 Epic in scope | Simplify Gantt to Feature-level rows; log: "ℹ️ Single Epic — showing Feature-level timeline." |
| Only 1 sprint in scope | Skip timeline trend; log: "ℹ️ Single sprint — timeline trend not applicable." |
| Only 1 resource | Skip Gini calculation (set to 0.00); log: "ℹ️ Single resource — resource balance not applicable." |
| No completed sprints (all future) | Cannot compute actual completion pace; show planned view only; log: "ℹ️ No completed sprints — showing planned effort distribution." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo." |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs." |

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
| Dev effort | {sum} {unit} ({pct}%) |
| Test effort | {sum} {unit} ({pct}%) |
| Dev:Test ratio | {ratio}:1 |
| Schedule Balance Index | {SBI} |
| Resource Gini coefficient | {gini} |
| Completion velocity | {value} {unit}/sprint |
| Projected end | Sprint {N} |
| Capacity per resource per sprint | {value} {unit} |
| Risks detected | {count} (Critical: {c}, At Risk: {r}) |
| Decisions generated | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Project Health** — "Project is **{status}** with {completionPct}% completion against {expectedPct}% expected pace ({delta}% {direction}). {healthAssessment}."
2. **Scope Progress** — "{completedEpics} of {totalEpics} Epics are on track. {atRiskEpics} are at risk ({names}). The most concerning is {worstEpic} at {pct}% completion (expected: {expectedPct}%). {scopeAssessment}."
3. **Resource Health** — "Team of {resourceCount} operates at {avgUtilization}% average utilization (Gini: {gini}). {overloadedCount} resources are overloaded, {underutilizedCount} are underutilized. {resourceAssessment}."
4. **Quality Investment** — "Dev:Test ratio is {ratio}:1. {testAssessment}. {epicWithLowestTestPct} has the lowest testing investment at {pct}%."
5. **Schedule Balance** — "SBI is {SBI} ({interpretation}). {latestSprintPct}% of effort is planned in the final sprint. {scheduleAssessment}."
6. **Executive Recommendation** — "The top priority action is: {topAction}. This addresses the highest-severity risk ({topRisk}) and is expected to {expectedImpact}."
7. **Steering Committee Ask** — "{decisionCount} decisions require committee input: (1) {decision1}, (2) {decision2}."
