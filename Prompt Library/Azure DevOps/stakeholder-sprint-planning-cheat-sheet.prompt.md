---
description: "Stakeholder & Executive Reporting - Sprint Planning Cheat Sheet: Process-agnostic per-sprint one-page planning guide with sprint header (dates, effort, capacity utilization), scope delivery table (Epic→Feature→Story→Task hierarchy with effort), resource allocation with role detection and utilization, auto-generated sprint goals from Feature completion, cross-resource dependency and risk identification, descoping and demo prioritization decisions, success criteria with carryover detection, across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SER-003-U
  Category:     Stakeholder & Executive Reporting
  Tags:         sprint, planning, cheat-sheet, one-page, capacity, allocation, goals, dependencies, descoping, demo, carryover, print, stakeholder, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Stakeholder & Executive Reporting — Sprint Planning Cheat Sheet

## Category
Stakeholder & Executive Reporting

## Purpose
Generate a **per-sprint one-page Sprint Planning Cheat Sheet** suitable for sprint planning meetings and print-out. For **each sprint** in scope, produces a **Sprint Header** (dates, duration, planned effort, capacity utilization), a **What's Being Delivered** table (Epic→Feature→Story→Task hierarchy with effort), a **Resource Allocation** table (per-resource role, tasks, effort, utilization, key deliverables), **Auto-Generated Sprint Goals** (top 3 goals derived from Features being completed), **Dependencies & Risks** (cross-resource Dev→Test sequences, high-effort stories, overloaded resources), **Key Decisions** (descoping candidates and demo priorities), and **Success Criteria** (completion targets and carryover analysis) — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test groups
- **One-page-per-sprint output** — concise, print-ready, actionable
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to generate cheat sheets for (e.g., `Sprint 1, Sprint 2, Sprint 3`). One cheat sheet is produced per sprint. User must explicitly provide this value every time. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope. If omitted, all Epics in the specified sprints are included. |
| `capacityPerResourcePerSprint` | 60 | Assumed available capacity per resource per sprint (in effort-field units). Used for utilization calculations. |
| `overloadThresholdPct` | 80 | Utilization percentage above which a resource is flagged as at-risk for overload. Default: 80%. |
| `topGoalsCount` | 3 | Number of auto-generated sprint goals to display. Default: 3. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints** for which to generate Sprint Planning Cheat Sheets.
> List the sprint names separated by commas. One cheat sheet will be produced per sprint.
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope; blank for all Epics in the sprints)
> - **Capacity per resource per sprint** (optional — default: 60 hours)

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
  sprintDurationDays: {days},
  capacityPerResourcePerSprint: {value},
  overloadThresholdPct: {value},
  topGoalsCount: {value},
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

#### Step 2.5: Detect Prior-Sprint Carryover

For each sprint (except the first), identify tasks that may be carried over from the previous sprint:

1. Retrieve leaf-level tasks assigned to the **previous sprint** that are NOT in Done state.
2. Check if those same task IDs (or their parent Stories) appear in the current sprint's assignments.
3. If a task was in the prior sprint and is still not Done AND is reassigned to the current sprint → mark as **carryover**.
4. If a task was in the prior sprint and is still not Done but NOT reassigned → mark as **potential spillover** (incomplete but not explicitly moved).

Record carryover data per sprint:
```
{
  sprint, sprintIndex,
  carryoverTasks: [ { taskId, taskTitle, storyTitle, featureTitle, epicTitle, effort, resource, priorSprint } ],
  carryoverCount,
  carryoverEffort,
  potentialSpilloverTasks: [ ... ],
  potentialSpilloverCount,
  potentialSpilloverEffort
}
```

> **NOTE:** For the first sprint in scope, carryover detection is not possible unless a prior sprint is also available. Log: "ℹ️ Carryover detection not available for first sprint in scope."

#### Step 2.6: Build Aggregated Datasets

**Task-Level Dataset:**
```
{
  taskId, taskTitle, taskType, devOrTest,
  effort, sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, normalizedState, areaPath,
  isCarryover: true/false,
  carryoverFromSprint: "{prior sprint}" or null
}
```

**Per-Sprint Aggregation** (one complete dataset per sprint):

**Sprint Header Data:**
```
{
  sprint, sprintIndex, startDate, endDate, durationDays,
  totalEffort,
  taskCount, storyCount, featureCount, epicCount,
  resourceCount,
  teamCapacity: resourceCount × capacityPerResourcePerSprint,
  capacityUtilizationPct: totalEffort / teamCapacity × 100,
  devEffort, testEffort, devTestRatio,
  carryoverEffort, carryoverCount
}
```

**Sprint Scope (What's Being Delivered):**
For each Epic active in this sprint:
```
{
  epicId, epicTitle,
  features: [
    {
      featureId, featureTitle,
      stories: [
        {
          storyId, storyTitle,
          tasks: [ { taskId, taskTitle, taskType, effort, resource, state } ],
          taskCount, totalEffort
        }
      ],
      storyCount, taskCount, totalEffort
    }
  ],
  featureCount, storyCount, taskCount, totalEffort
}
```

**Sprint Resource Allocation:**
For each resource active in this sprint:
```
{
  resource,
  role,                     // Dev / Test / Mixed (from dominant task type in this sprint)
  taskCount,
  totalEffort,
  utilizationPct: totalEffort / capacityPerResourcePerSprint × 100,
  isOverloaded: utilizationPct > overloadThresholdPct,
  keyDeliverables: [ ...top 3 Features/Stories this resource works on, by effort ],
  epics: [ ...unique Epics ],
  epicCount,
  taskTypes: { "{type}": { count, effort } }
}
```

---

### PHASE 3: Sprint Cheat Sheet Generation

Generate one cheat sheet per sprint. Each cheat sheet contains the following sections.

#### Step 3.1: Sprint Header

For each sprint, compile:

| Field | Value |
|-------|-------|
| **Sprint** | {sprintName} (Sprint {index} of {total}) |
| **Dates** | {startDate} → {endDate} ({durationDays} days) |
| **Planned Effort** | **{totalEffort} {unit}** |
| **Team** | {resourceCount} resources |
| **Capacity** | {teamCapacity} {unit} |
| **Utilization** | **{utilizationPct}%** {trafficLight} |
| **Scope** | {epicCount} Epics · {featureCount} Features · {storyCount} Stories · {taskCount} Tasks |
| **Dev:Test Split** | {devEffort} Dev / {testEffort} Test ({devTestRatio}:1) |
| **Carryover** | {carryoverCount} tasks ({carryoverEffort} {unit}) from {priorSprint} |

Utilization traffic light:
- 🟢 ≤ 80%: Healthy capacity
- 🟡 80–100%: Near capacity
- 🔴 > 100%: Over capacity

#### Step 3.2: What's Being Delivered

Build a hierarchical scope table for this sprint:

| Epic | Feature | Stories | Tasks | Effort ({unit}) |
|------|---------|---------|-------|-----------------|
| **{Epic 1}** | | **{storyCount}** | **{taskCount}** | **{effort}** |
| | ↳ {Feature 1a} | {storyCount} | {taskCount} | {effort} |
| | ↳ {Feature 1b} | {storyCount} | {taskCount} | {effort} |
| **{Epic 2}** | | **{storyCount}** | **{taskCount}** | **{effort}** |
| | ↳ {Feature 2a} | {storyCount} | {taskCount} | {effort} |
| **Sprint Total** | | **{totalStories}** | **{totalTasks}** | **{totalEffort}** |

Grouped by Epic, then by Feature within each Epic. Sorted by effort descending within each Epic.

Epic rows in bold. Features indented with arrow prefix.

#### Step 3.3: Resource Allocation

| Resource | Role | Tasks | Effort ({unit}) | Utilization | Key Deliverables |
|----------|------|-------|-----------------|------------|-----------------|
| {name} | Dev/Test/Mixed | {count} | {effort} | {pct}% {trafficLight} | {Feature1}, {Feature2} |
| ... | ... | ... | ... | ... | ... |
| **Team** | — | **{totalTasks}** | **{totalEffort}** | **{avgPct}%** | — |

Sorted by Utilization descending.

Utilization traffic light:
- 🟢 ≤ 80%: Balanced
- 🟡 80–100%: At Capacity
- 🔴 > 100%: Overloaded

Key Deliverables = top 2–3 Features (by effort) this resource contributes to in this sprint.

#### Step 3.4: Sprint Goals (Auto-Generated)

Generate `topGoalsCount` (default: 3) sprint goals derived from the data.

**Goal Generation Logic:**

1. **Feature Completion Goals**: Identify Features where **all** tasks are scheduled in this sprint or earlier sprints (i.e., this sprint is the last sprint for the Feature). These Features are expected to complete this sprint.
   - Goal: "Complete **{FeatureTitle}** for {EpicTitle}"

2. **Feature Progress Goals**: Identify Features with the highest effort concentration in this sprint (most effort relative to the Feature's total effort across all sprints).
   - Goal: "Advance **{FeatureTitle}** ({pct}% of Feature effort in this sprint)"

3. **Testing Milestone Goals**: Identify Features/Epics with significant testing effort in this sprint.
   - Goal: "Validate **{FeatureTitle}** — {testTaskCount} test tasks ({testEffort} {unit})"

4. **Carryover Resolution Goals** (if carryover exists):
   - Goal: "Resolve carryover: Complete {carryoverCount} tasks ({carryoverEffort} {unit}) from {priorSprint}"

**Ranking:**
- Feature Completion goals rank highest (finishing something is the top priority)
- Carryover Resolution goals rank second (clearing debt)
- Feature Progress goals rank by effort concentration
- Testing Milestone goals rank by test effort

Select the top `topGoalsCount` goals. Format as a numbered list:

```
🎯 Sprint Goals:
1. Complete **{Feature X}** for {Epic Y}
2. Advance **{Feature A}** (65% of Feature effort in this sprint)
3. Resolve carryover: Complete 3 tasks (12h) from Sprint 2
```

#### Step 3.5: Dependencies & Risks

Analyze the sprint for dependencies and risks.

**Step 3.5.1: Cross-Resource Dependencies (Dev → Test)**

For each Story in this sprint, check if it has both Dev and Test tasks:
- If a Story has Dev tasks assigned to Resource A and Test tasks assigned to Resource B → flag as a **cross-resource dependency**
- The Test tasks cannot start until Dev tasks are complete (implicit sequencing)

```
{
  storyId, storyTitle, featureTitle, epicTitle,
  devResource, devTaskCount, devEffort,
  testResource, testTaskCount, testEffort,
  dependencyType: "Dev → Test Handoff",
  risk: "Low" | "Medium" | "High"
}
```

Risk level:
- **High**: Dev effort > 50% of the resource's sprint capacity → Dev may not finish in time for Test
- **Medium**: Dev and Test assigned to same resource → sequencing is implicit but manageable
- **Low**: Dev effort is small relative to capacity → likely completes early enough for Test

**Step 3.5.2: High-Effort Stories (Scope Risk)**

Identify Stories with effort above the sprint median + 1 standard deviation:
```
{
  storyId, storyTitle, featureTitle, epicTitle,
  effort, effortPct,  // % of sprint total
  taskCount,
  resource,
  risk: "Scope risk — single story consumes {pct}% of sprint effort"
}
```

**Step 3.5.3: Overloaded Resources**

List resources with utilization > `overloadThresholdPct`:
```
{
  resource, utilization, effort, capacity,
  overloadAmount: effort − capacity,
  suggestion: "Consider moving {N} tasks ({effort} {unit}) to {underloadedResource}"
}
```

**Step 3.5.4: Epic Context Switching**

Flag resources working on ≥ 3 Epics in this sprint:
```
{
  resource, epicCount, epics: [ ...names ],
  risk: "Context switching across {N} Epics may reduce productivity"
}
```

**Combined Risk Summary** (max 5 items, sorted by severity):

| # | Risk | Impact | Affected | Severity |
|---|------|--------|---------|---------|
| 1 | {description} | {impact} | {resource/story/feature} | 🔴/🟡 |

#### Step 3.6: Key Decisions for Sprint Planning Meeting

Generate data-driven decision points for the planning meeting.

**Decision Generation Rules:**

| Trigger Condition | Decision |
|-------------------|----------|
| Sprint utilization > 100% | "**Descope needed**: Sprint is at {pct}% capacity. Consider removing {lowestPriorityFeature} ({effort} {unit}) to bring utilization to ~{targetPct}%." |
| Any resource > 100% utilization | "**Rebalance {resource}**: At {pct}% utilization. Move {N} tasks to {underloadedResource} (currently at {pct}%)." |
| Feature completing this sprint | "**Demo priority**: {Feature} for {Epic} completes this sprint — prioritize for Sprint Review demo." |
| Carryover > 20% of sprint effort | "**Carryover resolution**: {carryoverPct}% of sprint effort is carryover. Prioritize completion of carried-over items before new work." |
| Story with > 25% of sprint effort | "**Risk mitigation**: {Story} consumes {pct}% of sprint effort. Break into smaller deliverables or assign additional resources." |
| Dev:Test ratio > 5:1 in this sprint | "**Testing gap**: Dev:Test ratio is {ratio}:1. Consider adding test tasks or deferring some dev work to next sprint." |

Generate maximum **5 decisions**, prioritized by impact.

If no triggers: "✅ No critical decisions — sprint plan looks balanced."

#### Step 3.7: Success Criteria

Define measurable success criteria for the sprint.

**Auto-Generated Success Criteria:**

1. **Scope Completion**: "All {taskCount} tasks for {featureCount} scheduled Features completed"
2. **Testing Sign-off**: "All {testTaskCount} test tasks executed and signed off ({testEffort} {unit})"
3. **Carryover Target**:
   - If this sprint has carryover: "Resolve all {carryoverCount} carryover tasks from {priorSprint}"
   - If this sprint has no carryover: "Zero carryover — all tasks completed within sprint"
4. **Feature Completion** (if any Feature completes this sprint): "{featureCompletionCount} Feature(s) reach Done state: {featureNames}"
5. **Utilization Target**: "Team utilization stays within 70–90% range (planned: {pct}%)"

Format:
```
✅ Success Criteria:
☐ All {taskCount} tasks completed
☐ {testTaskCount} test tasks signed off
☐ {carryoverTarget}
☐ {featureCompletionTarget}
☐ Utilization within 70–90%
```

#### Step 3.8: Risk Assessment (Per Sprint)

Evaluate for each sprint:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Sprint utilization > 120% | 🔴 Critical | `SEVERELY_OVERLOADED` |
| 2 | Any resource > 130% utilization | 🔴 Critical | `RESOURCE_BOTTLENECK` |
| 3 | Carryover > 30% of sprint effort | 🔴 Critical | `HEAVY_CARRYOVER` |
| 4 | No test tasks in sprint | 🔴 Critical | `NO_TESTING` |
| 5 | Sprint utilization 100–120% | 🟡 At Risk | `OVER_CAPACITY` |
| 6 | Any resource at > 80% utilization | 🟡 At Risk | `RESOURCE_AT_CAPACITY` |
| 7 | Dev:Test ratio > 5:1 | 🟡 At Risk | `TESTING_GAP` |
| 8 | >2 cross-resource Dev→Test dependencies | 🟡 At Risk | `DEPENDENCY_CHAIN` |
| 9 | Any resource working on ≥3 Epics | 🟡 At Risk | `CONTEXT_SWITCHING` |
| 10 | Sprint utilization 70–100% | 🟢 Healthy | `BALANCED_LOAD` |
| 11 | All resources ≤ 80% utilization | 🟢 Healthy | `TEAM_BALANCED` |
| 12 | Zero carryover | 🟢 Healthy | `CLEAN_START` |

---

## Output Format

> **PRIMARY OUTPUT**: Generate **one complete cheat sheet per sprint**, clearly separated. Each cheat sheet should be self-contained and formatted to fit approximately one printed page.

### Schema Summary (Once — Before All Cheat Sheets)

| Setting | Value |
|---------|-------|
| Project | {projectName} ({orgName}) |
| Iteration Scope | {sprint list} — {count} cheat sheets |
| Effort Field | {field} ({unit}) |
| Task Type Source | {source} |
| Sprint Duration | {days} days per sprint |
| Team | {resourceCount} resources |
| Capacity per Resource | {capacity} {unit} per sprint |
| Overload Threshold | {value}% |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### ═══════════════════════════════════════════
### SPRINT {N} CHEAT SHEET
### ═══════════════════════════════════════════

*Repeat the following sections for each sprint in `iterationScope`.*

---

#### 📋 Sprint Header (Table 1 — per sprint)

| Field | Value |
|-------|-------|
| **Sprint** | {name} ({index}/{total}) |
| **Dates** | {start} → {end} ({days} days) |
| **Planned Effort** | **{effort} {unit}** |
| **Team** | {resourceCount} resources |
| **Utilization** | **{pct}%** {🟢/🟡/🔴} |
| **Scope** | {epicCount} Epics · {featureCount} Features · {storyCount} Stories · {taskCount} Tasks |
| **Dev:Test** | {devEffort} / {testEffort} ({ratio}:1) |
| **Carryover** | {count} tasks ({effort} {unit}) |

---

#### 📦 What's Being Delivered (Table 2 — per sprint)

| Epic | Feature | Stories | Tasks | Effort ({unit}) |
|------|---------|---------|-------|-----------------|
| **{Epic}** | | **{n}** | **{n}** | **{effort}** |
| | ↳ {Feature} | {n} | {n} | {effort} |
| **Total** | | **{n}** | **{n}** | **{effort}** |

---

#### 👥 Resource Allocation (Table 3 — per sprint)

| Resource | Role | Tasks | Effort ({unit}) | Utilization | Key Deliverables |
|----------|------|-------|-----------------|------------|-----------------|
| {name} | {role} | {n} | {effort} | {pct}% {🟢/🟡/🔴} | {deliverables} |
| **Team** | — | **{n}** | **{effort}** | **{pct}%** | — |

---

#### 🎯 Sprint Goals (auto-generated)

1. {Goal 1}
2. {Goal 2}
3. {Goal 3}

---

#### ⚠️ Dependencies & Risks (Table 4 — per sprint)

| # | Risk | Impact | Affected | Severity |
|---|------|--------|---------|---------|
| 1 | {description} | {impact} | {who/what} | 🔴/🟡 |

If no risks: "✅ No significant dependencies or risks identified."

---

#### 🔑 Key Decisions (Table 5 — per sprint)

| # | Decision | Context | Recommended Action |
|---|----------|---------|-------------------|
| 1 | {title} | {data} | {action} |

If no decisions: "✅ No critical decisions — sprint plan is balanced."

---

#### ✅ Success Criteria

```
☐ All {taskCount} tasks completed
☐ {testTaskCount} test tasks signed off
☐ {carryoverCriteria}
☐ {featureCompletionCriteria}
☐ Utilization within 70–90%
```

---

#### Risk Assessment (Table 6 — per sprint)

| # | Indicator | Value | Status |
|---|-----------|-------|--------|
| 1–12 | {indicators per Step 3.8} | {value} | 🔴/🟡/🟢 |

---

### Cross-Sprint Summary (After All Cheat Sheets)

#### Table 7: Sprint Comparison Overview

| Metric | {Sprint 1} | {Sprint 2} | {Sprint 3} | ... | Trend |
|--------|-----------|-----------|-----------|-----|-------|
| Planned Effort | {effort} | {effort} | {effort} | ... | ↑/↓/→ |
| Utilization % | {pct}% | {pct}% | {pct}% | ... | ↑/↓/→ |
| Task Count | {n} | {n} | {n} | ... | ↑/↓/→ |
| Feature Count | {n} | {n} | {n} | ... | |
| Carryover | {effort} | {effort} | {effort} | ... | ↑/↓/→ |
| Risk Count | {n} | {n} | {n} | ... | |
| Status | 🟢/🟡/🔴 | 🟢/🟡/🔴 | 🟢/🟡/🔴 | ... | |

#### Table 8: Resource Utilization Across Sprints

| Resource | {Sprint 1} Util. | {Sprint 2} Util. | ... | Avg | Max | Risk |
|----------|-----------------|-----------------|-----|-----|-----|------|
| {name} | {pct}% | {pct}% | ... | {avg}% | {max}% | 🟢/🟡/🔴 |

#### Table 9: Feature Delivery Schedule

| Feature | Epic | Sprints Active | First Sprint | Last Sprint | Effort ({unit}) | Completing Sprint |
|---------|------|---------------|-------------|------------|----------------|------------------|
| {feature} | {epic} | {list} | Sprint {N} | Sprint {N} | {effort} | Sprint {N} / Ongoing |

Sorted by Completing Sprint ascending.

#### Table 10: Overall Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | Any sprint > 120% utilized | {status} | {max}% | 🔴 / 🟢 |
| 2 | Any resource > 130% in any sprint | {status} | {max}% | 🔴 / 🟢 |
| 3 | Cumulative carryover increasing | {trend} | {count} | 🔴 / 🟢 |
| 4 | Any sprint with no testing | {count} sprints | {names} | 🔴 / 🟢 |
| 5 | Utilization trend increasing | {trend} | {direction} | 🟡 / 🟢 |
| 6 | Resource imbalance (Gini > 0.3) | Any sprint | {max gini} | 🟡 / 🟢 |
| 7 | Dev:Test ratio > 4:1 in any sprint | {count} sprints | {max ratio} | 🟡 / 🟢 |
| 8 | Context switching (≥3 Epics) in any sprint | {count} resources | {names} | 🟡 / 🟢 |
| 9 | >3 cross-resource dependencies in any sprint | {max count} | {sprint} | 🟡 / 🟢 |
| 10 | All sprints within 70–100% utilization | {status} | — | 🟢 |
| 11 | Zero carryover across all sprints | {status} | — | 🟢 |
| 12 | Balanced resource utilization across sprints | {status} | — | 🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\sprint-planning-cheat-sheets.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: Sprints Covered | Total Planned Effort | Team Size | Avg Utilization % | Total Features | Total Carryover | Overloaded Sprints | Overall Status

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **Risk Severity Filter**: Checkboxes — 🔴 Critical / 🟡 At Risk / 🟢 Healthy. Default: all checked
- **Role Filter**: Checkboxes — Dev / Test / Mixed. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Sprint Selector / Tabs**
- **Tab bar or card selector**: One tab/card per sprint
  - Click a sprint tab to view that sprint's full cheat sheet below
  - Active sprint tab highlighted
  - Each tab shows sprint name + utilization badge (🟢/🟡/🔴)
- **"All Sprints" tab**: Shows the cross-sprint comparison view

**4. Section: Sprint Header (per selected sprint)**
- Large KPI cards: Planned Effort, Utilization %, Task Count, Resource Count, Carryover
- **Utilization gauge**: Radial gauge showing capacity utilization with color zones
- **Effort breakdown donut**: Dev / Test effort split

**5. Section: What's Being Delivered (per selected sprint)**
- **Treemap chart**: Epics as large rectangles, Features as nested rectangles
  - Size = effort, color by Epic
  - Hover tooltip: Epic, Feature, stories, tasks, effort
- **Stacked bar**: Per Epic — effort by Feature
- Table below with columns from Table 2

**6. Section: Resource Allocation (per selected sprint)**
- **Horizontal bar chart**: One bar per resource showing utilization %
  - Bar color by risk (green ≤80%, yellow 80–100%, red >100%)
  - Capacity line at 100%
  - Overload threshold line at `overloadThresholdPct`%
- **Stacked bar**: Per resource — effort by Epic (shows context switching)
- Table below with columns from Table 3

**7. Section: Sprint Goals & Success Criteria (per selected sprint)**
- **Styled goal cards**: Top 3 goals as priority-numbered cards
  - Goal type badge (Completion / Progress / Testing / Carryover)
  - Supporting data
- **Checklist**: Interactive success criteria (visual only — checkboxes for print use)

**8. Section: Dependencies & Risks (per selected sprint)**
- **Risk cards**: Severity-colored cards for each risk
  - Card header: Risk type, severity badge
  - Card body: Description, affected resource/story, impact
- **Dependency flow** (simplified): Dev → Test handoff arrows between resources
  - Resource nodes, story labels on edges
- Table below with columns from Table 4

**9. Section: Key Decisions (per selected sprint)**
- **Decision cards**: Styled actionable cards
  - Card header: Decision title
  - Card body: Context with supporting data
  - Card footer: Recommended action
- Table below with columns from Table 5

**10. Section: Cross-Sprint Comparison (visible in "All Sprints" view)**
- **Grouped bar chart**: Per sprint — Planned Effort, with utilization % as overlaid line
- **Heatmap**: Resources (rows) × Sprints (columns), cell color = utilization %
  - Highlights overloaded cells in red
- **Stacked area chart**: Sprint-over-sprint cumulative effort by Epic
- Tables below with columns from Tables 7 and 8

**11. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Cross-sprint trend observations
- Actionable recommendations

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
4. Show a "Viewing Sprint {N} — {taskCount} tasks, {effort} {unit}" counter
5. Include a "Reset Filters" button to restore defaults
6. Persist filter state in the URL hash (so refreshing keeps filters)
```

### Styling Requirements
- Clean, professional, **print-optimized** design
- Responsive layout (works on 1024px+ screens)
- Sticky header with filter bar and sprint tab selector
- Collapsible sections (click section header to expand/collapse)
- Hover effects on table rows and chart elements
- Smooth transitions on tab/filter changes
- **One-page print layout**: `@media print` styles that render each sprint cheat sheet on approximately one page with page breaks between sprints
- Print-friendly: Hide filters, expand relevant sections, use print-safe colors

### Chart Rendering Requirements
Every Chart.js chart in the dashboard **must** include:
- **Chart title** — descriptive title above the chart
- **Axis labels** — labeled x-axis and y-axis with units where applicable
- **Legend** — visible legend identifying each data series
- **Tooltips** — interactive tooltips showing exact values on hover
- **Color scheme** — consistent color palette across all charts; use `borderColor` and `backgroundColor` on datasets
- **Data validation** — chart data arrays must match the corresponding source metrics table; no fabricated data points

### Data Embedding

Embed ALL analysis data in a single `const DATA = {...}` object containing:
- `config`: resolved schema configuration from Phase 1
- `sprints`: array of per-sprint cheat sheet data objects, each containing:
  - `header`: sprint header metrics (effort, utilization, scope counts, carryover)
  - `scope`: hierarchical scope data (Epic→Feature→Story→Task with effort)
  - `resourceAllocation`: per-resource records (role, tasks, effort, utilization, deliverables)
  - `goals`: auto-generated sprint goals (ranked)
  - `dependencies`: cross-resource dependency records
  - `risks`: risk records (description, impact, severity)
  - `decisions`: decision records (title, context, action)
  - `successCriteria`: criteria list
  - `riskAssessment`: 12 risk indicator evaluations
- `crossSprintComparison`: sprint-over-sprint metrics comparison
- `resourceAcrossSprints`: per-resource utilization across all sprints
- `featureSchedule`: per-Feature sprint activity and completion schedule
- `overallRiskAssessment`: 12 cross-sprint risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy." Adjust utilization to use task counts. |
| No iteration data on items | Cannot generate per-sprint cheat sheets; log: "⚠️ No iteration data — sprint-based analysis requires sprint assignments." and skip analysis. |
| No Assigned To on tasks | Skip resource allocation and cross-resource dependencies; log: "⚠️ No resource assignments — resource analysis not available." |
| Task type classification < 30% | Skip Dev:Test ratio and Dev→Test dependency detection; log: "⚠️ Task type classification insufficient — Dev:Test analysis not available." |
| No Parent links on tasks | Cannot resolve hierarchy; show flat task list per sprint; log: "⚠️ No Parent links — scope hierarchy not available." |
| Only 1 sprint in scope | Generate single cheat sheet; skip cross-sprint comparison; log: "ℹ️ Single sprint — cross-sprint comparison not applicable." |
| Only 1 resource | Skip resource rebalancing suggestions; log: "ℹ️ Single resource — resource rebalancing not applicable." |
| Sprint has 0 tasks | Generate empty cheat sheet with "No work items assigned"; log: "ℹ️ {sprint} has no tasks assigned." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo." |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs." |
| Carryover detection not possible (first sprint) | Skip carryover section; log: "ℹ️ Carryover detection not available for first sprint in scope." |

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
| Capacity per resource per sprint | {value} {unit} |
| Overload threshold | {value}% |
| Total carryover tasks | {count} ({effort} {unit}) |
| Sprints with carryover | {count} ({names}) |
| Cross-resource dependencies | {count} across all sprints |
| Overloaded sprints (>100%) | {count} ({names}) |
| Overloaded resources (any sprint) | {count} ({names}) |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all cheat sheets and cross-sprint tables, provide:

1. **Sprint Loading** — "Across {sprintCount} sprints, average utilization is {avgPct}% ({assessment}). {overloadedCount} sprints exceed 100% capacity. {loadingAssessment}."
2. **Carryover Trend** — "Carryover {increases/decreases/stable} across sprints: {sprint1Carryover} → {lastSprintCarryover}. {carryoverAssessment}."
3. **Resource Balance** — "{overloadedResourceCount} resources are overloaded in at least one sprint. The most consistently overloaded is {resource} (avg {pct}%). {resourceAssessment}."
4. **Scope Distribution** — "Effort is {balanced/front-loaded/back-loaded} across sprints. Sprint {heaviestSprint} has the highest load ({effort} {unit}, {pct}% of total). {scopeAssessment}."
5. **Dev:Test Balance** — "Overall Dev:Test ratio is {ratio}:1. {testAssessment}. Sprint {worstSprint} has the worst ratio at {worstRatio}:1."
6. **Feature Delivery** — "{completingFeatureCount} Features complete within the timeline. {ongoingFeatureCount} span the full duration. {deliveryAssessment}."
7. **Top 3 Actions** — "(1) {action1} (sprint {N}, expected impact: {impact1}), (2) {action2} (sprint {N}, expected impact: {impact2}), (3) {action3} (sprint {N}, expected impact: {impact3})."
