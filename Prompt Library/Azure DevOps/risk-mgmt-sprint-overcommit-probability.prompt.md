---
description: "Risk Management Insights - Sprint Overcommit Probability: Process-agnostic composite risk scoring per sprint across 6 weighted factors (load, concentration, complexity, dependency, resource spread, historical buffer), overcommit classification, radar chart comparison, per-sprint mitigation recommendations, and trend analysis across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RMI-003-U
  Category:     Risk Management Insights
  Tags:         overcommit, sprint-risk, load-factor, concentration, complexity, dependency, capacity, radar, composite-score, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Risk Management Insights — Sprint Overcommit Probability

## Category
Risk Management Insights

## Purpose
Calculate a **composite Sprint Overcommit Probability score** for each sprint by evaluating 6 weighted risk factors — **Load Factor** (total effort vs team capacity), **Concentration Factor** (single-resource overload), **Complexity Factor** (task-type diversity per story), **Dependency Factor** (intra-story cross-type coupling), **Resource Spread** (context switching across Epics), and **Historical Buffer** (project timeline position). Each factor is scored 0–10, combined via weighted formula into an overall overcommit risk score, classified into severity tiers (Green/Amber/Red/Critical), compared across sprints via radar chart, and paired with the **top mitigation recommendation** per sprint — across **any Azure DevOps process template** without requiring structural changes.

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
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. Minimum 2 sprints recommended for comparison. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all Epics in the specified sprints are included. |
| `capacityPerResourcePerSprint` | 60 | Default capacity per resource per sprint in detected effort unit. Used when ADO team capacity is unavailable. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Sprint Overcommit Probability.
> List the sprint names separated by commas (minimum 2 recommended for comparison).
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all Epics in the sprints)
> - **Capacity per resource per sprint** (optional — default: 60h; used if ADO team capacity is unavailable)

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

#### Step 1.6: Resolve Capacity

Attempt to retrieve team capacity data from the project for each sprint in scope:
- If capacity data is available, use it per resource per sprint
- If capacity data is unavailable or incomplete, fall back to `capacityPerResourcePerSprint` (default: 60) for all resources across all sprints

Record `CONFIG.capacitySource = "ADO Team Capacity"` or `CONFIG.capacitySource = "Default ({value} {unit}/resource/sprint)"`.

Compute per-sprint total team capacity = sum of individual resource capacities. If using default, compute after discovering distinct resources in Phase 2.

#### Step 1.7: Build Runtime Configuration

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
  capacitySource: "{ADO Team Capacity | Default}",
  capacityPerResourcePerSprint: {value},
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

#### Step 2.4: Build Aggregated Datasets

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

**Per-Story Task Group (per sprint):**
For each Story × Sprint combination:
```
{
  storyId, storyTitle, sprint, sprintIndex,
  tasks: [ ...child tasks in this sprint ],
  distinctTaskTypes: [ ...unique task-type categories ],
  taskTypeCount: count of distinct task types,
  totalEffort: sum of task efforts,
  resources: [ ...unique resources ],
  epicId, featureId
}
```

**Resource × Sprint Matrix:**
For each resource × sprint combination:
```
{ resource, sprint, sprintIndex, totalEffort, taskCount, epics: [ ...unique Epic IDs ], epicCount }
```

**Sprint Summary:**
For each sprint:
```
{
  sprint, sprintIndex,
  totalEffort, taskCount, storyCount,
  resources: [ ...unique resources ],
  resourceCount,
  epics: [ ...unique Epic IDs ],
  epicCount,
  teamCapacity (from Step 1.6 — or computed as resourceCount × capacityPerResourcePerSprint if default)
}
```

---

### PHASE 3: Overcommit Risk Factor Scoring

For each sprint in scope, calculate the 6 risk factors on a **0–10 scale**, then combine them into a composite overcommit risk score.

#### Step 3.1: Factor 1 — Load Factor (LF)

**Definition:** Total sprint effort as a percentage of team capacity.

**Formula:** `loadPct = (totalEffort / teamCapacity) × 100`

**Scoring:**

| Load % | Score (0–10) |
|--------|-------------|
| 0–60% | 0 |
| 60–70% | 2 |
| 70–80% | 3 |
| 80–90% | 5 |
| 90–100% | 6 |
| 100–120% | 8 |
| >120% | 10 |

Linear interpolation within each band for precision. Record `LF_score`, `LF_loadPct`, `LF_totalEffort`, `LF_teamCapacity`.

#### Step 3.2: Factor 2 — Concentration Factor (CF)

**Definition:** Maximum single-resource effort in the sprint as a percentage of individual capacity.

**Formula:** `maxResourcePct = (maxResourceEffort / capacityPerResourcePerSprint) × 100`

Where `maxResourceEffort` = the highest `totalEffort` value in the Resource × Sprint Matrix for this sprint.

**Scoring:**

| Max Resource Load % | Score (0–10) |
|--------------------|-------------|
| <50% | 0 |
| 50–60% | 2 |
| 60–70% | 3 |
| 70–80% | 4 |
| 80–90% | 6 |
| 90–100% | 7 |
| 100–120% | 9 |
| >120% | 10 |

Record `CF_score`, `CF_maxResource`, `CF_maxResourceEffort`, `CF_maxResourcePct`, `CF_resourceCapacity`.

#### Step 3.3: Factor 3 — Complexity Factor (XF)

**Definition:** Average number of distinct task types per story in the sprint. Higher diversity = more coordination overhead.

**Formula:** `avgTaskTypes = mean(taskTypeCount) across all Story × Sprint groups in this sprint`

**Scoring:**

| Avg Task Types | Score (0–10) |
|---------------|-------------|
| 1 | 0 |
| 1.5 | 1 |
| 2 | 2 |
| 2.5 | 4 |
| 3 | 5 |
| 3.5 | 7 |
| 4 | 8 |
| 4.5+ | 9 |
| 5+ | 10 |

Record `XF_score`, `XF_avgTaskTypes`, `XF_maxTaskTypes`, `XF_storiesWithHighComplexity` (stories with ≥4 task types).

#### Step 3.4: Factor 4 — Dependency Factor (DF)

**Definition:** Percentage of stories in the sprint that have both Dev and Test tasks — these create implicit intra-story dependencies where test cannot start until dev completes.

**Formula:** `dependencyPct = (storiesWithBothDevAndTest / totalStoriesInSprint) × 100`

A story "has both Dev and Test tasks" if it contains at least one task from `CONFIG.devCategories` AND at least one task from `CONFIG.testCategories`.

**Scoring:**

| Dependency % | Score (0–10) |
|-------------|-------------|
| 0% | 0 |
| 10–20% | 1 |
| 20–30% | 2 |
| 30–40% | 3 |
| 40–50% | 4 |
| 50–60% | 5 |
| 60–70% | 6 |
| 70–80% | 7 |
| 80–90% | 8 |
| 90–100% | 10 |

Record `DF_score`, `DF_dependencyPct`, `DF_storiesWithDeps`, `DF_totalStories`.

#### Step 3.5: Factor 5 — Resource Spread (RS)

**Definition:** Number of distinct Epics being worked on simultaneously in the sprint. More Epics = more context switching across the team.

**Formula:** `epicCount = count of distinct Epic IDs with tasks in this sprint`

**Scoring:**

| Distinct Epics | Score (0–10) |
|---------------|-------------|
| 1 | 1 |
| 2 | 2 |
| 3 | 4 |
| 4 | 5 |
| 5 | 7 |
| 6 | 8 |
| 7+ | 10 |

Also compute per-resource epic spread: for each resource in the sprint, count distinct Epics they contribute to. Flag resources working on 3+ Epics as "high context switching".

Record `RS_score`, `RS_epicCount`, `RS_epics`, `RS_highContextSwitchResources` (resources on 3+ Epics), `RS_avgEpicsPerResource`.

#### Step 3.6: Factor 6 — Historical Buffer (HB)

**Definition:** Where the sprint falls in the project timeline. Later sprints have less recovery buffer if things go wrong.

**Formula:** Use `sprintIndex` and `totalSprintCount` to compute position.

`timelinePosition = sprintIndex / totalSprintCount` (0.0 = first sprint, 1.0 = last sprint)

**Scoring:**

| Timeline Position | Description | Score (0–10) |
|-------------------|-------------|-------------|
| 0.0–0.2 | Early project — ample buffer ahead | 1 |
| 0.2–0.4 | Early-mid — good buffer | 2 |
| 0.4–0.6 | Mid-project — moderate buffer | 4 |
| 0.6–0.7 | Mid-late — buffer shrinking | 5 |
| 0.7–0.8 | Late — limited buffer | 7 |
| 0.8–0.9 | Very late — minimal buffer | 8 |
| 0.9–1.0 | Final sprint(s) — no recovery possible | 10 |

Record `HB_score`, `HB_sprintIndex`, `HB_totalSprints`, `HB_timelinePosition`, `HB_description`.

#### Step 3.7: Composite Overcommit Risk Score

**Formula:**

```
OvercommitRisk = (LF × 0.30) + (CF × 0.25) + (XF × 0.10) + (DF × 0.15) + (RS × 0.10) + (HB × 0.10)
```

**Weight rationale:**
- **Load Factor (30%)** — most direct overcommit signal: total work vs capacity
- **Concentration Factor (25%)** — single-resource overload creates fragile bottlenecks
- **Dependency Factor (15%)** — implicit dev→test dependencies reduce schedule flexibility
- **Complexity Factor (10%)** — task-type diversity adds coordination overhead
- **Resource Spread (10%)** — context switching reduces effective throughput
- **Historical Buffer (10%)** — project position determines recovery room

**Classification:**

| Composite Score | Classification | Color |
|----------------|---------------|-------|
| 0.0–3.0 | 🟢 Low Risk | Green |
| 3.0–6.0 | 🟡 Medium Risk | Amber |
| 6.0–8.0 | 🔴 High Risk | Red |
| 8.0–10.0 | ⚫ Critical | Dark Red |

Record `compositeScore`, `classification`, and all factor scores.

#### Step 3.8: Dominant Factor Identification

For each sprint, identify:
- **Dominant factor** — the factor contributing the most to the composite score (factor score × weight)
- **Weighted contribution** of each factor: `factorScore × weight`
- **Top risk driver** — the factor with highest raw score (regardless of weight)

This determines the top mitigation recommendation.

#### Step 3.9: Per-Sprint Mitigation Recommendation

Based on the dominant factor and classification, generate the **top recommendation** per sprint:

| Dominant Factor | Recommendation Pattern |
|----------------|----------------------|
| **LF (Load)** | "Reduce sprint scope by {excess} {unit} — defer {N} lowest-priority stories to the next sprint. Current load is {loadPct}% of capacity." |
| **CF (Concentration)** | "Redistribute {excess} {unit} from {maxResource} ({maxPct}% loaded) to {underloadedResources}. Current max load exceeds safe threshold." |
| **XF (Complexity)** | "Simplify {N} stories with ≥4 task types — consider splitting into smaller, single-concern stories. Average task-type diversity is {avg}." |
| **DF (Dependency)** | "Decouple dev and test tasks in {N} stories — schedule dev tasks earlier in the sprint or split dev/test into separate stories. {depPct}% of stories have implicit dependencies." |
| **RS (Spread)** | "Reduce Epic context switching — consolidate team focus from {epicCount} Epics to 2–3 per sprint. {N} resources are working across 3+ Epics." |
| **HB (Buffer)** | "This is sprint {index} of {total} — no recovery buffer remains. Prioritize ruthlessly: protect must-have scope, defer nice-to-haves. Consider reducing committed effort by 20%." |

Also provide a **secondary recommendation** for the factor with the second-highest weighted contribution.

#### Step 3.10: Cross-Sprint Trend Analysis

If ≥2 sprints are in scope:

**Composite Score Trend:**
- Direction: Increasing / Decreasing / Stable (±0.5 threshold per sprint)
- Rate of change: average change per sprint
- Peak sprint: sprint with highest composite score
- Trajectory: if the trend continues, project which future sprint would cross the Critical threshold (8.0)

**Per-Factor Trend:**
For each of the 6 factors:
- Sprint-over-sprint direction (↑ increasing / → stable / ↓ decreasing)
- Is the factor improving or deteriorating?
- Which factor is deteriorating fastest?

**Trajectory Forecast:**
If the composite score trend is increasing, project the score for the next 1–2 sprints (simple linear extrapolation) and flag if it would cross a classification threshold.

#### Step 3.11: Risk Assessment

Evaluate across all sprints:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any sprint composite score ≥ 8.0 (Critical) | 🔴 Critical | `CRITICAL_OVERCOMMIT` |
| 2 | Composite score increasing for 3+ consecutive sprints | 🔴 Critical | `ESCALATING_RISK` |
| 3 | Load Factor score ≥ 8 in any sprint (>100% capacity) | 🔴 Critical | `CAPACITY_BREACH` |
| 4 | Concentration Factor score ≥ 8 in any sprint | 🔴 Critical | `RESOURCE_BOTTLENECK` |
| 5 | ≥2 sprints classified as High Risk or Critical | 🟡 At Risk | `MULTI_SPRINT_STRESS` |
| 6 | Dependency Factor ≥ 7 in any sprint (>70% stories dependent) | 🟡 At Risk | `HIGH_COUPLING` |
| 7 | Resource Spread ≥ 7 in any sprint (5+ Epics simultaneous) | 🟡 At Risk | `CONTEXT_SWITCH_OVERLOAD` |
| 8 | Historical Buffer ≥ 8 AND composite ≥ 6 (late + high risk) | 🟡 At Risk | `LATE_AND_STRESSED` |
| 9 | All sprints composite < 3.0 | 🟢 Healthy | `LOW_RISK_ACROSS_BOARD` |
| 10 | Composite score decreasing for 2+ sprints | 🟢 Healthy | `IMPROVING_TREND` |
| 11 | Average composite across all sprints < 4.0 | 🟢 Healthy | `MANAGEABLE_LOAD` |
| 12 | All factors ≤ 4 in any sprint | 🟢 Healthy | `WELL_BALANCED_SPRINT` |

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
| Capacity Source | {ADO Team Capacity / Default} |
| Capacity per Resource/Sprint | {value} {unit} |
| Epic Scope | {Epic IDs or "All"} |
| Epics Detected | {count} ({names}) |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Factor Score Breakdown (per Sprint)

| Factor | Weight | {Sprint 1} Score | {Sprint 1} Detail | {Sprint 2} Score | {Sprint 2} Detail | ... |
|--------|--------|---------|---------|---------|---------|-----|
| **LF — Load Factor** | 30% | {score}/10 | {loadPct}% ({effort}/{capacity}) | {score}/10 | {loadPct}% ({effort}/{capacity}) | ... |
| **CF — Concentration Factor** | 25% | {score}/10 | {resource}: {pct}% ({effort}/{cap}) | {score}/10 | {resource}: {pct}% ({effort}/{cap}) | ... |
| **XF — Complexity Factor** | 10% | {score}/10 | Avg {avg} types/story (max {max}) | {score}/10 | Avg {avg} types/story (max {max}) | ... |
| **DF — Dependency Factor** | 15% | {score}/10 | {pct}% ({deps}/{total} stories) | {score}/10 | {pct}% ({deps}/{total} stories) | ... |
| **RS — Resource Spread** | 10% | {score}/10 | {count} Epics ({hiCtx} hi-switch) | {score}/10 | {count} Epics ({hiCtx} hi-switch) | ... |
| **HB — Historical Buffer** | 10% | {score}/10 | Sprint {idx}/{total} ({desc}) | {score}/10 | Sprint {idx}/{total} ({desc}) | ... |

---

### Table 2: Weighted Contribution Breakdown (per Sprint)

| Factor | Weight | {Sprint 1} Weighted | {Sprint 2} Weighted | ... |
|--------|--------|---------|---------|-----|
| **LF — Load Factor** | 0.30 | {score × 0.30} | {score × 0.30} | ... |
| **CF — Concentration Factor** | 0.25 | {score × 0.25} | {score × 0.25} | ... |
| **XF — Complexity Factor** | 0.10 | {score × 0.10} | {score × 0.10} | ... |
| **DF — Dependency Factor** | 0.15 | {score × 0.15} | {score × 0.15} | ... |
| **RS — Resource Spread** | 0.10 | {score × 0.10} | {score × 0.10} | ... |
| **HB — Historical Buffer** | 0.10 | {score × 0.10} | {score × 0.10} | ... |
| **Composite Score** | 1.00 | **{total}** | **{total}** | ... |
| **Classification** | — | {🟢/🟡/🔴/⚫} {label} | {🟢/🟡/🔴/⚫} {label} | ... |
| **Dominant Factor** | — | {factor name} | {factor name} | ... |

---

### Table 3: Composite Risk Classification

| Sprint | Sprint Index | Composite Score | Classification | Dominant Factor | Top Driver (Raw) | Trend vs Previous | Top Recommendation |
|--------|-------------|----------------|---------------|----------------|-----------------|------------------|-------------------|

Sorted by Sprint Index ascending. Trend vs Previous: ↑ {delta}, ↓ {delta}, → stable, or "—" for first sprint.

---

### Table 4: Load Factor Detail

| Sprint | Total Effort | Team Capacity | Load % | Score (0–10) | Excess/Headroom | Resources | Stories |
|--------|-------------|--------------|--------|-------------|----------------|----------|---------|

Excess if Load % > 100%, Headroom if ≤ 100%.

---

### Table 5: Concentration Factor Detail

| Sprint | Resource | Resource Effort | Resource Capacity | Load % | Score Contribution | Epics Worked | Task Types |
|--------|----------|----------------|------------------|--------|-------------------|-------------|-----------|

Sorted by Load % descending within each sprint. Only the max-loaded resource determines the sprint's CF score, but show all resources for context.

---

### Table 6: Complexity Factor Detail

| Sprint | Story ID | Story Title | Epic | Task Types Present | Task Type Count | Effort | Classification |
|--------|----------|-----------|------|-------------------|----------------|--------|---------------|

Classification: Simple (1–2 types), Moderate (3 types), Complex (4+ types). Sorted by Task Type Count descending.

---

### Table 7: Dependency Factor Detail

| Sprint | Story ID | Story Title | Epic | Dev Types | Test Types | Has Both Dev+Test | Dev Resources | Test Resources | Cross-Type Coupling |
|--------|----------|-----------|------|----------|-----------|------------------|--------------|---------------|-------------------|

Cross-Type Coupling: Yes if story has both Dev and Test tasks (contributes to dependency count). Sorted by stories with coupling first.

---

### Table 8: Resource Spread Detail

| Sprint | Resource | Epics Worked | Epic Names | Effort per Epic | Context Switch Level |
|--------|----------|-------------|-----------|----------------|---------------------|

Context Switch Level: 🔴 High (3+ Epics), 🟡 Moderate (2 Epics), 🟢 Low (1 Epic). Sorted by Epics Worked descending.

---

### Table 9: Cross-Sprint Trend

| Metric | {Sprint 1} | {Sprint 2} | {Sprint 3} | ... | Trend | Assessment |
|--------|-----------|-----------|-----------|-----|-------|-----------|
| Composite Score | {value} | {value} | {value} | ... | ↑/→/↓ | {assessment} |
| LF Score | {value} | {value} | {value} | ... | ↑/→/↓ | ... |
| CF Score | {value} | {value} | {value} | ... | ↑/→/↓ | ... |
| XF Score | {value} | {value} | {value} | ... | ↑/→/↓ | ... |
| DF Score | {value} | {value} | {value} | ... | ↑/→/↓ | ... |
| RS Score | {value} | {value} | {value} | ... | ↑/→/↓ | ... |
| HB Score | {value} | {value} | {value} | ... | ↑/→/↓ (always ↑) | ... |
| Forecast (next sprint) | — | — | — | ... | {projected} | {classification if continues} |

---

### Table 10: Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | Critical Overcommit | Any sprint ≥ 8.0 | {max composite} | 🔴 / 🟢 |
| 2 | Escalating Risk | 3+ consecutive increasing | {trend} | 🔴 / 🟢 |
| 3 | Capacity Breach | LF ≥ 8 in any sprint | {max LF} | 🔴 / 🟢 |
| 4 | Resource Bottleneck | CF ≥ 8 in any sprint | {max CF} | 🔴 / 🟢 |
| 5 | Multi-Sprint Stress | ≥2 sprints High/Critical | {count} | 🟡 / 🟢 |
| 6 | High Coupling | DF ≥ 7 in any sprint | {max DF} | 🟡 / 🟢 |
| 7 | Context Switch Overload | RS ≥ 7 in any sprint | {max RS} | 🟡 / 🟢 |
| 8 | Late and Stressed | HB ≥ 8 AND composite ≥ 6 | {count} | 🟡 / 🟢 |
| 9 | Low Risk Across Board | All composites < 3.0 | {status} | 🟢 |
| 10 | Improving Trend | Decreasing 2+ sprints | {status} | 🟢 |
| 11 | Manageable Load | Avg composite < 4.0 | {avg} | 🟢 |
| 12 | Well-Balanced Sprint | All factors ≤ 4 in any sprint | {count} | 🟢 |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\sprint-overcommit-probability.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: Sprints Analyzed | Avg Composite Score | Peak Composite Score (sprint name) | Sprints at Risk (High+Critical) | Dominant Factor (most frequent across sprints) | Resources | Epics | Trend Direction

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **Classification Filter**: Checkboxes — 🟢 Low / 🟡 Medium / 🔴 High / ⚫ Critical. Default: all checked
- **Factor Filter**: Checkboxes per factor (LF, CF, XF, DF, RS, HB) — controls which factors are shown in radar and detail tables. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Composite Risk Overview**
- **Gauge chart** (one per sprint): Semi-circular gauge showing composite score 0–10 with colored zones (green 0–3, amber 3–6, red 6–8, dark-red 8–10). Needle at current score.
  - If Chart.js cannot render gauges natively, use a styled donut segment with score label overlay
- **Horizontal bar chart**: Composite score per sprint (bars colored by classification)
  - Classification threshold lines at 3.0, 6.0, 8.0
  - Hover tooltip: composite score, classification, dominant factor
- **Trend line overlay**: Connect composite scores across sprints with a line, show forecast point (dashed) if applicable

**4. Section: Radar Chart — Factor Comparison**
- **Radar chart**: One polygon per sprint, axes = 6 factors (LF, CF, XF, DF, RS, HB), scale 0–10
  - Each sprint as a differently colored semi-transparent polygon
  - Hover tooltip per vertex: factor name, score, detail
  - Legend showing sprint colors
- **Small multiple radars** (if >3 sprints): Individual radar per sprint for clarity
- Table below with columns from Table 1

**5. Section: Weighted Contribution Breakdown**
- **100% stacked bar chart**: Per sprint, stacked segments for each factor's weighted contribution
  - Segment width = factor weighted score (factorScore × weight)
  - Color per factor (consistent across all charts)
  - Total bar = composite score
  - Hover tooltip: factor name, raw score, weight, weighted contribution, % of composite
- **Grouped bar chart**: Per factor, bars for each sprint side-by-side
  - Shows how each factor evolves across sprints
- Table below with columns from Table 2

**6. Section: Load Factor Deep Dive**
- **Grouped bar chart**: Per sprint — Total Effort bar vs Team Capacity bar
  - Capacity as a dashed line, effort as solid bar
  - Color by load classification (green <80%, amber 80–100%, red >100%)
  - Excess or headroom labeled on each bar
- Table below with columns from Table 4

**7. Section: Concentration Factor Deep Dive**
- **Stacked bar chart**: Per sprint — stacked bars per resource (effort contribution)
  - Capacity line per resource overlaid
  - Max-loaded resource highlighted with accent border
- **Horizontal bar chart**: Per resource — effort across all sprints (total)
  - Color by max load % across any sprint
- Table below with columns from Table 5

**8. Section: Complexity & Dependency Deep Dive**
- **Grouped bar chart**: Per sprint — Complexity Score vs Dependency Score
  - Two bars per sprint, one for XF, one for DF
- **Scatter plot**: X = Task Type Count per story, Y = Story Effort, color = Sprint
  - Hover tooltip: Story ID, title, task types, effort
  - Highlights stories with ≥4 types (Complex)
- Table below combining summaries from Tables 6 and 7

**9. Section: Resource Spread & Context Switching**
- **Heatmap**: Resources (rows) × Epics (columns) per sprint, cell color = effort
  - Darker = more effort; empty = no work
  - Sprint selector toggle to view different sprints (or combined view)
- **Bar chart**: Resources sorted by epic count (highest context switching first)
  - Color by Context Switch Level (red/yellow/green)
- Table below with columns from Table 8

**10. Section: Cross-Sprint Trend**
- **Line chart**: 6 lines (one per factor) + composite score line (thicker, dashed) across sprints
  - Each factor as a thin colored line
  - Composite as a thick dashed black line
  - Classification zones as horizontal color bands (green/amber/red/dark-red background)
  - Forecast point (next sprint) as a hollow circle with dashed connector
- **Delta chart**: Per sprint transition, bar chart showing change (Δ) in each factor score
  - Positive bars (↑ risk increasing) in red, negative bars (↓ risk decreasing) in green
- Table below with columns from Table 9

**11. Section: Key Insights & Recommendations**
- **Recommendation cards**: One card per sprint
  - Card header: Sprint name, composite score badge, classification badge
  - Card body: Top recommendation (primary), secondary recommendation
  - Card footer: Dominant factor icon, risk drivers summary
  - Sorted by composite score descending (highest risk first)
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
4. Show a "Showing X of Y sprints" counter that updates with filters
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
- `sprintScores`: array of per-sprint objects containing all 6 factor scores, weighted contributions, composite score, classification, dominant factor, recommendations
- `factorBreakdown`: per-sprint × per-factor detail (raw score, detail string, weighted contribution)
- `loadFactorDetail`: per-sprint load vs capacity (totalEffort, teamCapacity, loadPct, score, excess/headroom)
- `concentrationDetail`: per-sprint × per-resource effort and load % (resource, effort, capacity, loadPct)
- `complexityDetail`: per-sprint × per-story task type breakdown (storyId, title, epic, taskTypes, taskTypeCount, effort)
- `dependencyDetail`: per-sprint × per-story dev/test coupling (storyId, title, devTypes, testTypes, hasBoth)
- `resourceSpreadDetail`: per-sprint × per-resource epic spread (resource, epics, epicCount, effortPerEpic, contextSwitchLevel)
- `crossSprintTrend`: per-factor and composite trends across sprints (values, direction, forecast)
- `riskAssessment`: 12 risk indicator evaluations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, weights, thresholds

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy. Factor scores will use counts instead of hours." |
| No iteration data on items | Group all under single sprint; skip trend analysis and HB factor (set to 5); log: "⚠️ No iteration data — all items grouped into one sprint." |
| No Assigned To on tasks | Set CF = 0 (cannot compute concentration); skip resource spread detail; set RS based on Epic count only; log: "⚠️ No resource assignments — Concentration Factor set to 0." |
| Task type classification < 30% | Set XF = 0 and DF = 0; log: "⚠️ Task type classification insufficient — Complexity and Dependency factors set to 0." |
| No Parent links on tasks | Cannot group tasks by Story; set XF = 0 and DF = 0; cannot resolve Epics — set RS based on unique Area Paths or 0; log: "⚠️ No Parent links — Story-level and Epic-level factors cannot be computed." |
| Capacity data unavailable | Use default capacity; log: "ℹ️ ADO team capacity not available — using default {value} {unit}/resource/sprint." |
| Only 1 sprint in scope | Skip trend analysis (Step 3.10); set HB based on position within discovered project iterations; log: "ℹ️ Single sprint — trend analysis not applicable." |
| Only 1 resource | CF inherits LF score (max resource = total load); RS may still vary by Epic count; log: "ℹ️ Single resource — Concentration Factor mirrors Load Factor." |
| No stories found in a sprint | All factors = 0 for that sprint; log: "ℹ️ No stories found in {sprint} — all factors scored at 0." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo." |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs." |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Sprint indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Total sprints in project | {count} |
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
| Capacity source | {ADO Team Capacity / Default} |
| Capacity per resource/sprint | {value} {unit} |
| Team capacity per sprint | {list per sprint} |
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} |
| Avg composite score | {value}/10 |
| Peak composite score | {value}/10 ({sprint}) |
| Sprints at risk (High+Critical) | {count} of {total} |
| Dominant factor overall | {factor} (most frequent across sprints) |
| Factor weights | LF:30%, CF:25%, XF:10%, DF:15%, RS:10%, HB:10% |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Overall Overcommit Posture** — "Across {sprintCount} sprints, the average overcommit risk is {avg}/10 ({classification}). {criticalCount} sprints are Critical, {highCount} are High Risk, {mediumCount} are Medium, {lowCount} are Low. {postureAssessment}."
2. **Peak Risk Sprint** — "{sprint} has the highest composite score ({score}/10 — {classification}). The dominant factor is {factor} ({factorScore}/10): {factorDetail}. {peakAssessment}."
3. **Dominant Risk Factor** — "{factor} is the most frequent dominant factor across sprints ({count}/{total} sprints). This indicates a systemic {factorDescription} issue. {dominantAssessment}."
4. **Resource Hotspot** — "{resource} is the most overloaded resource, reaching {maxPct}% capacity in {sprint}. They work across {epicCount} Epics simultaneously. {resourceAssessment}."
5. **Complexity Profile** — "Average task-type diversity is {avg} types per story. {complexCount} stories have 4+ task types (Complex). {complexAssessment}."
6. **Trend Outlook** — "The composite risk score is {trendDirection} across sprints (Δ{avgDelta}/sprint). At this rate, {forecastStatement}. The fastest-deteriorating factor is {factor} ({factorTrend}). {trendAssessment}."
7. **Top 3 Mitigations** — "The highest-impact actions to reduce overcommit risk are: (1) {rec1} (targets {factor1}, expected reduction: {delta1}), (2) {rec2} (targets {factor2}, expected reduction: {delta2}), (3) {rec3} (targets {factor3}, expected reduction: {delta3})."
