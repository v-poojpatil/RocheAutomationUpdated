---
description: "Quality & Risk Analysis - Skill Concentration Risk: Process-agnostic skill dependency analysis with single-point-of-failure detection, skill demand curve tracking, cross-skilling feasibility assessment, and risk-scored mitigation recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    QR-002-U
  Category:     Quality & Risk Analysis
  Tags:         skill-concentration, SPOF, cross-skilling, skill-demand, dependency-risk, resource-risk, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Quality & Risk Analysis — Skill Concentration Risk

## Category
Quality & Risk Analysis

## Purpose
Analyze **skill concentration risk** — how dependent the project is on specific skill sets — by computing a **skill distribution** across tasks and resources, identifying **single-point-of-failure (SPOF) skills** where only one resource is assigned and quantifying the delivery delay if that resource becomes less productive, plotting a **skill demand curve** across sprints to detect demand spikes that exceed available capacity, building a **cross-skilling feasibility matrix** assessing which resources could take on which skill roles, and calculating a composite **Skill Risk Score** per skill type to produce a risk-ranked list with targeted mitigation actions — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive resource detection** — extracts resource identity from AssignedTo field; additionally checks Task Description for embedded resource names when AssignedTo is empty; parent fallback as last resort
- **Data-driven skill classification** — discovers skill/task-type categories from Discipline, Activity, or Title inference
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`). User must explicitly provide this value every time. Minimum 2 sprints recommended for demand curve analysis. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all work items in the specified sprints are included. |
| `capacityPerResourcePerSprint` | 60 | Available capacity in hours per resource per sprint. Used to compare skill demand against capacity. |
| `productivityDropPercent` | 50 | Percentage productivity reduction to simulate for SPOF impact analysis (e.g., 50 means the sole resource operates at 50% effectiveness). |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Skill Concentration Risk.
> List the sprint names separated by commas (minimum 2 for demand curve analysis).
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all work in the sprints)
> - **Capacity per resource per sprint** (optional — default: 60 hours)
> - **Productivity drop %** (optional — default: 50%; used to simulate SPOF impact)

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
- **Leaf-level type** — the work item type where effort is tracked and assigned (typically Task)
- **Epic-level type** — the top-level parent for scoping (typically Epic)
- **Feature-level type** — the mid-level type for grouping (typically Feature)

#### Step 1.2: Detect Available Effort Fields

Sample leaf-level items and check which effort fields are populated:

| Priority | Field Name | Display Name |
|----------|------------|-------------|
| 1 | Original Estimate | Original Estimate (hours) |
| 2 | Effort | Effort (points) |
| 3 | Story Points | Story Points |
| 4 | *(fallback)* | Work Item Count |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

Record as `CONFIG.effortField` and `CONFIG.effortUnit`.

#### Step 1.3: Detect State Model

Collect distinct State values observed across leaf-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

Log any unmapped states as warnings.

#### Step 1.4: Detect Skill / Task Type Categories

Determine skill categories using a **cascading detection strategy**. Try each method in priority order and use the **first method that achieves ≥50% population rate** across sampled leaf-level items:

**Method 1 — Discipline Field (highest priority)**

Check if sampled leaf-level items have a populated `Discipline` field. If ≥50% of sampled items have a non-empty Discipline value:
- Use the distinct Discipline values as skill categories directly (e.g., Development, Testing, Configuration, Documentation)
- Record `CONFIG.skillSource = "Discipline"`

**Method 2 — Activity / Task Type Field**

If Discipline is unavailable or below threshold, check for a populated `Activity` or custom `Task Type` field. If ≥50% of sampled items have a non-empty value:
- Use the distinct field values as skill categories directly
- Record `CONFIG.skillSource = "Activity"` or `CONFIG.skillSource = "TaskType"`

**Method 3 — Infer from Title / Description (fallback)**

If neither dedicated field is available, infer skill type from work item Title (and Description if accessible) using keyword matching:

| Category | Title/Description Patterns (case-insensitive) |
|----------|-----------------------------------------------|
| **Configuration** | config, setup, configure, environment, infrastructure |
| **Development** | develop, implement, code, build, create, custom dev |
| **Testing** | test, QA, verify, validate, UAT, regression |
| **Integration** | integrate, deploy, release, merge, API, connect |
| **Documentation** | document, wiki, guide, readme |
| **Other** | anything not matching above |

- Record `CONFIG.skillSource = "Inferred (Title/Description)"`

**Post-detection:** Record the detected categories and their item counts. If the selected method yields <30% classification coverage, fall back to treating all items as "General" and log a warning.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based).

Record:
- `CONFIG.totalSprintCount` — total sprints in scope
- `CONFIG.completedSprints` — sprints already finished
- `CONFIG.currentSprint` — the in-progress sprint (if any)
- `CONFIG.lastSprint` — the final sprint in scope
- `CONFIG.sprintDurationDays` — average sprint length in days

#### Step 1.6: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  leafLevelType: "{detected type, e.g., Task}",
  epicLevelType: "{detected type, e.g., Epic}",
  featureLevelType: "{detected type, e.g., Feature}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type}",
    level3: "{execution-level type or null}",
    level4: "{leaf-level type}"
  },
  effortField: "{best available field}",
  effortUnit: "Hours | SP | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  skillSource: "{Discipline | Activity | TaskType | Inferred (Title/Description)}",
  skillCategories: ["{detected categories}"],
  skillCoverage: "{%}",
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  completedSprints: {count},
  currentSprint: "{name or null}",
  lastSprint: "{name}",
  sprintDurationDays: {days},
  capacityPerResourcePerSprint: {value},
  productivityDropPercent: {value},
  epicIds: ["{user-provided Epic IDs or 'All'}"]
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (effort-bearing) work items across the sprints in `iterationScope`, filtered by the project. If `epicIds` was provided, scope to those Epics only.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration scope, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — work item description
- Work Item Type — for classification
- State — current state
- Effort field (as detected in Phase 1) — effort value
- Iteration Path — sprint assignment
- Assigned To — resource identity
- Description — fallback resource extraction
- Discipline / Activity / Task Type — if detected in Phase 1 Step 1.4
- Area Path — component/module
- Tags — supplementary classification
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created

#### Step 2.2: Extract Resource Name

For each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If `AssignedTo` is empty, check the **Description** field for an embedded resource name (look for known team member names or name-like patterns)
3. If still empty, fall back to the parent work item's `AssignedTo`
4. If still empty, label as "Unassigned" and log a warning

Normalize resource names to consistent display format (e.g., "First Last").

#### Step 2.3: Classify Skill Types

For each item, assign a skill category using the **source method selected in Phase 1 (Step 1.4)**:

- **If `CONFIG.skillSource` = `Discipline`**: Use the item's Discipline field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.skillSource` = `Activity` or `TaskType`**: Use the item's Activity / Task Type field value directly. If empty on a specific item, fall back to Title inference (Method 3 patterns).
- **If `CONFIG.skillSource` = `Inferred (Title/Description)`**: Apply keyword matching against the item's Title (and Description if fetched):
  1. Check Title for keyword match (case-insensitive) using the category patterns from Step 1.4
  2. Check Tags for keyword match
  3. Assign first matching type; default to "Other"

#### Step 2.4: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.

If `epicIds` was provided, discard items whose resolved Epic ID is not in the list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.5: Map Sprint Indices

For each leaf-level item, resolve its Iteration Path to the sprint index from `CONFIG.sprintIndices`.

#### Step 2.6: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, skill, areaPath}` records for analysis.

---

### PHASE 3: Skill Concentration Analysis

#### Analysis 3.1: Skill Distribution

For each unique skill category, compute:

| Metric | Formula |
|--------|---------|
| **Task Count** | Number of items classified under this skill |
| **Total Effort** | Sum of effort for all items of this skill |
| **Effort %** | (Skill Total Effort / Grand Total Effort) × 100 |
| **Resource Count** | Count of distinct resources assigned to items of this skill |
| **Resource Names** | Comma-separated list of resources working on this skill |
| **Effort per Resource** | Total Effort / Resource Count |
| **Dominant Resource** | Resource with the highest effort in this skill |
| **Dominant Resource %** | (Dominant resource effort / Skill total effort) × 100 |

Sort by Effort % descending.

#### Analysis 3.2: Single-Point-of-Failure (SPOF) Skills

Identify skills where **only 1 resource** is assigned:

For each SPOF skill:

| Metric | Formula |
|--------|---------|
| **Skill** | The skill category with a single resource |
| **Sole Resource** | The only person assigned |
| **Task Count** | Number of items |
| **Total Effort** | Sum of effort |
| **Remaining Effort** | Sum of effort for items NOT in Done state |
| **Sprints Affected** | Which sprints contain items of this skill |
| **Features Impacted** | Distinct Features containing items of this skill |
| **Epics Impacted** | Distinct Epics containing items of this skill |

**SPOF Impact Simulation — Productivity Drop:**

For each SPOF skill, simulate the sole resource operating at reduced productivity (`productivityDropPercent`):

| Metric | Formula |
|--------|---------|
| **Effective Capacity** | Normal capacity × (productivityDropPercent / 100) |
| **Productivity-Adjusted Throughput** | Remaining Effort / (Effective Capacity / Normal Capacity) |
| **Effort at Risk** | Remaining Effort × (1 − productivityDropPercent / 100) |
| **Delivery Delay** | Effort at Risk / Effective Capacity per sprint (in sprint units) |
| **Affected Sprints** | Which sprints see delayed items |
| **Feature Slip Count** | Features that cannot complete on time due to delayed items |

**SPOF Severity Rating:**

| Condition | Rating |
|-----------|--------|
| Remaining effort > 2 sprints of capacity AND impacts ≥2 Epics | 🔴 Critical |
| Remaining effort > 1 sprint of capacity OR impacts ≥2 Features | 🟡 High |
| Remaining effort ≤ 1 sprint of capacity AND single Feature | 🟢 Moderate |

#### Analysis 3.3: Skill Demand Curve

For each skill category, plot demand across sprints:

| Metric | Formula |
|--------|---------|
| **Sprint Demand** | Sum of effort for items of this skill in each sprint |
| **Available Capacity** | Number of resources skilled in this type × `capacityPerResourcePerSprint` |
| **Demand/Capacity Ratio** | Sprint Demand / Available Capacity |
| **Spike Detection** | Flag sprints where Demand > Available Capacity (ratio > 1.0) |
| **Peak Sprint** | Sprint with highest demand for this skill |
| **Trough Sprint** | Sprint with lowest demand for this skill |
| **Demand Variance** | Standard deviation of sprint demand values |
| **Demand Trend** | Increasing / Stable / Decreasing across sprints |

**Spike Severity:**

| Demand/Capacity Ratio | Severity |
|-----------------------|----------|
| > 2.0 | 🔴 Critical Spike — demand is 2× available capacity |
| 1.0–2.0 | 🟡 Spike — demand exceeds capacity |
| 0.5–1.0 | 🟢 Healthy — demand within capacity |
| < 0.5 | 🔵 Underdemand — skill capacity underutilized |

#### Analysis 3.4: Cross-Skilling Feasibility Matrix

Build a matrix assessing which resources could handle which skill types:

**Data-Driven Assessment:**
For each Resource × Skill combination, assign a feasibility score:

| Score | Criteria |
|-------|----------|
| **2 — Can Do Now** | Resource has ≥1 item of this skill type already assigned (demonstrated capability) |
| **1 — With Training** | Resource has items in a **related** skill type (e.g., Development ↔ Integration, Configuration ↔ Integration, Testing ↔ Documentation) OR the resource works on the same Features/Epics as items of this skill (domain familiarity) |
| **0 — Not Feasible** | No demonstrated capability and no related skill overlap or domain familiarity |

**Related Skill Adjacency Map:**

| Skill | Related Skills (training path exists) |
|-------|--------------------------------------|
| Configuration | Integration, Development |
| Development | Integration, Configuration |
| Testing | Documentation, Development |
| Integration | Configuration, Development |
| Documentation | Testing |
| Other | (no adjacency — always 0 unless demonstrated) |

**Cross-Skill Score per Resource:**
$\text{Cross-Skill Score} = \sum \text{feasibility scores across all skill types}$

Higher score = more versatile resource. Maximum possible = 2 × number of skill types.

**Cross-Skill Score Rating:**

| Score % of Max | Rating |
|---------------|--------|
| > 60% | 🟢 Highly Versatile — strong cross-skilling candidate |
| 30–60% | 🟡 Moderately Versatile — some cross-skilling potential |
| < 30% | 🔴 Specialist — limited flexibility, high dependency risk |

#### Analysis 3.5: Skill Risk Score

For each skill category, compute a composite risk score:

$$\text{Skill Risk Score} = \left(\frac{\text{Skill Effort \%}}{100}\right) \times \left(\frac{1}{\text{Resource Count}}\right) \times \left(\frac{\text{Max Sprint Demand}}{\text{Available Capacity per Sprint}}\right) \times 100$$

Normalize to 0–100 scale.

| Score Range | Risk Level | Interpretation |
|------------|-----------|---------------|
| > 70 | 🔴 Critical | Immediate mitigation required — high effort concentration, few resources, demand spikes |
| 40–70 | 🟡 High | Plan mitigation within current sprint cycle |
| 20–40 | 🟢 Moderate | Monitor and address in medium term |
| < 20 | ⚪ Low | Acceptable risk level |

**Risk Score Decomposition:** For each skill, show which factor contributes most to the score:
- High effort % → concentration risk
- Low resource count → SPOF risk
- High demand/capacity ratio → bottleneck risk

#### Analysis 3.6: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Any skill has Skill Risk Score > 70 | 🔴 Critical | `CRITICAL_SKILL_RISK` |
| 2 | Any SPOF skill has remaining effort > 2 sprints of capacity | 🔴 Critical | `SEVERE_SPOF` |
| 3 | Any skill has demand spike > 2× capacity in any sprint | 🔴 Critical | `DEMAND_SPIKE_CRITICAL` |
| 4 | ≥50% of skills are SPOF (single resource) | 🔴 Critical | `WIDESPREAD_SPOF` |
| 5 | Any SPOF skill has Skill Risk Score > 40 | 🟡 At Risk | `SPOF_HIGH_RISK` |
| 6 | Any skill has demand spike 1–2× capacity | 🟡 At Risk | `DEMAND_SPIKE` |
| 7 | Average Cross-Skill Score < 30% of maximum | 🟡 At Risk | `LOW_CROSS_SKILLING` |
| 8 | Any resource has Cross-Skill Score = 0 for ≥3 skill types | 🟡 At Risk | `DEEP_SPECIALIST` |
| 9 | Skill demand trend increasing for a SPOF skill | 🟡 At Risk | `GROWING_SPOF_DEMAND` |
| 10 | All skills have Skill Risk Score < 20 | 🟢 Healthy | `LOW_SKILL_RISK` |
| 11 | No SPOF skills exist | 🟢 Healthy | `NO_SPOF` |
| 12 | Average Cross-Skill Score > 60% of maximum | 🟢 Healthy | `STRONG_CROSS_SKILLING` |

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Iteration Scope | {user-provided sprint list} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Skill Source | {Discipline / Activity / TaskType / Inferred (Title/Description)} |
| Skill Categories | {list with item counts} |
| Skill Classification Coverage | {%} |
| Sprints Analyzed | {count} ({date range}) |
| Capacity per Resource per Sprint | {value} {unit} |
| Productivity Drop for SPOF Simulation | {value}% |
| Epic Scope | {Epic IDs or "All"} |
| Resources Detected | {count} ({names}) |
| Total Items | {count} |
| Grand Total Effort | {sum} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Skill Distribution

| Skill | Tasks | Effort ({Unit}) | % of Total | Resources | Resource Names | Dominant Resource | Dominant % |
|-------|-------|-----------------|-----------|-----------|---------------|-------------------|-----------|

Sorted by Effort % descending.

Bottom row: **Total** with grand totals.

---

### Table 2: Single-Point-of-Failure (SPOF) Skills

| Skill | Sole Resource | Tasks | Total Effort ({Unit}) | Remaining Effort ({Unit}) | Sprints Affected | Features Impacted | Epics Impacted | Delivery Delay (sprints) | Severity |
|-------|-------------|-------|----------------------|--------------------------|-----------------|-------------------|----------------|-------------------------|----------|

Sorted by Delivery Delay descending. Only skills with exactly 1 resource.

If no SPOF skills exist, display: "✅ No single-point-of-failure skills detected. All skill types have multiple assigned resources."

---

### Table 3: Skill Demand Curve (per Sprint)

| Skill | {Sprint 1} Demand / Cap | {Sprint 2} Demand / Cap | ... | Peak Sprint | Demand Variance | Trend | Spike Count |
|-------|------------------------|------------------------|-----|------------|----------------|-------|-------------|

Per-cell: `Demand ({Unit}) / Capacity ({Unit})` with demand/capacity ratio.

Cell color-coding:
- 🔴 Ratio > 2.0 (critical spike)
- 🟡 Ratio 1.0–2.0 (spike)
- 🟢 Ratio 0.5–1.0 (healthy)
- 🔵 Ratio < 0.5 (underdemand)

---

### Table 4: Cross-Skilling Feasibility Matrix

| Resource | {Skill 1} | {Skill 2} | {Skill 3} | ... | Cross-Skill Score | Score % | Rating |
|----------|-----------|-----------|-----------|-----|------------------|---------|--------|

Cell values: `2` = Can do now / `1` = With training / `0` = Not feasible

Cell formatting:
- 🟢 Green for 2 (demonstrated capability)
- 🟡 Yellow for 1 (training path exists)
- 🔴 Red for 0 (not feasible)

Bottom row: **Resources per Skill** — count of resources scoring ≥1 for each skill.

---

### Table 5: Skill Risk Score Ranking

| Skill | Effort % | Resource Count | Max Demand/Capacity Ratio | Skill Risk Score (0–100) | Risk Level | Primary Risk Driver | Mitigation Priority |
|-------|---------|---------------|--------------------------|-------------------------|-----------|--------------------|--------------------|

Sorted by Skill Risk Score descending.

Primary Risk Driver: the factor contributing most to the score (Concentration / SPOF / Bottleneck).

---

### Table 6: SPOF Impact Simulation

| Skill | Sole Resource | Productivity Drop | Effort at Risk ({Unit}) | Delivery Delay (sprints) | Features Slipping | Mitigation Options |
|-------|-------------|------------------|------------------------|-------------------------|-------------------|--------------------|

Mitigation Options: specific cross-skilling candidates (resources scoring 1 or 2 for this skill from Table 4) with their current capacity availability.

---

### Table 7: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `CRITICAL_SKILL_RISK` → "Skill '{skill}' has Risk Score {score}/100. Combination of high effort concentration ({%}%), few resources ({N}), and demand spikes creates critical project risk. Immediately begin cross-training a second resource."
- `SEVERE_SPOF` → "'{skill}' is a SPOF with {effort}h remaining effort performed solely by {resource}. At {dropPercent}% productivity, delivery would be delayed by {N} sprints. Start knowledge transfer immediately."
- `DEMAND_SPIKE_CRITICAL` → "'{skill}' demand in {sprint} is {ratio}× available capacity. {effort}h needed but only {capacity}h available. Pull work forward or assign additional resources with training."
- `WIDESPREAD_SPOF` → "{N} of {total} skill types ({%}%) are single-resource dependent. Team is fragile. Implement a cross-training program covering at least 1 backup per skill."
- `SPOF_HIGH_RISK` → "'{skill}' is a SPOF with Risk Score {score}. While not critical yet, plan cross-training for {resource} to share this skill with {candidate}."
- `DEMAND_SPIKE` → "'{skill}' demand exceeds capacity in {sprint} (ratio {ratio}). Consider redistributing {effort}h to adjacent sprints or training an additional resource."
- `LOW_CROSS_SKILLING` → "Average Cross-Skill Score is {%}% of maximum. Team members are deep specialists with limited flexibility. Invest in cross-training to improve resilience."
- `DEEP_SPECIALIST` → "{resource} scores 0 in {N} skill types. If their primary skill is disrupted, they cannot contribute elsewhere. Pair them with a versatile team member."
- `GROWING_SPOF_DEMAND` → "Demand for '{skill}' (SPOF, performed by {resource}) is increasing across sprints. Growing risk — cross-train a backup before demand peaks in {peakSprint}."
- `LOW_SKILL_RISK` → "All skills have Risk Score < 20. Skill distribution is healthy with adequate resource coverage. Continue monitoring."
- `NO_SPOF` → "Every skill type has ≥2 assigned resources. No single-point-of-failure dependencies. Maintain current assignment diversity."
- `STRONG_CROSS_SKILLING` → "Average Cross-Skill Score is {%}% of maximum. Team has strong cross-skilling coverage. Continue rotating task assignments."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\skill-concentration-risk.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall skill risk health badge (🟢🟡🟠🔴)
- Summary KPI cards: Total Skills Detected | Total Resources | Grand Total Effort ({Unit}) | SPOF Skills Count | Highest Skill Risk Score (skill name + score) | Average Cross-Skill Score (%) | Demand Spikes Count

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Skill Filter**: Checkboxes per detected skill category. Default: all checked
- **Risk Level Filter**: Checkboxes — 🔴 Critical / 🟡 High / 🟢 Moderate / ⚪ Low. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Skill Distribution**
- **Donut chart**: Effort share by skill type — shows concentration at a glance
- **Horizontal bar chart**: Effort per skill sorted descending, annotated with resource count per skill
  - Color-coded by risk level (derived from Skill Risk Score)
  - SPOF skills marked with ⚠️ icon
- Table below with columns from Table 1

**4. Section: Single-Point-of-Failure Analysis**
- **SPOF cards**: One card per SPOF skill showing sole resource, effort, delivery delay, severity
  - Color-coded border by severity (red/yellow/green)
  - "Show Impact" toggle to expand Feature/Epic impact
- **Impact bar chart**: Delivery delay (in sprints) per SPOF skill, sorted descending
  - Severity threshold lines
- Table below with columns from Tables 2 and 6

**5. Section: Skill Demand Curve**
- **Multi-line chart**: X-axis = sprints, Y-axis = effort. One line per skill type.
  - Each skill line in a distinct color
  - Horizontal dashed line per skill at available capacity level
  - Shaded regions where demand exceeds capacity (spike zones)
  - Toggle individual skills on/off
- **Stacked area chart**: Total skill demand across sprints showing composition
- Table below with columns from Table 3

**6. Section: Cross-Skilling Feasibility Matrix**
- **Heatmap/grid**: Resource (rows) × Skill (columns)
  - Cell color: green (2), yellow (1), red (0)
  - Cell content: score value
  - Row summary: Cross-Skill Score with rating badge
  - Column summary: Resource count per skill with coverage indicator
- **Radar/spider chart**: One axis per skill type, one line per resource — shows each resource's skill breadth
- Table below with columns from Table 4

**7. Section: Skill Risk Score Ranking**
- **Horizontal bar chart**: Skill Risk Score per skill, sorted descending
  - Color-coded by risk level (red > 70, yellow 40–70, green 20–40, gray < 20)
  - Annotations showing primary risk driver per skill
- **Decomposition stacked bar**: For each skill, show the contribution of each risk factor (concentration, SPOF, bottleneck) to the total score
- Table below with columns from Table 5

**8. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 7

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
4. Show a "Showing X of Y items across N skills" counter that updates with filters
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
- `skillDistribution`: per-skill task count, effort, %, resources, dominant resource
- `spofSkills`: array of SPOF skills with sole resource, effort, delay, severity, mitigation
- `demandCurve`: per-skill per-sprint demand/capacity values with spike flags
- `crossSkillingMatrix`: resource × skill feasibility scores with cross-skill scores and ratings
- `skillRiskScores`: per-skill composite risk score with factor decomposition
- `spofSimulation`: per-SPOF impact simulation results with productivity drop scenarios
- `risks`: array of risk assessment objects with flag, status, details, action
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, capacity, productivity drop %

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy. Demand curve and SPOF delay calculations will be less accurate." |
| No iteration data on items | Group all under a single "All Sprints" bucket; log: "⚠️ No iteration data — demand curve and sprint-level analysis not available" |
| Skill classification < 30% | Treat all items as "General" (single skill); log: "⚠️ Skill classification insufficient — all items treated as General. Skill concentration analysis not meaningful." |
| Single resource detected | All skills are SPOF by definition; skip cross-skilling matrix; log: "⚠️ Only 1 resource detected — all skills are single-point-of-failure" |
| Only 1 skill category detected | Cannot compute concentration risk across skills; report single skill stats; log: "⚠️ Only 1 skill category detected — skill diversity analysis not applicable" |
| Only 1 sprint in scope | Skip demand trend; report single-sprint demand vs capacity; log: "ℹ️ Single sprint — demand curve trend requires ≥2 sprints" |
| No AssignedTo and no Description resource | Label as "Unassigned"; exclude from resource-based analysis; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| All items in Done state | Report historical skill distribution; skip SPOF delay simulation (no remaining effort at risk); log: "ℹ️ All items Done — SPOF impact simulation not applicable" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No items found for specified Epic IDs" |
| Capacity = 0 or not provided | Default to 60h; log: "ℹ️ Using default capacity of 60h per resource per sprint" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Epic scope | {Epic IDs or "All"} |
| Total leaf-level items analyzed | {count} |
| Unique resources detected | {count} ({names}) |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Skill source | {Discipline / Activity / TaskType / Inferred (Title/Description)} |
| Skill categories detected | {count} ({list}) |
| Skill classification coverage | {%} |
| Resource extraction method | AssignedTo: {count} / Description: {count} / Parent fallback: {count} / Unassigned: {count} |
| Items with iteration assignment | {%} |
| Capacity per resource per sprint | {value} {unit} |
| Productivity drop simulated | {value}% |
| Grand total effort | {sum} {unit} |
| SPOF skills count | {count} of {total} |
| Demand spikes detected | {count} across {sprints} |
| Average Cross-Skill Score | {value} ({%}% of max) |
| Highest Skill Risk Score | {skill}: {score}/100 |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Most Concentrated Skill** — Which skill type carries the largest share of project effort? Quantify: "'{skill}' accounts for {%}% of total effort ({effort} {unit}) across {taskCount} tasks. It is performed by {N} resource(s)."
2. **Most Critical SPOF** — Which single-resource skill poses the highest delivery risk? "'{skill}' is performed exclusively by {resource}. If they operate at {dropPercent}% productivity, {effort}h of work is at risk, causing a {delay}-sprint delivery delay impacting {N} Features."
3. **Demand Spike Alert** — Where does skill demand exceed capacity? "'{skill}' demand in {sprint} is {demand}h against {capacity}h capacity (ratio {ratio}×). This is the most critical bottleneck."
4. **Cross-Skilling Gap** — Which resources are most limited? "{resource} scores {score} ({%}% of max) on cross-skilling — they can only contribute to {N} of {total} skill types. They are the least flexible team member."
5. **Most Versatile Resource** — Which resource can cover the most skills? "{resource} scores {score} ({%}% of max) — they have demonstrated or trainable capability in {N} of {total} skill types."
6. **Skill Risk Ranking** — Overall risk profile: "{N} skills rated Critical, {N} High, {N} Moderate, {N} Low. Primary risk drivers: {top drivers}."
7. **Actionable Recommendations** — Top 5 mitigation actions ranked by risk reduction impact:
   - Cross-training: "{trainee} should train with {trainer} on '{skill}' — this eliminates a SPOF covering {effort}h and reduces Skill Risk Score by ~{delta}"
   - Demand smoothing: "Move {N} '{skill}' tasks ({effort}h) from {peakSprint} to {troughSprint} to eliminate the demand spike"
   - Backup assignment: "Assign {resource} as secondary on '{skill}' tasks in {sprint} to provide coverage"
   - Knowledge documentation: "Document '{skill}' procedures currently held solely by {resource}"
   - Sprint planning adjustment: "Cap '{skill}' demand at {capacity}h per sprint; defer excess to adjacent sprints"
