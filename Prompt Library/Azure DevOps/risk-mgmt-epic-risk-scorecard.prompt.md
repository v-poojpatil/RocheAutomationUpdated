---
description: "Risk Management Insights - Epic Risk Scorecard: Process-agnostic composite risk scoring per Epic across 7 weighted factors (size, resource concentration, sprint concentration, timeline spread, skill diversity, testing adequacy, late delivery), risk classification, radar charts for top riskiest Epics, cross-Epic comparison, and targeted mitigation recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RMI-004-U
  Category:     Risk Management Insights
  Tags:         epic-risk, composite-score, size, concentration, timeline, testing, late-delivery, radar, mitigation, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Risk Management Insights — Epic Risk Scorecard

## Category
Risk Management Insights

## Purpose
Calculate a **composite Risk Score per Epic** by evaluating 7 weighted risk factors — **Size Risk** (total effort vs project average), **Resource Concentration** (single-resource dominance), **Sprint Concentration** (effort clustering in one sprint), **Timeline Spread** (number of sprints spanned), **Skill Diversity** (task-type coordination overhead), **Testing Adequacy** (test-to-dev effort ratio), and **Late Delivery Risk** (effort concentration in later sprints). Each factor is scored 1–10, combined via weighted formula into an overall Epic risk score, classified into severity tiers (Green/Amber/Red), compared across Epics via radar charts for the top riskiest Epics, and paired with **targeted mitigation recommendations** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test groups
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
| `lateSprint Threshold` | 0.7 | Timeline position threshold (0.0–1.0) above which sprints are considered "late". Default 0.7 means the last 30% of sprints are treated as late for Late Delivery Risk scoring. |
| `testingBenchmark` | 35 | Target testing effort percentage relative to dev effort. Epics meeting or exceeding this benchmark score low on Testing Adequacy risk. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for the Epic Risk Scorecard.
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

Classify each detected task-type category into a Dev or Test group:

| Group | Typical Categories |
|-------|-------------------|
| **Dev** | Configuration, Development, Custom, Integration, Documentation, Other |
| **Test** | Testing, QA, Verification, Validation, UAT |

Record as `CONFIG.devCategories` and `CONFIG.testCategories`.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based). Determine the total sprint count and which sprints fall into the "late" zone (index/total ≥ `lateSprintThreshold`).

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
  lateSprintThreshold: {value},
  lateSprints: ["{sprint names above threshold}"],
  testingBenchmark: {value},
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

#### Step 2.4: Retrieve Epic & Feature Metadata

For each unique Epic and Feature discovered, fetch:
- Title — display name
- Work Item Type — for type confirmation
- State — current state

Cache to avoid redundant lookups.

#### Step 2.5: Build Per-Epic Aggregated Datasets

**Task-Level Dataset:**
```
{
  taskId, taskTitle, taskType, devOrTest,
  effort, sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, areaPath
}
```

**Per-Epic Summary:**
For each Epic, aggregate:
```
{
  epicId, epicTitle, epicState,
  totalEffort,
  taskCount,
  storyCount,
  featureCount,
  resources: [ ...unique resources ],
  resourceCount,
  sprints: [ ...unique sprint names ],
  sprintIndices: [ ...unique sprint indices ],
  sprintCount,  // number of distinct sprints with effort
  firstSprintIndex,
  lastSprintIndex,
  sprintSpan,   // lastSprintIndex - firstSprintIndex + 1
  taskTypes: [ ...unique task-type categories ],
  taskTypeCount,
  devEffort,
  testEffort,
  effortPerSprint: { "{sprint}": effort, ... },
  effortPerResource: { "{resource}": effort, ... },
  maxResourceEffort,   // highest single-resource effort
  maxResourceName,     // who
  maxResourcePct,      // maxResourceEffort / totalEffort × 100
  maxSprintEffort,     // highest single-sprint effort
  maxSprintName,       // which sprint
  maxSprintPct,        // maxSprintEffort / totalEffort × 100
  lateEffort,          // effort in sprints above lateSprintThreshold
  lateEffortPct,       // lateEffort / totalEffort × 100
  testToDevPct         // (testEffort / devEffort) × 100; if devEffort=0, set to 100
}
```

**Project-Level Summary:**
```
{
  totalEffort,
  epicCount,
  avgEffortPerEpic,    // totalEffort / epicCount
  medianEffortPerEpic,
  stdDevEffortPerEpic,
  totalResources,
  totalSprints,
  totalTasks,
  totalStories
}
```

---

### PHASE 3: Epic Risk Factor Scoring

For each Epic, calculate the 7 risk factors on a **1–10 scale**, then combine them into a composite Epic risk score.

#### Step 3.1: Factor 1 — Size Risk (SR)

**Definition:** Total Epic effort relative to the project-wide average effort per Epic. Larger Epics carry inherently more risk due to scope, coordination overhead, and impact of delays.

**Formula:** `sizeRatio = epicTotalEffort / avgEffortPerEpic`

**Scoring:**

| Size Ratio | Score (1–10) |
|-----------|-------------|
| <0.5 | 1 |
| 0.5–0.75 | 2 |
| 0.75–1.0 | 3 |
| 1.0–1.25 | 5 |
| 1.25–1.5 | 6 |
| 1.5–2.0 | 7 |
| 2.0–2.5 | 8 |
| 2.5–3.0 | 9 |
| >3.0 | 10 |

Record `SR_score`, `SR_sizeRatio`, `SR_epicEffort`, `SR_avgEffort`.

#### Step 3.2: Factor 2 — Resource Concentration (RC)

**Definition:** Percentage of the Epic's total effort performed by the single most-loaded resource. High concentration = bus factor risk and single-point-of-failure.

**Formula:** `maxResourcePct = (maxResourceEffort / epicTotalEffort) × 100`

**Scoring:**

| Max Resource % | Score (1–10) |
|---------------|-------------|
| <20% | 1 |
| 20–30% | 2 |
| 30–40% | 4 |
| 40–50% | 5 |
| 50–60% | 6 |
| 60–70% | 7 |
| 70–80% | 8 |
| 80–90% | 9 |
| >90% | 10 |

Record `RC_score`, `RC_maxResource`, `RC_maxResourceEffort`, `RC_maxResourcePct`, `RC_resourceCount`.

#### Step 3.3: Factor 3 — Sprint Concentration (SC)

**Definition:** Percentage of the Epic's total effort concentrated in a single sprint. High sprint concentration means one bad sprint can derail the entire Epic.

**Formula:** `maxSprintPct = (maxSprintEffort / epicTotalEffort) × 100`

**Scoring:**

| Max Sprint % | Score (1–10) |
|-------------|-------------|
| <20% | 1 |
| 20–30% | 2 |
| 30–40% | 4 |
| 40–50% | 5 |
| 50–60% | 6 |
| 60–70% | 7 |
| 70–80% | 8 |
| 80–90% | 9 |
| >90% | 10 |

Record `SC_score`, `SC_maxSprint`, `SC_maxSprintEffort`, `SC_maxSprintPct`.

#### Step 3.4: Factor 4 — Timeline Spread (TS)

**Definition:** Number of distinct sprints the Epic's work spans. Longer timelines increase integration risk, inter-sprint dependencies, and coordination complexity.

**Formula:** `sprintSpan = lastSprintIndex - firstSprintIndex + 1`

**Scoring:**

| Sprint Span | Score (1–10) |
|------------|-------------|
| 1 | 2 |
| 2 | 4 |
| 3 | 5 |
| 4 | 7 |
| 5 | 8 |
| 6+ | 10 |

Note: A 1-sprint Epic scores low (contained risk), but very long Epics score high (integration/dependency risk). Also consider `sprintCount` (actual sprints with effort) vs `sprintSpan` (range including gaps) — if `sprintSpan > sprintCount` (gap sprints with no work), add +1 to the score (up to max 10) as gaps increase reintegration risk.

Record `TS_score`, `TS_sprintSpan`, `TS_sprintCount`, `TS_hasGaps`, `TS_gapSprints`.

#### Step 3.5: Factor 5 — Skill Diversity (SD)

**Definition:** Number of distinct task-type categories present in the Epic's leaf work items. More diverse skill sets = more coordination overhead, more handoffs, more integration risk.

**Formula:** `taskTypeCount = count of distinct task-type categories`

**Scoring:**

| Distinct Task Types | Score (1–10) |
|--------------------|-------------|
| 1 | 1 |
| 2 | 2 |
| 3 | 5 |
| 4 | 7 |
| 5 | 8 |
| 6+ | 10 |

Record `SD_score`, `SD_taskTypeCount`, `SD_taskTypes`.

#### Step 3.6: Factor 6 — Testing Adequacy (TA)

**Definition:** Testing effort as a percentage of dev effort. Insufficient testing increases quality risk and late-stage defect discovery.

**Formula:** `testToDevPct = (testEffort / devEffort) × 100`

If `devEffort = 0`, set `testToDevPct = 100` (no dev work → testing adequacy not at risk).
If `testEffort = 0` and `devEffort > 0`, set `testToDevPct = 0` (no testing → maximum risk).

**Scoring (inverse — lower testing = higher risk):**

| Test/Dev % | Score (1–10) |
|-----------|-------------|
| ≥50% | 1 |
| 40–50% | 2 |
| 35–40% | 3 |
| 30–35% | 4 |
| 25–30% | 5 |
| 20–25% | 6 |
| 15–20% | 7 |
| 10–15% | 8 |
| 5–10% | 9 |
| <5% | 10 |

Record `TA_score`, `TA_testEffort`, `TA_devEffort`, `TA_testToDevPct`, `TA_benchmark`.

#### Step 3.7: Factor 7 — Late Delivery Risk (LR)

**Definition:** Percentage of the Epic's effort concentrated in "late" sprints (those in the final portion of the project timeline, as defined by `lateSprintThreshold`). Work pushed to the end has no recovery buffer.

**Formula:** `lateEffortPct = (effortInLateSprints / epicTotalEffort) × 100`

Where "late sprints" = sprints with `sprintIndex / totalSprintCount ≥ lateSprintThreshold`.

**Scoring:**

| Late Effort % | Score (1–10) |
|-------------|-------------|
| 0% | 1 |
| 1–15% | 2 |
| 15–30% | 3 |
| 30–40% | 5 |
| 40–50% | 6 |
| 50–60% | 7 |
| 60–70% | 8 |
| 70–85% | 9 |
| >85% | 10 |

Record `LR_score`, `LR_lateEffort`, `LR_lateEffortPct`, `LR_lateSprints`, `LR_lateSprintCount`.

#### Step 3.8: Composite Epic Risk Score

**Formula:**

```
EpicRisk = (SR × 0.15) + (RC × 0.20) + (SC × 0.15) + (TS × 0.10) + (SD × 0.10) + (TA × 0.15) + (LR × 0.15)
```

**Weight rationale:**
- **Resource Concentration (20%)** — highest weight; single-resource dependency is the most impactful risk factor for Epics (bus factor, bottleneck)
- **Size Risk (15%)** — larger scope = more risk, but manageable with good practices
- **Sprint Concentration (15%)** — effort clustering creates fragile sprint dependencies
- **Testing Adequacy (15%)** — quality risk directly impacts delivery success
- **Late Delivery Risk (15%)** — late effort has no buffer for recovery
- **Timeline Spread (10%)** — duration risk is real but partially mitigated by good planning
- **Skill Diversity (10%)** — coordination overhead matters but is a secondary factor

**Classification:**

| Composite Score | Classification | Color |
|----------------|---------------|-------|
| 1.0–3.0 | 🟢 Low Risk | Green |
| 3.0–5.5 | 🟡 Medium Risk | Amber |
| 5.5–7.5 | 🔴 High Risk | Red |
| 7.5–10.0 | ⚫ Critical | Dark Red |

Record `compositeScore`, `classification`, and all factor scores per Epic.

#### Step 3.9: Dominant Factor Identification

For each Epic, identify:
- **Dominant factor** — the factor contributing the most to the composite score (factorScore × weight)
- **Weighted contribution** of each factor: `factorScore × weight`
- **Top risk driver** — the factor with the highest raw score (regardless of weight)
- **Weakest factor** — the factor with the lowest raw score (relative strength)

#### Step 3.10: Cross-Epic Comparison

Compute cross-Epic statistics:

| Metric | Formula |
|--------|---------|
| **Average Composite Score** | Mean across all Epics |
| **Median Composite Score** | Median across all Epics |
| **Std Deviation** | StdDev of composite scores |
| **Highest Risk Epic** | Epic with max composite score |
| **Lowest Risk Epic** | Epic with min composite score |
| **Risk Spread** | Max − Min composite score |
| **Per-Factor Average** | Average of each factor across Epics |
| **Systemic Factor** | Factor with the highest average across all Epics (indicates a project-wide pattern) |

**Per-Factor Cross-Epic Ranking:**
For each factor, rank all Epics from highest to lowest score. Identify which Epics are consistently in the top-3 across multiple factors (consistently risky).

#### Step 3.11: Per-Epic Mitigation Recommendations

For each Epic, generate targeted mitigation based on the dominant factor and top 2 risk drivers:

| Dominant Factor | Recommendation Pattern |
|----------------|----------------------|
| **SR (Size)** | "Epic '{name}' is {ratio}× the project average effort. Consider decomposing into 2–3 smaller Epics. Identify natural feature boundaries for splitting. Target ≤{targetEffort} {unit} per Epic." |
| **RC (Resource Concentration)** | "{resource} owns {pct}% of Epic '{name}' effort ({effort} {unit}). Cross-train {secondResource} by reassigning {N} tasks ({transferEffort} {unit}). Target <40% single-resource share." |
| **SC (Sprint Concentration)** | "{pct}% of Epic '{name}' effort is in {sprint}. Redistribute {moveEffort} {unit} to {underloadedSprints}. Target <40% per sprint for balanced delivery." |
| **TS (Timeline Spread)** | "Epic '{name}' spans {span} sprints{gapNote}. Consolidate work into fewer sprints to reduce integration risk, or add explicit milestone checkpoints at sprint boundaries." |
| **SD (Skill Diversity)** | "Epic '{name}' requires {count} distinct task types ({types}). Ensure coordination meetings between task-type owners. Consider assigning a single integration lead." |
| **TA (Testing Adequacy)** | "Epic '{name}' has only {pct}% testing effort relative to dev. Add {needed} {unit} of testing ({testTasks} tasks). Prioritize stories with no test tasks: {untested stories list}." |
| **LR (Late Delivery)** | "{pct}% of Epic '{name}' effort is in late sprints ({lateSprints}). Pull forward {moveEffort} {unit} of work to earlier sprints. Prioritize stories that have no dependencies on late-sprint work." |

Also provide a **secondary recommendation** for the second-highest risk factor.

#### Step 3.12: Risk Assessment

Evaluate across all Epics:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any Epic composite score ≥ 7.5 (Critical) | 🔴 Critical | `CRITICAL_EPIC` |
| 2 | ≥50% of Epics classified as High Risk or Critical | 🔴 Critical | `MAJORITY_AT_RISK` |
| 3 | Systemic factor average ≥ 7 across all Epics | 🔴 Critical | `SYSTEMIC_RISK` |
| 4 | Any Epic Resource Concentration ≥ 9 (>90% single resource) | 🔴 Critical | `EXTREME_BUS_FACTOR` |
| 5 | Any Epic Testing Adequacy ≥ 9 (<10% testing) | 🟡 At Risk | `CRITICALLY_UNTESTED` |
| 6 | Average composite score > 5.5 | 🟡 At Risk | `ELEVATED_AVG_RISK` |
| 7 | Any Epic Late Delivery Risk ≥ 8 (>60% late effort) | 🟡 At Risk | `HEAVY_LATE_LOAD` |
| 8 | Risk Spread > 4.0 (large gap between safest and riskiest) | 🟡 At Risk | `UNEVEN_RISK_PROFILE` |
| 9 | Any Epic consistently top-3 across ≥4 factors | 🟡 At Risk | `MULTI_FACTOR_RISK` |
| 10 | All Epics composite < 3.0 | 🟢 Healthy | `LOW_RISK_PORTFOLIO` |
| 11 | Average composite < 4.0 | 🟢 Healthy | `MANAGEABLE_RISK` |
| 12 | All Epics have Testing Adequacy ≤ 4 (≥30% testing) | 🟢 Healthy | `WELL_TESTED` |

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
| Sprints Analyzed | {count} ({date range}) |
| Sprint Indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Late Sprint Threshold | {value} (sprints ≥ index {N}: {sprint names}) |
| Testing Benchmark | {value}% |
| Epic Scope | {Epic IDs or "All"} |
| Epics Detected | {count} ({names}) |
| Features Detected | {count} |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Project Avg Effort/Epic | {value} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Factor Score Breakdown (All Epics)

| Factor | Weight | {Epic 1} Score | {Epic 1} Detail | {Epic 2} Score | {Epic 2} Detail | ... |
|--------|--------|---------|---------|---------|---------|-----|
| **SR — Size Risk** | 15% | {score}/10 | {ratio}× avg ({effort} {unit}) | ... | ... | ... |
| **RC — Resource Conc.** | 20% | {score}/10 | {resource}: {pct}% | ... | ... | ... |
| **SC — Sprint Conc.** | 15% | {score}/10 | {sprint}: {pct}% | ... | ... | ... |
| **TS — Timeline Spread** | 10% | {score}/10 | {span} sprints ({count} active) | ... | ... | ... |
| **SD — Skill Diversity** | 10% | {score}/10 | {count} types ({types}) | ... | ... | ... |
| **TA — Testing Adequacy** | 15% | {score}/10 | {pct}% test/dev | ... | ... | ... |
| **LR — Late Delivery** | 15% | {score}/10 | {pct}% in late sprints | ... | ... | ... |

---

### Table 2: Weighted Contribution Breakdown (All Epics)

| Factor | Weight | {Epic 1} Weighted | {Epic 2} Weighted | ... |
|--------|--------|---------|---------|-----|
| **SR — Size Risk** | 0.15 | {score × 0.15} | ... | ... |
| **RC — Resource Conc.** | 0.20 | {score × 0.20} | ... | ... |
| **SC — Sprint Conc.** | 0.15 | {score × 0.15} | ... | ... |
| **TS — Timeline Spread** | 0.10 | {score × 0.10} | ... | ... |
| **SD — Skill Diversity** | 0.10 | {score × 0.10} | ... | ... |
| **TA — Testing Adequacy** | 0.15 | {score × 0.15} | ... | ... |
| **LR — Late Delivery** | 0.15 | {score × 0.15} | ... | ... |
| **Composite Score** | 1.00 | **{total}** | **{total}** | ... |
| **Classification** | — | {🟢/🟡/🔴/⚫} {label} | ... | ... |
| **Dominant Factor** | — | {factor name} | ... | ... |

---

### Table 3: Composite Risk Ranking

| Rank | Epic ID | Epic Title | Composite Score | Classification | Dominant Factor | Top Driver (Raw) | Weakest Factor | Stories | Tasks | Total Effort | Resources |
|------|---------|-----------|----------------|---------------|----------------|-----------------|---------------|---------|-------|-------------|----------|

Sorted by Composite Score descending (highest risk first).

---

### Table 4: Size Risk Detail

| Epic | Total Effort | Project Avg | Size Ratio | Score (1–10) | Stories | Tasks | Assessment |
|------|-------------|------------|-----------|-------------|---------|-------|-----------|

Assessment: "Undersized" (<0.5×), "Below Average" (0.5–1.0×), "Average" (1.0–1.25×), "Above Average" (1.25–2.0×), "Large" (2.0–3.0×), "Oversized" (>3.0×).

---

### Table 5: Resource Concentration Detail

| Epic | Resource | Resource Effort | Epic Total | Resource % | Score (1–10) | Total Resources | Second Resource | Second % |
|------|----------|----------------|-----------|-----------|-------------|----------------|----------------|---------|

Show the top resource (max effort) and second resource per Epic. Sorted by Resource % descending.

---

### Table 6: Sprint & Timeline Detail

| Epic | Sprint Span | Active Sprints | Gap Sprints | Max Sprint | Max Sprint % | SC Score | TS Score | Effort Distribution |
|------|------------|---------------|-------------|-----------|-------------|---------|---------|-------------------|

Effort Distribution: compact sparkline-style representation showing relative effort per sprint (e.g., `▁▃█▂▁` or percentage bars).

---

### Table 7: Testing Adequacy Detail

| Epic | Dev Effort | Test Effort | Test/Dev % | Benchmark | Gap | Score (1–10) | Stories w/o Tests | Assessment |
|------|-----------|------------|-----------|----------|-----|-------------|-----------------|-----------|

Assessment: "Well Tested" (≥benchmark), "Adequately Tested" (25–benchmark%), "Under-Tested" (15–25%), "Critically Under-Tested" (<15%).

---

### Table 8: Late Delivery Risk Detail

| Epic | Total Effort | Late Sprint Effort | Late % | Late Sprints | Score (1–10) | Non-Late Effort | Assessment |
|------|-------------|-------------------|--------|-------------|-------------|----------------|-----------|

Assessment: "Front-Loaded" (0–15%), "Balanced" (15–30%), "Mid-Heavy" (30–50%), "Back-Loaded" (50–70%), "Heavily Late" (>70%).

---

### Table 9: Cross-Epic Comparison

| Metric | Value | Assessment |
|--------|-------|-----------|
| Average Composite Score | {value} | {classification} |
| Median Composite Score | {value} | {interpretation} |
| Std Deviation | {value} | {consistency interpretation} |
| Highest Risk Epic | {name} ({score}) | {classification} |
| Lowest Risk Epic | {name} ({score}) | {classification} |
| Risk Spread | {value} | {interpretation} |
| Systemic Factor | {factor} (avg {value}) | {interpretation} |
| Epics at High Risk+ | {count} of {total} ({%}%) | {interpretation} |
| Consistently Risky Epics | {names — top-3 across ≥4 factors} | {interpretation} |
| Per-Factor Avg: SR | {value} | ... |
| Per-Factor Avg: RC | {value} | ... |
| Per-Factor Avg: SC | {value} | ... |
| Per-Factor Avg: TS | {value} | ... |
| Per-Factor Avg: SD | {value} | ... |
| Per-Factor Avg: TA | {value} | ... |
| Per-Factor Avg: LR | {value} | ... |

---

### Table 10: Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | Critical Epic | Any composite ≥ 7.5 | {max composite} | 🔴 / 🟢 |
| 2 | Majority at Risk | ≥50% High/Critical | {count}/{total} | 🔴 / 🟢 |
| 3 | Systemic Risk | Any factor avg ≥ 7 | {factor}: {avg} | 🔴 / 🟢 |
| 4 | Extreme Bus Factor | RC ≥ 9 any Epic | {max RC} | 🔴 / 🟢 |
| 5 | Critically Untested | TA ≥ 9 any Epic | {max TA} | 🟡 / 🟢 |
| 6 | Elevated Avg Risk | Avg composite > 5.5 | {avg} | 🟡 / 🟢 |
| 7 | Heavy Late Load | LR ≥ 8 any Epic | {max LR} | 🟡 / 🟢 |
| 8 | Uneven Risk Profile | Spread > 4.0 | {spread} | 🟡 / 🟢 |
| 9 | Multi-Factor Risk | Top-3 across ≥4 factors | {epic names} | 🟡 / 🟢 |
| 10 | Low Risk Portfolio | All composites < 3.0 | {status} | 🟢 |
| 11 | Manageable Risk | Avg composite < 4.0 | {avg} | 🟢 |
| 12 | Well Tested | All TA ≤ 4 | {status} | 🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\epic-risk-scorecard.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: Epics Analyzed | Avg Composite Score | Highest Risk Epic (name + score) | Epics at Risk (High+Critical) | Systemic Factor | Lowest Risk Epic | Resources | Sprints

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **Classification Filter**: Checkboxes — 🟢 Low / 🟡 Medium / 🔴 High / ⚫ Critical. Default: all checked
- **Factor Filter**: Checkboxes per factor (SR, RC, SC, TS, SD, TA, LR) — controls which factors are shown in radar and detail views. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Composite Risk Overview**
- **Horizontal bar chart**: Composite score per Epic (bars colored by classification)
  - Classification threshold lines at 3.0, 5.5, 7.5
  - Hover tooltip: composite score, classification, dominant factor
  - Sorted by composite score descending
- **Donut chart**: Epic count by classification tier (Green/Amber/Red/Critical)
  - Color per tier
  - Hover tooltip: tier name, count, % of total
- Table below with columns from Table 3

**4. Section: Radar Charts — Top Riskiest Epics**
- **Individual radar chart per top-3 riskiest Epics**: 7 axes (SR, RC, SC, TS, SD, TA, LR), scale 1–10
  - Each radar shows one Epic as a filled polygon
  - Factor values labeled at each vertex
  - Title: Epic name + composite score + classification badge
- **Overlay radar chart**: All Epics overlaid on one radar for comparison
  - Each Epic as a differently colored semi-transparent polygon
  - Legend showing Epic names and colors
  - Hover tooltip per vertex: Epic name, factor, score, detail
- Table below with columns from Table 1

**5. Section: Weighted Contribution Breakdown**
- **100% stacked bar chart**: Per Epic, stacked segments for each factor's weighted contribution
  - Segment width = factor weighted score (factorScore × weight)
  - Color per factor (consistent across all charts)
  - Total bar = composite score
  - Hover tooltip: factor name, raw score, weight, weighted contribution, % of composite
- **Grouped bar chart**: Per factor, bars for each Epic side-by-side
  - Shows how each factor varies across Epics
- Table below with columns from Table 2

**6. Section: Size & Timeline Deep Dive**
- **Bubble chart**: X = Total Effort (Size), Y = Sprint Span (Timeline), Bubble size = Composite Score
  - Color by classification
  - Hover tooltip: Epic name, effort, span, score
- **Stacked bar chart**: Per Epic — effort per sprint (stacked, one color per sprint)
  - Late sprints highlighted with accent pattern (stripes/hatching)
- Table below combining columns from Tables 4 and 6

**7. Section: Resource Concentration Deep Dive**
- **Horizontal bar chart**: Per Epic — max single-resource % (bar colored by RC score tier)
  - Resource name labeled on each bar
  - Threshold line at 50% (bus factor danger zone)
- **Heatmap**: Epics (rows) × Resources (columns), cell color = effort
  - Darker = more effort; empty = no work on that Epic
  - Hover tooltip: Epic, resource, effort, % of Epic total
- Table below with columns from Table 5

**8. Section: Testing Adequacy Deep Dive**
- **Grouped bar chart**: Per Epic — Dev Effort bar vs Test Effort bar
  - Benchmark line at `testingBenchmark`% of dev effort
  - Gap shaded in red where testing falls below benchmark
- **Bar chart**: Test/Dev % per Epic, sorted ascending (worst-tested first)
  - Color by TA score (red <15%, amber 15–30%, green ≥30%)
- Table below with columns from Table 7

**9. Section: Late Delivery Risk Deep Dive**
- **Stacked bar chart**: Per Epic — "On-Time" effort vs "Late" effort (two segments per bar)
  - Late segment in red/orange, on-time in green/blue
  - Late % labeled
- **Scatter plot**: X = Late Effort %, Y = Composite Score, point size = Total Effort
  - Color by classification
  - Quadrant lines at 50% late and composite 5.5
- Table below with columns from Table 8

**10. Section: Cross-Epic Comparison**
- **Per-factor comparison bar chart**: One grouped bar per factor, with bars for each Epic
  - Highlights the systemic factor (highest per-factor average) with accent border
  - Per-factor average line overlaid
- Table below with metrics from Table 9

**11. Section: Key Insights & Recommendations**
- **Mitigation cards**: One card per Epic (sorted by composite score descending)
  - Card header: Epic name, composite score badge, classification badge
  - Card body: Top recommendation (primary mitigation), secondary recommendation
  - Card footer: Dominant factor, risk drivers summary, weakest factor (strength)
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action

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
4. Show a "Showing X of Y Epics" counter that updates with filters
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
- `epicScores`: array of per-Epic objects containing all 7 factor scores, weighted contributions, composite score, classification, dominant factor, weakest factor, recommendations
- `factorBreakdown`: per-Epic × per-factor detail (raw score, detail string, weighted contribution)
- `sizeRiskDetail`: per-Epic size data (totalEffort, avgEffort, sizeRatio, score)
- `resourceConcentrationDetail`: per-Epic × per-resource effort and share (resource, effort, pct, score)
- `sprintConcentrationDetail`: per-Epic × per-sprint effort and share (sprint, effort, pct, score)
- `timelineSpreadDetail`: per-Epic timeline data (span, count, gaps, score)
- `skillDiversityDetail`: per-Epic task-type list (types, count, score)
- `testingAdequacyDetail`: per-Epic dev/test effort (devEffort, testEffort, pct, benchmark, gap, score)
- `lateDeliveryDetail`: per-Epic late effort (lateEffort, latePct, lateSprints, score)
- `crossEpicComparison`: project-level statistics (avg, median, stddev, spread, systemicFactor, perFactorAvg)
- `riskAssessment`: 12 risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, weights, thresholds

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy. Factor scores will use counts." |
| No iteration data on items | Group all under single sprint; set SC = 1, TS = 2, LR = 1; log: "⚠️ No iteration data — sprint-based factors set to minimum." |
| No Assigned To on tasks | Set RC = 1 (cannot compute concentration); log: "⚠️ No resource assignments — Resource Concentration set to 1." |
| Task type classification < 30% | Set SD = 1 and TA = 5 (neutral); log: "⚠️ Task type classification insufficient — Skill Diversity and Testing Adequacy estimated." |
| No Parent links on tasks | Cannot resolve Epics; skip all analysis; log: "⚠️ No Parent links — cannot build Epic hierarchy for scoring." |
| Only 1 Epic in scope | No cross-Epic comparison possible; Size Risk scored against absolute thresholds; log: "ℹ️ Single Epic — cross-Epic comparison not available. Size Risk uses absolute thresholds." |
| Only 1 sprint in scope | Set TS = 2, SC = 10 (all effort in one sprint), LR based on sprint position; log: "ℹ️ Single sprint — Timeline and Sprint Concentration have fixed scores." |
| Only 1 resource in scope | RC = 10 (all effort from one resource); log: "ℹ️ Single resource — Resource Concentration is maximum." |
| Epic with 0 effort | All factors set to 1 (minimum risk); log: "ℹ️ Epic '{name}' has no effort data — all factors scored at minimum." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo." |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs." |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Sprint indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Late sprint threshold | {value} (sprints: {list}) |
| Testing benchmark | {value}% |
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
| Project avg effort per Epic | {value} {unit} |
| Avg composite score | {value}/10 |
| Highest composite score | {value}/10 ({epic}) |
| Lowest composite score | {value}/10 ({epic}) |
| Epics at risk (High+Critical) | {count} of {total} |
| Systemic factor | {factor} (avg {value}) |
| Dominant factor overall | {factor} (most frequent across Epics) |
| Factor weights | SR:15%, RC:20%, SC:15%, TS:10%, SD:10%, TA:15%, LR:15% |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Portfolio Risk Posture** — "Across {epicCount} Epics, the average composite risk is {avg}/10 ({classification}). {criticalCount} Epics are Critical, {highCount} are High Risk, {mediumCount} are Medium, {lowCount} are Low. {postureAssessment}."
2. **Highest Risk Epic** — "Epic '{name}' (ID: {id}) has the highest composite score ({score}/10 — {classification}). The dominant factor is {factor} ({factorScore}/10): {factorDetail}. {highestAssessment}."
3. **Systemic Risk Factor** — "{factor} has the highest average across all Epics ({avg}/10), indicating a project-wide {factorDescription} pattern. {systemicAssessment}."
4. **Resource Risk** — "Resource concentration is a concern in {count}/{total} Epics. {resource} is the single most concentrated contributor, owning {pct}% of Epic '{epic}'. {resourceAssessment}."
5. **Testing Gap** — "{count} Epics fall below the {benchmark}% testing benchmark. The most under-tested is Epic '{name}' at {pct}% test/dev. {testingAssessment}."
6. **Late Delivery Exposure** — "{count} Epics have >50% of effort in late sprints. Epic '{name}' has the highest late concentration ({pct}%). {lateAssessment}."
7. **Top 3 Mitigations** — "The highest-impact actions to reduce portfolio risk are: (1) {rec1} (targets {factor1} on Epic '{epic1}', expected reduction: {delta1}), (2) {rec2} (targets {factor2} on Epic '{epic2}', expected reduction: {delta2}), (3) {rec3} (targets {factor3} on Epic '{epic3}', expected reduction: {delta3})."
