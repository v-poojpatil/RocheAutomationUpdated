---
description: "Scope & Complexity Insights - Effort per Functional Module: Process-agnostic analysis of effort distribution across Epics and Features, Epic-Feature mapping validation, complexity comparison with effort-per-requirement ratios, Epic sprint timeline and delivery span, and Feature priority matrix for management attention across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SCI-005-U
  Category:     Scope & Complexity Insights
  Tags:         effort, functional-module, epic, feature, mapping, timeline, priority-matrix, complexity-rank, sprint-span, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Scope & Complexity Insights — Effort per Functional Module

## Category
Scope Complexity Analysis

## Purpose
Analyze **effort distribution across functional modules (Epics and Features)** — how effort is allocated to each Epic and its child Features, validate **Epic-Feature mapping** (orphan stories, cross-Epic splits), compare **complexity** by computing effort-per-requirement ratios, build an **Epic sprint timeline** showing delivery concentration vs spread, and generate a **Feature priority matrix** that highlights high-effort Features requiring management attention — across **any Azure DevOps process template** without requiring structural changes.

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

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Effort per Functional Module analysis.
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

#### Step 2.2: Retrieve Story-Level Work Items

Query all story-level (execution-level) work items across the sprints in `iterationScope`, filtered by the project.

**Apply the same pagination rules** as Step 2.1 (50 IDs/query, 200 IDs/batch).

Retrieve the following fields per batch:
- Title — story description (for requirement reference detection)
- Work Item Type — for classification
- State — current state
- Iteration Path — sprint assignment
- Area Path — component/module
- Parent — for Feature/Epic ancestry mapping

#### Step 2.3: Classify Task Types

For each leaf-level work item, assign a task-type category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.taskTypeSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.taskTypeSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title (and Description if fetched):
  1. Check Title for keyword match (case-insensitive) using the category patterns from Step 1.4
  2. Check Tags for keyword match
  3. Assign first matching type; default to "Other"

#### Step 2.4: Traverse Hierarchy to Stories, Features & Epics

For each leaf-level work item, resolve the parent chain:
- **Story** — the direct parent (execution-level ancestor). Cache all parent lookups to avoid redundant calls.
- **Feature** — walk up from Story via Parent field. Cache lookups.
- **Epic** — walk up from Feature via Parent field. Cache lookups.

For each story-level work item (from Step 2.2), also resolve:
- **Feature** — direct parent.
- **Epic** — parent of Feature.

If `epicIds` was provided, discard items whose resolved Epic ID is not in the list.

If the Parent field is empty at any level, label as "Unknown Story" / "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.5: Retrieve Epic & Feature Metadata

For each unique Epic and Feature discovered, fetch:
- Title — display name
- Work Item Type — for type confirmation
- State — current state

Cache to avoid redundant lookups.

#### Step 2.6: Build Task-Level Dataset

For each leaf-level work item, assemble:

```
{
  taskId, taskTitle, taskType,
  effort,
  sprint, sprintIndex,
  resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, areaPath
}
```

#### Step 2.7: Build Story-Level Dataset

For each story-level work item, assemble:

```
{
  storyId, storyTitle,
  sprint, sprintIndex,
  featureId, featureTitle,
  epicId, epicTitle,
  storyState,
  childTaskCount,     // count of child tasks from Step 2.6
  totalEffort,        // sum of child task effort
  sprints             // set of distinct sprints from child tasks
}
```

---

### PHASE 3: Effort per Functional Module Analysis

#### Analysis 3.1: Epic & Feature Effort Summary

Aggregate effort at two levels — Epic and Feature:

**Per Feature (within each Epic):**

| Metric | Formula |
|--------|---------|
| **Stories** | Count of distinct stories under this Feature |
| **Tasks** | Count of leaf-level tasks under this Feature |
| **Effort** | Sum of effort across all tasks in this Feature |
| **% of Epic** | (Feature Effort / Epic Total Effort) × 100 |
| **% of Total** | (Feature Effort / Grand Total Effort) × 100 |
| **Avg Effort/Story** | Feature Effort / Feature Story Count |
| **Avg Tasks/Story** | Feature Task Count / Feature Story Count |

**Per Epic (aggregated across Features):**

| Metric | Formula |
|--------|---------|
| **Features** | Count of child Features |
| **Stories** | Count of all stories (across Features) |
| **Tasks** | Count of all tasks |
| **Effort** | Sum of all task effort |
| **% of Total** | (Epic Effort / Grand Total Effort) × 100 |
| **Avg Effort/Story** | Epic Effort / Epic Story Count |
| **Avg Effort/Feature** | Epic Effort / Epic Feature Count |

Sort Epics by **total effort descending** — highest-effort modules first.

**Effort Ranking:**
- Assign each Epic a rank (1 = highest effort, N = lowest)
- Compare: Does the effort ranking match any logical or specification ordering?
- Identify the **top 3 Epics** (highest effort) and **bottom 3** (lowest) — are they expected to be in these positions?

#### Analysis 3.2: Epic-Feature Mapping Validation

Validate the structural integrity of the Epic → Feature → Story hierarchy:

**Mapping Table:**
For each Epic, list its child Features. For each Feature, list its child Stories.

**Anomaly Detection:**

| Check | Detection Rule | Severity |
|-------|---------------|----------|
| **Orphan Stories** | Stories with no Feature parent (Feature = Unknown) | 🔴 Critical |
| **Orphan Features** | Features with no Epic parent (Epic = Unknown) | 🔴 Critical |
| **Empty Features** | Features with 0 stories in scope | 🟡 Warning |
| **Empty Epics** | Epics with 0 stories in scope | 🟡 Warning |
| **Single-Story Features** | Features with exactly 1 story | 🟡 Info |
| **Cross-Sprint Features** | Features whose stories span all sprints (may indicate poor scoping) | 🟡 Info |

**Orphan Analysis:**
- Count stories with Unknown Feature / Unknown Epic
- List orphan stories with: storyId, title, sprint, effort, area path
- Suggest potential parent Feature/Epic based on area path or title similarity

**Feature Concentration:**
- For each Epic, compute what % of effort comes from the top Feature
- Flag Epics where a single Feature contributes > 60% of effort (concentration risk)

#### Analysis 3.3: Complexity Comparison

Compare effort intensity across Epics and Features by computing **effort per story** and **effort per requirement** metrics:

**Per Epic:**

| Metric | Formula |
|--------|---------|
| **Stories** | Count of stories |
| **Tasks** | Count of tasks |
| **Total Effort** | Sum of effort |
| **Avg Tasks/Story** | Tasks / Stories |
| **Avg Effort/Story** | Total Effort / Stories |
| **Median Effort/Story** | Median of story-level totalEffort |
| **Effort Spread (CV%)** | (StdDev / Mean) × 100 |
| **Complexity Rank** | Rank by Avg Effort/Story descending (1 = most complex) |

**Requirement Density Estimation:**

Since specification requirement counts may not be available in ADO, estimate requirement density from story titles:

- Scan each story's Title for patterns indicating distinct requirements or BRD references:
  - BRD followed by number (e.g., "BRD-101", "BRD 5.2")
  - Requirement followed by number (e.g., "REQ-42")
  - Section/item numbering (e.g., "4.1.2", "Section 3")
  - Conjunctions suggesting multiple items ("and", "&", "+")
  - Comma-separated deliverables

- For each story, count detected references (minimum 1 per story)
- Per Epic: sum estimated requirements

**Effort per Requirement (if detectable):**

| Metric | Formula |
|--------|---------|
| **Est. Requirements** | Sum of detected requirement references across stories |
| **Effort per Requirement** | Total Effort / Est. Requirements |
| **Requirement Density Rank** | Rank by Effort per Requirement descending (1 = highest effort/req) |

If requirement detection coverage < 20%, skip this sub-analysis and log a warning.

**Complexity Matrix:**
- Combine Complexity Rank (by effort/story) and Requirement Density Rank (by effort/requirement)
- Epics ranking high on both = genuinely complex modules
- Epics ranking high on effort/req but low on effort/story = many small complex requirements

#### Analysis 3.4: Epic Sprint Timeline

For each Epic, determine the sprint distribution of its work:

| Metric | Per Epic × Sprint |
|--------|-------------------|
| **Story Count** | Number of stories assigned to this sprint for this Epic |
| **Effort** | Sum of effort in this sprint for this Epic |
| **Effort %** | (Sprint Effort / Epic Total Effort) × 100 |

**Timeline Metrics per Epic:**

| Metric | Formula |
|--------|---------|
| **First Sprint** | Earliest sprint with stories for this Epic |
| **Last Sprint** | Latest sprint with stories for this Epic |
| **Span** | Last Sprint Index − First Sprint Index + 1 |
| **Active Sprints** | Count of sprints with non-zero effort |
| **Concentration Ratio** | Max single-sprint effort % — how concentrated the work is |
| **Delivery Pattern** | Classification (see below) |

**Delivery Pattern Classification:**

| Pattern | Detection Rule |
|---------|---------------|
| **Concentrated** | Span ≤ 2 sprints OR Concentration Ratio > 60% |
| **Spread** | Span = total sprint count (work in every sprint) |
| **Front-Loaded** | > 60% of effort in first half of sprints |
| **Back-Loaded** | > 60% of effort in last half of sprints |
| **Balanced** | Effort distributed within ±20% across active sprints |

**Sprint Load Analysis:**
For each sprint, compute the total effort and the Epic mix — which Epics contribute to each sprint and in what proportions.

#### Analysis 3.5: Feature Priority Matrix

Build a multi-dimensional priority matrix for all Features:

**Per Feature:**

| Metric | Formula |
|--------|---------|
| **Total Effort** | Sum of effort across tasks |
| **Story Count** | Number of stories |
| **Sprint Span** | Number of distinct sprints with effort |
| **Avg Effort/Story** | Total Effort / Story Count |
| **Complexity Score** | Avg Effort/Story × (Sprint Span / Total Sprints) — normalized |
| **Attention Priority** | Rank by Complexity Score descending |

**Priority Quadrants (for scatter/bubble visualization):**

| Quadrant | Criteria | Interpretation |
|----------|----------|---------------|
| **High Effort + High Story Count** (top-right) | Above median effort AND above median stories | Large module — needs sustained attention |
| **High Effort + Low Story Count** (top-left) | Above median effort AND below median stories | Few but very complex stories — risk of underestimation |
| **Low Effort + High Story Count** (bottom-right) | Below median effort AND above median stories | Many small stories — manageable but high admin overhead |
| **Low Effort + Low Story Count** (bottom-left) | Below median effort AND below median stories | Small module — minimal management attention needed |

**Top Features Requiring Attention:**
- Rank Features by Complexity Score descending
- Top 5 Features are "Management Focus" items — they have the most effort, complexity, or sprint spread
- For each, provide: Epic parent, effort, story count, sprint span, key risk

#### Analysis 3.6: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any Epic has > 40% of total project effort | 🔴 Critical | `EPIC_DOMINANCE` |
| 2 | > 10% of stories are orphans (Unknown Feature/Epic) | 🔴 Critical | `ORPHAN_STORIES` |
| 3 | Any Feature contributes > 60% of its parent Epic's effort | 🔴 Critical | `FEATURE_CONCENTRATION` |
| 4 | Any Epic has Span = total sprint count AND Concentration Ratio < 20% | 🔴 Critical | `EPIC_SPRAWL` |
| 5 | Any Empty Epic (0 stories in scope) | 🟡 At Risk | `EMPTY_EPIC` |
| 6 | Any Empty Feature (0 stories in scope) | 🟡 At Risk | `EMPTY_FEATURE` |
| 7 | > 3 Epics are back-loaded (>60% effort in last half) | 🟡 At Risk | `BACKLOADED_PROJECT` |
| 8 | Effort CV across Epics > 80% (highly uneven distribution) | 🟡 At Risk | `UNEVEN_DISTRIBUTION` |
| 9 | > 5 Features have Sprint Span = total sprint count | 🟡 At Risk | `FEATURE_SPRAWL` |
| 10 | All Epics have Span ≤ 3 sprints | 🟢 Healthy | `FOCUSED_DELIVERY` |
| 11 | No orphan stories detected | 🟢 Healthy | `CLEAN_HIERARCHY` |
| 12 | Effort CV across Epics < 40% | 🟢 Healthy | `BALANCED_DISTRIBUTION` |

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
| Epics Detected | {count} ({names}) |
| Features Detected | {count} |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Epic Effort Summary

| Rank | Epic | Features | Stories | Tasks | Effort ({Unit}) | % of Total | Avg Effort/Story | Avg Effort/Feature |
|------|------|----------|---------|-------|-----------------|-----------|-----------------|-------------------|

Sorted by Effort descending. Bottom row: **Total** — grand totals.

---

### Table 2: Feature Effort Summary (within Epics)

| Epic | Feature | Stories | Tasks | Effort ({Unit}) | % of Epic | % of Total | Avg Effort/Story | Avg Tasks/Story |
|------|---------|---------|-------|-----------------|----------|-----------|-----------------|----------------|

Grouped by Epic, sorted by Effort descending within each Epic.

---

### Table 3: Epic-Feature Mapping

| Epic | Features (count) | Feature Names | Stories (total) | Orphan Stories | Top Feature (% of Epic) | Concentration Risk |
|------|-----------------|---------------|----------------|---------------|------------------------|-------------------|

---

### Table 4: Orphan Stories (if any)

| Story ID | Title | Sprint | Effort ({Unit}) | Area Path | Potential Parent Feature | Potential Parent Epic |
|----------|-------|--------|-----------------|-----------|------------------------|---------------------|

---

### Table 5: Complexity Comparison

| Epic | Stories | Tasks | Total Effort ({Unit}) | Avg Tasks/Story | Avg Effort/Story | Median Effort/Story | CV (%) | Complexity Rank | Est. Requirements | Effort/Requirement | Req Density Rank |
|------|---------|-------|----------------------|----------------|-----------------|--------------------|---------|-----------------|-----------------|--------------------|-----------------|

Sorted by Complexity Rank ascending (most complex first).

Note: Est. Requirements and Effort/Requirement columns only shown if requirement detection coverage ≥ 20%.

---

### Table 6: Epic Sprint Timeline

| Epic | {Sprint 1} | {Sprint 2} | {Sprint 3} | ... | Total Effort ({Unit}) | First Sprint | Last Sprint | Span | Active Sprints | Concentration (%) | Pattern |
|------|-----------|-----------|-----------|-----|----------------------|-------------|------------|------|---------------|-------------------|---------|

Cell values: Effort ({Unit}) and story count. Empty cells for sprints with no work.

Pattern column: Concentrated / Spread / Front-Loaded / Back-Loaded / Balanced.

---

### Table 7: Sprint Load Composition

| Sprint | Total Effort ({Unit}) | {Epic1} Effort (%) | {Epic2} Effort (%) | {Epic3} Effort (%) | ... | Epic Count | Dominant Epic |
|--------|----------------------|-------------------|-------------------|-------------------|-----|-----------|--------------|

---

### Table 8: Feature Priority Matrix

| Rank | Feature | Epic | Effort ({Unit}) | Stories | Sprint Span | Avg Effort/Story | Complexity Score | Quadrant | Attention Level |
|------|---------|------|-----------------|---------|-------------|-----------------|-----------------|----------|----------------|

Sorted by Complexity Score descending.

Quadrant column: 🔴 High-Effort/High-Stories / 🟡 High-Effort/Low-Stories / 🟡 Low-Effort/High-Stories / 🟢 Low-Effort/Low-Stories.

---

### Table 9: Top 5 Features Requiring Management Attention

| Rank | Feature | Epic | Effort ({Unit}) | Stories | Sprint Span | Key Risk | Recommended Action |
|------|---------|------|-----------------|---------|-------------|---------|-------------------|

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `EPIC_DOMINANCE` → "Epic '{name}' accounts for {%}% of total effort. This module dominates the project — ensure adequate resources and monitor closely."
- `ORPHAN_STORIES` → "{count} stories ({%}%) have no Feature/Epic parent. Assign these to the correct hierarchy to ensure accurate module tracking."
- `FEATURE_CONCENTRATION` → "Feature '{name}' under Epic '{epic}' contributes {%}% of the Epic's effort. If this Feature is delayed, the entire Epic is at risk."
- `EPIC_SPRAWL` → "Epic '{name}' spans all {count} sprints with effort evenly distributed. This indicates the module lacks clear delivery milestones — consider phasing."
- `EMPTY_EPIC` → "Epic '{name}' has no stories in the analyzed sprints. Verify this is intentional or if stories are assigned to incorrect iterations."
- `EMPTY_FEATURE` → "Feature '{name}' under Epic '{epic}' has no stories in scope. Verify it is scheduled for future sprints or has been descoped."
- `BACKLOADED_PROJECT` → "{count} Epics have >60% of effort in the second half of sprints. Late-heavy delivery increases schedule risk."
- `UNEVEN_DISTRIBUTION` → "Effort CV across Epics is {%}% — some modules require significantly more effort than others. Verify resource allocation matches module effort."
- `FEATURE_SPRAWL` → "{count} Features span all {sprintCount} sprints. These Features lack delivery focus — consider splitting into sprint-sized increments."
- `FOCUSED_DELIVERY` → "All Epics have a delivery span ≤ 3 sprints. Module delivery is focused and time-boxed."
- `CLEAN_HIERARCHY` → "No orphan stories detected. The Epic → Feature → Story hierarchy is complete."
- `BALANCED_DISTRIBUTION` → "Effort CV across Epics is {%}% — effort is balanced across modules."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\effort-per-functional-module.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall module health badge (🟢🟡🔴)
- Summary KPI cards: Total Epics | Total Features | Total Stories | Total Tasks | Grand Total Effort ({Unit}) | Avg Effort/Story ({Unit}) | Orphan Stories | Max Epic Effort Share (%)

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Feature Filter**: Multi-select checkboxes — filter by Feature(s). Default: all selected
- **State Filter**: Checkboxes — ToDo / InProgress / Done. Default: all checked
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Epic Effort Summary**
- **Horizontal bar chart**: Total effort per Epic, sorted descending
  - Color-coded by effort rank (darkest = highest)
  - Grand total effort label
  - Hover tooltip: features, stories, tasks, effort, %, avg effort/story
- **Pie/Donut chart**: Effort share by Epic
  - Segment labels with Epic name and %
- **KPI cards**: Highest-effort Epic, lowest-effort Epic, effort range ratio
- Table below with columns from Table 1

**4. Section: Feature Effort Breakdown**
- **Stacked bar chart**: Per-Epic — effort by Feature (absolute)
  - Each Feature as a colored segment within its parent Epic bar
  - Feature labels on hover
- **Treemap**: Hierarchical visualization — Epic → Feature → effort
  - Rectangle size proportional to effort
  - Color by Epic
- Tables below with columns from Tables 2 and 3

**5. Section: Epic-Feature Mapping & Orphans**
- **Hierarchy diagram**: Tree visualization showing Epic → Feature → Story count
  - Orphan stories highlighted in red
  - Empty Features/Epics shown with dashed borders
- **Anomaly cards**: One card per mapping issue (orphans, empty nodes, concentration risk)
- Tables below with columns from Tables 3 and 4

**6. Section: Complexity Comparison**
- **Grouped bar chart**: Per-Epic — Avg Effort/Story and Avg Tasks/Story side-by-side
  - Color by Complexity Rank (red = most complex, green = least)
- **Scatter plot**: X = Stories, Y = Avg Effort/Story, Bubble size = Total Effort
  - Color by Complexity Rank
  - Quadrant lines at medians
- Table below with columns from Table 5

**7. Section: Epic Sprint Timeline**
- **Heatmap grid**: Rows = Epics, Columns = Sprints, Cell value = effort
  - Color intensity by effort amount (darker = more effort)
  - Empty cells for sprints with no work
  - Span bracket showing First → Last sprint per Epic
- **Stacked bar chart per Sprint**: Sprint load composition — which Epics contribute to each sprint
  - Total effort label above each bar
  - Dominant Epic highlighted
- **Pattern badges**: One badge per Epic showing delivery pattern (Concentrated/Spread/Front-Loaded/Back-Loaded/Balanced)
- Tables below with columns from Tables 6 and 7

**8. Section: Feature Priority Matrix**
- **Bubble chart (scatter)**: X = Total Feature Effort, Y = Story Count, Bubble size = Sprint Span
  - Color by parent Epic
  - Quadrant lines at medians with quadrant labels
  - Top 5 Features labeled
- **Priority ranking bar chart**: Features ranked by Complexity Score descending
  - Top 5 highlighted with "Management Focus" badge
- Tables below with columns from Tables 8 and 9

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
4. Show a "Showing X of Y tasks across N Epics, M Features" counter that updates with filters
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
- `epicSummary`: per-Epic statistics (rank, features, stories, tasks, effort, %, avg effort/story, avg effort/feature)
- `featureSummary`: per-Feature statistics with parent Epic (stories, tasks, effort, % of Epic, % of total, avg effort/story)
- `epicFeatureMapping`: per-Epic Feature list, orphan counts, concentration metrics
- `orphanStories`: array of stories with no Feature/Epic parent
- `complexityComparison`: per-Epic complexity metrics (avg tasks/story, avg/median effort/story, CV, rank, est. requirements, effort/req)
- `epicTimeline`: per-Epic per-sprint effort matrix, span, active sprints, concentration, pattern
- `sprintLoad`: per-sprint Epic composition (effort, %, dominant Epic)
- `featurePriorityMatrix`: per-Feature metrics (effort, stories, span, complexity score, quadrant, attention level)
- `topFeatures`: ranked list of top 5 Features requiring attention
- `risks`: array of risk assessment objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy. All effort metrics reflect counts, not hours." |
| No iteration data on items | Group all under a single "All Sprints" bucket; skip timeline analysis; log: "⚠️ No iteration data — sprint timeline not available" |
| No Parent links on tasks | Cannot resolve hierarchy; label as "Unknown"; skip Epic/Feature breakdown; log: "⚠️ No Parent links — hierarchy resolution not possible" |
| All stories are orphans | Skip Feature/Epic analysis; report flat effort summary; log: "⚠️ All stories are orphans — no Epic/Feature hierarchy detected" |
| Only 1 Epic in scope | Skip cross-Epic comparison; report single-Epic detail; log: "ℹ️ Single Epic — cross-Epic comparison not applicable" |
| Only 1 Feature per Epic | Skip within-Epic Feature breakdown; log: "ℹ️ Epics have single Features — Feature concentration analysis not applicable" |
| Only 1 sprint in scope | Skip timeline and phasing analysis; log: "ℹ️ Single sprint — timeline analysis not available" |
| Task type classification < 30% | Use single "General" category; log: "⚠️ Task type classification insufficient — type breakdown not available" |
| Requirement detection < 20% | Skip effort-per-requirement analysis; log: "⚠️ Insufficient requirement references in story titles — effort/requirement analysis not available" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs" |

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
| Grand total effort | {sum} {unit} |
| Orphan stories | {count} ({%}%) |
| Empty Features | {count} |
| Empty Epics | {count} |
| Avg Features per Epic | {value} |
| Avg Stories per Feature | {value} |
| Avg Effort/Story (overall) | {value} {unit} |
| Effort CV across Epics | {%}% |
| Max Epic effort share | {%}% ({name}) |
| Max Feature concentration | {%}% ({feature} in {epic}) |
| Requirement detection coverage | {%}% or "N/A" |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Highest-Effort Module** — Which Epic dominates effort? "Epic '{name}' accounts for {%}% of total effort ({effort} {unit}) with {stories} stories across {features} Features. It is the largest functional module."
2. **Lowest-Effort Module** — Which Epic is lightest? "Epic '{name}' accounts for only {%}% of total effort ({effort} {unit}). Verify this module's scope is complete."
3. **Effort Distribution Balance** — How evenly is effort distributed? "Effort CV across Epics is {%}%. {interpretation — e.g., 'Effort is heavily skewed toward {name}' or 'Effort is balanced across modules'}."
4. **Hierarchy Health** — Are there orphan stories or mapping issues? "{count} stories ({%}%) have no parent Feature/Epic. {count} Features and {count} Epics are empty in scope."
5. **Complexity Leader** — Which module has the most complex stories? "Epic '{name}' has the highest Avg Effort/Story ({avg} {unit}) with Complexity Rank #1. Stories in this module consume {multiplier}× the overall average."
6. **Timeline Insight** — How are Epics phased? "{concentrated} Epics are concentrated (≤2 sprints), {spread} are spread across all sprints. {pattern description}."
7. **Feature Requiring Most Attention** — "Feature '{name}' under Epic '{epic}' has the highest Complexity Score — {effort} {unit} effort, {stories} stories, spanning {span} sprints. It requires sustained management focus."
8. **Actionable Recommendations** — Top 5 actions ranked by impact:
   - Resource alignment: "Epic '{name}' has {%}% of total effort — ensure resource allocation matches this proportion."
   - Orphan resolution: "Assign {count} orphan stories to their correct Feature/Epic to restore hierarchy accuracy."
   - Feature splitting: "Feature '{name}' is {%}% of Epic '{epic}' — consider splitting into 2 Features to reduce concentration risk."
   - Timeline optimization: "Epic '{name}' is back-loaded ({%}% in last half). Pull forward {N} stories to reduce late-project risk."
   - Complexity management: "Feature '{name}' has Avg Effort/Story of {avg} {unit}. Review story decomposition — some stories may need splitting."
