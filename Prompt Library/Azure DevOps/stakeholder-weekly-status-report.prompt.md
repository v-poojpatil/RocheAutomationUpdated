---
description: "Stakeholder & Executive Reporting - Weekly Status Report Template: Process-agnostic pre-filled weekly status report with sprint progress (planned vs actual variance), auto-generated accomplishments from completed work items, upcoming planned work, Epic status summary with traffic-light health, resource utilization with placeholder actuals, data-driven risks and issues, decision points, and key metrics trend comparison across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SER-004-U
  Category:     Stakeholder & Executive Reporting
  Tags:         weekly, status-report, template, pre-filled, accomplishments, planned, epic-status, resource-utilization, risks, decisions, trend, email, sharepoint, stakeholder, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Stakeholder & Executive Reporting — Weekly Status Report Template

## Category
Stakeholder & Executive Reporting

## Purpose
Generate a **pre-filled Weekly Status Report Template** populated with current Azure DevOps project data. Produces a **Report Header** (project name, reporting period, overall Green/Amber/Red status), **Sprint Progress** (planned vs actual vs variance for tasks, effort, stories, burn-down), **Accomplishments This Period** (auto-generated from completed work items), **Planned Next Period** (auto-generated from upcoming/remaining tasks), **Epic Status Summary** (per-Epic effort, completion, remaining, traffic-light status), **Resource Utilization** (planned effort pre-filled with placeholder actuals), **Risks & Issues** (pre-filled from data-driven risk detection), **Decisions Required** (auto-generated from sprint overload, resource bottleneck, and scope triggers), and **Key Metrics Trend** (velocity, defects, utilization compared against prior sprint) — across **any Azure DevOps process template** without requiring structural changes. Output is formatted for direct email or SharePoint posting with clearly marked manual-input placeholders.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test groups
- **Pre-filled + placeholder hybrid** — maximizes automation while marking fields requiring manual input with `[_____]`
- **Reusable template** — consistent format suitable for recurring weekly distribution
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 2, Sprint 3`). The **last chronological sprint** is the current reporting period; earlier sprints provide comparison context. User must explicitly provide this value every time. Minimum 2 sprints recommended for trend comparison. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope. If omitted, all Epics in the specified sprints are included. |
| `capacityPerResourcePerSprint` | 60 | Assumed available capacity per resource per sprint (in effort-field units). Used for utilization calculations. |
| `preparedBy` | `[Your Name]` | Name of the person preparing the report. If not provided, left as a placeholder. |
| `reportDate` | Today's date | Date the report is generated. Default: current date. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints** for this weekly status report.
> List the sprint names separated by commas. The **most recent sprint** will be the current reporting period; earlier sprints provide trend comparison.
> Minimum 2 sprints recommended for meaningful trend data.
> Example: `Sprint 1, Sprint 2, Sprint 3`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope; blank for all Epics in the sprints)
> - **Capacity per resource per sprint** (optional — default: 60 hours)
> - **Prepared By** (optional — your name for the report header; default: placeholder)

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
- **Bug type** — the defect tracking work item type (typically Bug)

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level (Task) items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Original Estimate | Original Estimate (hours) |
| 2 | Effort | Effort (points) |
| 3 | Story Points | Story Points |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

Additionally, detect if **Completed Work** and **Remaining Work** fields are populated on leaf-level items — these provide actual vs planned variance data.

Record as:
- `CONFIG.effortField` — primary effort field
- `CONFIG.effortUnit` — Hours / SP / Count
- `CONFIG.completedWorkAvailable` — true/false
- `CONFIG.remainingWorkAvailable` — true/false

#### Step 1.3: Detect State Model

Collect distinct State values observed across story-level and leaf-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

For bug work items, additionally map:

| Category | Matching States |
|----------|----------------|
| **New** | New, Proposed, Open |
| **Active** | Active, In Progress, Investigation |
| **Resolved** | Resolved, Fixed, Testing, Verified |
| **Closed** | Closed, Done, Completed |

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

Identify:
- **Reporting Sprint** — the last chronological sprint in the user-provided list (current reporting period)
- **Prior Sprint** — the second-to-last sprint (for "Last Week" / trend comparison)
- **Sprint elapsed percentage** — if the reporting sprint is in progress: `(reportDate − sprintStartDate) / (sprintEndDate − sprintStartDate) × 100`

#### Step 1.6: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  epicLevelType: "{detected type, e.g., Epic}",
  featureLevelType: "{detected type, e.g., Feature}",
  storyLevelType: "{detected type, e.g., User Story}",
  leafLevelType: "{detected type, e.g., Task}",
  bugType: "{detected type, e.g., Bug}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type}",
    level3: "{execution-level type}",
    level4: "{leaf-level type}"
  },
  effortField: "{best available field}",
  effortUnit: "Hours | SP | Count",
  completedWorkAvailable: true | false,
  remainingWorkAvailable: true | false,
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
  reportingSprint: "{last chronological sprint}",
  priorSprint: "{second-to-last sprint}",
  sprintElapsedPct: {%},
  sprintDurationDays: {days},
  capacityPerResourcePerSprint: {value},
  epicIds: ["{user-provided Epic IDs or 'All'}"],
  preparedBy: "{name or placeholder}",
  reportDate: "{date}"
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve All Work Items per Sprint

For each sprint in `iterationScope`, query all work items assigned to that sprint's Iteration Path — including execution-level items (User Stories / PBIs), leaf-level items (Tasks), and bugs.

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
- Completed Work — actual effort (if available)
- Remaining Work — remaining effort (if available)
- Iteration Path — sprint assignment
- Area Path — component/module
- Assigned To — resource identity
- Created Date — when item was created
- Closed Date — when item was closed (for accomplishments)
- Changed Date — last modification
- Severity — for bugs
- Parent — for Epic/Feature/Story ancestry mapping
- Discipline / Activity / Task Type — if detected in Phase 1 Step 1.4
- Tags — supplementary classification

#### Step 2.2: Classify Work Items

**State Classification:**

For each work item, map its State to the normalized category (ToDo / InProgress / Done) using `CONFIG.stateMapping`.

**Task Type Classification:**

For each leaf-level work item, assign a task-type category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.taskTypeSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title using the category patterns from Step 1.4.

Also classify each task into the **Dev or Test group** based on `CONFIG.devCategories` / `CONFIG.testCategories`.

**Bug Classification:**

Separate bug work items for quality metrics. Classify by severity using the detected severity model. Count bugs created and bugs closed per sprint for trend analysis.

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
- Effort field — if populated at this level

Cache to avoid redundant lookups.

#### Step 2.5: Compute Per-Sprint Aggregations

For each sprint, aggregate:

**Task-Level Dataset:**
```
{
  taskId, taskTitle, taskType, devOrTest,
  effort, completedWork, remainingWork,
  sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, normalizedState, areaPath,
  closedDate, createdDate
}
```

**Sprint Summary:**
```
{
  sprint, sprintIndex, startDate, endDate, durationDays,
  totalPlannedEffort,             // sum of effort field (Original Estimate)
  totalCompletedWork,             // sum of Completed Work (if available)
  totalRemainingWork,             // sum of Remaining Work (if available)
  doneEffort,                     // effort of tasks in Done state
  inProgressEffort,               // effort of tasks in InProgress state
  toDoEffort,                     // effort of tasks in ToDo state
  totalTasks, doneTasks, inProgressTasks, toDoTasks,
  totalStories, doneStories,
  totalFeatures,
  totalEpics,
  resourceCount,
  teamCapacity: resourceCount × capacityPerResourcePerSprint,
  capacityUtilizationPct: totalPlannedEffort / teamCapacity × 100,
  devEffort, testEffort, devTestRatio,
  bugsCreated, bugsClosed, bugsActive,
  burnDownPct: doneEffort / totalPlannedEffort × 100
}
```

**Accomplishments (Done items in reporting sprint):**
```
[
  {
    workItemId, title, workItemType, effort,
    epicTitle, featureTitle, storyTitle,
    resource, closedDate
  }
]
```
Sorted by closedDate descending. Grouped by Epic → Feature for readability.

**Planned Work (ToDo + InProgress items in reporting sprint):**
```
[
  {
    workItemId, title, workItemType, effort,
    epicTitle, featureTitle, storyTitle,
    resource, state
  }
]
```
Sorted by state (InProgress first, then ToDo), then by effort descending.

**Per-Epic Status:**
```
{
  epicId, epicTitle,
  totalEffort,           // across ALL sprints in scope
  completedEffort,       // Done tasks across all sprints
  remainingEffort,       // totalEffort − completedEffort
  completionPct,
  featureCount,
  taskCount, doneTasks,
  status,                // 🟢/🟡/🔴 based on pace
  notes                  // auto-generated status note
}
```

**Per-Resource Utilization:**
```
{
  resource,
  role,                  // Dev / Test / Mixed
  plannedEffort,         // total effort assigned in reporting sprint
  completedWork,         // Completed Work field sum (if available, else "[_____]")
  utilizationPct,        // plannedEffort / capacityPerResourcePerSprint × 100
  status                 // 🟢/🟡/🔴
}
```

---

### PHASE 3: Status Report Generation

#### Step 3.1: Report Header & Overall Status

Compute the **Overall Project Status** for the reporting sprint:

**Pace Calculation:**
- `completionPct` = doneEffort / totalPlannedEffort × 100
- `elapsedPct` = sprintElapsedPct (from Step 1.5)
- `pace` = completionPct / elapsedPct (if elapsedPct > 0; if sprint is complete, use completionPct directly)

**Status Assignment:**
- 🟢 **Green**: pace ≥ 0.85 OR completionPct ≥ 90% (sprint complete)
- 🟡 **Amber**: pace 0.65–0.84 OR completionPct 70–89% (sprint complete)
- 🔴 **Red**: pace < 0.65 OR completionPct < 70% (sprint complete)

**Additional status modifiers** (can downgrade status):
- Any resource > 120% utilization → downgrade by one level (max)
- Active bugs with Critical/High severity → downgrade by one level (max)
- Burn-down < 50% at sprint midpoint → downgrade by one level (max)

Compile the header:

```
| Field | Value |
|-------|-------|
| **Project Name** | {projectName} |
| **Organization** | {orgName} |
| **Reporting Period** | {reportingSprintName}: {startDate} — {endDate} |
| **Report Date** | {reportDate} |
| **Prepared By** | {preparedBy or "[Your Name]"} |
| **Overall Status** | {🟢 Green / 🟡 Amber / 🔴 Red} — {one-line justification} |
```

#### Step 3.2: Sprint Progress

Compute planned vs actual metrics for the reporting sprint:

| Metric | Planned | Actual | Variance | Status |
|--------|---------|--------|----------|--------|
| **Tasks Completed** | {totalTasks} | {doneTasks} | {variance} ({pct}%) | 🟢/🟡/🔴 |
| **Effort Completed ({unit})** | {totalPlannedEffort} | {doneEffort} | {variance} ({pct}%) | 🟢/🟡/🔴 |
| **Stories Completed** | {totalStories} | {doneStories} | {variance} ({pct}%) | 🟢/🟡/🔴 |
| **Burn-down %** | 100% | {burnDownPct}% | {variance}% | 🟢/🟡/🔴 |

**Variance calculation:**
- Variance = Actual − Planned (negative = behind plan)
- Variance % = Variance / Planned × 100

**Per-metric status:**
- 🟢: ≥ 90% of planned
- 🟡: 70–89% of planned
- 🔴: < 70% of planned

If the sprint is **in progress** (not yet ended), note: "ℹ️ Sprint is {elapsedPct}% elapsed — {remainingDays} days remaining."

If **Completed Work** field is available, also include:
| **Actual Hours Logged** | {totalPlannedEffort} | {totalCompletedWork} | {variance} | 🟢/🟡/🔴 |

#### Step 3.3: Accomplishments This Period

Auto-generate accomplishments from work items that reached Done state in the reporting sprint.

**Generation Logic:**
1. Collect all tasks and stories with normalizedState = Done in the reporting sprint.
2. Group by Epic → Feature for structured readability.
3. For each Feature with completed work, summarize:
   - Feature name and parent Epic
   - Number of tasks/stories completed
   - Total effort delivered
   - Resources involved

**Output Format:**

```
### Accomplishments — {reportingSprintName}

**{Epic 1 Title}**
- ✅ {Feature 1a}: Completed {N} tasks ({effort} {unit}) — {resource1}, {resource2}
- ✅ {Feature 1b}: Completed {N} tasks ({effort} {unit}) — {resource1}

**{Epic 2 Title}**
- ✅ {Feature 2a}: Completed {N} tasks ({effort} {unit}) — {resource1}

**Summary:** {totalDoneTasks} tasks / {totalDoneStories} stories completed ({totalDoneEffort} {unit})
```

If no items completed: "⚠️ No work items completed in this period."

#### Step 3.4: Planned Next Period

Auto-generate upcoming work from items still in ToDo or InProgress state.

**Logic:**
1. Collect all tasks/stories with normalizedState = InProgress or ToDo in the reporting sprint (remaining work in the current sprint).
2. If the reporting sprint is the last sprint in scope, these represent the remaining deliverables.
3. If there is a subsequent sprint in the iteration structure, also mention planned items for the next sprint.

**Output Format:**

```
### Planned — Remainder of {reportingSprintName}

**In Progress (continuing):**
- 🔄 {Feature X}: {N} tasks in progress ({effort} {unit}) — {resource1}, {resource2}
- 🔄 {Feature Y}: {N} tasks in progress ({effort} {unit}) — {resource1}

**Not Yet Started:**
- 📋 {Feature Z}: {N} tasks pending ({effort} {unit}) — {resource1}
- 📋 {Feature W}: {N} tasks pending ({effort} {unit}) — {resource2}

**Summary:** {remainingTasks} tasks remaining ({remainingEffort} {unit})
```

If all items completed: "✅ All planned items for this sprint are complete."

#### Step 3.5: Epic Status Summary

For each Epic in scope, compile a status row:

| Epic | Total Effort ({unit}) | Completed | Remaining | Completion % | Status | Notes |
|------|----------------------|-----------|-----------|-------------|--------|-------|
| {Epic 1} | {totalEffort} | {completedEffort} | {remainingEffort} | {pct}% | 🟢/🟡/🔴 | {auto-note} |
| {Epic 2} | {totalEffort} | {completedEffort} | {remainingEffort} | {pct}% | 🟢/🟡/🔴 | {auto-note} |
| **Project Total** | **{sum}** | **{sum}** | **{sum}** | **{pct}%** | **{overall}** | |

**Per-Epic Status Logic:**

Compute progress rate for each Epic:
- `progressRate` = completedEffort / (totalEffort × sprintElapsedFraction)
  - where `sprintElapsedFraction` accounts for how many sprints have elapsed vs total sprints the Epic spans

- 🟢 **On Track**: progressRate ≥ 0.85 OR completion ≥ 90%
- 🟡 **At Risk**: progressRate 0.65–0.84 OR completion 60–89%
- 🔴 **Behind**: progressRate < 0.65 OR completion < 60%

**Auto-Generated Notes:**
- "On track — {pct}% complete, ahead of schedule"
- "At risk — {pct}% complete, {shortfall} {unit} behind expected pace"
- "Behind schedule — only {pct}% complete; expected {expectedPct}% by now"
- "Complete — all tasks in Done state" (if 100%)

#### Step 3.6: Resource Utilization

| Resource | Role | Planned ({unit}) | Actual ({unit}) | Utilization % | Status |
|----------|------|------------------|-----------------|--------------|--------|
| {name} | Dev/Test/Mixed | {plannedEffort} | {completedWork or "[_____]"} | {pct}% | 🟢/🟡/🔴 |
| ... | ... | ... | ... | ... | ... |
| **Team Average** | — | **{totalPlanned}** | **{totalActual or "[_____]"}** | **{avgPct}%** | **{status}** |

**Planned** = sum of effort field (Original Estimate) for tasks assigned to this resource in the reporting sprint.

**Actual** = sum of Completed Work field if available; otherwise show `[_____]` placeholder for manual entry.

**Utilization %** = Planned / capacityPerResourcePerSprint × 100 (based on planned; actual utilization requires manual actuals).

**Status:**
- 🟢: Utilization ≤ 80%
- 🟡: 80–100%
- 🔴: > 100%

> **Note to report author:** Fill in the "Actual" column with time-tracked hours for each resource before distributing the report.

#### Step 3.7: Risks & Issues

Auto-generate data-driven risks from the reporting sprint data.

**Risk Detection Rules:**

| # | Trigger Condition | Type | Severity | Description Template |
|---|-------------------|------|----------|---------------------|
| 1 | Any resource > 120% utilization | Resource | 🔴 Critical | "{resource} is at {pct}% utilization — risk of burnout and delivery delays" |
| 2 | Burn-down < 40% at sprint midpoint | Schedule | 🔴 Critical | "Sprint burn-down at {pct}% with {remainingDays} days left — significant delivery risk" |
| 3 | Active critical/high-severity bugs | Quality | 🔴 Critical | "{count} critical/high bugs active — may block feature completion" |
| 4 | Dev:Test ratio > 5:1 | Quality | 🟡 High | "Dev:Test ratio is {ratio}:1 — testing coverage may be insufficient" |
| 5 | Any resource > 80% utilization | Resource | 🟡 High | "{count} resources at capacity ({names}) — limited buffer for unplanned work" |
| 6 | Epic with completion < 50% in final sprint | Schedule | 🟡 High | "{epicName} at only {pct}% completion in {sprint} — may not complete on time" |
| 7 | >30% of tasks still in ToDo state | Scope | 🟡 Medium | "{pct}% of tasks not yet started — sprint scope may be at risk" |
| 8 | Single resource owns >40% of sprint effort | Resource | 🟡 Medium | "{resource} owns {pct}% of sprint effort — single point of failure" |
| 9 | No testing tasks in sprint | Quality | 🟡 Medium | "No testing tasks scheduled — quality validation gap" |
| 10 | Feature with all tasks in ToDo | Scope | 🟢 Low | "{featureName} has not started — monitor for delays" |

**Output Format:**

| # | Type | Description | Severity | Mitigation | Owner | Status |
|---|------|-------------|----------|------------|-------|--------|
| 1 | {type} | {auto-generated description} | 🔴/🟡/🟢 | {suggested mitigation} | `[_____]` | `[Open]` |

- **Mitigation** = auto-generated suggestion (e.g., "Redistribute {N} tasks to {underloadedResource}" or "Prioritize bug fixes before new development")
- **Owner** = placeholder `[_____]` for manual assignment
- **Status** = default `[Open]` for manual tracking

Maximum **7 risks**, sorted by severity descending. If no risks detected: "✅ No significant risks identified this period."

#### Step 3.8: Decisions Required

Auto-generate decision points from data analysis.

**Decision Generation Rules:**

| Trigger Condition | Decision |
|-------------------|----------|
| Sprint utilization > 100% | "**Scope adjustment needed**: Sprint is at {pct}% capacity. Consider deferring {lowestEffortFeature} ({effort} {unit}) to next sprint." |
| Any resource > 100% utilization | "**Workload rebalancing**: {resource} is at {pct}% utilization. Redistribute {N} tasks ({effort} {unit}) to available resources." |
| Burn-down < 50% at midpoint | "**Delivery risk escalation**: Only {pct}% burned down at midpoint. Decide whether to reduce scope or extend commitment." |
| Feature completing this sprint | "**Demo/review scheduling**: {Feature} for {Epic} is expected to complete — schedule stakeholder demo." |
| Active critical bugs | "**Bug triage priority**: {count} critical/high bugs require immediate triage — consider allocating dedicated fix time." |
| Dev:Test ratio > 5:1 | "**Testing resource gap**: Dev:Test ratio is {ratio}:1. Decide whether to add test capacity or defer testing to next sprint." |

Maximum **5 decisions**, prioritized by urgency.

If no triggers: "✅ No critical decisions required — project is on track."

#### Step 3.9: Key Metrics Trend

Compare metrics between the prior sprint and the reporting sprint:

| Metric | {Prior Sprint} | {Reporting Sprint} | Trend | Assessment |
|--------|---------------|-------------------|-------|------------|
| **Velocity** (tasks completed) | {priorDoneTasks} | {currentDoneTasks} | ↑/↓/→ {pct}% | Improving / Declining / Stable |
| **Effort Delivered** ({unit}) | {priorDoneEffort} | {currentDoneEffort} | ↑/↓/→ {pct}% | Improving / Declining / Stable |
| **Quality** (bugs created) | {priorBugsCreated} | {currentBugsCreated} | ↑/↓/→ {pct}% | Improving (↓) / Worsening (↑) |
| **Bugs Resolved** | {priorBugsClosed} | {currentBugsClosed} | ↑/↓/→ {pct}% | Improving (↑) / Declining (↓) |
| **Resource Utilization** (avg %) | {priorAvgUtil}% | {currentAvgUtil}% | ↑/↓/→ | Healthy / Over / Under |
| **Burn-down %** | {priorBurnDown}% | {currentBurnDown}% | ↑/↓/→ | Improving / Declining / Stable |
| **Scope (tasks planned)** | {priorTotalTasks} | {currentTotalTasks} | ↑/↓/→ {pct}% | Growing / Shrinking / Stable |

**Trend Calculation:**
- ↑ = current > prior (improvement for velocity/delivery; worsening for bugs)
- ↓ = current < prior
- → = within ±5% (stable)
- Change % = (current − prior) / prior × 100

If only one sprint provided (no prior sprint): "ℹ️ Trend comparison requires at least 2 sprints — showing current sprint only."

#### Step 3.10: Risk Assessment

Evaluate overall project health:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Overall status = Red | 🔴 Critical | `PROJECT_AT_RISK` |
| 2 | Any resource > 130% utilization | 🔴 Critical | `RESOURCE_BOTTLENECK` |
| 3 | Burn-down < 40% at sprint midpoint | 🔴 Critical | `DELIVERY_AT_RISK` |
| 4 | Active critical/high bugs > 3 | 🔴 Critical | `QUALITY_CRISIS` |
| 5 | Overall status = Amber | 🟡 At Risk | `PACE_CONCERN` |
| 6 | Any resource > 100% utilization | 🟡 At Risk | `OVER_COMMITTED` |
| 7 | Dev:Test ratio > 5:1 | 🟡 At Risk | `TESTING_GAP` |
| 8 | >30% tasks still in ToDo | 🟡 At Risk | `SLOW_START` |
| 9 | Velocity declining sprint-over-sprint | 🟡 At Risk | `VELOCITY_DROP` |
| 10 | Overall status = Green | 🟢 Healthy | `ON_TRACK` |
| 11 | All resources ≤ 80% utilization | 🟢 Healthy | `TEAM_BALANCED` |
| 12 | Velocity improving sprint-over-sprint | 🟢 Healthy | `MOMENTUM_POSITIVE` |

---

## Output Format

> **PRIMARY OUTPUT**: Generate a **complete pre-filled weekly status report** in markdown format, ready for email or SharePoint posting. Placeholders for manual input are marked with `[_____]`.

### Schema Summary

| Setting | Value |
|---------|-------|
| Project | {projectName} ({orgName}) |
| Reporting Sprint | {reportingSprintName} ({startDate} — {endDate}) |
| Prior Sprint (comparison) | {priorSprintName} |
| Effort Field | {field} ({unit}) |
| Completed Work Field | Available / Not Available |
| Task Type Source | {source} |
| Team | {resourceCount} resources |
| Capacity per Resource | {capacity} {unit} per sprint |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### ═══════════════════════════════════════════════════
### WEEKLY STATUS REPORT — {projectName}
### ═══════════════════════════════════════════════════

---

#### Table 1: Report Header

| Field | Value |
|-------|-------|
| **Project Name** | {projectName} |
| **Organization** | {orgName} |
| **Reporting Period** | {reportingSprintName}: {startDate} — {endDate} |
| **Report Date** | {reportDate} |
| **Prepared By** | {preparedBy or "[Your Name]"} |
| **Overall Status** | {🟢/🟡/🔴} {status} — {justification} |

---

#### Table 2: Sprint Progress

| Metric | Planned | Actual | Variance | Status |
|--------|---------|--------|----------|--------|
| Tasks Completed | {planned} | {actual} | {var} ({pct}%) | 🟢/🟡/🔴 |
| Effort Completed ({unit}) | {planned} | {actual} | {var} ({pct}%) | 🟢/🟡/🔴 |
| Stories Completed | {planned} | {actual} | {var} ({pct}%) | 🟢/🟡/🔴 |
| Burn-down % | 100% | {actual}% | {var}% | 🟢/🟡/🔴 |

---

#### Table 3: Accomplishments This Period

**{Epic Title}**
- ✅ {Feature}: Completed {N} tasks ({effort} {unit}) — {resources}

**Summary:** {totalDone} tasks / {totalStories} stories ({totalEffort} {unit})

---

#### Table 4: Planned Next Period

**In Progress:**
- 🔄 {Feature}: {N} tasks ({effort} {unit}) — {resources}

**Not Yet Started:**
- 📋 {Feature}: {N} tasks ({effort} {unit}) — {resources}

**Summary:** {remainingTasks} tasks ({remainingEffort} {unit})

---

#### Table 5: Epic Status Summary

| Epic | Total Effort | Completed | Remaining | Completion % | Status | Notes |
|------|-------------|-----------|-----------|-------------|--------|-------|
| {Epic} | {effort} | {done} | {remaining} | {pct}% | 🟢/🟡/🔴 | {auto-note} |
| **Total** | **{sum}** | **{sum}** | **{sum}** | **{pct}%** | **{status}** | |

---

#### Table 6: Resource Utilization

| Resource | Role | Planned ({unit}) | Actual ({unit}) | Utilization % | Status |
|----------|------|-----------------|-----------------|--------------|--------|
| {name} | {role} | {planned} | {actual or "[_____]"} | {pct}% | 🟢/🟡/🔴 |
| **Team** | — | **{total}** | **{total or "[_____]"}** | **{avg}%** | **{status}** |

> _Fill in "Actual" column with time-tracked hours before distributing._

---

#### Table 7: Risks & Issues

| # | Type | Description | Severity | Mitigation | Owner | Status |
|---|------|-------------|----------|------------|-------|--------|
| 1 | {type} | {description} | 🔴/🟡/🟢 | {mitigation} | `[_____]` | `[Open]` |

---

#### Table 8: Decisions Required

| # | Decision | Context | Recommended Action |
|---|----------|---------|-------------------|
| 1 | {title} | {data context} | {action} |

---

#### Table 9: Key Metrics Trend

| Metric | {Prior Sprint} | {Reporting Sprint} | Trend | Assessment |
|--------|---------------|-------------------|-------|------------|
| Velocity | {value} | {value} | ↑/↓/→ | {assessment} |
| Quality (bugs) | {value} | {value} | ↑/↓/→ | {assessment} |
| Utilization | {value}% | {value}% | ↑/↓/→ | {assessment} |
| Burn-down | {value}% | {value}% | ↑/↓/→ | {assessment} |

---

#### Table 10: Risk Assessment

| # | Indicator | Value | Status |
|---|-----------|-------|--------|
| 1–12 | {indicators per Step 3.10} | {value} | 🔴/🟡/🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\weekly-status-report.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, report date, reporting period
- Summary KPI cards: Overall Status Badge | Tasks Done / Total | Effort Done / Total | Stories Done / Total | Burn-down % | Bugs Active | Team Utilization % | Resources

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: reporting sprint selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **Status Filter**: Checkboxes — 🟢 On Track / 🟡 At Risk / 🔴 Behind. Default: all checked
- **Risk Severity Filter**: Checkboxes — 🔴 Critical / 🟡 High/Medium / 🟢 Low. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Overall Status**
- **Large status badge**: Green/Amber/Red circle with label and one-line justification
- **Status breakdown**: Mini KPI cards for each factor (pace, resources, quality, scope)
- **Gauge chart**: Sprint progress gauge (0–100% burn-down) with color zones

**4. Section: Sprint Progress**
- **Grouped bar chart**: Planned vs Actual for each metric (Tasks, Effort, Stories)
- **Burn-down line chart**: Ideal burn-down line vs actual (if daily data available, else sprint start/end comparison)
- Table below with columns from Table 2

**5. Section: Accomplishments**
- **Treemap**: Completed work by Epic → Feature (size = effort, color by Epic)
- **Timeline**: Completed items chronologically (by Closed Date) if dates available
- Styled accomplishment cards grouped by Epic

**6. Section: Planned Work**
- **Horizontal stacked bar**: Per Feature — InProgress (blue) vs ToDo (gray) effort
- **Pie chart**: Remaining effort split by state (InProgress vs ToDo)
- Styled cards grouped by status (In Progress first)

**7. Section: Epic Status Summary**
- **Horizontal bar chart**: Per Epic — stacked Completed (green) vs Remaining (gray) effort
  - Completion % label on each bar
  - Status badge (🟢/🟡/🔴) next to Epic name
- **Progress indicators**: Circular progress rings for each Epic
- Table below with columns from Table 5

**8. Section: Resource Utilization**
- **Horizontal bar chart**: One bar per resource showing utilization %
  - Bar color by risk (green ≤80%, yellow 80–100%, red >100%)
  - Capacity line at 100%
- **Donut chart**: Team aggregate Dev vs Test effort split
- Table below with columns from Table 6

**9. Section: Risks & Issues**
- **Risk cards**: Severity-colored cards for each risk
  - Card header: Risk type, severity badge
  - Card body: Description, mitigation suggestion
  - Card footer: Owner placeholder, status
- **Risk severity distribution**: Small donut chart (Critical / High / Medium / Low counts)
- Table below with columns from Table 7

**10. Section: Decisions Required**
- **Decision cards**: Numbered action cards with context and recommendation
  - Urgency badge based on trigger severity
- Table below with columns from Table 8

**11. Section: Key Metrics Trend**
- **Multi-line chart**: Velocity, Quality (bugs), Utilization across sprints (if >2 sprints)
- **Trend indicators**: Arrow icons (↑/↓/→) with color coding per metric
- **Radar chart**: Current sprint metrics normalized to 0–100 scale (velocity, quality, utilization, burn-down, scope completion)
- Table below with columns from Table 9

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
4. Show a "Reporting: {sprintName} — {taskCount} tasks, {effort} {unit}" counter
5. Include a "Reset Filters" button to restore defaults
6. Persist filter state in the URL hash (so refreshing keeps filters)
```

### Styling Requirements
- Clean, professional, **email/print-optimized** design
- Responsive layout (works on 1024px+ screens)
- Sticky header with filter bar
- Collapsible sections (click section header to expand/collapse)
- Hover effects on table rows and chart elements
- Smooth transitions on filter changes
- **Print layout**: `@media print` styles that render the status report on 2–3 pages with clean section breaks
- Print-friendly: Hide filters, expand relevant sections, use print-safe colors

### Chart Rendering Requirements
Every Chart.js chart in the dashboard **must** include:
- **Chart title** — descriptive title above the chart
- **Axis labels** — labeled x-axis and y-axis with units where applicable
- **Legend** — visible legend identifying each data series
- **Tooltips** — interactive tooltips showing exact values on hover
- **Color scheme** — consistent color palette across all charts; use `borderColor` and `backgroundColor` on datasets
- **Data validation** — chart data arrays must match the corresponding source metrics table; no fabricated data points
- Report branding: Status color prominently displayed in header (Green/Amber/Red background tint)

### Data Embedding

Embed ALL analysis data in a single `const DATA = {...}` object containing:
- `config`: resolved schema configuration from Phase 1
- `header`: report header fields (project, period, date, preparedBy, overallStatus)
- `sprintProgress`: planned vs actual metrics with variance
- `accomplishments`: completed work items grouped by Epic/Feature
- `plannedWork`: remaining work items grouped by status and Feature
- `epicStatus`: per-Epic status records (effort, completion, status, notes)
- `resourceUtilization`: per-resource records (role, planned, actual, utilization, status)
- `risksAndIssues`: risk records (type, description, severity, mitigation, owner, status)
- `decisionsRequired`: decision records (title, context, action)
- `metricsTrend`: per-sprint metrics for trend comparison
- `riskAssessment`: 12 risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy." Adjust utilization to use task counts. |
| No Completed Work field | Show `[_____]` placeholders in Resource Utilization "Actual" column; log: "ℹ️ Completed Work field not available — actuals require manual input." |
| No iteration data on items | Cannot generate sprint-based report; log: "⚠️ No iteration data — sprint-based analysis requires sprint assignments." and skip analysis. |
| No Assigned To on tasks | Skip resource utilization section; log: "⚠️ No resource assignments — resource utilization section not available." |
| Task type classification < 30% | Skip Dev:Test ratio and role classification; log: "⚠️ Task type classification insufficient — Dev:Test analysis not available." |
| No Parent links on tasks | Cannot resolve hierarchy; show flat task list; log: "⚠️ No Parent links — Epic/Feature grouping not available." |
| Only 1 sprint provided | Generate report without trend comparison; log: "ℹ️ Single sprint — metrics trend requires at least 2 sprints." |
| No bugs found | Skip quality metrics in trend and risk detection; log: "ℹ️ No bug work items found — quality metrics not applicable." |
| Sprint has 0 tasks | Generate report with "No work items assigned" placeholders; log: "ℹ️ Reporting sprint has no tasks assigned." |
| No Closed Date on items | Cannot determine accomplishment timing; list all Done items without chronological sort; log: "⚠️ Closed Date not populated — chronological ordering not available." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo." |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs." |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Reporting sprint | {name} ({startDate} — {endDate}) |
| Prior sprint (comparison) | {name or "N/A"} |
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Epic scope | {Epic IDs or "All"} |
| Epics analyzed | {count} ({names}) |
| Features analyzed | {count} |
| Stories analyzed | {count} |
| Tasks analyzed | {count} |
| Bugs analyzed | {count} (created: {created}, closed: {closed}, active: {active}) |
| Effort field used | {field name} |
| Effort field population rate | {%} (across tasks) |
| Completed Work field | Available ({%} populated) / Not Available |
| Remaining Work field | Available ({%} populated) / Not Available |
| Task type source | {Discipline / Activity / TaskType / Inferred} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Dev categories | {list} |
| Test categories | {list} |
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} |
| Done effort | {sum} {unit} ({pct}% of total) |
| Capacity per resource per sprint | {value} {unit} |
| Report date | {date} |
| Prepared by | {name or placeholder} |
| Placeholders remaining | {count} (fields marked [_____] requiring manual input) |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After the status report and data quality section, provide:

1. **Delivery Status** — "Sprint {name} is {pct}% complete ({doneEffort} of {totalEffort} {unit}). Overall status is {🟢/🟡/🔴} {Green/Amber/Red} based on {justification}."
2. **Sprint Velocity** — "Velocity {increased/decreased/stable} compared to {priorSprint}: {priorVelocity} → {currentVelocity} tasks ({changePct}% change). {velocityAssessment}."
3. **Resource Health** — "{overloadedCount} of {totalResources} resources are over capacity (>{overloadPct}%). {balanceAssessment}. {rebalanceRecommendation}."
4. **Epic Progress** — "{behindEpicCount} Epics are behind schedule ({names}). {onTrackCount} Epics on track. {epicAssessment}."
5. **Quality Indicators** — "{bugsActive} active bugs ({criticalCount} critical/high). Bug creation trend is {increasing/decreasing/stable}. {qualityAssessment}."
6. **Scope Completion Forecast** — "At current pace ({burnDownPct}% per sprint), remaining scope of {remainingEffort} {unit} will be completed in approximately {forecastSprints} sprints. {forecastAssessment}."
7. **Top 3 Actions** — "(1) {action1} (impact: {impact1}), (2) {action2} (impact: {impact2}), (3) {action3} (impact: {impact3})."
