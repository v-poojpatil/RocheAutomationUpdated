---
description: "Scope & Complexity Insights - High-Effort Outlier Stories: Process-agnostic statistical outlier detection on story effort, root cause classification (task-type diversity, high individual estimates, excessive task count), splitting recommendations, and sprint/resource/critical-path risk assessment across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SCI-003-U
  Category:     Scope & Complexity Insights
  Tags:         outlier, high-effort, story-splitting, risk, scope, statistical, deviation, sprint-planning, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Scope & Complexity Insights — High-Effort Outlier Stories

## Category
Scope Complexity Analysis

## Purpose
Identify **high-effort outlier stories** that warrant review for scope splitting or risk mitigation — using statistical outlier detection (mean + 1.5σ and P90 thresholds), root cause classification explaining **why** each story is an outlier (task-type diversity, high individual task estimates, excessive task count), actionable **splitting recommendations** for over-sized stories, and a multi-dimensional **risk assessment** covering sprint timing, resource bottlenecks, and critical-path exposure — across **any Azure DevOps process template** without requiring structural changes.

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
| `outlierSigmaMultiplier` | 1.5 | Standard-deviation multiplier for statistical outlier threshold (effort > mean + N × σ). |
| `splitEffortThreshold` | 10 | Effort threshold (in detected unit) above which a story with 4+ tasks is recommended for splitting. |
| `topN` | 20 | Number of top outlier stories to show in the detail table. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for High-Effort Outlier Story detection.
> List the sprint names separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all work in the sprints)
> - **Outlier sigma multiplier** (optional — default: 1.5; stories above mean + N × σ are flagged)
> - **Split effort threshold** (optional — default: 10; stories above this with 4+ tasks get splitting recommendations)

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

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based). Identify the **latest sprint** (highest index) — stories in the latest sprint carry the highest timing risk.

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
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  latestSprint: "{sprint name}",
  totalSprintCount: {count},
  epicIds: ["{user-provided Epic IDs or 'All'}"],
  outlierSigmaMultiplier: {value},
  splitEffortThreshold: {value},
  topN: {value}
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
- Assigned To — story owner (for resource bottleneck detection)
- Parent — for Feature/Epic ancestry mapping
- Tags — supplementary classification

#### Step 2.2: Retrieve Child Tasks for Each Story

For each story retrieved in Step 2.1, retrieve its child work items (leaf-level type). Use the parent-child relationship to discover children.

For each child task, retrieve:
- Title — task description
- Work Item Type — for type validation
- State — current state
- Effort field (as detected in Phase 1) — effort value
- Iteration Path — sprint assignment
- Assigned To — resource identity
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

#### Step 2.5: Retrieve Epic & Feature Metadata

For each unique Epic and Feature discovered, fetch:
- Title — display name
- Work Item Type — for type confirmation
- State — current state

This provides display context for tables and charts.

#### Step 2.6: Build Story-Level Dataset

For each story, assemble:

```
{
  storyId, storyTitle, sprint, sprintIndex,
  feature, featureId, featureTitle,
  epic, epicId, epicTitle,
  storyState, areaPath, assignedTo,
  childTaskCount,
  totalEffort,           // sum of child task effort
  taskTypes,             // set of distinct task types among children
  taskTypeCount,         // count of distinct task types
  taskTypeMix,           // comma-separated list of child task types
  avgEffortPerTask,      // totalEffort / childTaskCount
  maxTaskEffort,         // highest single task effort
  resources,             // set of distinct resources across child tasks
  resourceCount,         // count of distinct resources
  tasks: [
    { taskId, title, effort, taskType, state, resource }
  ]
}
```

---

### PHASE 3: Statistical Outlier Detection & Analysis

#### Analysis 3.1: Effort Distribution Statistics

Compute statistical measures across all stories' total effort:

| Metric | Formula |
|--------|---------|
| **Count** | Total number of stories |
| **Mean** | Average totalEffort |
| **Median (P50)** | 50th percentile |
| **Standard Deviation (σ)** | Spread of totalEffort |
| **Coefficient of Variation** | (σ / Mean) × 100 |
| **P10** | 10th percentile |
| **P25** | 25th percentile |
| **P75** | 75th percentile |
| **P90** | 90th percentile |
| **IQR** | P75 − P25 |
| **Sigma Threshold** | Mean + (outlierSigmaMultiplier × σ) |

#### Analysis 3.2: Outlier Detection

Apply two independent outlier detection methods and combine results:

**Method A — Statistical (Mean + Nσ):**
- Threshold = Mean + (`outlierSigmaMultiplier` × σ)
- Flag every story with totalEffort > threshold
- Record `deviationFromMean` = (totalEffort − Mean) / σ — how many σ above the mean

**Method B — Percentile (P90+):**
- Flag every story with totalEffort ≥ P90
- Record `percentileRank` for each story — where it falls in the distribution (0–100)

**Combined Outlier Classification:**

| Classification | Criteria | Severity |
|---------------|----------|----------|
| **Extreme Outlier** | Flagged by BOTH methods (above sigma threshold AND above P90) | 🔴 Critical |
| **Sigma Outlier** | Flagged by Method A only (above sigma threshold, below P90) | 🟡 High |
| **Percentile Outlier** | Flagged by Method B only (above P90, below sigma threshold) | 🟡 High |
| **Normal** | Not flagged by either method | 🟢 Normal |

Rank all outlier stories by totalEffort descending. Select the top `topN` for the detail table.

Also compute:
- **Outlier count**: Total stories flagged by at least one method
- **Outlier %**: (Outlier count / Total stories) × 100
- **Outlier effort share**: Sum of outlier effort / Total effort × 100 — what % of total effort is concentrated in outliers

#### Analysis 3.3: Root Cause Classification

For each outlier story, classify **why** it is an outlier by evaluating three root cause factors:

**Factor 1 — Task-Type Diversity** (`MULTI_TYPE`)
- Condition: taskTypeCount ≥ 3 (story spans 3+ distinct task types)
- Severity: Higher when taskTypeCount ≥ 4 (e.g., Configuration + Development + Integration + Testing)
- Impact: Cross-skill coordination overhead; each additional type adds integration complexity
- Measure: taskTypeCount and taskTypeMix list

**Factor 2 — High Individual Task Estimates** (`HIGH_TASK_EFFORT`)
- Condition: maxTaskEffort > 2 × overall average task effort across all stories
- Also flag if avgEffortPerTask > overall average task effort × 1.5
- Impact: Individual tasks are larger than typical — each task itself may need decomposition
- Measure: maxTaskEffort, avgEffortPerTask, comparison to overall avg task effort

**Factor 3 — Excessive Task Count** (`MANY_TASKS`)
- Condition: childTaskCount > overall mean tasks/story + 1σ of tasks/story
- Impact: More tasks than a typical story — the story covers too much scope
- Measure: childTaskCount, comparison to mean tasks/story

Compute the overall average task effort and mean tasks/story (with σ) across all stories for comparison.

A story may have **multiple root causes** simultaneously. For each outlier, record which factors apply and their specific values.

**Root Cause Summary:**
- Count how many outliers have each root cause
- Which root cause is most prevalent? (most common driver of high effort)
- How many outliers have 2+ root causes? (compounding complexity)

#### Analysis 3.4: Splitting Recommendations

For each outlier story, generate actionable splitting recommendations:

**Rule 1 — Size-based Split** (`SPLIT_BY_SIZE`)
- Condition: childTaskCount ≥ 4 AND totalEffort > `splitEffortThreshold`
- Recommendation: "Split into {ceil(totalEffort / splitEffortThreshold)} stories of ~{splitEffortThreshold} {unit} each."
- Suggested split approach: Group tasks by task type — each type becomes a separate story

**Rule 2 — Integration Decoupling** (`DECOUPLE_INTEGRATION`)
- Condition: taskTypes includes Integration (or equivalent detected type)
- Recommendation: "Decouple Integration tasks ({integrationEffort} {unit}, {integrationTaskCount} tasks) into a separate story. Remaining effort: {remainingEffort} {unit}."
- Benefit: Reduces coordination complexity; integration can be scheduled independently

**Rule 3 — Task-Type Separation** (`SPLIT_BY_TYPE`)
- Condition: taskTypeCount ≥ 4
- Recommendation: "Story spans {taskTypeCount} task types ({taskTypeMix}). Consider splitting by discipline — create separate stories for each major task type."
- Suggested grouping: Group tasks by task type, estimate effort per group

**Rule 4 — High-Task Decomposition** (`DECOMPOSE_LARGE_TASKS`)
- Condition: maxTaskEffort > 2 × overall average task effort AND childTaskCount ≤ 3
- Recommendation: "Story has {childTaskCount} tasks but one task alone is {maxTaskEffort} {unit}. Decompose the largest task into subtasks, then split the story."

For each story, apply all matching rules. If multiple rules apply, list them in priority order (Rule 1 → Rule 2 → Rule 3 → Rule 4).

**Splitting Impact Estimate:**
- For each recommended split, estimate the post-split story effort range
- Calculate: if all recommended splits were applied, how would the effort distribution change? (new mean, new σ, new outlier count)

#### Analysis 3.5: Risk Assessment

Evaluate each outlier story across three risk dimensions:

**Dimension 1 — Sprint Timing Risk** (`LATE_SPRINT_RISK`)

| Condition | Risk Level |
|-----------|-----------|
| Outlier story in the latest sprint (highest index) | 🔴 Critical — late + complex = highest schedule risk |
| Outlier story in the second-to-last sprint | 🟡 High — limited recovery time |
| Outlier story in earlier sprints | 🟢 Low — time buffer exists for mitigation |

**Dimension 2 — Resource Bottleneck Risk** (`RESOURCE_BOTTLENECK`)

| Condition | Risk Level |
|-----------|-----------|
| All tasks assigned to a single resource | 🔴 Critical — single point of failure; no parallelization possible |
| Tasks assigned to 2 resources but one has >70% effort | 🟡 High — concentration risk |
| Tasks distributed across 3+ resources | 🟢 Low — work is parallelized |

**Dimension 3 — Critical Path Exposure** (`CRITICAL_PATH_RISK`)

Assess whether the outlier story's parent Feature/Epic is on the critical path:

| Condition | Risk Level |
|-----------|-----------|
| Story's Epic is InProgress AND has the most remaining effort among all Epics | 🔴 Critical — on the heaviest active Epic |
| Story's Feature has no Done stories yet (all ToDo/InProgress) | 🟡 High — Feature hasn't started delivering |
| Story's Feature has some Done stories and is progressing | 🟢 Low — Feature is delivering incrementally |

**Composite Risk Score per Outlier:**

Assign numeric weights: 🔴 = 3, 🟡 = 2, 🟢 = 1

`CompositeRiskScore = TimingRisk + BottleneckRisk + CriticalPathRisk`

| Score | Classification |
|-------|---------------|
| 7–9 | 🔴 **Critical Risk** — immediate action required |
| 4–6 | 🟡 **Elevated Risk** — review and plan mitigation |
| 1–3 | 🟢 **Manageable Risk** — monitor during sprint |

Rank outlier stories by CompositeRiskScore descending.

#### Analysis 3.6: Scatter Plot Data

Prepare data for the scatter plot visualization (story effort vs task count):

For each story (all stories, not just outliers):
```
{
  storyId, storyTitle, epic, sprint,
  totalEffort,     // X or Y axis
  childTaskCount,  // X or Y axis
  isOutlier,       // boolean
  outlierClass,    // Extreme / Sigma / Percentile / Normal
  compositeRisk,   // risk score (for outliers)
  rootCauses       // array of root cause factors (for outliers)
}
```

Mark the sigma threshold line and P90 threshold on the chart.

#### Analysis 3.7: Aggregated Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | > 25% of stories are outliers | 🔴 Critical | `WIDESPREAD_OUTLIERS` |
| 2 | Outlier effort share > 50% of total effort | 🔴 Critical | `EFFORT_CONCENTRATION` |
| 3 | Any Extreme Outlier in the latest sprint | 🔴 Critical | `LATE_EXTREME_OUTLIER` |
| 4 | Any outlier with CompositeRiskScore ≥ 7 | 🔴 Critical | `CRITICAL_RISK_STORY` |
| 5 | > 50% of outliers have MULTI_TYPE root cause | 🟡 At Risk | `COORDINATION_HEAVY` |
| 6 | > 50% of outliers have single-resource assignment | 🟡 At Risk | `BOTTLENECK_PATTERN` |
| 7 | > 30% of outliers have HIGH_TASK_EFFORT root cause | 🟡 At Risk | `TASK_DECOMPOSITION_GAP` |
| 8 | Mean + 1σ threshold < splitEffortThreshold | 🟡 At Risk | `LOW_THRESHOLD_SENSITIVITY` |
| 9 | No splitting recommendations generated | 🟡 At Risk | `NO_ACTIONABLE_SPLITS` |
| 10 | Outlier % < 10% | 🟢 Healthy | `FEW_OUTLIERS` |
| 11 | No outlier with CompositeRiskScore ≥ 7 | 🟢 Healthy | `LOW_COMPOSITE_RISK` |
| 12 | All outliers have splitting recommendations | 🟢 Healthy | `ACTIONABLE_OUTLIERS` |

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
| Sprints Analyzed | {count} ({date range}) |
| Latest Sprint | {name} (index {N}) |
| Epic Scope | {Epic IDs or "All"} |
| Outlier Sigma Multiplier | {value} |
| Split Effort Threshold | {value} {unit} |
| Top N Detail | {value} |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Effort Distribution Statistics

| Metric | Value ({Unit}) |
|--------|---------------|
| Story Count | {count} |
| Mean Effort | {value} |
| Median (P50) | {value} |
| Standard Deviation (σ) | {value} |
| Coefficient of Variation | {value}% |
| P10 | {value} |
| P25 | {value} |
| P75 | {value} |
| P90 | {value} |
| IQR (P75 − P25) | {value} |
| Sigma Threshold (Mean + {N}σ) | {value} |

---

### Table 2: Outlier Summary

| Metric | Value |
|--------|-------|
| Total Outliers | {count} ({%}% of stories) |
| Extreme Outliers (both methods) | {count} |
| Sigma Outliers (Method A only) | {count} |
| Percentile Outliers (Method B only) | {count} |
| Outlier Effort Share | {%}% of total effort |
| Avg Outlier Effort | {value} {unit} |
| Avg Non-Outlier Effort | {value} {unit} |
| Effort Ratio (Outlier / Non-Outlier) | {value}× |

---

### Table 3: Top {N} Outlier Stories (Detail)

| Rank | Story ID | Title | Epic | Feature | Sprint | Total Effort ({Unit}) | Tasks | Task Types | Deviation (σ) | Percentile | Outlier Class |
|------|----------|-------|------|---------|--------|----------------------|-------|-----------|--------------|------------|---------------|

Sorted by Total Effort descending. Top `topN` stories.

---

### Table 4: Root Cause Classification

| Story ID | Title | Effort ({Unit}) | Root Causes | Task Types (count) | Max Task Effort ({Unit}) | Avg Task Effort ({Unit}) | Task Count | vs Avg Tasks/Story |
|----------|-------|-----------------|-------------|-------------------|-------------------------|-------------------------|------------|-------------------|

Root Causes column: comma-separated list of factors (MULTI_TYPE, HIGH_TASK_EFFORT, MANY_TASKS).

---

### Table 5: Root Cause Summary

| Root Cause | Outlier Count | % of Outliers | Avg Effort ({Unit}) | Description |
|------------|--------------|--------------|--------------------|--------------------|
| MULTI_TYPE | {count} | {%}% | {avg} | Stories spanning 3+ task types |
| HIGH_TASK_EFFORT | {count} | {%}% | {avg} | Stories with individually large tasks |
| MANY_TASKS | {count} | {%}% | {avg} | Stories with more tasks than average + 1σ |
| Multiple Causes | {count} | {%}% | {avg} | Stories with 2+ root causes |

---

### Table 6: Splitting Recommendations

| Story ID | Title | Effort ({Unit}) | Tasks | Rule(s) | Recommendation | Post-Split Estimate |
|----------|-------|-----------------|-------|---------|----------------|-------------------|

Rules column: SPLIT_BY_SIZE / DECOUPLE_INTEGRATION / SPLIT_BY_TYPE / DECOMPOSE_LARGE_TASKS.

---

### Table 7: Splitting Impact Projection

| Metric | Before Splitting | After Splitting (Projected) | Change |
|--------|-----------------|---------------------------|--------|
| Mean Effort/Story | {value} | {value} | {delta} |
| Std Dev | {value} | {value} | {delta} |
| Outlier Count | {value} | {value} | {delta} |
| Outlier % | {value}% | {value}% | {delta}% |

---

### Table 8: Risk Assessment per Outlier

| Story ID | Title | Sprint | Effort ({Unit}) | Timing Risk | Bottleneck Risk | Critical Path Risk | Composite Score | Classification |
|----------|-------|--------|-----------------|-------------|----------------|-------------------|----------------|----------------|

Sorted by Composite Score descending.

---

### Table 9: Risk Summary by Dimension

| Risk Dimension | 🔴 Critical | 🟡 High | 🟢 Low | Most At-Risk Story |
|---------------|------------|---------|--------|-------------------|
| Sprint Timing | {count} | {count} | {count} | {storyId} — {title} |
| Resource Bottleneck | {count} | {count} | {count} | {storyId} — {title} |
| Critical Path | {count} | {count} | {count} | {storyId} — {title} |

---

### Table 10: Aggregated Risk Indicators

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `WIDESPREAD_OUTLIERS` → "{%}% of stories are outliers. The project has a systemic sizing problem — conduct a backlog-wide estimation review."
- `EFFORT_CONCENTRATION` → "Outliers account for {%}% of total effort. A small number of stories dominate the workload — prioritize splitting these first."
- `LATE_EXTREME_OUTLIER` → "Extreme outlier '{title}' ({effort} {unit}) is in the latest sprint ({sprint}). This is the highest-risk item — split or reassign immediately."
- `CRITICAL_RISK_STORY` → "Story '{title}' has Composite Risk Score {score}/9. It is a high-effort outlier in a late sprint with resource concentration."
- `COORDINATION_HEAVY` → "{%}% of outliers span 3+ task types. High coordination overhead is a primary driver of outlier effort."
- `BOTTLENECK_PATTERN` → "{%}% of outliers are assigned to a single resource. Distribute tasks across team members to reduce bottleneck risk."
- `TASK_DECOMPOSITION_GAP` → "{%}% of outliers have individually large tasks. Decompose large tasks into smaller units before sprint commitment."
- `LOW_THRESHOLD_SENSITIVITY` → "The sigma threshold ({threshold} {unit}) is below the split threshold ({splitThreshold} {unit}). Consider lowering the split threshold to generate more actionable recommendations."
- `NO_ACTIONABLE_SPLITS` → "No outlier stories qualify for splitting recommendations. Review the split threshold ({threshold} {unit}) — it may be too high."
- `FEW_OUTLIERS` → "Only {%}% of stories are outliers. Story sizing is generally consistent."
- `LOW_COMPOSITE_RISK` → "No outlier has a Composite Risk Score ≥ 7. Outlier risk is manageable with standard sprint practices."
- `ACTIONABLE_OUTLIERS` → "All {count} outliers have splitting recommendations. Execute the top {N} splits before the next sprint to reduce risk."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\high-effort-outlier-stories.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall outlier health badge (🟢🟡🔴)
- Summary KPI cards: Total Stories | Total Outliers | Outlier % | Outlier Effort Share (%) | Avg Outlier Effort ({Unit}) | Sigma Threshold ({Unit}) | P90 ({Unit}) | Critical Risk Count

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Outlier Class Filter**: Checkboxes — 🔴 Extreme / 🟡 Sigma / 🟡 Percentile / 🟢 Normal. Default: all checked
- **Root Cause Filter**: Checkboxes per root cause factor. Default: all checked
- **Risk Level Filter**: Checkboxes — 🔴 Critical / 🟡 Elevated / 🟢 Manageable. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Effort Distribution Overview**
- **Histogram**: Story effort distribution with bin intervals showing frequency
  - Sigma threshold line (vertical dashed red)
  - P90 threshold line (vertical dashed orange)
  - Mean line (vertical solid blue)
  - Outlier stories highlighted in red bins
- **Box-and-whisker plot**: Overall effort distribution showing min, P25, median, P75, max with outlier dots
- **KPI cards**: Mean, Median, σ, CV, P90, Sigma Threshold
- Tables below with columns from Tables 1 and 2

**4. Section: Scatter Plot — Story Effort vs Task Count**
- **Scatter chart**: X-axis = child task count, Y-axis = total effort
  - Normal stories as blue dots
  - Sigma outliers as orange dots
  - Percentile outliers as yellow dots
  - Extreme outliers as large red dots with labels
  - Sigma threshold horizontal line
  - Mean tasks/story vertical reference line
  - Hover tooltip: story ID, title, epic, sprint, effort, tasks, task types, root causes
- **Quadrant overlay**: High-effort/high-task (top-right) = scope too broad; High-effort/low-task (top-left) = individual tasks too large
- Table below with columns from Table 3

**5. Section: Root Cause Analysis**
- **Donut chart**: Root cause distribution (MULTI_TYPE / HIGH_TASK_EFFORT / MANY_TASKS / Multiple)
- **Grouped bar chart**: Per root cause — count of outliers, average effort, average deviation
- **Venn-style summary**: Overlap between root causes (how many outliers have multiple causes)
- Tables below with columns from Tables 4 and 5

**6. Section: Splitting Recommendations**
- **Action cards**: One card per recommended split, showing story ID, title, effort, recommended split approach, post-split estimate
  - Color-coded border by urgency (red = Critical Risk outlier, yellow = Elevated, green = Manageable)
  - Sorted by Composite Risk Score descending
- **Before/After comparison bar chart**: Current mean/σ vs projected mean/σ after all splits applied
- Tables below with columns from Tables 6 and 7

**7. Section: Risk Assessment**
- **Bubble chart**: Per-outlier — X = Sprint Index (timing), Y = Composite Risk Score, Bubble size = Total Effort
  - Color by risk classification (red/yellow/green)
  - Latest sprint highlighted with background shading
- **Heatmap**: Outlier Story × Risk Dimension — cell color = risk level per dimension
- **Risk dimension summary bars**: Per dimension (Timing / Bottleneck / Critical Path) — count of Critical/High/Low
- Tables below with columns from Tables 8 and 9

**8. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 10

**9. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

**10. Section: Data Quality Report**
- Compact table with all Data Quality metrics
- Color-coded confidence badge

### Filter Implementation Requirements

```
Filters must:
1. Be rendered at the top of the page in a sticky/collapsible bar
2. Apply instantly via JavaScript (no server round-trips)
3. Update all charts (via Chart.js .update()), tables (via row visibility toggle),
   and KPI cards (via recalculation from filtered dataset)
4. Show a "Showing X of Y stories (Z outliers)" counter that updates with filters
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
- `effortStats`: mean, median, σ, CV, percentiles (P10, P25, P50, P75, P90), IQR, sigma threshold
- `outlierSummary`: total outliers, extreme/sigma/percentile counts, effort share, avg outlier vs non-outlier
- `outlierDetail`: array of top N outlier stories with full detail (rank, ID, title, epic, feature, sprint, effort, tasks, task types, deviation, percentile, class)
- `rootCauses`: per-outlier root cause factors with values; summary counts
- `splittingRecs`: per-outlier recommendations with rules, post-split estimates
- `splittingImpact`: before/after projection (mean, σ, outlier count, outlier %)
- `riskAssessment`: per-outlier timing/bottleneck/critical-path risk with composite score
- `riskSummary`: per-dimension counts by level
- `scatterData`: all stories with effort, task count, outlier flag, class, risk score
- `risks`: array of aggregated risk indicator objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, thresholds

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy. All effort metrics reflect counts, not hours." |
| No iteration data on items | Group all under a single "All Sprints" bucket; skip timing risk; log: "⚠️ No iteration data — sprint timing risk not available" |
| Stories with no child tasks | Include with totalEffort = 0 and childTaskCount = 0; log count: "⚠️ {N} stories have no child tasks" |
| Task type classification < 30% | Use single "General" category; skip MULTI_TYPE root cause; log: "⚠️ Task type classification insufficient — root cause MULTI_TYPE not available" |
| Only 1 story in scope | Cannot compute statistics; log: "⚠️ Only 1 story — outlier detection requires multiple stories" |
| No outliers detected | Report clean distribution; log: "ℹ️ No outliers detected — all stories are within normal effort range" |
| All stories are outliers | Flag as systemic issue; log: "⚠️ All stories exceed the outlier threshold — the threshold may be too low or story sizing is systematically high" |
| No Parent links on stories | Cannot resolve Feature/Epic; label as "Unknown"; skip critical-path risk; log: "⚠️ No Parent links — Feature/Epic hierarchy not available" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no stories | Report empty analysis; log: "ℹ️ No stories found for specified Epic IDs" |
| Single resource on all tasks | All outliers flagged as bottleneck risk; log: "⚠️ All tasks assigned to a single resource — bottleneck risk is universal" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Latest sprint | {name} |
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
| Overall mean effort/story | {value} {unit} |
| Sigma threshold | {value} {unit} (Mean + {N}σ) |
| P90 threshold | {value} {unit} |
| Outlier sigma multiplier | {value} |
| Split effort threshold | {value} {unit} |
| Outliers detected | {count} ({%}%) — Extreme: {N}, Sigma: {N}, Percentile: {N} |
| Root causes identified | MULTI_TYPE: {N}, HIGH_TASK_EFFORT: {N}, MANY_TASKS: {N} |
| Splitting recommendations | {count} stories |
| Resources detected | {count} ({names}) |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Outlier Landscape** — How many stories are outliers? "Out of {total} stories, {count} ({%}%) are effort outliers. They account for {effortShare}% of total project effort. The sigma threshold is {threshold} {unit} and P90 is {p90} {unit}."
2. **Most Critical Outlier** — Which story poses the highest risk? "Story {id} '{title}' ({effort} {unit}) in {sprint} has a Composite Risk Score of {score}/9 — it is an extreme outlier in a late sprint with single-resource assignment."
3. **Dominant Root Cause** — What drives outliers? "The most common root cause is {rootCause} affecting {count} ({%}%) of outliers. {interpretation}."
4. **Splitting Impact** — What happens if we split? "Applying all {count} splitting recommendations would reduce the mean effort from {before} to {after} {unit} and eliminate {delta} outliers."
5. **Sprint Timing Risk** — Where is timing pressure highest? "{count} outliers are in {sprint} (the latest sprint) — these carry the highest schedule risk because there is no recovery buffer."
6. **Bottleneck Stories** — Where are single-resource dependencies? "{count} outliers have all tasks assigned to one resource. Story {id} '{title}' ({effort} {unit}) is the largest single-resource outlier."
7. **Actionable Recommendations** — Top 5 actions ranked by risk reduction:
   - Immediate split: "Split story {id} '{title}' ({effort} {unit}, CompositeRisk {score}) — decouple integration tasks and split remaining by task type."
   - Resource redistribution: "Story {id} '{title}' has {tasks} tasks on {resource}. Move {N} tasks to {alternative} to reduce bottleneck risk."
   - Sprint rebalancing: "Move story {id} from {lateSprint} to {earlierSprint} — it is too complex for a late sprint."
   - Estimation review: "Root cause HIGH_TASK_EFFORT affects {count} outliers. Review individual task estimates > {threshold} {unit} for accuracy."
   - Process improvement: "Root cause MANY_TASKS affects {count} outliers. Stories with >{N} tasks should be split during backlog refinement, not during the sprint."
