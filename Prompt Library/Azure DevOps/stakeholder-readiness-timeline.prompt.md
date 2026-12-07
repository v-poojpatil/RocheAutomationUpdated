---
description: "Stakeholder & Executive Reporting - Epic/Feature Readiness Timeline: Process-agnostic module milestone tracking, development and testing phase boundaries per Epic/Feature, readiness waterfall (cumulative module completion by sprint), demo readiness per sprint with review content suggestions, integration readiness with cross-module dependency checks, go-live readiness score curve, and horizontal module timeline visualization across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SER-002-U
  Category:     Stakeholder & Executive Reporting
  Tags:         readiness, milestone, timeline, epic, feature, demo, integration, go-live, waterfall, lead-time, stakeholder, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Stakeholder & Executive Reporting — Epic/Feature Readiness Timeline

## Category
Stakeholder & Executive Reporting

## Purpose
Generate an **Epic/Feature Readiness Timeline** that determines when each functional module reaches key delivery milestones. Produces a **Module Milestone Table** (Dev Start, Dev Complete, Test Start, Test Complete, Module Ready, Lead Time per Epic/Feature), a **Readiness Waterfall** (cumulative module completion by sprint with system-ready date), **Demo Readiness** (per-sprint demonstrable modules with Sprint Review content suggestions), **Integration Readiness** (integration task timing and cross-module dependency checks), and a **Go-Live Readiness Score** curve (per-sprint deployable scope percentage with gap analysis) — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test/Integration groups
- **Milestone-driven output** — concise, timeline-focused, stakeholder-ready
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
| `readinessLevel` | Feature | Granularity for milestone tracking: `Epic` (one row per Epic) or `Feature` (one row per Feature, grouped by Epic). Default: Feature. |
| `demoReadyThreshold` | 80 | Percentage of Dev tasks in Done state for a module to be considered "demo-ready". Default: 80%. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for the Epic/Feature Readiness Timeline.
> List the sprint names separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope; blank for all Epics in the sprints)
> - **Readiness level** (optional — `Epic` or `Feature`; default: Feature)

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
- **Story-level type** — the execution-level work item (typically User Story or Product Backlog Item or Requirement)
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

**Dev, Test & Integration Classification:**

Classify each detected task-type category into Dev, Test, or Integration groups:

| Group | Typical Categories |
|-------|-------------------|
| **Dev** | Configuration, Development, Custom, Documentation, Other |
| **Test** | Testing, QA, Verification, Validation, UAT |
| **Integration** | Integration, Deploy, Release, API |

Record as `CONFIG.devCategories`, `CONFIG.testCategories`, and `CONFIG.integrationCategories`.

> **NOTE:** A task type may belong to both Dev and Integration (e.g., an "Integration" task is developmental in nature but specifically integration work). For milestone purposes, Integration tasks contribute to **both** Dev Complete and Integration Readiness milestones.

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
  integrationCategories: ["{Integration group categories}"],
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  sprintDurationDays: {days},
  readinessLevel: "{Epic | Feature}",
  demoReadyThreshold: {value}%,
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

Also classify each task into the **Dev, Test, or Integration group** based on `CONFIG.devCategories` / `CONFIG.testCategories` / `CONFIG.integrationCategories`.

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
  taskId, taskTitle, taskType, phaseGroup,  // phaseGroup = "Dev" | "Test" | "Integration"
  effort, sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, normalizedState, areaPath
}
```

**Module-Level Dataset** (one record per Epic or Feature depending on `readinessLevel`):

For each module (Epic or Feature):
```
{
  moduleId, moduleTitle, moduleType,  // "Epic" or "Feature"
  epicId, epicTitle,                  // same as module if readinessLevel=Epic; parent Epic if Feature
  totalEffort, taskCount, storyCount,
  devTasks: [ { taskId, sprint, sprintIndex, state, effort } ],
  testTasks: [ { taskId, sprint, sprintIndex, state, effort } ],
  integrationTasks: [ { taskId, sprint, sprintIndex, state, effort } ],
  devEffort, testEffort, integrationEffort,
  resources: [ ...unique resources ],
  sprints: [ ...unique sprint indices with tasks ]
}
```

**Sprint-Level Summary:**
For each sprint:
```
{
  sprint, sprintIndex, startDate, endDate,
  totalEffort, totalTasks,
  modules: [ ...modules with tasks in this sprint ],
  moduleCount
}
```

---

### PHASE 3: Readiness Timeline Analysis

#### Step 3.1: Module Milestone Computation

For each module (Epic or Feature based on `readinessLevel`), compute the following milestones:

**Milestone 1 — Development Start:**
```
devStartSprintIndex = min(sprintIndex) across all Dev tasks (including Integration tasks)
```
The earliest sprint containing any Dev or Integration task for this module.

**Milestone 2 — Development Complete:**
```
devCompleteSprintIndex = max(sprintIndex) across all Dev tasks (including Integration tasks)
```
The latest sprint containing any Dev or Integration task — this is when all development work is **scheduled** to finish.

**Milestone 3 — Testing Start:**
```
testStartSprintIndex = min(sprintIndex) across all Test tasks
```
The earliest sprint containing any Test task for this module.

**Milestone 4 — Testing Complete:**
```
testCompleteSprintIndex = max(sprintIndex) across all Test tasks
```
The latest sprint containing any Test task — this is when all testing work is **scheduled** to finish.

**Milestone 5 — Module Ready:**
```
moduleReadySprintIndex = max(devCompleteSprintIndex, testCompleteSprintIndex)
```
The module is ready when both development AND testing are scheduled to complete.

**Lead Time:**
```
leadTimeSprints = moduleReadySprintIndex − devStartSprintIndex + 1
```
Total sprints from first dev task to module readiness.

**Phase Overlap Detection:**
```
overlapExists = testStartSprintIndex ≤ devCompleteSprintIndex
overlapSprints = max(0, devCompleteSprintIndex − testStartSprintIndex + 1)  // if overlap
```
If testing starts before development completes, there is phase overlap (common in Agile).

**Milestone Record per Module:**
```
{
  moduleId, moduleTitle, epicId, epicTitle,
  devStartSprint, devStartSprintIndex,
  devCompleteSprint, devCompleteSprintIndex,
  testStartSprint, testStartSprintIndex,
  testCompleteSprint, testCompleteSprintIndex,
  moduleReadySprint, moduleReadySprintIndex,
  leadTimeSprints,
  overlapExists, overlapSprints,
  devTaskCount, testTaskCount, integrationTaskCount,
  devEffort, testEffort, integrationEffort, totalEffort,
  hasIntegration: integrationTaskCount > 0,
  integrationStartSprintIndex,   // min sprint of Integration tasks (null if none)
  integrationCompleteSprint      // max sprint of Integration tasks (null if none)
}
```

**Edge Cases:**
- Module has no Dev tasks → `devStartSprintIndex = null`, `devCompleteSprintIndex = null`. Module Ready = testCompleteSprintIndex. Log: "ℹ️ {module} has no Dev tasks — readiness based on testing only."
- Module has no Test tasks → `testStartSprintIndex = null`, `testCompleteSprintIndex = null`. Module Ready = devCompleteSprintIndex. Log: "ℹ️ {module} has no Test tasks — readiness based on development only."
- Module has no tasks at all → Skip module. Log: "⚠️ {module} has no tasks in scope — excluded from analysis."

#### Step 3.2: Readiness Waterfall

Build a **cumulative readiness waterfall** showing which modules become ready in each sprint.

**Per-Sprint Readiness:**

For each sprint, identify which modules have `moduleReadySprintIndex = this sprint`:
```
{
  sprint, sprintIndex,
  modulesReadyThisSprint: [ { moduleId, moduleTitle, epicTitle } ],
  newModulesReadyCount,
  cumulativeModulesReady,         // total modules ready up to and including this sprint
  cumulativeModulesReadyPct,      // cumulativeModulesReady / totalModules × 100
  remainingModules: [ { moduleId, moduleTitle, moduleReadySprint } ],
  remainingCount
}
```

**System Ready Sprint:**
```
systemReadySprintIndex = max(moduleReadySprintIndex) across ALL modules
```
The sprint when the last module becomes ready — this is the "system ready" date.

If `systemReadySprintIndex > totalSprintCount`, flag: "🔴 System readiness extends beyond the planned timeline (Sprint {N})."

**Readiness Velocity:**
```
avgModulesPerSprint = totalModules / (systemReadySprintIndex − min(devStartSprintIndex) + 1)
```

#### Step 3.3: Demo Readiness

For each sprint, determine which modules can be **demonstrated** to stakeholders.

**Demo-Ready Criteria:**

A module is demo-ready in sprint N if:
- Its `devStartSprintIndex ≤ N` (development has begun), AND
- The percentage of its Dev tasks in Done state ≥ `demoReadyThreshold` (default: 80%)

**Per-Sprint Demo Readiness:**
```
{
  sprint, sprintIndex,
  demoReadyModules: [
    {
      moduleId, moduleTitle, epicTitle,
      devCompletionPct,     // % of Dev tasks in Done state as of this sprint
      testCompletionPct,    // % of Test tasks in Done state as of this sprint
      demoConfidence: "High" | "Medium" | "Low",
      suggestedDemoContent  // what can be shown
    }
  ],
  newlyDemoReady: [ ...modules becoming demo-ready this sprint for the first time ],
  cumulativeDemoReady,
  cumulativeDemoReadyPct
}
```

**Demo Confidence:**
- **High**: devCompletionPct ≥ 90% AND testCompletionPct ≥ 50% → module is well-tested and functional
- **Medium**: devCompletionPct ≥ `demoReadyThreshold` AND testCompletionPct < 50% → functional but testing incomplete
- **Low**: devCompletionPct ≥ `demoReadyThreshold` but significant integration tasks remain → may have integration gaps

**Sprint Review Content Suggestion:**

For each sprint, generate a suggested Sprint Review agenda:
```
{
  sprint,
  suggestedAgenda: [
    {
      order: 1,
      moduleTitle,
      epicTitle,
      demoType: "New Demo" | "Progress Update" | "Completion Showcase",
      content: "{description of what to demonstrate}",
      confidence
    }
  ],
  keyMessage: "{one-sentence summary for the sprint review}"
}
```

Demo Type determination:
- **New Demo**: Module becomes demo-ready for the first time this sprint
- **Completion Showcase**: Module has `moduleReadySprintIndex = this sprint` (fully complete)
- **Progress Update**: Module was already demo-ready in a prior sprint and has additional progress

#### Step 3.4: Integration Readiness

Analyze integration tasks to identify when integration testing can begin and whether dependent modules are ready simultaneously.

**Step 3.4.1: Integration Timeline per Module**

For each module with Integration tasks:
```
{
  moduleId, moduleTitle, epicTitle,
  integrationTaskCount, integrationEffort,
  integrationStartSprint, integrationStartSprintIndex,
  integrationCompleteSprint, integrationCompleteSprintIndex,
  integrationLeadTime,
  devCompleteBeforeIntegration: devCompleteSprintIndex ≤ integrationStartSprintIndex,
  integrationGap: integrationStartSprintIndex − devCompleteSprintIndex  // negative = overlap
}
```

**Step 3.4.2: Cross-Module Integration Points**

Detect potential cross-module integration dependencies:

1. **Shared Sprint Integration**: Modules with Integration tasks in the **same sprint** may need coordinated integration testing.
2. **Shared Resource Integration**: Modules with Integration tasks assigned to the **same resource** have implicit sequencing.
3. **Same-Epic Features**: Features within the same Epic that both have Integration tasks — they likely integrate with each other.

For each detected integration point:
```
{
  integrationPointId: "IP-{seq}",
  type: "Shared Sprint" | "Shared Resource" | "Same-Epic Features",
  moduleA: { moduleId, moduleTitle, epicTitle, integrationSprint },
  moduleB: { moduleId, moduleTitle, epicTitle, integrationSprint },
  sharedResources: [ ... ],      // if Shared Resource type
  simultaneouslyReady: moduleA.moduleReadySprintIndex == moduleB.moduleReadySprintIndex,
  readyGap: abs(moduleA.moduleReadySprintIndex − moduleB.moduleReadySprintIndex),
  risk: "Low" | "Medium" | "High",
  recommendation
}
```

**Integration Risk:**
- **High**: Dependent modules have a readyGap > 2 sprints — one module may be waiting on another, delaying integration testing
- **Medium**: readyGap = 1–2 sprints — minor offset, manageable with planning
- **Low**: readyGap = 0 — modules are ready simultaneously, integration can proceed smoothly

**Recommendation:**
- readyGap > 2: "Consider accelerating {laterModule} or stubbing/mocking {laterModule}'s integration interface to unblock {earlierModule}."
- readyGap 1–2: "Plan integration testing for Sprint {laterReadySprint}. {earlierModule} will be ready {gap} sprint(s) earlier."
- readyGap 0: "Both modules ready in Sprint {readySprint}. Schedule integration testing in this sprint."

#### Step 3.5: Go-Live Readiness Score

Compute a per-sprint **Go-Live Readiness Score** representing what percentage of the system is deployable.

**Per-Sprint Go-Live Readiness:**

For each sprint:
```
{
  sprint, sprintIndex,
  modulesReady: [ ...modules with moduleReadySprintIndex ≤ this sprint ],
  modulesReadyCount,
  totalModules,
  scopeDeployablePct: modulesReadyCount / totalModules × 100,
  effortDeployablePct: sum(readyModuleEffort) / totalEffort × 100,  // weighted by effort
  keyGaps: [
    {
      moduleTitle, epicTitle,
      gapType: "Dev Incomplete" | "Test Incomplete" | "Integration Pending",
      estimatedReadySprint,
      sprintsUntilReady: estimatedReadySprint − currentSprintIndex
    }
  ],
  goLiveReadinessScore,  // composite: 0–100
  goLiveClassification
}
```

**Go-Live Readiness Score Calculation:**

Composite score combining scope readiness and effort readiness:
```
goLiveReadinessScore = (scopeDeployablePct × 0.4) + (effortDeployablePct × 0.6)
```
Effort-weighted more heavily because a few large unfinished modules matter more than many small finished ones.

**Go-Live Classification:**

| Score | Classification | Interpretation |
|-------|---------------|----------------|
| 90–100 | 🟢 Ready | All or nearly all modules complete — go-live viable |
| 70–89 | 🟡 Conditional | Most modules ready, but key gaps remain — go-live with caveats |
| 50–69 | 🟠 Partial | Significant modules incomplete — partial go-live possible |
| < 50 | 🔴 Not Ready | Majority of scope incomplete — go-live not recommended |

**System Ready Sprint Projection:**
If the go-live readiness score never reaches 90 within the iteration scope:
- Compute `projectedSystemReadySprint` by extrapolating the readiness curve
- Flag: "🔴 Full system readiness projected at Sprint {N}, which is {delta} sprints beyond the planned timeline."

#### Step 3.6: Risk Assessment

Evaluate across all modules:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | System ready sprint > last planned sprint | 🔴 Critical | `SYSTEM_READY_BEYOND_TIMELINE` |
| 2 | Any module has no Test tasks | 🔴 Critical | `UNTESTED_MODULE` |
| 3 | Go-live readiness < 50% at final sprint | 🔴 Critical | `GO_LIVE_NOT_VIABLE` |
| 4 | Integration readyGap > 2 sprints for any pair | 🔴 Critical | `INTEGRATION_MISALIGNMENT` |
| 5 | >30% of modules ready only in the last sprint | 🟡 At Risk | `LATE_READINESS_CLUSTER` |
| 6 | Any module lead time > 80% of total sprints | 🟡 At Risk | `LONG_LEAD_TIME` |
| 7 | Testing starts in the same sprint as Dev Complete for >50% of modules | 🟡 At Risk | `COMPRESSED_TESTING` |
| 8 | No demo-ready modules until Sprint 3+ | 🟡 At Risk | `LATE_DEMO_CAPABILITY` |
| 9 | Any module has Integration tasks but no Test tasks after integration | 🟡 At Risk | `UNTESTED_INTEGRATION` |
| 10 | All modules ready before or at the last planned sprint | 🟢 Healthy | `TIMELINE_FEASIBLE` |
| 11 | Go-live readiness ≥ 90% at final sprint | 🟢 Healthy | `GO_LIVE_VIABLE` |
| 12 | Demo-ready modules available from Sprint 1 or 2 | 🟢 Healthy | `EARLY_DEMO_CAPABILITY` |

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
| Integration Categories | {list} |
| Sprints Analyzed | {count} ({date range}) |
| Sprint Indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Readiness Level | {Epic / Feature} |
| Demo-Ready Threshold | {value}% |
| Epic Scope | {Epic IDs or "All"} |
| Modules Analyzed | {count} ({names}) |
| Tasks Analyzed | {count} (Dev: {d}, Test: {t}, Integration: {i}) |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Module Milestone Table

| Epic | Module (Epic/Feature) | Dev Start | Dev Complete | Test Start | Test Complete | Module Ready | Lead Time (sprints) | Overlap | Status |
|------|----------------------|-----------|-------------|-----------|-------------|-------------|--------------------|---------|-|
| {Epic} | {Module} | Sprint {N} | Sprint {N} | Sprint {N} | Sprint {N} | **Sprint {N}** | {N} | {Y/N} ({sprints}) | 🟢/🟡/🔴 |

Sorted by Module Ready sprint (ascending), then by Epic name.

Status:
- 🟢 Module ready within first 60% of sprints
- 🟡 Module ready in sprints 60–90% of timeline
- 🔴 Module ready in last 10% of sprints or beyond timeline
- ⚪ No tasks assigned

---

### Table 2: Readiness Waterfall

| Sprint | Modules Ready This Sprint | Cumulative Ready | Cumulative % | Remaining | Key Remaining Modules |
|--------|--------------------------|-----------------|-------------|-----------|---------------------|
| Sprint {N} | {module1, module2} | {count} | {pct}% | {count} | {module3 (Sprint X), module4 (Sprint Y)} |
| ... | ... | ... | ... | ... | ... |
| **System Ready** | — | **{totalModules}** | **100%** | **0** | — |

Highlight the system-ready sprint row in bold.

---

### Table 3: Demo Readiness per Sprint

| Sprint | Demo-Ready Modules | New This Sprint | Confidence | Suggested Demo Content | Key Message |
|--------|-------------------|----------------|-----------|----------------------|-------------|
| Sprint {N} | {module1} (🟢), {module2} (🟡) | {module1} | High/Med/Low | "{content suggestion}" | "{one-liner}" |

Confidence = overall confidence for the sprint (lowest of individual module confidences).

---

### Table 4: Sprint Review Agenda Suggestions

| Sprint | # | Module | Epic | Demo Type | Content | Confidence |
|--------|---|--------|------|-----------|---------|-----------|
| Sprint {N} | 1 | {module} | {epic} | New Demo / Progress / Completion | "{demo description}" | 🟢/🟡/🔴 |

---

### Table 5: Integration Readiness

| Module | Epic | Integration Tasks | Int. Start | Int. Complete | Dev Complete Before Int.? | Int. Gap (sprints) |
|--------|------|------------------|-----------|-------------|--------------------------|-------------------|
| {module} | {epic} | {count} ({effort} {unit}) | Sprint {N} | Sprint {N} | Yes/No | {N} |

Only includes modules with Integration tasks. Sorted by Integration Start.

---

### Table 6: Cross-Module Integration Points

| # | Module A (Epic) | Module B (Epic) | Type | Ready Gap (sprints) | Simultaneously Ready? | Risk | Recommendation |
|---|----------------|----------------|------|--------------------|--------------------|------|---------------|
| IP-1 | {modA} ({epicA}) | {modB} ({epicB}) | Shared Sprint / Shared Resource / Same-Epic | {N} | Yes/No | 🟢/🟡/🔴 | {action} |

Sorted by Risk descending (High first).

---

### Table 7: Go-Live Readiness Score per Sprint

| Sprint | Modules Ready | Scope Deployable % | Effort Deployable % | Readiness Score | Classification | Key Gaps |
|--------|-------------|-------------------|--------------------|-|-|-|
| Sprint {N} | {count} / {total} | {pct}% | {pct}% | **{score}** | 🟢/🟡/🟠/🔴 | {gap1}, {gap2} |

---

### Table 8: Module Phase Detail

| Module | Epic | Dev Tasks | Dev Effort | Test Tasks | Test Effort | Int. Tasks | Int. Effort | Total Effort | Dev:Test Ratio |
|--------|------|----------|-----------|-----------|------------|-----------|------------|-------------|---------------|

Detailed task-type breakdown per module. Sorted by Epic, then Module.

---

### Table 9: Module Timeline (Sprint Grid)

| Module (Epic) | {Sprint 1} | {Sprint 2} | {Sprint 3} | ... | Ready |
|--------------|-----------|-----------|-----------|-----|-------|
| {Module} ({Epic}) | 🔨 Dev ({effort}) | 🔨 Dev + 🧪 Test ({effort}) | 🧪 Test ({effort}) | ... | Sprint {N} |

Each cell shows active phases: 🔨 Dev, 🧪 Test, 🔗 Integration. Effort in parentheses. Empty = "—".

---

### Table 10: Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | System Ready Beyond Timeline | System ready > last sprint | Sprint {N} | 🔴 / 🟢 |
| 2 | Untested Module | Any module has no Test tasks | {count} modules | 🔴 / 🟢 |
| 3 | Go-Live Not Viable | Readiness < 50% at final sprint | {score} | 🔴 / 🟢 |
| 4 | Integration Misalignment | readyGap > 2 for any pair | {max gap} | 🔴 / 🟢 |
| 5 | Late Readiness Cluster | >30% modules ready in last sprint | {pct}% | 🟡 / 🟢 |
| 6 | Long Lead Time | Any module > 80% of total sprints | {max}% | 🟡 / 🟢 |
| 7 | Compressed Testing | Test starts at Dev Complete for >50% | {pct}% | 🟡 / 🟢 |
| 8 | Late Demo Capability | No demo-ready until Sprint 3+ | Sprint {N} | 🟡 / 🟢 |
| 9 | Untested Integration | Integration without subsequent testing | {count} | 🟡 / 🟢 |
| 10 | Timeline Feasible | All modules ready within timeline | {status} | 🟢 |
| 11 | Go-Live Viable | Readiness ≥ 90% at final sprint | {score} | 🟢 |
| 12 | Early Demo | Demo-ready from Sprint 1–2 | {status} | 🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\readiness-timeline.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: Modules Analyzed | System Ready Sprint | Go-Live Score (final sprint) | Demo-Ready After Sprint 1 | Integration Points | Lead Time (avg) | Sprints Covered | Overall Readiness Classification

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Module Filter**: Multi-select checkboxes — filter by module(s). Default: all selected
- **Phase Filter**: Checkboxes — Dev / Test / Integration. Default: all checked
- **Readiness Status Filter**: Checkboxes — 🟢 Ready / 🟡 Conditional / 🟠 Partial / 🔴 Not Ready. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Module Milestone Timeline**
- **Horizontal bar chart (Gantt-style)**: One row per module
  - Bar spans from Dev Start sprint to Module Ready sprint
  - Bar segments colored by phase: blue = Dev, green = Test, orange = Integration
  - Overlap region (Dev+Test in same sprint) shown as striped/hatched
  - Module Ready marker (diamond or flag) at the end
  - Sprint gridlines as vertical separators
  - Hover tooltip: module, Epic, Dev start/complete, Test start/complete, ready sprint, lead time
- Table below with columns from Table 1

**4. Section: Readiness Waterfall**
- **Stacked area chart / step chart**: X = sprint, Y = cumulative modules ready (%)
  - Fill area under the curve in green gradient
  - System-ready sprint marked with a vertical line and label
  - Individual module-ready markers along the curve
  - Target line at 100% for reference
- **Bar chart**: Modules ready per sprint (non-cumulative)
  - Remaining modules overlaid as gray stacked section
- Table below with columns from Table 2

**5. Section: Demo Readiness**
- **Timeline/card layout**: One card per sprint showing demo-ready modules
  - Card header: Sprint name, demo-ready count, key message
  - Card body: List of demo-ready modules with confidence badges (🟢/🟡/🔴)
  - Card footer: Suggested demo content summary
  - New modules highlighted with a "NEW" badge
- **Cumulative line chart**: Demo-ready modules over sprints
  - Compared against readiness waterfall for visual alignment
- Table below with columns from Tables 3 and 4

**6. Section: Integration Readiness**
- **Network diagram** (or styled HTML connection map):
  - Nodes = modules with Integration tasks (colored by Epic)
  - Edges = cross-module integration points (thickness by risk)
  - Node label = module name + integration sprint
  - Edge label = ready gap
  - If not feasible with Chart.js, use a **matrix heatmap**: Modules (rows) × Modules (columns), cell color = integration risk level
- **Timeline markers**: Integration start/complete markers overlaid on the module timeline from Section 3
- Table below with columns from Tables 5 and 6

**7. Section: Go-Live Readiness Curve**
- **Line chart**: X = sprint, Y = Go-Live Readiness Score (0–100)
  - Solid line for actual/projected readiness score
  - Threshold bands: green zone (≥90), yellow (70–89), orange (50–69), red (<50)
  - Sprint labels on X-axis
  - Diamond markers at each sprint point
  - Hover tooltip: sprint, score, classification, modules ready, key gaps
- **Secondary axis or companion bar chart**: Scope Deployable % and Effort Deployable % per sprint (two bar series)
- Table below with columns from Table 7

**8. Section: Module Phase Detail**
- **Stacked bar chart**: Per module — Dev / Test / Integration effort proportions
  - Color per phase
  - Sorted by total effort descending
  - Hover tooltip: module, Epic, phase, effort, count, percentage
- **Grouped bar chart**: Per module — Dev:Test ratio
  - Highlights modules with low testing proportion
- Table below with columns from Table 8

**9. Section: Module Sprint Grid**
- **Heatmap**: Modules (rows) × Sprints (columns)
  - Cell color by active phase (blue=Dev, green=Test, orange=Integration, striped=overlap)
  - Cell tooltip: module, sprint, phase(s), effort, task count
  - Ready marker (✓) at the module-ready sprint cell
- Table below with columns from Table 9

**10. Section: Sprint Review Planner**
- **Styled agenda cards**: One per sprint
  - Card header: Sprint name, demo-ready count
  - Card body: Ordered agenda items with module name, demo type, content, confidence badge
  - Printable format for direct use in Sprint Review meetings
- Table below with columns from Table 4

**11. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Prioritized recommendation list
- System-ready timeline summary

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
4. Show a "Showing X of Y modules across N sprints" counter that updates with filters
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
- Phase color system consistent throughout: 🔨 Dev = #3498db, 🧪 Test = #27ae60, 🔗 Integration = #e67e22
- Print-friendly: `@media print` styles that expand all sections and hide filters

### Data Embedding

Embed ALL analysis data in a single `const DATA = {...}` object containing:
- `config`: resolved schema configuration from Phase 1
- `moduleMilestones`: per-module milestone records (devStart, devComplete, testStart, testComplete, moduleReady, leadTime, overlap)
- `readinessWaterfall`: per-sprint cumulative readiness (modulesReady, cumulativePct, remaining)
- `demoReadiness`: per-sprint demo-ready modules (modules, confidence, newlyReady, cumulativePct)
- `sprintReviewAgenda`: per-sprint suggested agenda items (order, module, demoType, content, confidence)
- `integrationTimeline`: per-module integration records (intStart, intComplete, gap, devCompleteBeforeInt)
- `integrationPoints`: cross-module integration point records (type, readyGap, risk, recommendation)
- `goLiveReadiness`: per-sprint readiness scores (scopePct, effortPct, score, classification, gaps)
- `modulePhaseDetail`: per-module Dev/Test/Integration effort breakdown
- `moduleSprintGrid`: per-module × per-sprint phase activity data
- `riskAssessment`: 12 risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy." |
| No iteration data on items | Cannot compute milestones; log: "⚠️ No iteration data — readiness timeline requires sprint assignments." and skip analysis. |
| No Assigned To on tasks | Skip shared-resource integration detection; log: "⚠️ No resource assignments — shared-resource integration detection not available." |
| Task type classification < 30% | Cannot distinguish Dev/Test/Integration phases; treat all tasks as Dev; skip phase analysis; log: "⚠️ Task type classification insufficient — all tasks treated as Dev. Phase milestones not available." |
| No Parent links on tasks | Cannot resolve module hierarchy; log: "⚠️ No Parent links — cannot build Epic/Feature hierarchy for readiness analysis." |
| Only 1 module in scope | Skip cross-module integration analysis; produce single module timeline; log: "ℹ️ Single module — cross-module integration analysis not applicable." |
| Only 1 sprint in scope | All milestones collapse to single sprint; skip waterfall; log: "ℹ️ Single sprint — waterfall and trend analysis not applicable." |
| Module has no Test tasks | Module Ready = Dev Complete; flag in risk assessment; log: "ℹ️ {module} has no Test tasks — readiness based on development only." |
| Module has no Dev tasks | Module Ready = Test Complete; log: "ℹ️ {module} has no Dev tasks — readiness based on testing only." |
| No Integration tasks anywhere | Skip integration readiness section; log: "ℹ️ No Integration tasks detected — integration readiness section skipped." |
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
| Readiness level | {Epic / Feature} |
| Modules analyzed | {count} ({names}) |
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
| Integration categories | {list} |
| Dev tasks | {count} ({effort} {unit}) |
| Test tasks | {count} ({effort} {unit}) |
| Integration tasks | {count} ({effort} {unit}) |
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} |
| Demo-ready threshold | {value}% |
| System ready sprint | Sprint {N} |
| Go-live readiness (final sprint) | {score} ({classification}) |
| Modules with no Test tasks | {count} ({names}) |
| Modules with Integration tasks | {count} ({names}) |
| Cross-module integration points | {count} (High: {h}, Medium: {m}, Low: {l}) |
| Average lead time | {value} sprints |
| Modules with phase overlap | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **System Readiness** — "All {moduleCount} modules are projected to be ready by **Sprint {N}** ({date}). This is {within/beyond} the planned timeline. {readinessAssessment}."
2. **Readiness Waterfall** — "Module readiness follows a {pattern} pattern: {earlyCount} modules ready in the first half, {lateCount} in the second half. {waterfallAssessment}."
3. **Lead Time Spread** — "Module lead times range from {min} to {max} sprints (avg: {avg}). The longest-lead module is {moduleName} ({epicName}) at {N} sprints. {leadTimeAssessment}."
4. **Demo Capability** — "Demo-ready modules are available from Sprint {firstDemoSprint}. By Sprint {midSprint}, {pct}% of modules can be demonstrated. {demoAssessment}."
5. **Integration Health** — "{integrationPointCount} cross-module integration points detected. {highRiskCount} have High risk (readyGap > 2 sprints). The most critical gap is between {moduleA} and {moduleB} ({gap} sprints). {integrationAssessment}."
6. **Go-Live Projection** — "Go-live readiness reaches {finalScore} ({classification}) at the final sprint. {goLiveAssessment}."
7. **Top 3 Actions** — "(1) {action1} (expected impact: {impact1}), (2) {action2} (expected impact: {impact2}), (3) {action3} (expected impact: {impact3})."
