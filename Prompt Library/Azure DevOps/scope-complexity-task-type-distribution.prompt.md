---
description: "Scope & Complexity Insights - Task Type Distribution Analysis: Process-agnostic analysis of task-type composition across Epics, Features, and sprints, dev-to-test ratio benchmarking, effort calibration per task type, estimate consistency assessment, and phasing pattern detection across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SCI-004-U
  Category:     Scope & Complexity Insights
  Tags:         task-type, distribution, dev-test-ratio, effort-calibration, estimate-consistency, phasing, epic, sprint, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Scope & Complexity Insights — Task Type Distribution Analysis

## Category
Scope Complexity Analysis

## Purpose
Analyze **task-type distribution** across the project — how effort is split between Configuration, Development, Integration, Testing, and other task types at the overall, per-Epic, and per-Sprint levels. Calculate **dev-to-test ratios** per Epic against industry benchmarks (60–70% dev / 30–40% test), assess **effort calibration** quality per task type (are estimates consistent within each type?), and detect **phasing patterns** (Configuration early, Integration late?) — across **any Azure DevOps process template** without requiring structural changes.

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
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all Epics with work items in the specified sprints are included. |
| `testingBenchmarkLower` | 25 | Minimum acceptable testing effort percentage. Epics below this are flagged as under-tested. |
| `testingBenchmarkUpper` | 40 | Upper benchmark for testing effort percentage (industry standard 30–40%). |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Task Type Distribution Analysis.
> List the sprint names separated by commas.
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all Epics in the sprints)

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

After detecting task-type categories, classify each detected category into a **dev-or-test** group for ratio analysis:

| Group | Typical Categories |
|-------|-------------------|
| **Dev** | Configuration, Development, Integration, Documentation, Other |
| **Test** | Testing, QA, Verification, Validation |

Record the mapping as `CONFIG.devCategories` and `CONFIG.testCategories`. If category names differ from expected, use best-match heuristics (case-insensitive keyword matching).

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
  devCategories: ["{categories classified as Dev}"],
  testCategories: ["{categories classified as Test}"],
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  epicIds: ["{user-provided Epic IDs or 'All'}"],
  testingBenchmarkLower: {value}%,
  testingBenchmarkUpper: {value}%
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (Task) work items across the sprints in `iterationScope`, filtered by the project. If `epicIds` was provided, scope to those Epics only (filter after hierarchy resolution if needed).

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

#### Step 2.5: Build Task-Level Dataset

For each leaf-level work item, assemble:

```
{
  taskId, taskTitle, taskType, devOrTest,
  effort,
  sprint, sprintIndex,
  resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, areaPath
}
```

---

### PHASE 3: Task Type Distribution Analysis

#### Analysis 3.1: Overall Task Type Distribution

Aggregate across all tasks to produce per-task-type totals:

| Metric | Formula |
|--------|---------|
| **Task Count** | Number of tasks of this type |
| **Task %** | (Task Count / Total Tasks) × 100 |
| **Total Effort** | Sum of effort for this type |
| **Effort %** | (Total Effort / Grand Total Effort) × 100 |
| **Avg Effort/Task** | Total Effort / Task Count |
| **Median Effort/Task** | Median effort within this type |
| **Std Dev** | Standard deviation of effort within this type |
| **CV (%)** | (Std Dev / Avg) × 100 — estimate consistency |
| **Resources** | Count of distinct resources working on this type |
| **Top Resource** | Resource with the most effort in this type |

Also compute:
- **Grand totals**: Total tasks, total effort, overall avg effort/task
- **Dominant type**: Task type with the highest effort share
- **Rarest type**: Task type with the lowest effort share

#### Analysis 3.2: Task Type Distribution by Epic

For each Epic, compute per-task-type breakdown:

| Metric | Per Epic × Task Type |
|--------|---------------------|
| **Task Count** | Number of tasks of this type in this Epic |
| **Effort** | Sum of effort for this type in this Epic |
| **Effort %** | (Type Effort / Epic Total Effort) × 100 |
| **Avg Effort/Task** | Type Effort / Type Task Count |

Per Epic summary:
- **Total tasks** and **total effort**
- **Dominant type**: Type with the highest effort %
- **Epic Profile**: Classify each Epic's effort profile:

| Profile | Criteria |
|---------|----------|
| **Config-Heavy** | Configuration effort > 40% of Epic total |
| **Dev-Heavy** | Development effort > 50% of Epic total |
| **Integration-Heavy** | Integration effort > 20% of Epic total |
| **Test-Heavy** | Testing effort > 40% of Epic total |
| **Balanced** | No single type > 40% |

**Integration risk flag:** Epics with Integration tasks are flagged as having higher technical risk. Record which Epics have Integration effort and the proportion.

#### Analysis 3.3: Task Type Distribution by Sprint

For each sprint, compute per-task-type breakdown:

| Metric | Per Sprint × Task Type |
|--------|----------------------|
| **Task Count** | Number of tasks of this type in this sprint |
| **Effort** | Sum of effort for this type in this sprint |
| **Effort %** | (Type Effort / Sprint Total Effort) × 100 |

**Phasing Pattern Detection:**

For each task type, compute its effort share per sprint and detect trends:

| Pattern | Detection Rule |
|---------|---------------|
| **Front-loaded** | Effort share decreases monotonically across sprints (or highest in first 40% of sprints) |
| **Back-loaded** | Effort share increases monotonically across sprints (or highest in last 40% of sprints) |
| **Stable** | Effort share stays within ±10% across sprints |
| **Spiky** | Effort share has > 2× variation between consecutive sprints |
| **Absent Early** | Zero effort in first sprint(s), then appears |
| **Absent Late** | Present in early sprints, zero in last sprint(s) |

Expected phasing (for comparison):
- Configuration → typically front-loaded (setup work early)
- Development → typically stable or slightly front-loaded
- Testing → typically back-loaded (testing follows development)
- Integration → typically back-loaded (integration after component work)

Flag deviations from expected phasing.

#### Analysis 3.4: Dev-to-Test Ratio

For each Epic, compute:

| Metric | Formula |
|--------|---------|
| **Dev Effort** | Sum of effort for all `devCategories` task types |
| **Test Effort** | Sum of effort for all `testCategories` task types |
| **Dev %** | (Dev Effort / Total Effort) × 100 |
| **Test %** | (Test Effort / Total Effort) × 100 |
| **Dev:Test Ratio** | Dev Effort / Test Effort (e.g., "3:1") |

**Benchmark Assessment per Epic:**

| Test % | Assessment |
|--------|-----------|
| ≥ `testingBenchmarkUpper`% | 🟢 **Well-Tested** — testing effort meets or exceeds industry benchmark |
| `testingBenchmarkLower`% – `testingBenchmarkUpper`% | 🟡 **Adequate** — testing effort is within acceptable range |
| < `testingBenchmarkLower`% | 🔴 **Under-Tested** — testing effort is below minimum threshold |
| 0% (no testing tasks) | 🔴 **No Testing** — no testing effort detected |

Also compute the **overall project dev-to-test ratio** and compare to the industry benchmark (60–70% dev / 30–40% test).

**Per-Sprint Dev-to-Test Ratio:**
- Compute dev:test ratio per sprint to detect if testing is phased appropriately
- Expected: testing effort increases in later sprints as features mature

#### Analysis 3.5: Task Type Effort Calibration

For each task type, assess **estimate consistency**:

| Metric | Formula |
|--------|---------|
| **Min Effort** | Lowest individual task effort |
| **Max Effort** | Highest individual task effort |
| **Mean Effort** | Average effort per task |
| **Median Effort** | Median effort per task |
| **Std Dev** | Standard deviation of task effort |
| **CV (%)** | (Std Dev / Mean) × 100 |
| **P25** | 25th percentile |
| **P75** | 75th percentile |
| **IQR** | P75 − P25 |
| **Typical Range** | P25 – P75 (the "normal" effort band) |
| **Outlier Count** | Tasks with effort > P75 + 1.5 × IQR |

**Calibration Quality Rating per Task Type:**

| CV Range | Rating |
|----------|--------|
| CV < 30% | 🟢 **Well-Calibrated** — estimates are consistent |
| CV 30–60% | 🟡 **Moderate** — some variation in estimates |
| CV > 60% | 🔴 **Poorly Calibrated** — estimates vary widely; review estimation practices |

**Cross-Type Calibration:**
- Are all types estimated at similar granularity?
- Is there a type with disproportionately high avg effort per task? (may indicate different scoping practices)
- Which type has the tightest estimates (lowest CV)?
- Which type has the loosest estimates (highest CV)?

**Effort Consistency by Resource:**
- For each resource × task type, compute avg effort per task
- Do different resources estimate the same task type consistently?
- Flag resources whose avg effort per task type deviates > 50% from the type's overall mean

#### Analysis 3.6: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any Epic has 0% testing effort | 🔴 Critical | `NO_TESTING` |
| 2 | Overall testing effort < `testingBenchmarkLower`% | 🔴 Critical | `PROJECT_UNDER_TESTED` |
| 3 | Any task type has CV > 80% | 🔴 Critical | `HIGHLY_INCONSISTENT_ESTIMATES` |
| 4 | Integration effort > 30% of total in any Epic | 🔴 Critical | `HIGH_INTEGRATION_RISK` |
| 5 | Any Epic has > 50% of effort in a single task type | 🟡 At Risk | `TYPE_CONCENTRATION` |
| 6 | Testing is absent in first 50% of sprints | 🟡 At Risk | `DELAYED_TESTING` |
| 7 | Configuration effort appears in last sprint | 🟡 At Risk | `LATE_CONFIGURATION` |
| 8 | Any resource deviates > 50% from type avg effort | 🟡 At Risk | `RESOURCE_CALIBRATION_GAP` |
| 9 | Integration is back-loaded (>60% in last 2 sprints) | 🟡 At Risk | `BACKLOADED_INTEGRATION` |
| 10 | Overall dev:test ratio is within 60:40 – 70:30 | 🟢 Healthy | `BALANCED_DEV_TEST` |
| 11 | All task types have CV < 40% | 🟢 Healthy | `WELL_CALIBRATED` |
| 12 | Configuration is front-loaded (>60% in first 2 sprints) | 🟢 Healthy | `PROPER_PHASING` |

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
| Task Type Coverage | {%} |
| Dev Categories | {list} |
| Test Categories | {list} |
| Sprints Analyzed | {count} ({date range}) |
| Epic Scope | {Epic IDs or "All"} |
| Testing Benchmark | {lower}% – {upper}% |
| Tasks Detected | {count} |
| Epics Analyzed | {count} ({names}) |
| Features Analyzed | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Overall Task Type Distribution

| Task Type | Tasks | Task % | Effort ({Unit}) | Effort % | Avg Effort/Task | Median | Std Dev | CV (%) | Resources | Top Resource |
|-----------|-------|--------|-----------------|---------|----------------|--------|---------|--------|-----------|-------------|

Bottom row: **Total** — grand totals.

---

### Table 2: Task Type Distribution by Epic

| Epic | {Type1} Tasks (Effort) | {Type2} Tasks (Effort) | {Type3} Tasks (Effort) | ... | Total Tasks | Total Effort ({Unit}) | Dominant Type | Profile |
|------|----------------------|----------------------|----------------------|-----|-------------|----------------------|--------------|---------|

Profile column: Config-Heavy / Dev-Heavy / Integration-Heavy / Test-Heavy / Balanced.

---

### Table 3: Epic Integration Risk

| Epic | Integration Tasks | Integration Effort ({Unit}) | Integration % | Integration Risk |
|------|------------------|----------------------------|--------------|-----------------|

Sorted by Integration % descending. Only Epics with Integration tasks.

---

### Table 4: Task Type Distribution by Sprint

| Sprint | {Type1} Tasks (Effort) | {Type2} Tasks (Effort) | {Type3} Tasks (Effort) | ... | Total Tasks | Total Effort ({Unit}) |
|--------|----------------------|----------------------|----------------------|-----|-------------|----------------------|

---

### Table 5: Phasing Patterns

| Task Type | Sprint 1 (%) | Sprint 2 (%) | Sprint 3 (%) | ... | Pattern | Expected Pattern | Deviation |
|-----------|-------------|-------------|-------------|-----|---------|-----------------|-----------|

Deviation column: ✅ Matches / ⚠️ Differs.

---

### Table 6: Dev-to-Test Ratio by Epic

| Epic | Dev Effort ({Unit}) | Dev % | Test Effort ({Unit}) | Test % | Dev:Test Ratio | Benchmark Assessment |
|------|--------------------|---------|--------------------|---------|---------------|---------------------|

Bottom row: **Overall** project ratio.

---

### Table 7: Dev-to-Test Ratio by Sprint

| Sprint | Dev Effort ({Unit}) | Dev % | Test Effort ({Unit}) | Test % | Dev:Test Ratio | Trend |
|--------|--------------------|---------|--------------------|---------|---------------|-------|

---

### Table 8: Effort Calibration per Task Type

| Task Type | Tasks | Min ({Unit}) | P25 | Mean | Median | P75 | Max ({Unit}) | Std Dev | CV (%) | IQR | Outliers | Calibration Quality |
|-----------|-------|-------------|-----|------|--------|-----|-------------|---------|--------|-----|----------|-------------------|

---

### Table 9: Resource Calibration Consistency

| Resource | {Type1} Avg ({Unit}) | vs Type Avg (%) | {Type2} Avg ({Unit}) | vs Type Avg (%) | ... | Flags |
|----------|---------------------|----------------|---------------------|----------------|-----|-------|

Flags column: ⚠️ for deviations > 50% from type average.

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `NO_TESTING` → "Epic '{name}' has zero testing effort. Add testing tasks to ensure quality coverage before delivery."
- `PROJECT_UNDER_TESTED` → "Overall testing effort is {%}%, below the {lower}% minimum benchmark. Increase testing investment across the project."
- `HIGHLY_INCONSISTENT_ESTIMATES` → "Task type '{type}' has CV {%}% — estimates range from {min} to {max} {unit}. Establish standard effort templates for this task type."
- `HIGH_INTEGRATION_RISK` → "Epic '{name}' has {%}% integration effort — above the 30% threshold. Plan for additional coordination and integration testing."
- `TYPE_CONCENTRATION` → "Epic '{name}' has {%}% of effort in {type}. Verify that other necessary work types are not missing."
- `DELAYED_TESTING` → "Testing effort is absent in the first {N} sprints. Begin testing earlier to catch defects sooner and avoid late-sprint bottlenecks."
- `LATE_CONFIGURATION` → "Configuration work appears in {sprint} (the last sprint). Configuration should ideally be completed early. Verify this is not a setup dependency blocker."
- `RESOURCE_CALIBRATION_GAP` → "Resource '{name}' estimates {type} tasks at {avg} {unit} vs the type average of {typeAvg} {unit} — {%}% deviation. Align estimation practices."
- `BACKLOADED_INTEGRATION` → "Integration effort is concentrated in the last 2 sprints ({%}%). This increases late-project risk — consider incremental integration earlier."
- `BALANCED_DEV_TEST` → "Project dev:test ratio is {ratio}, within the industry benchmark of 60:40 – 70:30. Testing investment is healthy."
- `WELL_CALIBRATED` → "All task types have CV < 40%. Effort estimates are consistent — estimation practices are mature."
- `PROPER_PHASING` → "Configuration effort is front-loaded ({%}% in first 2 sprints). Setup work is properly sequenced."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\task-type-distribution.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall distribution health badge (🟢🟡🔴)
- Summary KPI cards: Total Tasks | Total Effort ({Unit}) | Task Types Detected | Overall Dev:Test Ratio | Testing % | Best-Calibrated Type (lowest CV) | Worst-Calibrated Type (highest CV) | Epics with Integration Risk

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **State Filter**: Checkboxes — ToDo / InProgress / Done. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Overall Task Type Distribution**
- **Pie/Donut chart**: Effort share by task type
  - Color per task type (consistent palette used throughout)
  - Hover tooltip: task count, effort, avg effort/task, top resource
- **Horizontal bar chart**: Effort by task type sorted descending
  - Task count annotations per bar
- **KPI cards**: Dominant type, rarest type, total effort
- Table below with columns from Table 1

**4. Section: Task Type Distribution by Epic**
- **Stacked bar chart**: Per-Epic task-type effort breakdown (absolute values)
  - Each segment colored by task type
  - Total effort label above each bar
- **100% Stacked bar chart**: Per-Epic task-type effort breakdown (percentages)
  - Shows proportional distribution within each Epic
  - Profile badge below each bar
- **Integration risk highlight panel**: Cards for Epics with Integration tasks, showing effort % and risk level
- Tables below with columns from Tables 2 and 3

**5. Section: Task Type Distribution by Sprint**
- **Stacked bar chart**: Per-sprint task-type effort breakdown (absolute)
  - Sprint labels on X-axis, task types stacked
- **Area chart (100% stacked)**: Per-sprint task-type proportions showing phasing trends
  - Each type as a colored area; hover to see exact %
- **Phasing pattern badges**: One badge per task type showing detected pattern (Front-loaded ↗ / Back-loaded ↘ / Stable → / Spiky ⚡)
- Tables below with columns from Tables 4 and 5

**6. Section: Dev-to-Test Ratio**
- **Grouped bar chart**: Per-Epic — Dev effort and Test effort side by side
  - Benchmark range shaded (30–40% test zone)
  - Assessment badge per Epic (🟢/🟡/🔴)
- **Line chart**: Dev:Test ratio across sprints — trend over time
  - Benchmark band (60:40 – 70:30) as shaded region
- **Gauge chart**: Overall project test % with benchmark markings
- Tables below with columns from Tables 6 and 7

**7. Section: Effort Calibration**
- **Box-and-whisker chart**: One box per task type showing effort distribution (min, P25, median, P75, max)
  - Mean marked as diamond point
  - Outliers as individual dots
  - Calibration quality badge above each box
- **Bar chart**: CV per task type — sorted ascending (best-calibrated first)
  - Color-coded by calibration quality (green/yellow/red)
  - Threshold lines at 30% and 60%
- Table below with columns from Table 8

**8. Section: Resource Calibration**
- **Heatmap**: Resource × Task Type — cell value = avg effort per task, color intensity = deviation from type average
  - Green = within ±25% / Yellow = 25–50% deviation / Red = >50% deviation
- **Grouped bar chart**: Per resource — avg effort per task by type, with type average reference lines
- Table below with columns from Table 9

**9. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 10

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
4. Show a "Showing X of Y tasks across N Epics" counter that updates with filters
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
- `overallDistribution`: per-task-type totals (count, effort, %, avg, median, stdDev, CV, resources, topResource)
- `epicDistribution`: per-Epic per-task-type breakdown (count, effort, %, avg) with profile classification
- `epicIntegrationRisk`: Epics with integration tasks and risk level
- `sprintDistribution`: per-sprint per-task-type breakdown (count, effort, %)
- `phasingPatterns`: per-task-type pattern detection (pattern, expected, deviation)
- `devTestByEpic`: per-Epic dev/test effort, ratio, benchmark assessment
- `devTestBySprint`: per-sprint dev/test ratio trend
- `calibration`: per-task-type statistics (min, P25, mean, median, P75, max, stdDev, CV, IQR, outliers, quality)
- `resourceCalibration`: per-resource per-task-type avg effort, deviation from type avg, flags
- `risks`: array of risk assessment objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, benchmarks

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy. All effort metrics reflect counts, not hours." |
| No iteration data on items | Group all under a single "All Sprints" bucket; skip phasing analysis; log: "⚠️ No iteration data — sprint-level distribution and phasing not available" |
| Task type classification < 30% | Use single "General" category; skip type-specific analysis; log: "⚠️ Task type classification insufficient — distribution analysis limited to General category" |
| Only 1 task type detected | Skip distribution comparison; report single-type statistics; log: "ℹ️ Only 1 task type detected — distribution analysis not applicable" |
| Only 1 sprint in scope | Report single-sprint distribution; skip phasing and trend analysis; log: "ℹ️ Single sprint — phasing and trend analysis not available" |
| No testing tasks detected | Flag as critical risk; dev:test ratio = ∞; log: "⚠️ No testing tasks detected — testing coverage is zero" |
| No Parent links on tasks | Cannot resolve hierarchy; label as "Unknown"; skip Epic/Feature breakdown; log: "⚠️ No Parent links — Epic and Feature breakdown not available" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no tasks | Report empty analysis; log: "ℹ️ No tasks found for specified Epic IDs" |
| Single resource in project | Skip resource calibration; log: "ℹ️ Single resource — resource calibration comparison not applicable" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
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
| Grand total effort | {sum} {unit} |
| Overall dev:test ratio | {ratio} ({dev%}:{test%}) |
| Testing benchmark | {lower}% – {upper}% |
| Best-calibrated type | {type} (CV {%}%) |
| Worst-calibrated type | {type} (CV {%}%) |
| Resources analyzed | {count} ({names}) |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Dominant Task Type** — What type of work drives the project? "The dominant task type is {type} at {%}% of total effort ({effort} {unit}). This indicates a {interpretation}."
2. **Dev-to-Test Balance** — Is testing investment adequate? "The overall dev:test ratio is {ratio} ({dev%}%:{test%}%). The industry benchmark is 60–70% dev / 30–40% test. {assessment}."
3. **Under-Tested Epics** — Which Epics need more testing? "Epic '{name}' has only {%}% testing effort — below the {lower}% minimum. Add {needed} {unit} of testing tasks to reach the benchmark."
4. **Integration Risk** — Where is integration complexity concentrated? "{N} Epics have Integration tasks. Epic '{name}' has the highest integration effort at {%}% ({effort} {unit}). Plan for additional coordination and integration testing."
5. **Phasing Assessment** — Is work properly sequenced? "Configuration is {pattern} ({assessment}). Testing is {pattern} ({assessment}). Integration is {pattern} ({assessment})."
6. **Calibration Quality** — How consistent are estimates? "The best-calibrated type is {type} (CV {%}%). The worst is {type} (CV {%}%). {improvement recommendation}."
7. **Resource Estimation Consistency** — Do team members estimate similarly? "{N} resources show > 50% deviation from type averages. {resource} estimates {type} at {avg} {unit} vs the type average of {typeAvg} {unit}."
8. **Actionable Recommendations** — Top 5 actions ranked by impact:
   - Testing investment: "Add testing tasks to Epic '{name}' — testing effort is {%}% vs the {lower}% minimum. Estimate {needed} {unit} of testing."
   - Estimation calibration: "Standardize {type} estimates — CV is {%}%. Establish reference tasks at {median} {unit} as the baseline."
   - Phasing correction: "Move {N} Configuration tasks from {lateSprint} to {earlySprint} to fix late-configuration risk."
   - Integration planning: "Epic '{name}' has {%}% integration effort. Create an integration test plan and allocate integration sprints earlier."
   - Resource alignment: "Align {resource}'s {type} estimates with team norms — their average ({avg} {unit}) is {%}% above the team average ({typeAvg} {unit})."
