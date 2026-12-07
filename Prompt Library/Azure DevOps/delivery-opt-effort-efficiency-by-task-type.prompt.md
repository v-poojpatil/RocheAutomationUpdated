---
description: "Delivery Optimization Insights - Effort Efficiency by Task Type: Process-agnostic estimation consistency analysis, coefficient of variation per task type, effort distribution statistics, complexity cross-check (complex vs simple Features), estimation anti-pattern detection (padding, bimodal, inflated testing, underestimated integration), calibration benchmarks, per-requirement effort reasonableness, and corrective recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    DOI-002-U
  Category:     Delivery Optimization Insights
  Tags:         effort, efficiency, task-type, estimation, calibration, consistency, anti-pattern, distribution, CV, histogram, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Delivery Optimization Insights — Effort Efficiency by Task Type

## Category
Delivery Optimization Insights

## Purpose
Analyze **Effort Efficiency by Task Type** to determine whether effort estimates are **consistent, calibrated, and proportionate to complexity**. Produces per-task-type **distribution statistics** (min, max, mean, median, std dev, mode), a **Consistency Score** (Coefficient of Variation) per task type, an **Effort vs Complexity Cross-Check** comparing tasks under complex Features against tasks under simple Features, **Estimation Anti-Pattern Detection** (uniform padding, bimodal distribution, inflated testing, underestimated integration), and **Calibration Recommendations** with benchmark ranges and per-requirement effort reasonableness assessment — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically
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
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all Epics in the specified sprints are included. |
| `complexityThresholdPct` | 70 | Percentile above which a Feature is classified as "Complex" by total child effort. Features at or below the 30th percentile are classified as "Simple". |
| `cvWarningThreshold` | 0.5 | Coefficient of Variation threshold above which a task type is flagged for inconsistent estimation. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Effort Efficiency by Task Type analysis.
> List the sprint names separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope; blank for all Epics in the sprints)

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

> **IMPORTANT:** If the effort field falls back to work item count, the distribution statistics (min, max, std dev, CV) become meaningless since all values = 1. In this case, skip Steps 3.2–3.4 and log: "⚠️ No effort data — estimation analysis requires numeric effort values. Only task counts reported."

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
  totalSprintCount: {count},
  complexityThresholdPct: {value},
  cvWarningThreshold: {value},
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

#### Step 2.3: Traverse Hierarchy to Stories, Features & Epics

For each leaf-level work item, resolve the parent chain:
- **Story** — the direct parent (execution-level ancestor). Cache all parent lookups to avoid redundant calls.
- **Feature** — walk up from Story via Parent field. Cache lookups.
- **Epic** — walk up from Feature via Parent field. Cache lookups.

If `epicIds` was provided, discard tasks whose resolved Epic ID is not in the list.

If the Parent field is empty at any level, label as "Unknown Story" / "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.4: Retrieve Feature & Story Metadata

For each unique Feature and Story discovered, fetch:
- Title — display name
- Work Item Type — for type confirmation
- State — current state

Cache to avoid redundant lookups.

#### Step 2.5: Compute Feature Complexity Classification

Classify each Feature as **Complex**, **Medium**, or **Simple** based on total child effort:

1. For each Feature, sum all leaf-level (Task) effort across its descendant Stories.
2. Sort Features by total effort ascending.
3. Classify:
   - **Complex**: Features at or above the `complexityThresholdPct` percentile (default: 70th). These Features have the highest total effort relative to peers.
   - **Simple**: Features at or below the `(100 − complexityThresholdPct)` percentile (default: 30th). These Features have the lowest total effort relative to peers.
   - **Medium**: Features between Simple and Complex thresholds.

Record `featureComplexity` for each Feature: `{ featureId, featureTitle, epicTitle, totalEffort, taskCount, storyCount, complexity: "Complex" | "Medium" | "Simple" }`.

> **NOTE:** Feature complexity is derived from total child effort as a proxy. If all Features have similar effort, log: "ℹ️ Feature effort variance is low — complexity stratification may not be meaningful."

#### Step 2.6: Build Aggregated Datasets

**Task-Level Dataset:**
```
{
  taskId, taskTitle, taskType,
  effort, sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle, featureComplexity,
  epicId, epicTitle,
  state, areaPath
}
```

**Task-Type Summary:**
For each task type:
```
{
  taskType,
  count,
  effortValues: [ ...all numeric effort values ],
  min, max, mean, median, stdDev, mode,
  cv,  // Coefficient of Variation = stdDev / mean
  resources: [ ...unique resources ],
  sprints: [ ...unique sprints ],
  epics: [ ...unique Epics ]
}
```

**Feature-Level Summary:**
For each Feature:
```
{
  featureId, featureTitle, epicId, epicTitle,
  complexity,
  totalEffort, taskCount, storyCount,
  taskTypeBreakdown: { "{taskType}": { count, totalEffort, meanEffort } }
}
```

**Per-Story Summary:**
For each Story:
```
{
  storyId, storyTitle,
  featureId, featureTitle, featureComplexity,
  epicId, epicTitle,
  totalEffort, taskCount,
  taskTypeBreakdown: { "{taskType}": { count, totalEffort, meanEffort } },
  sprint, sprintIndex
}
```

---

### PHASE 3: Effort Efficiency Analysis

#### Step 3.1: Effort Distribution by Task Type

For each detected task-type category, compute the following descriptive statistics from all leaf-level effort values:

| Statistic | Calculation |
|-----------|-------------|
| **Count** | Number of tasks of this type |
| **Min** | Minimum effort value |
| **Max** | Maximum effort value |
| **Mean** | Arithmetic mean of effort values |
| **Median** | Middle value when sorted (Q2) |
| **Std Dev** | Population standard deviation |
| **Mode** | Most frequently occurring effort value |
| **Q1** | 25th percentile |
| **Q3** | 75th percentile |
| **IQR** | Q3 − Q1 (interquartile range) |
| **Skewness** | Measure of distribution asymmetry (positive = right-skewed, negative = left-skewed) |
| **Range** | Max − Min |

Also compute the **overall aggregate** (all task types combined).

**Effort Value Frequency Table:** For each task type, build a frequency table of distinct effort values:
```
{ taskType, effortValue, count, percentage }
```
This supports histogram construction and bimodal detection.

**Sprint-Level Task Type Distribution:** For each sprint × task type:
```
{ sprint, taskType, count, totalEffort, meanEffort }
```
This enables trend detection across sprints.

#### Step 3.2: Estimate Consistency Score

For each task-type category, compute the **Coefficient of Variation (CV)**:

$$CV = \frac{\sigma}{\mu}$$

where $\sigma$ = standard deviation, $\mu$ = mean.

**Interpretation:**

| CV Range | Consistency | Interpretation |
|----------|-------------|----------------|
| 0.00 | ⚠️ Suspicious | All tasks have identical effort → probable padding or lazy estimation |
| 0.01 – 0.20 | 🟢 Highly Consistent | Tight estimates — well-calibrated team |
| 0.20 – 0.50 | 🟡 Moderately Consistent | Reasonable variation — typical for most teams |
| 0.50 – 1.00 | 🟠 Inconsistent | Wide variation — estimates may lack rigor |
| > 1.00 | 🔴 Highly Inconsistent | Extreme variation — sizing is essentially arbitrary |

**Suspicious Uniformity Detection:**

For each task type with CV = 0 (or very near 0, e.g., < 0.01):
- Flag as "UNIFORM_ESTIMATE" — all tasks of this type have the same effort value
- Report the uniform value
- Assessment: "All {taskType} tasks estimated at {value} {unit}. This suggests either standardized sizing (acceptable if intentional) or no individual effort assessment was performed."

**Mode Concentration Detection:**

For each task type, compute `modeConcentration = count_of_mode_value / total_count × 100`. If modeConcentration > 70%:
- Flag as "MODE_DOMINATED" — more than 70% of estimates cluster on a single value
- The task type may be insufficiently differentiated in estimation

#### Step 3.3: Effort vs Complexity Cross-Check

Compare task effort values under **Complex Features** vs **Simple Features** to test whether estimates scale with complexity.

**Step 3.3.1: Per-Task-Type Complexity Comparison**

For each task type, split the effort values into two groups:
- **Complex-Feature tasks**: Tasks whose parent Feature is classified as Complex
- **Simple-Feature tasks**: Tasks whose parent Feature is classified as Simple

Compute for each group: count, mean, median.

**Complexity Sensitivity Ratio:**

$$\text{Sensitivity Ratio} = \frac{\text{Mean effort (Complex)}}{\text{Mean effort (Simple)}}$$

**Interpretation:**

| Ratio | Assessment |
|-------|------------|
| > 1.5 | 🟢 Sensitive — estimates scale well with complexity |
| 1.2 – 1.5 | 🟡 Mildly Sensitive — some complexity scaling but limited |
| 0.8 – 1.2 | 🔴 Insensitive — estimates do NOT vary with Feature complexity |
| < 0.8 | ⚫ Inverted — simpler Features have higher task estimates (likely misestimation) |

**Step 3.3.2: Flat-Estimate Detection**

If a task type has a Sensitivity Ratio between 0.8 and 1.2 AND a CV < 0.20:
- Flag as "FLAT_ESTIMATE" — this task type uses a fixed estimate regardless of complexity
- Assessment: "{taskType} tasks are estimated at ~{mean} {unit} regardless of whether the parent Feature is simple or complex. Consider re-estimating with complexity context."

#### Step 3.4: Estimation Anti-Pattern Detection

Scan for the following anti-patterns across all task types:

**Anti-Pattern 1: Uniform Padding (UNIFORM_PADDING)**

| Detection | Trigger |
|-----------|---------|
| All tasks of a type have the same estimate | CV = 0 and count > 3 |
| OR mode concentration > 80% | modeConcentration > 80% and count > 5 |

Assessment: Effort estimates may be padded uniformly. No individual task sizing appears to have been performed. Recommendation: Review and right-size each task individually.

**Anti-Pattern 2: Bimodal Distribution (BIMODAL_DISTRIBUTION)**

| Detection | Trigger |
|-----------|---------|
| Exactly 2 distinct effort values account for >80% of tasks | top2ValuesConcentration > 80% |
| OR gap between modes: the two most common values differ by >2× | mode2 / mode1 > 2.0 |

Assessment: Estimates cluster around two values ({value1} and {value2}) with nothing in between. This suggests binary sizing rather than continuous estimation. Recommendation: Use a wider range of estimate values and consider Fibonacci or t-shirt sizing.

**Anti-Pattern 3: Inflated Testing (INFLATED_TESTING)**

| Detection | Trigger |
|-----------|---------|
| Mean Testing effort exceeds the expected reasonable maximum for the project | Testing mean > 2× median of all non-Testing task types |
| OR any Testing task exceeds 2× the project-wide median effort | max(Testing effort) > 2× project median |

Assessment: Testing tasks have higher-than-expected estimates. This may indicate inflated testing scope, insufficient test automation, or overestimation. Recommendation: Review high-effort testing tasks and validate whether scope justifies the estimate.

**Anti-Pattern 4: Underestimated Integration (UNDERESTIMATED_INTEGRATION)**

| Detection | Trigger |
|-----------|---------|
| Mean Integration effort is lower than mean Configuration effort | Integration mean < Configuration mean |
| OR Integration tasks are predominantly estimated at the project-wide minimum | Integration mode = project min effort |

Assessment: Integration tasks are estimated lower than Configuration, which historically underestimates integration complexity. Recommendation: Review Integration task estimates — integration work often involves cross-system coordination and should typically exceed basic configuration effort.

**Anti-Pattern 5: Extreme Outliers (EXTREME_OUTLIERS)**

| Detection | Trigger |
|-----------|---------|
| Any task effort > Q3 + 3×IQR (severe outlier) | Count of severe outliers > 0 |
| OR any task effort < Q1 − 1.5×IQR (lower outlier) with effort > 0 | Count of lower outliers > 0 |

Assessment: Severe outlier tasks exist that may distort averages and indicate misestimation. Recommendation: Review each outlier task and validate whether the estimate is justified.

**Anti-Pattern 6: Sprint Drift (SPRINT_DRIFT)**

| Detection | Trigger |
|-----------|---------|
| Mean effort for a task type varies by >50% across sprints | max(sprintMean) / min(sprintMean) > 1.5 |

Assessment: Estimation standards for {taskType} are drifting across sprints. Sprint {highSprint} has a mean of {highMean} vs Sprint {lowSprint} at {lowMean}. Recommendation: Align estimation standards across sprints and conduct estimation calibration sessions.

**Anti-Pattern Summary Table:**

For each detected anti-pattern:
```
{
  antiPatternId, antiPatternName,
  taskType,          // which task type it affects (or "All" for cross-type patterns)
  severity: "Critical" | "High" | "Medium" | "Low",
  evidence,          // supporting data
  recommendation
}
```

Severity classification:
- **Critical**: Affects >50% of tasks, CV = 0 across major task type, or flat estimates across all types
- **High**: Affects 30–50% of tasks or a single major task type shows clear distortion
- **Medium**: Affects 10–30% of tasks or a minor task type
- **Low**: Affects <10% of tasks or is informational

#### Step 3.5: Calibration Recommendation

Synthesize findings into calibration guidance.

**Step 3.5.1: Benchmark Effort Ranges**

Based on observed data, propose recommended effort ranges per task type. Use the **IQR method** to define "typical" range:

| Task Type | Observed Range | Recommended Range | Current Mean | Suggested Benchmark | Adjustment |
|-----------|---------------|------------------|-------------|--------------------|-|
| {type} | {min}–{max} {unit} | {Q1}–{Q3} {unit} | {mean} | {median} | {direction} |

Adjustment direction:
- **↑ Increase**: Mean is significantly below comparable task types or complexity expectations
- **↓ Decrease**: Mean is significantly above comparable task types or historical norms
- **✓ Reasonable**: Mean aligns with complexity and cross-type comparison
- **⚠ Review**: Insufficient data or CV > 1.0 makes benchmarking unreliable

**Step 3.5.2: Per-Requirement Effort Reasonableness**

For each Story (requirement):
- Compute `totalEffort = sum of child task efforts`
- Compute the project-wide: mean effort per Story, median effort per Story, std dev

**Reasonableness Assessment:**

| Metric | Value | Assessment |
|--------|-------|------------|
| Mean effort per requirement | {value} {unit} | |
| Median effort per requirement | {value} {unit} | |
| Effort per requirement std dev | {value} | |
| CV across requirements | {value} | {interpretation} |
| Stories with effort > mean + 2σ | {count} ({pct}%) | Potentially over-scoped |
| Stories with effort < mean − 1σ | {count} ({pct}%) | Potentially under-estimated |
| Task count per requirement (avg) | {value} | |

Per sprint:
```
{ sprint, storyCount, totalEffort, meanEffortPerStory, medianEffortPerStory }
```

Is the total sprint effort reasonable given the number of requirements? Compare:
- `totalSprintEffort / storyCount` → per-requirement effort for that sprint
- Flag sprints where per-requirement effort deviates >50% from the project median

**Step 3.5.3: Cross-Sprint Estimation Trend**

Track how mean effort per task type changes across sprints. If a consistent upward or downward trend is detected (monotonic change across ≥3 sprints), flag as:
- "ESTIMATE_INFLATION" if effort is increasing over time
- "ESTIMATE_DEFLATION" if effort is decreasing over time

#### Step 3.6: Risk Assessment

Evaluate across all findings:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any task type with CV = 0 and count > 5 | 🔴 Critical | `UNIFORM_PADDING` |
| 2 | ≥3 anti-patterns detected with severity High or Critical | 🔴 Critical | `SYSTEMIC_ESTIMATION_ISSUES` |
| 3 | All task types have Sensitivity Ratio 0.8–1.2 (flat estimates) | 🔴 Critical | `COMPLEXITY_BLIND` |
| 4 | >20% of tasks are severe outliers (> Q3 + 3×IQR) | 🔴 Critical | `EXTREME_OUTLIER_RATE` |
| 5 | Bimodal distribution in >50% of task types | 🟡 At Risk | `BINARY_SIZING` |
| 6 | Sprint drift detected in ≥2 task types | 🟡 At Risk | `ESTIMATION_DRIFT` |
| 7 | Per-requirement effort CV > 0.8 | 🟡 At Risk | `INCONSISTENT_STORY_SIZING` |
| 8 | Testing mean effort > 2× project median | 🟡 At Risk | `TESTING_INFLATION` |
| 9 | Integration mean < Configuration mean | 🟡 At Risk | `INTEGRATION_UNDERESTIMATE` |
| 10 | All task type CVs in 0.01–0.50 and sensitivity ratios > 1.2 | 🟢 Healthy | `WELL_CALIBRATED` |
| 11 | Zero anti-patterns at High/Critical severity | 🟢 Healthy | `CLEAN_ESTIMATION` |
| 12 | Per-requirement effort CV < 0.4 | 🟢 Healthy | `CONSISTENT_STORY_SIZING` |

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
| Sprint Indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Complexity Threshold | {value}th percentile |
| CV Warning Threshold | {value} |
| Epic Scope | {Epic IDs or "All"} |
| Epics Detected | {count} ({names}) |
| Features Detected | {count} (Complex: {c}, Medium: {m}, Simple: {s}) |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Effort Distribution by Task Type

| Task Type | Count | Min | Max | Mean | Median | Std Dev | Mode | Q1 | Q3 | IQR | CV | Skewness | Consistency |
|-----------|-------|-----|-----|------|--------|---------|------|----|----|-----|-----|----------|-------------|
| {type} | {n} | {min} | {max} | {mean} | {med} | {sd} | {mode} | {q1} | {q3} | {iqr} | {cv} | {skew} | 🟢/🟡/🟠/🔴 |
| **All** | {n} | {min} | {max} | {mean} | {med} | {sd} | {mode} | {q1} | {q3} | {iqr} | {cv} | {skew} | |

Consistency: 🟢 CV ≤ 0.20 / 🟡 0.20–0.50 / 🟠 0.50–1.00 / 🔴 > 1.00 / ⚠️ CV = 0.

---

### Table 2: Effort Value Frequency Distribution

| Task Type | Effort Value | Count | Percentage | Cumulative % |
|-----------|-------------|-------|-----------|-------------|

Sorted by Task Type, then by Effort Value ascending. Show all distinct values per task type.

---

### Table 3: Consistency Score Summary

| Task Type | CV | Consistency Rating | Mode | Mode Concentration | Uniform? | Assessment |
|-----------|-----|-------------------|------|-------------------|----------|------------|
| {type} | {cv} | {rating} | {mode} | {pct}% | Yes/No | {text} |

Uniform = Yes if CV < 0.01. Mode Concentration = % of tasks at the mode value.

---

### Table 4: Effort vs Feature Complexity Cross-Check

| Task Type | Simple Features (Mean) | Simple (Count) | Complex Features (Mean) | Complex (Count) | Sensitivity Ratio | Assessment |
|-----------|----------------------|---------------|------------------------|----------------|-------------------|------------|
| {type} | {simpleMean} | {simpleN} | {complexMean} | {complexN} | {ratio} | 🟢/🟡/🔴/⚫ |

Assessment: 🟢 Sensitive (>1.5) / 🟡 Mildly Sensitive (1.2–1.5) / 🔴 Insensitive (0.8–1.2) / ⚫ Inverted (<0.8).

---

### Table 5: Feature Complexity Classification

| Feature | Epic | Total Effort | Task Count | Story Count | Complexity | Percentile |
|---------|------|-------------|-----------|------------|-----------|-----------|

Sorted by Total Effort descending. Complexity color-coded.

---

### Table 6: Anti-Pattern Detection Results

| # | Anti-Pattern | Task Type | Severity | Evidence | Recommendation |
|---|------------|-----------|---------|---------|---------------|
| 1 | {name} | {type or "All"} | {sev} | {data} | {rec} |

Sorted by Severity (Critical first), then by Anti-Pattern name.

---

### Table 7: Calibration Benchmark Ranges

| Task Type | Observed Min–Max | IQR Range (Q1–Q3) | Current Mean | Suggested Benchmark | Adjustment |
|-----------|-----------------|-------------------|-------------|--------------------|-|
| {type} | {min}–{max} | {q1}–{q3} | {mean} | {median} | ↑/↓/✓/⚠ |

---

### Table 8: Per-Requirement Effort Reasonableness

| Story | Feature | Epic | Sprint | Total Effort | Task Count | Effort per Task (Mean) | vs Project Median | Flag |
|-------|---------|------|--------|-------------|-----------|----------------------|------------------|------|

Flag: 🔴 Over-scoped (> mean + 2σ) / 🟡 High (> mean + 1σ) / 🟢 Normal / 🔵 Low (< mean − 1σ).

Show top 15 over-scoped and top 10 under-estimated Stories. Then show per-sprint summary.

---

### Table 9: Sprint-Level Estimation Trend

| Sprint | Tasks | Total Effort | Mean per Task | {Type1 Mean} | {Type2 Mean} | ... | Per-Requirement Effort | Stories | Trend |
|--------|-------|-------------|-------------|-------------|-------------|-----|----------------------|---------|-------|

Trend: ↑ Increasing / ↓ Decreasing / → Stable / ↕ Volatile (compared to prior sprint).

---

### Table 10: Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | Uniform Padding | CV = 0 and count > 5 in any task type | {detail} | 🔴 / 🟢 |
| 2 | Systemic Issues | ≥3 anti-patterns High/Critical | {count} | 🔴 / 🟢 |
| 3 | Complexity Blind | All sensitivity ratios 0.8–1.2 | {status} | 🔴 / 🟢 |
| 4 | Extreme Outlier Rate | >20% tasks are severe outliers | {pct}% | 🔴 / 🟢 |
| 5 | Binary Sizing | Bimodal in >50% task types | {pct}% | 🟡 / 🟢 |
| 6 | Estimation Drift | Sprint drift in ≥2 task types | {count} | 🟡 / 🟢 |
| 7 | Inconsistent Story Sizing | Per-requirement CV > 0.8 | {cv} | 🟡 / 🟢 |
| 8 | Testing Inflation | Testing mean > 2× project median | {ratio}× | 🟡 / 🟢 |
| 9 | Integration Underestimate | Integration mean < Config mean | {status} | 🟡 / 🟢 |
| 10 | Well Calibrated | All CVs 0.01–0.50, sensitivity > 1.2 | {status} | 🟢 |
| 11 | Clean Estimation | Zero High/Critical anti-patterns | {status} | 🟢 |
| 12 | Consistent Story Sizing | Per-requirement CV < 0.4 | {cv} | 🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\effort-efficiency-by-task-type.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: Task Types Detected | Tasks Analyzed | Avg CV (Consistency) | Anti-Patterns Found | Outlier Count | Features (Complex/Medium/Simple) | Sprints Analyzed | Overall Calibration Grade

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Task Type Filter**: Multi-select checkboxes — filter by task type(s). Default: all selected
- **Feature Complexity Filter**: Checkboxes — Complex / Medium / Simple. Default: all checked
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Effort Distribution by Task Type**
- **Box-and-whisker plots** (rendered as custom Chart.js bar chart with error bars or as horizontal floating bars):
  - One box per task type showing Q1, Median, Q3, with whiskers at Min and Max
  - Outlier points shown as individual dots beyond whiskers
  - Color per task type (consistent across all charts)
- **Histogram**: For each task type, a bar chart of effort value frequency
  - X-axis = effort value bins, Y-axis = task count
  - One chart per task type, arranged in a grid (2 columns)
  - Overlay mean line (dashed) and median line (solid) on each histogram
- Table below with columns from Table 1

**4. Section: Consistency Scores**
- **Horizontal bar chart**: CV per task type
  - Bars colored by consistency rating (green ≤0.20, yellow 0.20–0.50, orange 0.50–1.00, red >1.00)
  - Warning threshold line at `cvWarningThreshold`
  - Hover tooltip: task type, CV, count, interpretation
- **Mode concentration gauge**: For each task type, a small radial gauge showing % of tasks at mode value
  - >70% highlighted in amber, CV=0 highlighted in red
- Table below with columns from Table 3

**5. Section: Effort vs Complexity Cross-Check**
- **Grouped bar chart**: Per task type — two bars (Simple Feature mean, Complex Feature mean)
  - Color by complexity class (blue = Simple, red = Complex)
  - Sensitivity ratio overlaid as a data label or connected line
  - Hover tooltip: task type, complexity class, mean, count, ratio
- **Scatter plot**: X = Feature total effort (complexity proxy), Y = mean task effort for each task type
  - One series per task type, colored by task type
  - Trend line per task type — positive slope = complexity-sensitive estimates
- Table below with columns from Table 4

**6. Section: Feature Complexity Classification**
- **Horizontal bar chart**: Features sorted by total effort
  - Bar color by complexity class (green = Simple, yellow = Medium, red = Complex)
  - Hover tooltip: Feature name, Epic, total effort, task count, percentile
- Table below with columns from Table 5

**7. Section: Anti-Pattern Detection**
- **Summary cards**: One card per detected anti-pattern
  - Card header: Anti-pattern name, severity badge (Critical=red, High=orange, Medium=yellow, Low=blue)
  - Card body: Affected task type, evidence summary, visual indicator (mini inline chart if applicable)
  - Card footer: Recommendation
- **Anti-pattern heatmap**: Task Types (rows) × Anti-Pattern Types (columns)
  - Cell color by severity (empty = not detected)
  - Hover tooltip: detail, evidence
- Table below with columns from Table 6

**8. Section: Calibration Benchmarks**
- **Range chart** (horizontal floating bar chart): Per task type
  - Bar = IQR range (Q1 to Q3) in blue
  - Whiskers = observed min/max in gray
  - Current mean as a diamond marker
  - Suggested benchmark as a line marker
  - Adjustment direction as an arrow icon
- Table below with columns from Table 7

**9. Section: Per-Requirement Effort Reasonableness**
- **Scatter plot**: X = task count per Story, Y = total effort per Story
  - Points colored by flag (red = over-scoped, green = normal, blue = under-estimated)
  - Mean ± 2σ threshold lines
  - Hover tooltip: Story title, Feature, Epic, effort, task count, flag
- **Bar chart**: Per-sprint mean effort per requirement
  - Sprint-over-sprint comparison with project median line
  - Sprints deviating >50% highlighted
- Table below with columns from Table 8

**10. Section: Sprint Estimation Trend**
- **Line chart**: X = sprint, one line per task type showing mean effort trend
  - Overall mean as a dashed line
  - Inflation/deflation arrows at trend points
  - Hover tooltip: sprint, task type, mean, delta from prior sprint
- **Grouped bar chart**: Per sprint — effort distribution stacked by task type
  - Enables visual comparison of task-type proportions across sprints
- Table below with columns from Table 9

**11. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Prioritized recommendation list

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
4. Show a "Showing X of Y tasks across N sprints" counter that updates with filters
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
- `effortDistribution`: per-task-type distribution statistics (count, min, max, mean, median, stdDev, mode, Q1, Q3, IQR, CV, skewness)
- `effortFrequency`: per-task-type effort value frequency tables (value, count, percentage)
- `consistencyScores`: per-task-type CV, consistency rating, mode, modeConcentration, uniformFlag
- `complexityCrossCheck`: per-task-type simpleMean, complexMean, sensitivityRatio, assessment
- `featureComplexity`: per-Feature complexity classification (totalEffort, taskCount, complexity, percentile)
- `antiPatterns`: detected anti-pattern records (name, taskType, severity, evidence, recommendation)
- `calibrationBenchmarks`: per-task-type observed range, IQR range, currentMean, suggestedBenchmark, adjustment
- `perRequirementEffort`: per-Story effort records (storyTitle, feature, epic, sprint, totalEffort, taskCount, flag)
- `sprintTrend`: per-sprint × per-task-type mean effort with trend indicators
- `riskAssessment`: 12 risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; skip Steps 3.2–3.5 (CV, cross-check, anti-patterns, calibration); log: "⚠️ No effort data — estimation analysis requires numeric effort values. Only task count distribution reported." |
| No iteration data on items | Group all under single sprint; skip sprint trend analysis; log: "⚠️ No iteration data — sprint trend analysis not available." |
| No Assigned To on tasks | Skip resource filter; log: "⚠️ No resource assignments — resource filter not available." |
| Task type classification < 30% | Collapse all tasks to "General" type; report single distribution only; log: "⚠️ Task type classification insufficient — analysis uses single 'General' category." |
| No Parent links on tasks | Cannot resolve Feature complexity; skip Step 3.3; log: "⚠️ No Parent links — Feature complexity cross-check not available." |
| Only 1 task type detected | Skip cross-type comparisons (Anti-Pattern 4); log: "ℹ️ Single task type — cross-type comparison not applicable." |
| Only 1 sprint in scope | Skip sprint trend analysis (Step 3.5.3); log: "ℹ️ Single sprint — sprint trend analysis not applicable." |
| Task type has <3 tasks | Report distribution but skip CV/anti-pattern analysis for that type; log: "ℹ️ {taskType} has <3 tasks — insufficient for statistical analysis." |
| All tasks have identical effort | Flag as UNIFORM_PADDING; report single distribution row; log: "⚠️ All tasks have identical effort ({value}) — no variation to analyze." |
| Feature complexity variance is zero | Skip complexity cross-check; log: "ℹ️ All Features have identical total effort — complexity stratification not applicable." |
| Only 1 Feature in scope | Skip complexity cross-check; log: "ℹ️ Single Feature — complexity cross-check not applicable." |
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
| Features analyzed | {count} (Complex: {c}, Medium: {m}, Simple: {s}) |
| Stories analyzed | {count} |
| Tasks analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} (across tasks) |
| Task type source | {Discipline / Activity / TaskType / Inferred} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} |
| Mean effort per task (overall) | {value} {unit} |
| Mean effort per requirement | {value} {unit} |
| Complexity threshold | {value}th percentile |
| CV warning threshold | {value} |
| Anti-patterns detected | {count} (Critical: {c}, High: {h}, Medium: {m}, Low: {l}) |
| Severe outlier tasks | {count} ({pct}%) |
| Feature complexity distribution | Complex: {c}, Medium: {m}, Simple: {s} |
| Sprint estimation trend | {Stable / Inflating / Deflating / Volatile} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Estimation Consistency** — "Across {taskTypeCount} task types, the average CV is {avgCV} ({overallRating}). {consistentCount} types are well-calibrated (CV ≤ 0.20), {inconsistentCount} are inconsistent (CV > 0.50). {consistencyAssessment}."
2. **Complexity Sensitivity** — "Estimates {do/do not} scale with Feature complexity. {sensitiveCount} task types show sensitivity ratio > 1.2, {flatCount} are complexity-blind (0.8–1.2). {sensitivityAssessment}."
3. **Anti-Pattern Summary** — "{patternCount} estimation anti-patterns detected: {criticalCount} Critical, {highCount} High. The most impactful is {topPattern} affecting {taskType} ({evidence}). {patternAssessment}."
4. **Calibration Assessment** — "Based on IQR analysis, {adjustCount} task types need estimate recalibration. {typeA} should be adjusted {direction} from {current} to ~{suggested} {unit}. {calibrationAssessment}."
5. **Per-Requirement Effort** — "Mean effort per requirement is {mean} {unit} (median: {median}). {overScopedCount} Stories ({pct}%) appear over-scoped, {underEstimatedCount} ({pct}%) may be under-estimated. {requirementAssessment}."
6. **Sprint Trend** — "Estimation {trend} detected across sprints. {trendDetail}. {trendAssessment}."
7. **Top 3 Actions** — "(1) {action1} (expected impact: {impact1}), (2) {action2} (expected impact: {impact2}), (3) {action3} (expected impact: {impact3})."
