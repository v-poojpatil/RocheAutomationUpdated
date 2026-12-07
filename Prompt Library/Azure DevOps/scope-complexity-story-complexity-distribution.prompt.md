---
description: "Scope & Complexity Insights - User Story Complexity Distribution: Process-agnostic analysis of story decomposition patterns, task count and effort distributions, per-Epic complexity ratings, task-type mix classification, and complexity flag detection across any ADO template."
agent: agent
---

<!--
  Prompt ID:    DA-006-U
  Category:     Scope & Complexity Insights
  Tags:         complexity, story-decomposition, task-distribution, effort-analysis, outlier, epic-complexity, task-type-mix, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Scope & Complexity Insights — User Story Complexity Distribution

## Category
Delivery Analytics

## Purpose
Analyze **User Story complexity distribution** based on task decomposition patterns — how stories are broken down into child tasks, the effort distribution across stories, complexity differences by Epic, the task-type mix within each story (simple vs medium vs complex), and detection of **complexity flags** (stories that are candidates for splitting, have high integration risk, or are potentially under-decomposed) — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive task-type detection** — discovers task-type categories from Discipline, Activity, or Title inference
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
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all stories in the specified sprints are included. |
| `complexEffortThreshold` | 10 | Total effort (in detected unit) above which a story is rated Complex and flagged as a splitting candidate. |
| `mediumEffortLower` | 6 | Lower bound for Medium complexity rating. Stories below this are Simple. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for User Story Complexity Distribution.
> List the sprint names separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all work in the sprints)
> - **Complex effort threshold** (optional — default: 10; stories above this effort are flagged for splitting)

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
- **Story-level type** — the execution-level work item (typically User Story or Product Backlog Item)
- **Leaf-level type** — the child task type where effort is tracked (typically Task)
- **Feature-level type** — the mid-level grouping type (typically Feature)
- **Epic-level type** — the top-level parent for scoping (typically Epic)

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

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based).

#### Step 1.6: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  storyLevelType: "{detected type, e.g., User Story}",
  leafLevelType: "{detected type, e.g., Task}",
  featureLevelType: "{detected type, e.g., Feature}",
  epicLevelType: "{detected type, e.g., Epic}",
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
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  epicIds: ["{user-provided Epic IDs or 'All'}"],
  complexEffortThreshold: {value},
  mediumEffortLower: {value}
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Story-Level Work Items

Query all story-level (execution-level) work items across the sprints in `iterationScope`, filtered by the project. If `epicIds` was provided, scope to those Epics only.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration scope, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — story description
- Work Item Type — for classification
- State — current state
- Iteration Path — sprint assignment
- Area Path — component/module
- Parent — for Feature/Epic ancestry mapping

#### Step 2.2: Retrieve Child Tasks for Each Story

For each story retrieved in Step 2.1, retrieve its child work items (leaf-level type). Use the parent-child relationship to discover children.

For each child task, retrieve:
- Title — task description
- Work Item Type — for type validation
- State — current state
- Effort field (as detected in Phase 1) — effort value
- Iteration Path — sprint assignment
- Assigned To — resource identity
- Description — fallback resource/type extraction
- Discipline / Activity / Task Type — if detected in Phase 1 Step 1.4
- Tags — supplementary classification

Cache and deduplicate — a task may appear as a child of a story already retrieved in earlier batches.

#### Step 2.3: Classify Task Types

For each child task, assign a task-type category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.taskTypeSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title (and Description if fetched):
  1. Check Title for keyword match (case-insensitive) using the category patterns from Step 1.4
  2. Check Tags for keyword match
  3. Assign first matching type; default to "Other"

#### Step 2.4: Traverse Hierarchy to Features & Epics

For each story, resolve the parent chain:
- **Feature** — the direct parent (mid-level ancestor). Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain from Feature to the top-level ancestor.

If `epicIds` was provided, discard stories whose resolved Epic ID is not in the list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.5: Build Story-Level Dataset

For each story, assemble:

```
{
  storyId, storyTitle, sprint, sprintIndex, feature, featureId, epic, epicId,
  storyState, areaPath,
  childTaskCount,
  totalEffort,        // sum of child task effort
  taskTypes,          // set of distinct task types among children
  taskTypeCount,      // count of distinct task types
  taskTypeMix,        // comma-separated list of child task types
  tasks: [            // array of child task details
    { taskId, title, effort, taskType, state, resource }
  ]
}
```

---

### PHASE 3: Complexity Distribution Analysis

#### Analysis 3.1: Tasks-per-Story Distribution

Group stories by their child task count and compute:

| Metric | Formula |
|--------|---------|
| **Task Count Bucket** | Number of child tasks (1, 2, 3, 4, 5, 6+) |
| **Story Count** | Number of stories in this bucket |
| **Story %** | (Story Count / Total Stories) × 100 |
| **Avg Effort per Story** | Mean of totalEffort for stories in this bucket |
| **Median Effort per Story** | Median of totalEffort in this bucket |
| **Example Story** | Title (and ID) of one representative story in this bucket |

Generate histogram data for visualization.

Also compute:
- **Overall mean tasks per story** — average child task count across all stories
- **Most common decomposition** — the task count bucket with the most stories
- **Correlation: task count vs effort** — does more tasks = more effort? Compute Pearson correlation coefficient

#### Analysis 3.2: Story Effort Distribution

Compute statistical measures across all stories' total effort:

| Metric | Formula |
|--------|---------|
| **Minimum** | Lowest totalEffort among all stories |
| **Maximum** | Highest totalEffort among all stories |
| **Mean** | Average totalEffort |
| **Median (P50)** | 50th percentile |
| **Standard Deviation** | Spread of totalEffort |
| **Coefficient of Variation** | (StdDev / Mean) × 100 |
| **P25** | 25th percentile |
| **P75** | 75th percentile |
| **P90** | 90th percentile |
| **IQR** | P75 − P25 |

**Outlier Detection:**
- **Upper outliers**: Stories with totalEffort > P90
- **Lower outliers**: Stories with totalEffort < P10 (or totalEffort = 0)

For each outlier, record: storyId, title, effort, epic, sprint, task count, task types.

#### Analysis 3.3: Complexity by Epic

For each Epic containing stories in scope, compute:

| Metric | Formula |
|--------|---------|
| **Story Count** | Number of stories under this Epic |
| **Avg Tasks per Story** | Mean child task count across stories in this Epic |
| **Avg Effort per Story** | Mean totalEffort across stories in this Epic |
| **Median Effort per Story** | Median totalEffort |
| **Max Effort Story** | Story with highest totalEffort (ID, title, effort) |
| **Min Effort Story** | Story with lowest totalEffort (ID, title, effort) |
| **Effort Spread** | StdDev of totalEffort within this Epic |
| **Complexity Rating** | Based on Avg Effort per Story (see below) |

**Complexity Rating:**

| Avg Effort per Story | Rating |
|---------------------|--------|
| < `mediumEffortLower` | 🟢 Simple |
| `mediumEffortLower` – `complexEffortThreshold` | 🟡 Medium |
| > `complexEffortThreshold` | 🔴 Complex |

#### Analysis 3.4: Task Type Mix per Story

Classify each story's complexity by the combination of task types among its children:

**Classification Rules (data-driven):**

1. Identify the distinct task types present among the story's child tasks
2. Classify based on the count and nature of task types:

| Mix Category | Criteria | Complexity |
|-------------|----------|-----------|
| **Simple** | ≤2 distinct task types, no Integration or Development type present | 🟢 Simple |
| **Medium** | 2–3 distinct task types including at least Development or equivalent | 🟡 Medium |
| **Complex** | ≥3 distinct task types including Integration + Development (or equivalents) | 🔴 Complex |
| **Minimal** | Only 1 task type | ⚪ Minimal — potentially under-decomposed |

Compute per mix category:

| Metric | Formula |
|--------|---------|
| **Story Count** | Number of stories in this category |
| **Story %** | (Count / Total) × 100 |
| **Avg Effort** | Mean totalEffort for stories in this category |
| **Avg Task Count** | Mean child task count for stories in this category |

Also compute the **mix distribution per Epic** — which Epics have more complex vs simple stories.

#### Analysis 3.5: Complexity Flags

Detect stories with specific risk patterns:

**Flag 1: Splitting Candidate** — `SPLIT_CANDIDATE`
- Condition: totalEffort > `complexEffortThreshold`
- Risk: Story is too large for a single sprint; estimation uncertainty is high
- Action: Recommend splitting into smaller stories

**Flag 2: High Integration Risk** — `HIGH_INTEGRATION_RISK`
- Condition: taskTypeCount ≥ 4 (story spans 4+ distinct task types)
- Risk: High coordination overhead; cross-skill dependencies increase failure probability
- Action: Review integration plan; ensure all skill types are available in the assigned sprint

**Flag 3: Under-Decomposed** — `UNDER_DECOMPOSED`
- Condition: childTaskCount = 1 (story has only 1 child task)
- Risk: Story may not be adequately broken down; hidden complexity may emerge during execution
- Action: Review with team — does this story need further decomposition?

**Flag 4: Over-Decomposed** — `OVER_DECOMPOSED`
- Condition: childTaskCount ≥ 7 AND average task effort < 2 (many tiny tasks)
- Risk: Excessive granularity increases tracking overhead without adding planning value
- Action: Consider consolidating small tasks

**Flag 5: Zero-Effort Story** — `ZERO_EFFORT`
- Condition: totalEffort = 0 (no effort on any child task)
- Risk: Story has no estimation — cannot be planned or tracked
- Action: Add effort estimates to child tasks

**Flag 6: Effort Outlier** — `EFFORT_OUTLIER`
- Condition: totalEffort > P90 of the effort distribution
- Risk: Significantly larger than typical stories — estimation may be inaccurate
- Action: Review estimates; consider splitting if effort uncertainty is high

For each flagged story, record: storyId, title, sprint, epic, totalEffort, taskCount, taskTypes, flag(s).

A story may have multiple flags simultaneously.

#### Analysis 3.6: Sprint-Level Complexity Profile

For each sprint, compute:

| Metric | Formula |
|--------|---------|
| **Story Count** | Number of stories in this sprint |
| **Avg Effort per Story** | Mean totalEffort |
| **Avg Tasks per Story** | Mean child task count |
| **Simple / Medium / Complex / Minimal** | Count of stories in each mix category |
| **Flagged Stories** | Count of stories with any complexity flag |
| **Sprint Complexity Score** | Weighted: (Simple × 1 + Medium × 2 + Complex × 3) / Total Stories |

**Sprint Complexity Rating:**

| Score | Rating |
|-------|--------|
| < 1.5 | 🟢 Low Complexity Sprint |
| 1.5–2.5 | 🟡 Medium Complexity Sprint |
| > 2.5 | 🔴 High Complexity Sprint |

#### Analysis 3.7: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | > 30% of stories are effort outliers (above P90) | 🔴 Critical | `WIDESPREAD_COMPLEXITY` |
| 2 | Any Epic has Complexity Rating = Complex AND > 5 stories | 🔴 Critical | `COMPLEX_EPIC` |
| 3 | > 20% of stories flagged as `SPLIT_CANDIDATE` | 🔴 Critical | `NEEDS_SPLITTING` |
| 4 | Any sprint has Complexity Score > 2.5 | 🔴 Critical | `HIGH_COMPLEXITY_SPRINT` |
| 5 | > 30% of stories are `UNDER_DECOMPOSED` | 🟡 At Risk | `INSUFFICIENT_DECOMPOSITION` |
| 6 | Any sprint has > 3 stories with `HIGH_INTEGRATION_RISK` | 🟡 At Risk | `INTEGRATION_RISK_CLUSTER` |
| 7 | Effort CV > 80% across stories | 🟡 At Risk | `INCONSISTENT_SIZING` |
| 8 | > 15% of stories are `ZERO_EFFORT` | 🟡 At Risk | `MISSING_ESTIMATES` |
| 9 | > 20% of stories have only 1 task type (Minimal mix) | 🟡 At Risk | `LOW_MIX_DIVERSITY` |
| 10 | All Epics have Complexity Rating ≤ Medium | 🟢 Healthy | `WELL_SIZED` |
| 11 | Effort CV < 40% | 🟢 Healthy | `CONSISTENT_SIZING` |
| 12 | < 10% of stories flagged with any complexity flag | 🟢 Healthy | `CLEAN_DECOMPOSITION` |

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Iteration Scope | {user-provided sprint list} |
| Story-Level Type | {detected type, e.g., User Story} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Task Type Source | {Discipline / Activity / TaskType / Inferred} |
| Task Type Categories | {list with item counts} |
| Sprints Analyzed | {count} ({date range}) |
| Epic Scope | {Epic IDs or "All"} |
| Complex Effort Threshold | {value} {unit} |
| Medium Effort Lower Bound | {value} {unit} |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Tasks-per-Story Distribution

| Task Count | Stories | % of Total | Avg Effort/Story ({Unit}) | Median Effort ({Unit}) | Example Story |
|-----------|---------|-----------|--------------------------|----------------------|--------------|

Bottom row: **Overall** — total stories, mean tasks/story, mean effort.

---

### Table 2: Story Effort Distribution Statistics

| Metric | Value ({Unit}) |
|--------|---------------|
| Minimum | {value} |
| Maximum | {value} |
| Mean | {value} |
| Median (P50) | {value} |
| Standard Deviation | {value} |
| Coefficient of Variation | {value}% |
| P25 | {value} |
| P75 | {value} |
| P90 | {value} |
| IQR (P75 − P25) | {value} |

---

### Table 3: Effort Outlier Stories (> P90)

| Story ID | Title | Sprint | Epic | Total Effort ({Unit}) | Task Count | Task Types | Flags |
|----------|-------|--------|------|----------------------|-----------|-----------|-------|

Sorted by Total Effort descending.

---

### Table 4: Complexity by Epic

| Epic | Stories | Avg Tasks/Story | Avg Effort/Story ({Unit}) | Median Effort ({Unit}) | Max Effort Story | Effort Spread | Complexity Rating |
|------|---------|----------------|--------------------------|----------------------|-----------------|-------------|-------------------|

Sorted by Avg Effort descending.

---

### Table 5: Task Type Mix Distribution

| Mix Category | Complexity | Stories | % of Total | Avg Effort ({Unit}) | Avg Tasks | Typical Task Types |
|-------------|-----------|---------|-----------|--------------------|-----------|--------------------|

---

### Table 6: Task Type Mix by Epic

| Epic | Simple (count/%) | Medium (count/%) | Complex (count/%) | Minimal (count/%) | Dominant Mix |
|------|-----------------|-----------------|------------------|------------------|-------------|

---

### Table 7: Complexity Flags Detail

| Story ID | Title | Sprint | Epic | Effort ({Unit}) | Tasks | Task Types | Flag(s) | Recommended Action |
|----------|-------|--------|------|-----------------|-------|-----------|---------|-------------------|

Sorted by flag severity (SPLIT_CANDIDATE first, then HIGH_INTEGRATION_RISK, etc.).

Recommended actions by flag:
- `SPLIT_CANDIDATE` → "Story effort is {effort} {unit}, exceeding the {threshold} {unit} threshold. Consider splitting into 2–3 smaller stories."
- `HIGH_INTEGRATION_RISK` → "Story spans {N} task types ({types}). High coordination overhead — ensure all required skills are available in {sprint}."
- `UNDER_DECOMPOSED` → "Story has only {N} child task(s). Review with the team — hidden complexity may emerge during execution."
- `OVER_DECOMPOSED` → "Story has {N} tasks averaging {avg} {unit} each. Consider consolidating small tasks to reduce tracking overhead."
- `ZERO_EFFORT` → "Story has no effort estimates on child tasks. Add estimates to enable planning and tracking."
- `EFFORT_OUTLIER` → "Story effort ({effort} {unit}) is above P90 ({p90} {unit}). Verify estimate accuracy and consider splitting."

---

### Table 8: Sprint Complexity Profile

| Sprint | Stories | Avg Effort/Story ({Unit}) | Avg Tasks/Story | Simple | Medium | Complex | Minimal | Flagged | Complexity Score | Rating |
|--------|---------|--------------------------|----------------|--------|--------|---------|---------|---------|-----------------|--------|

---

### Table 9: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `WIDESPREAD_COMPLEXITY` → "{%}% of stories exceed P90 effort. The project has a high proportion of complex stories — review estimation practices and story splitting discipline."
- `COMPLEX_EPIC` → "Epic '{name}' is rated Complex with {N} stories averaging {avg} {unit}. Break down remaining stories into smaller increments."
- `NEEDS_SPLITTING` → "{%}% of stories exceed the {threshold} {unit} threshold. Conduct a backlog refinement session to split large stories."
- `HIGH_COMPLEXITY_SPRINT` → "{sprint} has Complexity Score {score} with {N} Complex stories. Consider redistributing complex stories across sprints to reduce risk."
- `INSUFFICIENT_DECOMPOSITION` → "{%}% of stories have only 1 child task. Review decomposition practices — are stories being broken down adequately?"
- `INTEGRATION_RISK_CLUSTER` → "{sprint} has {N} stories with 4+ task types. High integration coordination needed — ensure cross-skill availability."
- `INCONSISTENT_SIZING` → "Effort CV is {%}% — story sizes vary widely. Improve estimation consistency through reference story comparison."
- `MISSING_ESTIMATES` → "{%}% of stories have zero effort. Estimation coverage must improve for reliable planning."
- `LOW_MIX_DIVERSITY` → "{%}% of stories have only 1 task type. These may be missing required testing, configuration, or integration tasks."
- `WELL_SIZED` → "All Epics have Complexity Rating ≤ Medium. Stories are appropriately sized for sprint delivery."
- `CONSISTENT_SIZING` → "Effort CV is {%}% — story sizes are consistent, enabling reliable velocity-based forecasting."
- `CLEAN_DECOMPOSITION` → "Only {%}% of stories flagged. Decomposition quality is high — continue current practices."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\story-complexity-distribution.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall complexity health badge (🟢🟡🔴)
- Summary KPI cards: Total Stories | Total Tasks | Avg Tasks/Story | Mean Effort/Story ({Unit}) | Median Effort ({Unit}) | Stories Flagged | SPOF Mix Categories | Effort CV (%)

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Complexity Rating Filter**: Checkboxes — 🟢 Simple / 🟡 Medium / 🔴 Complex / ⚪ Minimal. Default: all checked
- **Flag Filter**: Checkboxes per complexity flag type. Default: all checked
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Tasks-per-Story Histogram**
- **Bar chart (histogram)**: X-axis = task count buckets (1, 2, 3, 4, 5, 6+), Y-axis = number of stories
  - Color-coded bars by avg effort (green = low, yellow = medium, red = high)
  - Hover tooltip: story count, avg effort, median effort, example story
- **Overlay line**: Average effort per bucket (secondary Y-axis)
- Table below with columns from Table 1

**4. Section: Story Effort Distribution**
- **Box-and-whisker plot**: Showing min, P25, P50, P75, max with outlier points
- **Histogram**: Effort distribution with bin intervals showing frequency of stories per effort range
  - P90 threshold line marked
  - Outlier stories highlighted as individual dots above the distribution
- **KPI cards**: Mean, Median, StdDev, CV, P90
- Tables below with columns from Tables 2 and 3

**5. Section: Complexity by Epic**
- **Grouped bar chart**: Per-Epic — Avg Tasks/Story and Avg Effort/Story side-by-side
  - Color-coded by complexity rating (green/yellow/red)
  - Threshold lines at `mediumEffortLower` and `complexEffortThreshold`
- **Bubble chart**: Per-Epic — X = Avg Tasks/Story, Y = Avg Effort/Story, Bubble size = Story Count
  - Color by complexity rating
- Table below with columns from Table 4

**6. Section: Task Type Mix Distribution**
- **Donut chart**: Story count by mix category (Simple/Medium/Complex/Minimal)
- **Stacked bar per Epic**: Mix category distribution showing which Epics have more complex stories
- **Sankey-style flow**: Task types → Mix categories → Epics (optional if data is rich enough)
- Tables below with columns from Tables 5 and 6

**7. Section: Complexity Flags**
- **Summary cards**: One card per flag type showing count, avg effort, and severity
  - Color-coded border by severity
- **Searchable/sortable table**: All flagged stories with flag icons, sortable by effort, sprint, epic
  - Multi-flag stories highlighted
  - "Show All" / "Show Flagged Only" toggle
- Table below with columns from Table 7

**8. Section: Sprint Complexity Profile**
- **Stacked bar chart**: Per-sprint story count by mix category (Simple/Medium/Complex/Minimal)
  - Complexity Score line overlay (secondary axis)
  - Sprint rating badge above each bar
- **Radar chart**: Per-sprint profile showing avg effort, avg tasks, flagged %, complexity score on separate axes
- Table below with columns from Table 8

**9. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 9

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
4. Show a "Showing X of Y stories across N sprints" counter that updates with filters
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
- `tasksPerStory`: array of task-count buckets with story count, %, avg/median effort, example
- `effortStats`: min, max, mean, median, stdDev, CV, percentiles (P25, P50, P75, P90), IQR
- `outliers`: array of outlier stories (above P90) with full details
- `epicComplexity`: per-Epic story count, avg tasks/story, avg/median/max effort, rating
- `taskTypeMix`: per-category story count, %, avg effort, avg tasks, typical types
- `mixByEpic`: per-Epic per-category distribution
- `complexityFlags`: array of flagged stories with all flags, details, actions
- `sprintProfile`: per-sprint story count, avg effort, avg tasks, category breakdown, score, rating
- `risks`: array of risk assessment objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, thresholds

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as complexity proxy. Effort-based statistics will reflect counts, not hours." |
| No iteration data on items | Group all under a single "All Sprints" bucket; log: "⚠️ No iteration data — sprint-level complexity profile not available" |
| Stories with no child tasks | Include with childTaskCount = 0 and totalEffort = 0; flag as `ZERO_EFFORT`; log count: "⚠️ {N} stories have no child tasks" |
| Task type classification < 30% | Use single "General" category; skip task-type mix analysis; log: "⚠️ Task type classification insufficient — mix analysis not available" |
| Only 1 story in scope | Report single-story stats; skip distribution analysis; log: "⚠️ Only 1 story — distribution analysis requires multiple stories" |
| Only 1 sprint in scope | Report single-sprint profile; skip cross-sprint comparison; log: "ℹ️ Single sprint — cross-sprint complexity comparison not available" |
| No Parent links on stories | Cannot resolve Feature/Epic; label as "Unknown"; skip Epic complexity; log: "⚠️ No Parent links — Epic-level complexity analysis not available" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no stories | Report empty analysis; log: "ℹ️ No stories found for specified Epic IDs" |
| All stories in Done state | Report historical complexity analysis; all metrics still valid; log: "ℹ️ All stories Done — complexity analysis reflects completed work" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Epic scope | {Epic IDs or "All"} |
| Stories analyzed | {count} |
| Tasks analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} (across tasks) |
| Task type source | {Discipline / Activity / TaskType / Inferred} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Stories with children | {count} ({%}) |
| Stories without children | {count} ({%}) |
| Avg tasks per story | {value} |
| Grand total effort (all stories) | {sum} {unit} |
| Effort CV across stories | {value}% |
| Stories flagged | {count} ({%}) — Split: {N}, Integration Risk: {N}, Under-decomposed: {N}, Over-decomposed: {N}, Zero-effort: {N}, Outlier: {N} |
| Epics analyzed | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Typical Story Shape** — What does a "normal" story look like in this project? "The median story has {N} tasks and {effort} {unit} of effort. The most common decomposition is {N} tasks."
2. **Effort Distribution Health** — How consistent are story sizes? "Effort CV is {%}% — {interpretation}. P90 is {value} {unit}, meaning 10% of stories exceed this threshold."
3. **Most Complex Epic** — Which Epic has the hardest stories? "Epic '{name}' has the highest average effort/story ({avg} {unit}) with {N} stories rated Complex."
4. **Decomposition Quality** — Are stories well-broken-down? "{%}% of stories have only 1 task (under-decomposed) and {%}% have 7+ tasks (over-decomposed)."
5. **Integration Risk** — Where is coordination overhead highest? "{N} stories span 4+ task types. Sprint '{name}' has the highest concentration of complex-mix stories."
6. **Splitting Candidates** — Which stories should be refined? "{N} stories ({%}%) exceed the {threshold} {unit} threshold. Splitting these would reduce estimation uncertainty."
7. **Actionable Recommendations** — Top 5 actions ranked by impact:
   - Story splitting: "Split {N} stories exceeding {threshold} {unit} — start with {storyId} '{title}' ({effort} {unit})"
   - Decomposition review: "Review {N} under-decomposed stories — these likely need further task breakdown"
   - Sprint rebalancing: "Sprint '{name}' has Complexity Score {score} — redistribute complex stories to lighter sprints"
   - Estimation improvement: "Stories in Epic '{name}' have high effort variance (CV {%}%) — use reference stories for calibration"
   - Risk mitigation: "{N} stories with 4+ task types need cross-skill coordination plans before sprint start"
