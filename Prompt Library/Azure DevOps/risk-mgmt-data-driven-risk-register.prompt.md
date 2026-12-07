---
description: "Risk Management Insights - Data-Driven Risk Register: Process-agnostic automated risk detection across 10 categories (resource overload, sprint overload, bus factor, late concentration, skill bottleneck, testing lag, scope dominance, feature complexity, cross-sprint dependencies, unbalanced sprints), scored risk register with severity/likelihood/impact quantification, 5×5 risk heatmap, mitigation plans, and executive summary across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RMI-001-U
  Category:     Risk Management Insights
  Tags:         risk-register, risk-detection, heatmap, mitigation, bus-factor, overload, bottleneck, testing-lag, scope, complexity, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Risk Management Insights — Data-Driven Risk Register

## Category
Risk Management Insights

## Purpose
Generate a **data-driven Risk Register** by analyzing all work items for risk patterns — automatically detecting and scoring risks across 10 categories (resource overload, sprint overload, bus factor, late concentration, skill bottleneck, testing lag, scope dominance, feature complexity, cross-sprint dependencies, unbalanced sprints). Each detected risk is quantified with **severity, likelihood, impact score (1–5), probability score (1–5), and composite risk score**, linked to affected work items, and paired with specific **mitigation recommendations**. Produces a 5×5 risk heatmap, top-10 detailed mitigation plans, and an executive risk summary — across **any Azure DevOps process template** without requiring structural changes.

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
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all Epics in the specified sprints are included. |
| `capacityPerResourcePerSprint` | 60 | Default capacity per resource per sprint in detected effort unit. Used when ADO team capacity is unavailable. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for the Data-Driven Risk Register.
> List the sprint names separated by commas.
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
| **Dev** | Configuration, Development, Integration, Documentation, Other |
| **Test** | Testing, QA, Verification, Validation |

Record as `CONFIG.devCategories` and `CONFIG.testCategories`.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based). Identify the **latest sprint** (highest index) — work concentrated in the latest sprint carries the highest timing risk.

#### Step 1.6: Resolve Capacity

Attempt to retrieve team capacity data from the project for each sprint in scope:
- If capacity data is available, use it per resource per sprint
- If capacity data is unavailable or incomplete, fall back to `capacityPerResourcePerSprint` (default: 60) for all resources across all sprints

Record `CONFIG.capacitySource = "ADO Team Capacity"` or `CONFIG.capacitySource = "Default ({value} {unit}/resource/sprint)"`.

Compute per-sprint total team capacity = sum of individual resource capacities.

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
  latestSprint: "{sprint name}",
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
  taskId, taskTitle, taskType, devOrTest,
  effort, sprint, sprintIndex, resource,
  storyId, storyTitle,
  featureId, featureTitle,
  epicId, epicTitle,
  state, areaPath
}
```

**Resource × Sprint Matrix:**
For each resource × sprint combination:
```
{ resource, sprint, sprintIndex, totalEffort, taskCount, taskTypes, epics, features }
```

**Epic Effort Summary:**
For each Epic:
```
{ epicId, epicTitle, totalEffort, effortShare, stories, tasks, resources, sprints, devEffort, testEffort }
```

**Feature Effort Summary:**
For each Feature:
```
{ featureId, featureTitle, epicId, totalEffort, stories, tasks, resources, sprints, sprintList, devEffort, testEffort }
```

**Sprint Effort Summary:**
For each sprint:
```
{ sprint, sprintIndex, totalEffort, teamCapacity, resources, tasks, epics }
```

**Skill (Task Type) × Resource Matrix:**
For each task type:
```
{ taskType, resources (set), resourceCount, totalEffort }
```

---

### PHASE 3: Risk Detection & Scoring

Execute all 10 risk detection rules against the aggregated datasets. For each detected risk instance, generate a structured risk record.

#### Risk Scoring Framework

**Impact Scale (1–5):**

| Score | Level | Criteria |
|-------|-------|----------|
| 5 | Critical | Could cause sprint failure, delivery deadline miss, or complete work stoppage |
| 4 | High | Significant delay (>30% sprint capacity affected), major rework required |
| 3 | Medium | Moderate delay (10–30% capacity affected), recoverable with mitigation |
| 2 | Low | Minor delay (<10% capacity affected), easy workaround available |
| 1 | Negligible | Cosmetic or administrative issue, no delivery impact |

**Probability Scale (1–5):**

| Score | Level | Criteria |
|-------|-------|----------|
| 5 | Almost Certain | >90% chance of materializing based on data |
| 4 | Likely | 60–90% chance — strong data signal |
| 3 | Possible | 30–60% chance — pattern detected but not certain |
| 2 | Unlikely | 10–30% chance — weak signal |
| 1 | Rare | <10% chance — theoretical risk |

**Severity Classification (by Risk Score = Impact × Probability):**

| Risk Score | Severity |
|-----------|----------|
| 15–25 | 🔴 Critical |
| 8–14 | 🟠 High |
| 4–7 | 🟡 Medium |
| 1–3 | 🟢 Low |

---

#### R1: Resource Overload

**Detection:** For each entry in the Resource × Sprint Matrix, check if `totalEffort > capacityPerResourcePerSprint`.

**For each overloaded resource×sprint:**

| Field | Value |
|-------|-------|
| Risk ID | R1-{seq} |
| Category | R1 — Resource Overload |
| Description | "{resource} has {effort} {unit} assigned in {sprint}, exceeding capacity of {capacity} {unit} by {excess} {unit} ({overloadPct}%)" |
| Impact | Scale by overload %: >50% excess → 5; 30–50% → 4; 15–30% → 3; 5–15% → 2; <5% → 1 |
| Probability | 5 (Almost Certain — work is already assigned) |
| Risk Score | Impact × 5 |
| Affected Items | List of Epics/Features the resource is working on in that sprint |
| Mitigation | "Redistribute {excess} {unit} from {resource} to underloaded resources in {sprint}. Consider: {list underloaded resources with available capacity}." |

#### R2: Sprint Overload

**Detection:** For each sprint, check if `totalEffort > teamCapacity`.

**For each overloaded sprint:**

| Field | Value |
|-------|-------|
| Risk ID | R2-{seq} |
| Category | R2 — Sprint Overload |
| Description | "{sprint} has {totalEffort} {unit} of work against {teamCapacity} {unit} team capacity — overloaded by {excess} {unit} ({overloadPct}%)" |
| Impact | Scale by overload %: >40% → 5; 25–40% → 4; 10–25% → 3; 5–10% → 2; <5% → 1 |
| Probability | 4 (Likely — scope may be adjusted but currently overcommitted) |
| Risk Score | Impact × 4 |
| Affected Items | All Epics with work in this sprint |
| Mitigation | "Reduce sprint scope by {excess} {unit}. Candidates for deferral: {list lowest-priority stories in the sprint}." |

#### R3: Bus Factor

**Detection:** For each Epic and Feature, compute effort share per resource. Flag when any single resource contributes >50% of the total effort.

**For each bus-factor instance:**

| Field | Value |
|-------|-------|
| Risk ID | R3-{seq} |
| Category | R3 — Bus Factor |
| Description | "{resource} owns {share}% of effort ({effort} {unit}) for {Epic/Feature} '{name}'. If unavailable, {impact} {unit} of work is at risk." |
| Impact | Scale by effort share: >80% → 5; 65–80% → 4; 50–65% → 3 |
| Probability | 3 (Possible — resource may become unavailable due to leave, illness, attrition) |
| Risk Score | Impact × 3 |
| Affected Items | The specific Epic or Feature |
| Mitigation | "Cross-train {secondResource} on {Epic/Feature} '{name}'. Reassign {N} tasks ({transferEffort} {unit}) to build shared knowledge." |

#### R4: Late Concentration

**Detection:** For each Feature, compute the sprint distribution of effort. Flag when >70% of effort is concentrated in the latest sprint (highest sprint index).

**For each late-concentrated Feature:**

| Field | Value |
|-------|-------|
| Risk ID | R4-{seq} |
| Category | R4 — Late Concentration |
| Description | "Feature '{name}' under Epic '{epic}' has {pct}% of effort ({effort} {unit}) in {lateSprint} — the last sprint. Late delivery risk is high." |
| Impact | Scale by concentration: >90% in last sprint → 5; 80–90% → 4; 70–80% → 3 |
| Probability | 4 (Likely — late work has no buffer for delays) |
| Risk Score | Impact × 4 |
| Affected Items | The Feature and its parent Epic |
| Mitigation | "Pull forward {N} stories ({pullEffort} {unit}) from {lateSprint} to earlier sprints. Prioritize stories that can be started independently." |

#### R5: Skill Bottleneck

**Detection:** From the Skill × Resource Matrix, flag any task type where `resourceCount = 1`.

**For each skill bottleneck:**

| Field | Value |
|-------|-------|
| Risk ID | R5-{seq} |
| Category | R5 — Skill Bottleneck |
| Description | "Task type '{taskType}' is performed exclusively by {resource} ({effort} {unit}, {taskCount} tasks). No backup resource exists." |
| Impact | Scale by effort volume: >20% of total effort → 5; 10–20% → 4; 5–10% → 3; <5% → 2 |
| Probability | 3 (Possible — single-resource dependency) |
| Risk Score | Impact × 3 |
| Affected Items | Epics/Features containing tasks of this type |
| Mitigation | "Cross-train at least 1 additional resource on '{taskType}'. Start with {lowestComplexityTask} as a knowledge transfer candidate." |

#### R6: Testing Lag

**Detection:** For each Epic, compute Dev effort (sum of devCategories) and Test effort (sum of testCategories). Flag when Test effort < 25% of Dev effort.

**For each under-tested Epic:**

| Field | Value |
|-------|-------|
| Risk ID | R6-{seq} |
| Category | R6 — Testing Lag |
| Description | "Epic '{name}' has {testPct}% testing effort ({testEffort} {unit}) against {devEffort} {unit} dev effort. Industry benchmark is 30–40% testing." |
| Impact | Scale by testing gap: 0% testing → 5; <10% → 4; 10–20% → 3; 20–25% → 2 |
| Probability | 4 (Likely — insufficient testing will lead to quality issues) |
| Risk Score | Impact × 4 |
| Affected Items | The Epic and its Features |
| Mitigation | "Add {needed} {unit} of testing effort to Epic '{name}'. Allocate {testTasks} additional testing tasks across {sprints}." |

#### R7: Scope Dominance

**Detection:** For each Epic, compute its effort share of total project effort. Flag when `effortShare > 30%`.

**For each dominant Epic:**

| Field | Value |
|-------|-------|
| Risk ID | R7-{seq} |
| Category | R7 — Scope Dominance |
| Description | "Epic '{name}' accounts for {share}% of total project effort ({effort} {unit} of {total} {unit}). Delays in this Epic disproportionately impact the project." |
| Impact | Scale by share: >50% → 5; 40–50% → 4; 30–40% → 3 |
| Probability | 3 (Possible — large scope increases probability of delays) |
| Risk Score | Impact × 3 |
| Affected Items | The Epic and all its Features |
| Mitigation | "Ensure Epic '{name}' has priority resource allocation. Monitor sprint velocity for this Epic separately. Consider splitting into sub-Epics." |

#### R8: Feature Complexity

**Detection:** For each Feature, compute Avg Effort/Story and task-type diversity. Flag Features where:
- Avg Effort/Story > 1.5 × overall average, OR
- Task type count ≥ 4 (high coordination overhead), OR
- Story count > 10 AND effort spread (CV) > 60%

**For each complex Feature:**

| Field | Value |
|-------|-------|
| Risk ID | R8-{seq} |
| Category | R8 — Feature Complexity |
| Description | "Feature '{name}' has high complexity: Avg Effort/Story = {avg} {unit} ({multiplier}× overall avg), {typeCount} task types, CV = {cv}%." |
| Impact | Scale by multiplier: >3× → 5; 2–3× → 4; 1.5–2× → 3 |
| Probability | 3 (Possible — complexity increases risk of delays and estimation errors) |
| Risk Score | Impact × 3 |
| Affected Items | The Feature and its parent Epic |
| Mitigation | "Review story decomposition for Feature '{name}'. Split stories exceeding {threshold} {unit}. Reduce task-type diversity where possible." |

#### R9: Cross-Sprint Dependencies

**Detection:** For each Feature, identify if its stories span multiple sprints. Flag Features where:
- Stories exist in non-consecutive sprints (gap sprints with no work), OR
- Work spans > 3 sprints, OR
- The Feature has tasks in both the first and last sprint (full project span)

**For each cross-sprint dependency:**

| Field | Value |
|-------|-------|
| Risk ID | R9-{seq} |
| Category | R9 — Cross-Sprint Dependencies |
| Description | "Feature '{name}' spans {span} sprints ({firstSprint} to {lastSprint}){gapNote}. Long-lived Features increase integration and coordination risk." |
| Impact | Scale by span: full project span → 4; >3 sprints → 3; gap sprints → 3; 2–3 sprints → 2 |
| Probability | 3 (Possible — dependencies may block progress in later sprints) |
| Risk Score | Impact × 3 |
| Affected Items | The Feature, its stories across sprints, and parent Epic |
| Mitigation | "Consolidate Feature '{name}' work into fewer sprints. {gapAction}. Ensure sprint boundaries have clear handoff points." |

#### R10: Unbalanced Sprints

**Detection:** Compute effort per sprint and compare across all sprints. Flag when:
- Max sprint effort / Min sprint effort > 2× (significant imbalance), OR
- Any sprint has < 50% of the average sprint effort (underloaded), OR
- Any sprint has > 150% of the average sprint effort (overloaded), OR
- Effort CV across sprints > 40%

**For each imbalance instance:**

| Field | Value |
|-------|-------|
| Risk ID | R10-{seq} |
| Category | R10 — Unbalanced Sprints |
| Description | "Sprint effort is unbalanced: {heaviestSprint} has {maxEffort} {unit} vs {lightestSprint} with {minEffort} {unit} (ratio: {ratio}×). CV = {cv}%." |
| Impact | Scale by ratio: >3× → 4; 2–3× → 3; 1.5–2× → 2 |
| Probability | 4 (Likely — the imbalance is already committed in the backlog) |
| Risk Score | Impact × 4 |
| Affected Items | The overloaded sprint(s) and their Epic/Feature composition |
| Mitigation | "Move {transferEffort} {unit} of work from {heaviestSprint} to {lightestSprint}. Candidates: {list movable stories with lowest dependencies}." |

---

#### Risk Aggregation

After detecting all individual risks:

1. **Assign unique Risk IDs**: R1-001, R1-002, R2-001, R3-001, etc.
2. **Sort by Risk Score descending** (highest risk first)
3. **Compute summary statistics**:
   - Total risks detected
   - Risk count by category (R1 through R10)
   - Risk count by severity (Critical / High / Medium / Low)
   - Average risk score
   - Highest single risk score
4. **Build 5×5 Risk Heatmap**: Count of risks in each Impact (1–5) × Probability (1–5) cell
5. **Select Top 10 Risks**: Highest risk scores, breaking ties by impact then probability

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
| Latest Sprint | {name} (index {N}) |
| Capacity Source | {ADO Team Capacity / Default} |
| Capacity per Resource/Sprint | {value} {unit} |
| Epic Scope | {Epic IDs or "All"} |
| Epics Detected | {count} ({names}) |
| Features Detected | {count} |
| Stories Detected | {count} |
| Tasks Detected | {count} |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Executive Risk Summary

A concise 3-sentence summary paragraph covering:
1. Overall risk posture (how many Critical/High risks, total risk count)
2. The single highest-impact risk and its immediate implication
3. The most actionable mitigation that would reduce the most risk

---

### Table 2: Risk Register (Full)

| Risk ID | Category | Description | Severity | Impact (1–5) | Probability (1–5) | Risk Score | Affected Items | Mitigation |
|---------|----------|-------------|----------|-------------|-------------------|-----------|---------------|-----------|

Sorted by Risk Score descending, then by Impact descending.

---

### Table 3: Risk Summary by Category

| Category | Code | Risks Detected | Avg Risk Score | Max Risk Score | Most Affected Epic/Feature | Top Mitigation |
|----------|------|---------------|---------------|---------------|--------------------------|---------------|
| Resource Overload | R1 | {count} | {avg} | {max} | {name} | {action} |
| Sprint Overload | R2 | {count} | {avg} | {max} | {name} | {action} |
| Bus Factor | R3 | {count} | {avg} | {max} | {name} | {action} |
| Late Concentration | R4 | {count} | {avg} | {max} | {name} | {action} |
| Skill Bottleneck | R5 | {count} | {avg} | {max} | {name} | {action} |
| Testing Lag | R6 | {count} | {avg} | {max} | {name} | {action} |
| Scope Dominance | R7 | {count} | {avg} | {max} | {name} | {action} |
| Feature Complexity | R8 | {count} | {avg} | {max} | {name} | {action} |
| Cross-Sprint Deps | R9 | {count} | {avg} | {max} | {name} | {action} |
| Unbalanced Sprints | R10 | {count} | {avg} | {max} | {name} | {action} |

Bottom row: **Total** — total risks, overall avg score, overall max score.

---

### Table 4: Risk Summary by Severity

| Severity | Count | % of Total | Avg Impact | Avg Probability | Top Category |
|----------|-------|-----------|-----------|----------------|-------------|
| 🔴 Critical (15–25) | {count} | {%}% | {avg} | {avg} | {category} |
| 🟠 High (8–14) | {count} | {%}% | {avg} | {avg} | {category} |
| 🟡 Medium (4–7) | {count} | {%}% | {avg} | {avg} | {category} |
| 🟢 Low (1–3) | {count} | {%}% | {avg} | {avg} | {category} |

---

### Table 5: 5×5 Risk Heatmap

|  | Impact 1 | Impact 2 | Impact 3 | Impact 4 | Impact 5 |
|--|---------|---------|---------|---------|---------|
| **Prob 5** | {count} | {count} | {count} | {count} | {count} |
| **Prob 4** | {count} | {count} | {count} | {count} | {count} |
| **Prob 3** | {count} | {count} | {count} | {count} | {count} |
| **Prob 2** | {count} | {count} | {count} | {count} | {count} |
| **Prob 1** | {count} | {count} | {count} | {count} | {count} |

Cells colored by severity: green (1–3), yellow (4–7), orange (8–14), red (15–25).

---

### Table 6: Top 10 Risks — Detailed Mitigation Plans

| Rank | Risk ID | Category | Risk Score | Description | Root Cause | Impact if Unmitigated | Mitigation Plan | Effort to Mitigate | Owner Suggestion | Timeline |
|------|---------|----------|-----------|-------------|-----------|----------------------|----------------|-------------------|-----------------|----------|

For each top-10 risk, provide:
- **Root Cause**: Why this risk exists (data-driven explanation)
- **Impact if Unmitigated**: What happens if no action is taken
- **Mitigation Plan**: Step-by-step actions (2–3 specific steps)
- **Effort to Mitigate**: Estimated effort for mitigation (Low/Medium/High)
- **Owner Suggestion**: Which role/person should own the mitigation
- **Timeline**: When the mitigation must be completed (before which sprint)

---

### Table 7: Risk Exposure by Epic

| Epic | Total Risks | Critical | High | Medium | Low | Top Risk | Aggregate Risk Score | Risk Density |
|------|------------|---------|------|--------|-----|---------|---------------------|-------------|

Risk Density = Total Risks / Story Count — higher density = more risky per unit of work.

---

### Table 8: Risk Exposure by Sprint

| Sprint | Total Risks | Critical | High | Medium | Low | Top Risk | Sprint Risk Score |
|--------|------------|---------|------|--------|-----|---------|------------------|

Sprint Risk Score = sum of all risk scores for risks affecting that sprint.

---

### Table 9: Risk Trend Indicators

| Indicator | Value | Assessment |
|-----------|-------|-----------|
| Total risks detected | {count} | {interpretation} |
| Critical + High risks | {count} ({%}%) | {interpretation} |
| Average risk score | {value} | {interpretation} |
| Highest single risk score | {value} ({riskId}) | {interpretation} |
| Categories with 0 risks | {list} | {interpretation} |
| Most affected Epic | {name} ({riskCount} risks) | {interpretation} |
| Most affected sprint | {name} ({riskCount} risks) | {interpretation} |
| Most affected resource | {name} ({riskCount} risks) | {interpretation} |

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\risk-register.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall risk posture badge (🟢🟡🟠🔴)
- Summary KPI cards: Total Risks | Critical Risks | High Risks | Avg Risk Score | Highest Risk Score | Most Affected Epic | Most Affected Sprint | Risk Categories Active

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Risk Category Filter**: Checkboxes per R1–R10 category. Default: all checked
- **Severity Filter**: Checkboxes — 🔴 Critical / 🟠 High / 🟡 Medium / 🟢 Low. Default: all checked
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Executive Summary**
- Styled summary card with the 3-sentence executive risk summary
- Risk posture gauge: Overall risk score with interpretation
- Quick-action cards for the top 3 most urgent mitigations

**4. Section: Risk Heatmap (5×5)**
- **Grid heatmap**: 5×5 matrix — X-axis = Impact (1–5), Y-axis = Probability (1–5)
  - Cell color by severity zone (green → yellow → orange → red)
  - Cell value = count of risks in that cell
  - Hover tooltip: list of risk IDs in the cell
  - Click to filter the register table to that cell
- **KPI cards**: Total by severity tier

**5. Section: Risk Distribution by Category**
- **Pie/Donut chart**: Risk count by category (R1–R10)
  - Color per category
  - Hover tooltip: category name, risk count, avg score
- **Horizontal bar chart**: Risk count per category, sorted by count descending
  - Color by average severity of risks in that category
- Table below with columns from Table 3

**6. Section: Full Risk Register**
- **Searchable/sortable table**: All risks with columns from Table 2
  - Sortable by any column (default: Risk Score descending)
  - Searchable by description, affected items, or risk ID
  - Severity badge color per row
  - Expandable row to show full mitigation details
- **Severity summary bar**: Count per tier above the table

**7. Section: Top 10 Risks — Detailed Mitigation**
- **Risk cards**: One card per top-10 risk
  - Card header: Risk ID, category icon, severity badge, risk score
  - Card body: description, root cause, impact if unmitigated
  - Card footer: mitigation plan (numbered steps), effort, owner, timeline
  - Color-coded border by severity
- Table below with columns from Table 6

**8. Section: Risk Exposure by Epic**
- **Grouped bar chart**: Per-Epic risk count by severity tier (Critical/High/Medium/Low stacked)
  - Risk density overlay line (secondary axis)
- **Bubble chart**: X = Story Count, Y = Total Risks, Bubble size = Aggregate Risk Score
  - Color by most severe risk tier in that Epic
- Table below with columns from Table 7

**9. Section: Risk Exposure by Sprint**
- **Stacked bar chart**: Per-sprint risk count by severity
  - Sprint Risk Score line overlay
  - Latest sprint highlighted
- **Timeline view**: Horizontal swimlanes per risk category across sprints
  - Each risk as a colored marker in its affected sprint
- Table below with columns from Table 8

**10. Section: Risk Trend Indicators**
- **Indicator cards**: Each metric from Table 9 as a styled card with traffic-light color
- Table below with columns from Table 9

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
4. Show a "Showing X of Y risks across N categories" counter that updates with filters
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
- `executiveSummary`: 3-sentence summary text
- `riskRegister`: array of all risk objects (id, category, description, severity, impact, probability, riskScore, affectedItems, mitigation)
- `riskByCategory`: per-category summary (count, avgScore, maxScore, mostAffected, topMitigation)
- `riskBySeverity`: per-severity tier counts and averages
- `heatmap`: 5×5 matrix of risk counts per Impact×Probability cell
- `top10Risks`: detailed mitigation plans for top 10
- `riskByEpic`: per-Epic risk exposure (total, by severity, top risk, aggregate score, density)
- `riskBySprint`: per-sprint risk exposure (total, by severity, top risk, sprint risk score)
- `riskTrend`: indicator metrics with assessments
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, thresholds

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy. Risk thresholds will use counts instead of hours." |
| No iteration data on items | Group all under a single "All Sprints" bucket; skip R2 (Sprint Overload), R4 (Late Concentration), R10 (Unbalanced Sprints); log: "⚠️ No iteration data — sprint-based risks not available" |
| No Assigned To on tasks | Skip R1 (Resource Overload), R3 (Bus Factor), R5 (Skill Bottleneck); log: "⚠️ No resource assignments — resource-based risks not available" |
| Task type classification < 30% | Skip R5 (Skill Bottleneck), R6 (Testing Lag); log: "⚠️ Task type classification insufficient — skill and testing risks not available" |
| No Parent links on tasks | Cannot resolve hierarchy; skip R3 (Epic/Feature bus factor), R4 (Feature late concentration), R7 (Scope Dominance), R8 (Feature Complexity), R9 (Cross-Sprint Dependencies); log: "⚠️ No Parent links — hierarchy-based risks not available" |
| Capacity data unavailable | Use default capacity; log: "ℹ️ ADO team capacity not available — using default {value} {unit}/resource/sprint" |
| Only 1 sprint in scope | Skip R4 (Late Concentration), R9 (Cross-Sprint Dependencies), R10 (Unbalanced Sprints); log: "ℹ️ Single sprint — multi-sprint risks not applicable" |
| Only 1 resource | Skip R1 (Resource Overload comparison), R3 (Bus Factor — all work is single-resource by definition), R5 (Skill Bottleneck — no alternative resources); log: "ℹ️ Single resource — resource distribution risks not applicable" |
| No risks detected | Report clean risk posture; log: "✅ No risks detected — all risk categories within acceptable thresholds" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Latest sprint | {name} |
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
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} |
| Total risks detected | {count} |
| Risk categories active | {count} of 10 |
| Risk categories skipped | {list with reasons} |
| Critical risks | {count} |
| High risks | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Overall Risk Posture** — "The project has {total} risks: {critical} Critical, {high} High, {medium} Medium, {low} Low. The average risk score is {avg}/25. {posture assessment}."
2. **Highest Risk** — "The highest-scoring risk is {riskId} ({category}): '{description}' with Risk Score {score}/25. {impact if unmitigated}."
3. **Most Affected Epic** — "Epic '{name}' is exposed to {count} risks (Risk Density: {density}). The dominant risk category is {category}."
4. **Most Affected Sprint** — "{sprint} has the highest Sprint Risk Score ({score}) with {count} risks. {count} are Critical or High severity."
5. **Resource Risk** — "{resource} appears in {count} risks (overload, bus factor, skill bottleneck). This resource is the single largest risk concentration point."
6. **Quick Wins** — "The following {N} mitigations have the highest risk-reduction-to-effort ratio: {list top 3 mitigations by risk score / effort-to-mitigate}."
7. **Actionable Recommendations** — Top 5 actions ranked by risk reduction:
   - Immediate: "Address {riskId} — {brief mitigation}. Risk Score: {score}. Timeline: before {sprint}."
   - Short-term: "Address {riskId} — {brief mitigation}. Risk Score: {score}."
   - Medium-term: "Address {riskId} — {brief mitigation}. Risk Score: {score}."
   - Process: "{process improvement recommendation based on risk patterns}."
   - Monitoring: "{what to watch in upcoming sprints}."
