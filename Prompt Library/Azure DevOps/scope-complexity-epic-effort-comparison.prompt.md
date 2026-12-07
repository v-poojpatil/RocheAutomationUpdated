---
description: "Scope & Complexity Insights - Epic Effort Comparison: Process-agnostic analysis of average effort per story by Epic, per-Feature effort breakdowns, cross-Epic effort distribution comparison, normalization index for requirement density, and sprint planning implications across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SCI-002-U
  Category:     Scope & Complexity Insights
  Tags:         epic-effort, story-effort, complexity-comparison, effort-distribution, normalization, sprint-planning, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Scope & Complexity Insights — Epic Effort Comparison

## Category
Scope Complexity Analysis

## Purpose
Compare **functional complexity across modules (Epics)** by calculating average effort per story — summing child task effort for each story and aggregating by Epic and Feature. Produce per-Epic and per-Feature statistical breakdowns, cross-Epic effort distribution comparisons (box plots), a **normalization index** that measures effort relative to requirement density (BRD/requirement references in story titles), and **sprint planning implications** that translate effort variance into capacity guidance — across **any Azure DevOps process template** without requiring structural changes.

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
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all Epics with stories in the specified sprints are included. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Epic Effort Comparison.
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
  epicIds: ["{user-provided Epic IDs or 'All'}"]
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
- Title — story description (also used for BRD reference detection)
- Work Item Type — for classification
- State — current state
- Iteration Path — sprint assignment
- Area Path — component/module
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
  storyState, areaPath,
  childTaskCount,
  totalEffort,         // sum of child task effort
  taskTypes,           // set of distinct task types among children
  taskTypeCount,       // count of distinct task types
  brdReferenceCount,   // count of BRD/requirement references in title (see Analysis 3.4)
  tasks: [
    { taskId, title, effort, taskType, state, resource }
  ]
}
```

---

### PHASE 3: Epic Effort Comparison Analysis

#### Analysis 3.1: Per-Epic Statistics

For each Epic containing stories in scope, compute:

| Metric | Formula |
|--------|---------|
| **Story Count** | Number of stories under this Epic |
| **Total Effort** | Sum of totalEffort across all stories in this Epic |
| **Avg Effort/Story** | Total Effort / Story Count |
| **Median Effort** | Median of totalEffort across stories in this Epic |
| **Min Effort Story** | Story with lowest totalEffort (ID, title, effort) |
| **Max Effort Story** | Story with highest totalEffort (ID, title, effort) |
| **Std Dev** | Standard deviation of totalEffort within this Epic |
| **CV (%)** | (Std Dev / Avg Effort) × 100 — measures estimate consistency |
| **P25 / P75** | 25th and 75th percentiles of effort within this Epic |
| **IQR** | P75 − P25 — interquartile range |

Sort by **Avg Effort/Story descending** — heaviest Epics first.

Also compute **cross-Epic summary**:
- Overall Avg Effort/Story (across all stories regardless of Epic)
- Effort range ratio: Max Epic avg / Min Epic avg — how much does complexity vary?
- Which Epic has the **widest** variance (highest CV)?
- Which Epic has the **most consistent** stories (lowest CV)?

#### Analysis 3.2: Per-Feature Statistics

For each Feature (within each Epic), compute:

| Metric | Formula |
|--------|---------|
| **Story Count** | Number of stories under this Feature |
| **Total Effort** | Sum of totalEffort across stories in this Feature |
| **Avg Effort/Story** | Total Effort / Story Count |
| **Median Effort** | Median of totalEffort |
| **Max Effort Story** | Story with highest totalEffort (ID, title, effort) |
| **Effort Spread** | Std Dev of totalEffort within this Feature |
| **Relative to Epic Avg** | (Feature Avg − Epic Avg) / Epic Avg × 100 — percentage above/below Epic average |

**Identify consistently heavy Features:**
- Features where Avg Effort/Story > Epic Avg + 1 StdDev → flag as **Heavy Feature**
- Features where Avg Effort/Story < Epic Avg − 1 StdDev → flag as **Light Feature**
- Others → **Normal Feature**

Rank all Features by Avg Effort/Story descending — the heaviest Features across all Epics.

#### Analysis 3.3: Effort Distribution Comparison

For each Epic, compute distribution data for box plot visualization:

| Metric | Per Epic |
|--------|----------|
| **Min** | Minimum story effort |
| **P25** | 25th percentile |
| **Median (P50)** | 50th percentile |
| **P75** | 75th percentile |
| **Max** | Maximum story effort |
| **Mean** | Average story effort (marked as a point on box plot) |
| **Outliers** | Stories with effort > P75 + 1.5 × IQR or < P25 − 1.5 × IQR |

Cross-Epic comparison insights:
- **Widest variance**: Epic with highest IQR — indicates mixed complexity within the module
- **Narrowest variance**: Epic with lowest IQR — indicates consistent story complexity
- **Most outliers**: Epic with the most outlier stories
- **Distribution shape**: Are distributions skewed right (few large stories) or symmetric?

#### Analysis 3.4: Normalization Index

Assess whether some Epics are "over-estimated" relative to their apparent requirement density.

**BRD/Requirement Reference Detection:**

Scan each story's Title for patterns indicating distinct requirements or BRD references:

| Pattern (case-insensitive) | Example |
|---------------------------|---------|
| BRD followed by number | "BRD-101", "BRD 5.2" |
| Requirement followed by number | "REQ-42", "Requirement 7" |
| Section/item numbering | "4.1.2", "Section 3" |
| Conjunctions suggesting multiple items | "and", "&", "+" splitting multiple concerns |
| Comma-separated deliverables | "Create, update, and delete" |

For each story, count the number of detected requirement references (minimum 1 — every story implicitly covers at least one requirement).

**Normalization Index per Epic:**

| Metric | Formula |
|--------|---------|
| **Avg BRD References/Story** | Mean of brdReferenceCount across stories in this Epic |
| **Avg Effort/Story** | From Analysis 3.1 |
| **Effort per Requirement** | Avg Effort/Story / Avg BRD References/Story |
| **Normalization Index** | Epic's Effort per Requirement / Overall Avg Effort per Requirement |

Interpretation:
- **Index > 1.3** → 🔴 **Over-invested** — more effort per requirement than average; possibly over-estimated or higher implementation complexity
- **Index 0.7 – 1.3** → 🟡 **Normal** — effort proportional to requirement density
- **Index < 0.7** → 🟢 **Efficient** — less effort per requirement; possibly simpler implementation or under-estimated

**Caveat:** If BRD reference detection yields <20% coverage (most stories have no detectable references), skip this analysis and log: "⚠️ Insufficient BRD/requirement references in story titles — Normalization Index not available."

#### Analysis 3.5: Sprint Planning Implications

Translate the cross-Epic effort variance into actionable sprint planning guidance.

**Effort Bands:**

Based on the overall effort distribution, define planning bands:

| Band | Range | Capacity Impact |
|------|-------|----------------|
| **Light** | Below P25 of all story efforts | Low capacity consumption — can fit more stories |
| **Standard** | P25 – P75 | Normal capacity consumption — use as baseline |
| **Heavy** | P75 – P90 | High capacity consumption — plan fewer stories |
| **Very Heavy** | Above P90 | Very high capacity consumption — limit to 1–2 per sprint |

**Per-Epic Planning Multiplier:**

| Metric | Formula |
|--------|---------|
| **Epic Planning Multiplier** | Epic Avg Effort / Overall Avg Effort |
| **Adjusted Story Slots** | Floor(Sprint Capacity / Epic Avg Effort) |

Interpretation: If a sprint typically fits N stories at the overall average, a sprint loaded with stories from a high-multiplier Epic should plan for fewer stories.

**Sprint Mix Impact Simulation:**

For each sprint in scope, compute:
- **Actual Epic mix**: Which Epics contributed stories to this sprint
- **Weighted average effort**: Based on the Epic mix
- **Sprint capacity consumption estimate**: Total effort / Available capacity (if capacity data available)
- **Recommendation**: Is this sprint heavy, balanced, or light?

**Cross-Sprint Balance Assessment:**
- Are certain Epics concentrated in specific sprints?
- Would redistributing stories from heavy Epics across sprints improve balance?

#### Analysis 3.6: Task Type Effort Breakdown by Epic

For each Epic, compute effort breakdown by task type:

| Metric | Per Epic × Task Type |
|--------|---------------------|
| **Effort** | Sum of effort for this task type within this Epic |
| **Effort %** | (Task Type Effort / Epic Total Effort) × 100 |
| **Task Count** | Number of tasks of this type |
| **Avg Effort/Task** | Task Type Effort / Task Count |

Identify:
- Epics that are **Development-heavy** (>60% Development effort)
- Epics that are **Testing-heavy** (>30% Testing effort)
- Epics with **diverse task-type mix** (no single type >40%)
- Any task type that is disproportionately large in one Epic vs others

#### Analysis 3.7: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any Epic has Avg Effort/Story > 2× overall average | 🔴 Critical | `EXTREME_COMPLEXITY_EPIC` |
| 2 | Any Epic has CV > 80% (highly inconsistent story sizes) | 🔴 Critical | `INCONSISTENT_EPIC` |
| 3 | Effort range ratio (Max Epic avg / Min Epic avg) > 3× | 🔴 Critical | `WIDE_COMPLEXITY_GAP` |
| 4 | > 20% of stories are effort outliers (above P90) | 🔴 Critical | `WIDESPREAD_OUTLIERS` |
| 5 | Any Feature flagged as Heavy AND has > 5 stories remaining | 🟡 At Risk | `HEAVY_FEATURE_BACKLOG` |
| 6 | Sprint loaded with > 70% stories from a single high-effort Epic | 🟡 At Risk | `EPIC_CONCENTRATION_RISK` |
| 7 | Normalization Index > 1.5 for any Epic | 🟡 At Risk | `OVER_INVESTED_EPIC` |
| 8 | > 30% of stories have zero effort (no estimates) | 🟡 At Risk | `MISSING_ESTIMATES` |
| 9 | Any Epic is 100% Development (no Testing tasks) | 🟡 At Risk | `NO_TESTING_EFFORT` |
| 10 | All Epics have Avg Effort within ±25% of overall average | 🟢 Healthy | `BALANCED_COMPLEXITY` |
| 11 | All Epics have CV < 40% | 🟢 Healthy | `CONSISTENT_SIZING` |
| 12 | Effort range ratio < 1.5 | 🟢 Healthy | `UNIFORM_COMPLEXITY` |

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
| Epic Scope | {Epic IDs or "All"} |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Epics Analyzed | {count} ({names}) |
| Features Analyzed | {count} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Per-Epic Statistics

| Epic | Stories | Total Effort ({Unit}) | Avg Effort/Story | Median | Min | Max | Std Dev | CV (%) | P25 | P75 | IQR |
|------|---------|----------------------|-----------------|--------|-----|-----|---------|--------|-----|-----|-----|

Sorted by Avg Effort/Story descending. Bottom row: **Overall** summary.

---

### Table 2: Per-Feature Statistics

| Epic | Feature | Stories | Total Effort ({Unit}) | Avg Effort/Story | Median | Max Story | Effort Spread | vs Epic Avg (%) | Weight |
|------|---------|---------|----------------------|-----------------|--------|-----------|-------------|----------------|--------|

Weight column: 🔴 Heavy / 🟡 Normal / 🟢 Light.

Sorted by Avg Effort/Story descending.

---

### Table 3: Top Heaviest Features (Ranked)

| Rank | Feature | Epic | Stories | Avg Effort/Story ({Unit}) | Max Story (ID – Title – Effort) | vs Overall Avg (%) |
|------|---------|------|---------|--------------------------|-------------------------------|-------------------|

Top 10 heaviest Features across all Epics, ranked by Avg Effort/Story.

---

### Table 4: Effort Distribution by Epic (Box Plot Data)

| Epic | Min | P25 | Median | P75 | Max | Mean | IQR | Outlier Count | Outlier Stories |
|------|-----|-----|--------|-----|-----|------|-----|--------------|----------------|

---

### Table 5: Normalization Index

| Epic | Stories | Avg BRD Refs/Story | Avg Effort/Story ({Unit}) | Effort per Requirement ({Unit}) | Normalization Index | Interpretation |
|------|---------|-------------------|--------------------------|-------------------------------|--------------------|--------------------|

Sorted by Normalization Index descending.

Note: Only shown if BRD reference detection coverage ≥20%.

---

### Table 6: Sprint Planning — Effort Bands

| Band | Effort Range ({Unit}) | Stories in Band | % of Total | Capacity Impact | Sprint Slot Guidance |
|------|----------------------|-----------------|-----------|----------------|---------------------|

---

### Table 7: Per-Epic Planning Multiplier

| Epic | Avg Effort/Story ({Unit}) | Planning Multiplier | Adjusted Story Slots/Sprint | Recommendation |
|------|--------------------------|--------------------|-----------------------------|----------------|

---

### Table 8: Sprint Mix Analysis

| Sprint | Stories | Epic Mix | Weighted Avg Effort ({Unit}) | Total Effort ({Unit}) | Load Assessment | Recommendation |
|--------|---------|----------|---------------------------|---------------------|----------------|----------------|

Load Assessment: 🟢 Light / 🟡 Balanced / 🔴 Heavy.

---

### Table 9: Task Type Effort by Epic

| Epic | {TaskType1} Effort (%) | {TaskType2} Effort (%) | {TaskType3} Effort (%) | ... | Dominant Type | Profile |
|------|----------------------|----------------------|----------------------|-----|---------------|---------|

Profile: Dev-Heavy / Test-Heavy / Diverse / Balanced.

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `EXTREME_COMPLEXITY_EPIC` → "Epic '{name}' averages {avg} {unit}/story — 2×+ the overall average ({overall} {unit}). Consider breaking stories down further before sprint commitment."
- `INCONSISTENT_EPIC` → "Epic '{name}' has CV {%}% — story sizes vary widely. Use reference stories for estimation calibration."
- `WIDE_COMPLEXITY_GAP` → "The gap between the most complex Epic ({name}, {avg} {unit}) and simplest ({name}, {avg} {unit}) is {ratio}×. Sprint loading must account for which Epics dominate the sprint."
- `WIDESPREAD_OUTLIERS` → "{%}% of stories exceed P90 ({p90} {unit}). Review estimation practices for large stories."
- `HEAVY_FEATURE_BACKLOG` → "Feature '{name}' under Epic '{epic}' is flagged Heavy with {N} stories. Plan for higher capacity consumption."
- `EPIC_CONCENTRATION_RISK` → "Sprint '{name}' has {%}% stories from high-effort Epic '{epic}'. Redistribute to balance load."
- `OVER_INVESTED_EPIC` → "Epic '{name}' has Normalization Index {value} — effort per requirement is {%}% above average. Review whether estimates are inflated."
- `MISSING_ESTIMATES` → "{%}% of stories have zero effort. Estimation coverage must improve for reliable planning."
- `NO_TESTING_EFFORT` → "Epic '{name}' has no Testing effort. Verify that testing tasks exist or are tracked separately."
- `BALANCED_COMPLEXITY` → "All Epics have average effort within ±25% of the overall mean. Functional complexity is well-balanced."
- `CONSISTENT_SIZING` → "All Epics have CV < 40%. Story sizing is consistent across modules."
- `UNIFORM_COMPLEXITY` → "Effort range ratio is {ratio}×. Module complexity is uniform — sprint loading is simpler."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\epic-effort-comparison.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall complexity balance badge (🟢🟡🔴)
- Summary KPI cards: Total Epics | Total Features | Total Stories | Total Tasks | Overall Avg Effort/Story ({Unit}) | Effort Range Ratio | Max Epic CV (%) | Stories with Estimates (%)

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Feature Filter**: Multi-select checkboxes — filter by Feature(s). Default: all selected
- **Effort Band Filter**: Checkboxes — Light / Standard / Heavy / Very Heavy. Default: all checked
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Per-Epic Effort Comparison**
- **Horizontal bar chart**: Avg Effort/Story per Epic, sorted descending
  - Color-coded by relative rank (green = below average, yellow = near average, red = above average)
  - Overall average line as vertical reference
  - Hover tooltip: story count, total effort, median, std dev, CV
- **KPI cards**: Heaviest Epic, Lightest Epic, Range Ratio, Overall Avg
- Table below with columns from Table 1

**4. Section: Box Plot — Effort Distribution per Epic**
- **Box-and-whisker chart**: One box per Epic showing Min, P25, Median, P75, Max
  - Mean marked as a diamond point
  - Outlier stories shown as individual dots
  - Color-coded by IQR width (wider = more color intensity)
- **Variance comparison bar**: IQR per Epic side-by-side
- **Insights panel**: Widest variance Epic, narrowest, most outliers, distribution shape
- Table below with columns from Table 4

**5. Section: Per-Feature Breakdown**
- **Grouped bar chart**: Avg Effort/Story per Feature, grouped by parent Epic
  - Color-coded by weight (Heavy/Normal/Light)
  - Epic average reference lines per group
- **Top 10 Heaviest Features**: Horizontal bar with Feature name and effort
- Tables below with columns from Tables 2 and 3

**6. Section: Normalization Index**
- **Scatter plot**: X = Avg BRD Refs/Story, Y = Avg Effort/Story, bubble size = Story Count
  - Color by Normalization Index tier (🔴/🟡/🟢)
  - Quadrant lines at overall averages
- **Bar chart**: Normalization Index per Epic with threshold lines at 0.7 and 1.3
- Table below with columns from Table 5
- Note: Section hidden if BRD reference coverage < 20%

**7. Section: Sprint Planning Guidance**
- **Donut chart**: Story distribution across effort bands
- **Per-Epic multiplier bar chart**: Planning Multiplier per Epic with 1.0 reference line
  - Adjusted story slots annotation per bar
- Tables below with columns from Tables 6 and 7

**8. Section: Sprint Mix Analysis**
- **Stacked bar chart**: Per-sprint story count stacked by Epic
  - Total effort line overlay (secondary Y-axis)
  - Load assessment badge above each bar (🟢/🟡/🔴)
- **Heatmap**: Sprint × Epic — cell value = effort contribution, color intensity = proportion
- Table below with columns from Table 8

**9. Section: Task Type Profile by Epic**
- **Stacked bar chart**: Per-Epic effort breakdown by task type (100% stacked)
  - Each segment colored by task type
- **Radar chart**: Per-Epic task-type profile (each axis = task type, value = %)
  - One radar trace per Epic, overlay for comparison
- Table below with columns from Table 9

**10. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 10

**11. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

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
4. Show a "Showing X of Y stories across N Epics" counter that updates with filters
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
- `epicStats`: per-Epic statistics (story count, total effort, avg, median, min, max, stdDev, CV, P25, P75, IQR)
- `featureStats`: per-Feature statistics with Epic context, weight classification
- `topFeatures`: ranked list of heaviest Features
- `distributions`: per-Epic box plot data (min, P25, median, P75, max, mean, outliers)
- `normalization`: per-Epic BRD reference counts, effort per requirement, index values
- `effortBands`: story counts per band with ranges
- `planningMultipliers`: per-Epic multiplier, adjusted story slots
- `sprintMix`: per-sprint Epic composition, weighted avg effort, load assessment
- `taskTypeByEpic`: per-Epic task-type effort breakdown
- `risks`: array of risk assessment objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy. All effort metrics reflect counts, not hours." |
| No iteration data on items | Group all under a single "All Sprints" bucket; log: "⚠️ No iteration data — sprint-level analysis not available" |
| Stories with no child tasks | Include with totalEffort = 0 and childTaskCount = 0; log count: "⚠️ {N} stories have no child tasks" |
| No Parent links on stories | Cannot resolve Feature/Epic; label as "Unknown"; skip Feature breakdown; log: "⚠️ No Parent links — Feature/Epic hierarchy not available" |
| Only 1 Epic in scope | Skip cross-Epic comparison; report single-Epic statistics; log: "ℹ️ Single Epic — cross-Epic comparison not applicable" |
| Only 1 story per Epic | Skip per-Epic distribution stats (StdDev, IQR); log: "ℹ️ Epics with 1 story — distribution statistics not applicable" |
| Task type classification < 30% | Use single "General" category; skip task-type breakdown; log: "⚠️ Task type classification insufficient — type breakdown not available" |
| BRD reference detection < 20% | Skip Normalization Index; log: "⚠️ Insufficient BRD/requirement references — Normalization Index not available" |
| Zero-effort stories present | Include in analysis; flag separately; log: "⚠️ {N} stories ({%}%) have zero effort — these affect averages" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no stories | Report empty analysis; log: "ℹ️ No stories found for specified Epic IDs" |
| All stories in Done state | Report historical effort analysis; all metrics still valid; log: "ℹ️ All stories Done — effort analysis reflects completed work" |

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
| Stories with children | {count} ({%}) |
| Stories without children (zero effort) | {count} ({%}) |
| Overall Avg Effort/Story | {value} {unit} |
| Effort range ratio (max/min Epic avg) | {value}× |
| BRD reference detection coverage | {%} or "N/A" |
| Normalization Index available | Yes / No |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Heaviest Epic** — Which module has the most complex stories? "Epic '{name}' has the highest Avg Effort/Story ({avg} {unit}) with {N} stories. It is {multiplier}× the overall average."
2. **Lightest Epic** — Which module has the simplest stories? "Epic '{name}' averages only {avg} {unit}/story — {multiplier}× the overall average. Stories here consume the least capacity."
3. **Variance Leader** — Which Epic has the most inconsistent story sizes? "Epic '{name}' has CV {%}% — effort ranges from {min} to {max} {unit}. Consider establishing reference stories for calibration."
4. **Heaviest Feature** — Which Feature drives the most effort? "Feature '{name}' under Epic '{epic}' averages {avg} {unit}/story, {%}% above the overall average."
5. **Distribution Shape** — Are effort distributions skewed or symmetric? "Most Epics show a right-skewed distribution — a few high-effort stories pull the average up. The median ({median} {unit}) is a better planning baseline than the mean."
6. **Normalization Insight** — Which Epics are over-invested? "Epic '{name}' has Normalization Index {value} — effort per requirement is {%}% above average, suggesting higher implementation complexity or over-estimation." *(Only if Normalization Index is available.)*
7. **Sprint Planning Guidance** — "A sprint loaded primarily with '{heavyEpic}' stories should plan for {slots} stories (vs {normalSlots} for the overall average). Use the planning multiplier to adjust sprint loading by Epic composition."
8. **Actionable Recommendations** — Top 5 actions ranked by impact:
   - Estimation calibration: "Epic '{name}' has the highest CV ({%}%). Establish 2–3 reference stories as calibration points."
   - Story splitting: "Feature '{name}' has {N} stories averaging {avg} {unit}. Consider splitting stories exceeding {threshold} {unit}."
   - Sprint rebalancing: "Sprint '{name}' is {%}% loaded with high-effort Epic '{epic}'. Redistribute to lighter sprints."
   - Cross-Epic leveling: "Pair stories from '{heavyEpic}' (avg {heavy} {unit}) with stories from '{lightEpic}' (avg {light} {unit}) in the same sprint for balanced loading."
   - Testing gap: "Epic '{name}' has {%}% Development effort with no Testing. Add testing tasks to ensure quality coverage."
