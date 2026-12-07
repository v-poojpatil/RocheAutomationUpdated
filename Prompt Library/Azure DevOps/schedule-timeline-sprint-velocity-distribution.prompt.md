---
description: "Schedule & Timeline - Sprint Velocity Distribution: Process-agnostic sprint velocity analysis with task-type breakdowns, statistical variance and stability metrics, schedule loading pattern detection, outlier flagging, and trend analysis across any ADO template."
agent: agent
---

<!--
  Prompt ID:    ST-003-U
  Category:     Schedule & Timeline Insights
  Tags:         velocity, distribution, variance, sprint-analysis, task-type, stability, loading-pattern, outlier, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Schedule & Timeline — Sprint Velocity Distribution

## Category
Schedule & Timeline Insights

## Purpose
Analyze team **velocity distribution across sprints** broken down by detected task-type categories, compute **statistical variance and stability metrics** (mean, standard deviation, coefficient of variation), detect **front-loaded vs back-loaded schedule patterns**, identify **outlier sprints** that deviate beyond statistical norms, track **task-type mix evolution** across the timeline, and surface **volatility risks** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type hardcoding** — discovers task categories from titles, tags, and Area Paths at runtime
- **Adaptive resource detection** — extracts resource identity from AssignedTo with parent fallback
- **Statistical rigor** — uses standard deviation, coefficient of variation, and z-scores for anomaly detection
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`). User must explicitly provide this value every time. Minimum 2 sprints required for variance analysis. |
| `epicIds` | **Always ask user** | Comma-separated Epic IDs to scope the analysis (e.g., `2502, 2503, 2505`). User must explicitly provide this value every time. Only work items under these Epics will be included. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `capacityPerSprint` | Auto-detect or mean velocity | Expected capacity per sprint ({unit}) — used as the ideal/reference line on charts. If not provided, the mean velocity is used. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations or Epics were mentioned earlier):
> Please provide:
> 1. **Sprints to analyze** — list all sprint names to include in the velocity distribution, separated by commas. Minimum 2 sprints for meaningful variance analysis.
>    Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`
> 2. **Epic IDs** — comma-separated list of Epic work item IDs to scope the analysis.
>    Example: `2502, 2503, 2505`

Ask only if relevant:
> - **Expected capacity per sprint** (optional — for ideal distribution reference line on charts)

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
- **Epic-level type** — the top-level parent for scoping (typically Epic)
- **Feature-level type** — the mid-level type for grouping (typically Feature)
- **Leaf-level type** — where effort is tracked (typically Task)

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

#### Step 1.4: Detect Task Type Categories

Analyze leaf-level work item titles, tags, and Area Paths to discover task-type categories. Common patterns:

| Category | Title/Tag Patterns (case-insensitive) |
|----------|--------------------------------------|
| **Configuration** | config, setup, configure, environment, infrastructure |
| **Development** | develop, implement, code, build, create, custom dev |
| **Testing** | test, QA, verify, validate, UAT, regression |
| **Integration** | integrate, deploy, release, merge, API, connect |
| **Documentation** | document, wiki, guide, readme |
| **Other** | anything not matching above |

Record the detected categories and their item counts. If classification yields <30% coverage, fall back to treating all items as "General" and log a warning.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Assign each sprint a **sequential index** (1-based). Record:
- `CONFIG.totalSprintCount` — total sprints in scope
- `CONFIG.timelineMidpoint` — ceil(totalSprintCount / 2) for loading pattern analysis
- `CONFIG.completedSprints` — sprints already finished
- `CONFIG.currentSprint` — the in-progress sprint

#### Step 1.6: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  epicLevelType: "{detected type, e.g., Epic}",
  featureLevelType: "{detected type, e.g., Feature}",
  leafLevelType: "{detected type, e.g., Task}",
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
  taskTypeCategories: ["{detected categories}"],
  taskTypeCoverage: "{%}",
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  timelineMidpoint: {index},
  completedSprints: {count},
  currentSprint: "{name or null}",
  epicIds: ["{user-provided Epic IDs}"],
  capacityPerSprint: {value or "auto (mean)"}
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Leaf-Level Work Items

Query all leaf-level (effort-bearing) work items across the sprints in `iterationScope`, filtered by the project and scoped to the user-provided `epicIds`.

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
- Area Path — component/module
- Tags — for task type classification
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created
- Changed Date — last modification

#### Step 2.2: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.

Discard items whose resolved Epic ID is not in the user-provided `epicIds` list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.3: Classify Task Types

For each item, classify into a task-type category using the patterns detected in Phase 1 (Step 1.4):
1. Check Title for keyword match (case-insensitive)
2. Check Tags for keyword match
3. Check Area Path segments
4. Assign first matching type; default to "Other"

#### Step 2.4: Extract Resource Names

For each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If `AssignedTo` is empty, fall back to the parent work item's `AssignedTo`
3. If still empty, label as "Unassigned"

Normalize resource names to consistent display format (e.g., "First Last").

#### Step 2.5: Map Sprint Indices

For each leaf-level item, resolve its Iteration Path to the sprint index from `CONFIG.sprintIndices`.

#### Step 2.6: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, taskType, areaPath}` records.

---

### PHASE 3: Velocity Distribution Analysis

#### Step 3.1: Sprint × Task Type Velocity Matrix

Aggregate effort by Sprint × Task Type:

| Cell | Formula |
|------|---------|
| **Sprint-TaskType Effort** | Sum of effort for all items in Sprint S with Task Type T |
| **Sprint Total** | Sum of all task-type effort in Sprint S |
| **TaskType Total** | Sum of effort for Task Type T across all sprints |
| **Grand Total** | Sum of all effort across all sprints and task types |
| **TaskType % Share** | (TaskType Total / Grand Total) × 100 |
| **Sprint Δ from Mean** | Sprint Total − Mean Velocity |

#### Step 3.2: Statistical Metrics

Using per-sprint total velocity:

| Metric | Formula |
|--------|---------|
| **Mean Velocity** | Grand Total / Number of sprints |
| **Median Velocity** | Middle value of sorted sprint totals |
| **Standard Deviation (σ)** | sqrt(Σ(sprint_total − mean)² / N) |
| **Coefficient of Variation (CV)** | (σ / Mean) × 100 |
| **Min Sprint** | Sprint with lowest total velocity |
| **Max Sprint** | Sprint with highest total velocity |
| **Range** | Max − Min |
| **Interquartile Range (IQR)** | Q3 − Q1 (for outlier detection when N ≥ 4) |

**Stability Rating** from CV:

| CV Range | Rating | Interpretation |
|----------|--------|---------------|
| CV < 15% | 🟢 Stable | Predictable delivery — reliable for planning |
| CV 15–30% | 🟡 Moderate | Some variability — add planning buffer |
| CV > 30% | 🔴 Volatile | Unreliable — investigate root causes before forecasting |

#### Step 3.3: Per-Task-Type Statistics

For each detected task-type category, compute:

| Metric | Formula |
|--------|---------|
| **Type Mean** | Task Type Total / Number of sprints with this type |
| **Type σ** | Standard deviation of per-sprint effort for this type |
| **Type CV** | (Type σ / Type Mean) × 100 |
| **Type Trend** | Linear trend direction (increasing / stable / decreasing) across sprints |
| **Peak Sprint** | Sprint with the highest effort for this type |
| **Type Share** | (Type Total / Grand Total) × 100% |

---

### PHASE 4: Pattern & Anomaly Detection

#### Analysis 4.1: Schedule Loading Pattern

Divide the sprint timeline into two halves:

| Metric | Formula |
|--------|---------|
| **First-Half Effort** | Sum of sprint totals from Sprint 1 to Sprint ⌊N/2⌋ |
| **Second-Half Effort** | Sum of sprint totals from Sprint ⌊N/2⌋+1 to Sprint N |
| **Loading Ratio** | First-Half / Second-Half |

| Loading Ratio | Pattern | Risk |
|---------------|---------|------|
| > 1.3 | **Front-loaded** | 🟡 Early pressure, late slack — risk of team fatigue early, underutilization late |
| 0.7–1.3 | **Balanced** | 🟢 Even distribution — healthy schedule |
| < 0.7 | **Back-loaded** | 🔴 Late delivery risk — compressed testing/integration window |

#### Analysis 4.2: Task-Type Mix Evolution

Track how the task-type composition changes across the sprint timeline:

**Expected healthy progression** (if applicable):
- Early sprints: Configuration/Setup heavy → Development heavy
- Mid sprints: Development dominant → Testing begins
- Late sprints: Testing heavy → Integration/Deployment

Evaluate:
- Is the detected progression consistent with a logical development lifecycle?
- Are there sprints where an unexpected task type dominates?
- Flag: ⚠️ "Testing effort absent in early sprints — risk of late quality issues"
- Flag: ⚠️ "Configuration effort in late sprints — potential rework or scope additions"

#### Analysis 4.3: Outlier Sprint Detection

For each sprint, compute the z-score:

| Metric | Formula |
|--------|---------|
| **z-score** | (Sprint Total − Mean) / σ |

| z-score | Classification |
|---------|---------------|
| \|z\| > 2.0 | 🔴 **Extreme outlier** — investigate immediately |
| 1.5 < \|z\| ≤ 2.0 | 🟡 **Moderate outlier** — review for root cause |
| \|z\| ≤ 1.5 | 🟢 **Normal** — within expected range |

For each outlier sprint, identify:
- Which task types contributed most to the deviation
- Which resources had unusual effort levels
- Whether it's a positive outlier (overperformance) or negative outlier (underperformance)

#### Analysis 4.4: Consecutive Sprint Trends

Detect problematic consecutive patterns:

| Pattern | Detection | Risk |
|---------|-----------|------|
| **Acceleration** | 3+ consecutive sprints with increasing velocity | ⚠️ Unsustainable pace — burnout risk |
| **Deceleration** | 3+ consecutive sprints with decreasing velocity | ⚠️ Declining productivity — investigate blockers |
| **Oscillation** | Alternating high-low-high pattern | ⚠️ Inconsistent planning — capacity estimation issues |
| **Plateau** | 3+ sprints within ±5% of each other | 🟢 Stable — mature team rhythm |

#### Analysis 4.5: Task-Type Concentration Risk

For each sprint, check task-type dominance:

| Condition | Flag |
|-----------|------|
| Single task type > 60% of sprint effort | ⚠️ "Type concentration — {type} dominates Sprint {N} at {%}%" |
| Single task type > 80% of sprint effort | 🔴 "Severe concentration — {type} at {%}% in Sprint {N}" |
| A task type has 0 effort across all sprints | ℹ️ "{type} has no recorded effort — may indicate missing work or classification gap" |

#### Analysis 4.6: Per-Resource Velocity Contribution

For each resource, compute:

| Metric | Formula |
|--------|---------|
| **Total Contribution** | Sum of effort across all sprints |
| **Contribution %** | (Resource Total / Grand Total) × 100 |
| **Sprint-to-Sprint Variance** | σ of per-sprint effort for this resource |
| **Primary Task Type** | Task type with highest effort for this resource |
| **Active Sprint Count** | Number of sprints with effort > 0 |

Identify:
- Resources with highly variable sprint-to-sprint effort
- Resources concentrated on a single task type (specialization vs flexibility)
- Resources with declining effort in recent sprints

#### Analysis 4.7: Per-Epic Velocity Breakdown

For each Epic, aggregate velocity across sprints:

| Metric | Formula |
|--------|---------|
| **Epic Total Effort** | Sum of all leaf-level effort under this Epic |
| **Epic % of Grand Total** | (Epic Total / Grand Total) × 100 |
| **Epic Sprint Distribution** | Effort per sprint for this Epic |
| **Epic Loading Pattern** | Front/Balanced/Back-loaded using same ratio logic |
| **Epic Dominant Task Type** | Task type with highest effort within this Epic |

#### Analysis 4.8: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | CV > 30% (volatile velocity) | 🔴 Critical | `VOLATILE_VELOCITY` |
| 2 | Back-loaded schedule (ratio < 0.7) | 🔴 Critical | `BACK_LOADED_SCHEDULE` |
| 3 | Extreme outlier sprint (\|z\| > 2.0) | 🔴 Critical | `EXTREME_OUTLIER` |
| 4 | 3+ consecutive deceleration sprints | 🔴 Critical | `SUSTAINED_DECELERATION` |
| 5 | CV 15–30% (moderate variability) | 🟡 At Risk | `MODERATE_VARIABILITY` |
| 6 | Moderate outlier sprint (1.5 < \|z\| ≤ 2.0) | 🟡 At Risk | `MODERATE_OUTLIER` |
| 7 | Task type concentration > 60% in any sprint | 🟡 At Risk | `TYPE_CONCENTRATION` |
| 8 | Front-loaded schedule (ratio > 1.3) | 🟡 At Risk | `FRONT_LOADED_SCHEDULE` |
| 9 | 3+ consecutive acceleration sprints | 🟡 At Risk | `UNSUSTAINABLE_ACCELERATION` |
| 10 | CV < 15% + balanced loading | 🟢 Healthy | `STABLE_PREDICTABLE` |
| 11 | Plateau pattern (3+ sprints within ±5%) | 🟢 Healthy | `MATURE_RHYTHM` |
| 12 | Even task-type distribution across sprints | 🟢 Healthy | `BALANCED_MIX` |

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Epic-Level Type | {detected type, e.g., Epic} |
| Feature-Level Type | {detected type, e.g., Feature} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Task Type Categories | {list with item counts} |
| Task Type Coverage | {%} of items classified |
| Iteration Scope | {user-provided sprint list} |
| Total Sprints | {count} |
| Epic IDs | {user-provided IDs} |
| Capacity per Sprint | {value or "auto (mean)"} |
| Grand Total Effort | {sum} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Sprint Velocity by Task Type

| Sprint | Status | {Type 1} | {Type 2} | {Type 3} | ... | Other | **Total ({Unit})** | Δ from Mean | z-score | Flag |
|--------|--------|----------|----------|----------|-----|-------|-------------------|-----------| --------|------|

Rows: one per sprint (chronological). Columns: dynamically generated from detected task-type categories.
Bottom rows:
- **Totals** — column sums
- **% Share** — each task type as % of grand total
- **Mean** — per-type mean across sprints
- **σ** — per-type standard deviation

---

### Table 2: Velocity Statistics

| Metric | Value |
|--------|-------|
| Grand Total | {sum} {unit} |
| Mean Velocity | {mean} {unit}/sprint |
| Median Velocity | {median} {unit}/sprint |
| Standard Deviation (σ) | {value} {unit} |
| Coefficient of Variation (CV) | {value}% |
| Min Sprint | {name} ({value} {unit}) |
| Max Sprint | {name} ({value} {unit}) |
| Range | {value} {unit} |
| Stability Rating | 🟢 Stable / 🟡 Moderate / 🔴 Volatile |

---

### Table 3: Schedule Loading Assessment

| Half | Sprints | Total Effort ({Unit}) | % of Grand Total |
|------|---------|----------------------|-----------------|
| First Half | S1–S{mid} | {value} | {%} |
| Second Half | S{mid+1}–S{N} | {value} | {%} |

**Loading Ratio**: {value} — **{Pattern}** {risk indicator}

---

### Table 4: Task Type Trend Analysis

| Task Type | S1 | S2 | ... | SN | Total ({Unit}) | % Share | Mean | σ | CV | Trend | Peak Sprint | Status |
|-----------|----|----|-----|----|----|---------|------|---|----| ------|------------|--------|

Trend: ↑ Increasing / → Stable / ↓ Decreasing. Status based on CV.

---

### Table 5: Sprint Anomaly Register

| Sprint | Total ({Unit}) | Deviation from Mean | z-score | Direction | Contributing Task Types | Contributing Resources | Flag |
|--------|---------------|--------------------| --------|-----------|------------------------|----------------------|------|

Only sprints with |z| > 1.5. Sorted by |z-score| descending.

---

### Table 6: Consecutive Pattern Detection

| Pattern | Sprints | Direction | Duration | Magnitude | Risk |
|---------|---------|-----------|----------|-----------|------|

Lists detected acceleration, deceleration, oscillation, or plateau patterns.

---

### Table 7: Per-Resource Velocity Contribution

| Resource | Total ({Unit}) | % of Grand Total | Sprints Active | Avg/Sprint | σ | Primary Task Type | Variability |
|----------|---------------|------------------| --------------|-----------|---|-------------------|------------|

Variability: 🔴 High (CV > 40%) / 🟡 Moderate (20–40%) / 🟢 Low (< 20%)

---

### Table 8: Per-Epic Velocity Breakdown

| Epic | Total ({Unit}) | % of Grand Total | S1 | S2 | ... | Loading Pattern | Dominant Task Type |
|------|---------------|------------------|----|----| ----|----------------|-------------------|

---

### Table 9: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `VOLATILE_VELOCITY` → "Velocity is too unpredictable for reliable planning. Investigate root causes: scope changes, team availability fluctuations, estimation inconsistency. Add ≥30% planning buffer until stabilized."
- `BACK_LOADED_SCHEDULE` → "Majority of effort concentrated in later sprints. Risk of compressed delivery and quality issues. Pull work forward where possible. Review if late-sprint effort is testing/integration (expected) or development (problematic)."
- `EXTREME_OUTLIER` → "Sprint {name} deviates significantly from the mean. Investigate: was this a genuine capacity spike/dip, a data entry error, or an organizational event (holidays, team changes)?"
- `SUSTAINED_DECELERATION` → "Team velocity is declining over consecutive sprints. Check for: increasing technical debt, team fatigue, unclear requirements, growing blockers."
- `MODERATE_VARIABILITY` → "Some velocity fluctuation detected. Add 15–20% planning buffer. Track whether variability is improving or worsening over time."
- `MODERATE_OUTLIER` → "Sprint {name} shows notable deviation. Review contributing factors but may not require immediate action."
- `TYPE_CONCENTRATION` → "Sprint {name} is dominated by {type} ({%}%). Diversify sprint content to reduce single-type dependency and improve delivery balance."
- `FRONT_LOADED_SCHEDULE` → "Most effort is in early sprints. Risk of team fatigue early and underutilization later. Check if this reflects intentional front-loading or poor later-sprint planning."
- `UNSUSTAINABLE_ACCELERATION` → "Team velocity has increased for 3+ consecutive sprints. Verify this reflects genuine productivity growth, not overcommitment leading to burnout."
- `STABLE_PREDICTABLE` → "Velocity is stable and predictable. Team has a mature delivery rhythm. Planning estimates are reliable."
- `MATURE_RHYTHM` → "Velocity has plateaued at a consistent level. Team has found its sustainable pace."
- `BALANCED_MIX` → "Task types are evenly distributed across sprints. Healthy delivery pattern."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\sprint-velocity-distribution.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, velocity stability badge (🟢🟡🔴)
- Summary KPI cards: Sprints Analyzed | Grand Total ({Unit}) | Mean Velocity | Median | CV% | Stability Rating | Loading Pattern | Task Types Detected | Outlier Sprints

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked
- **Effort Range Slider**: Filter to show only sprints within a specific total effort range

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Velocity by Task Type (Stacked Bar)**
- **Stacked bar chart**: X-axis = Sprint names (chronological), Y-axis = Effort ({unit})
  - One color per task-type category (stacked segments)
  - Tooltip showing: sprint name, task type, effort, % of sprint total
- **Overlay line**: Mean velocity (dashed gray) / Capacity reference line (if provided)
- **±1σ band**: Shaded region around mean showing ±1 standard deviation
- Bars outside ±1.5σ highlighted with warning border
- Table below with columns from Table 1

**4. Section: Velocity Trend Line**
- **Line chart**: X-axis = Sprints, Y-axis = Total velocity per sprint
  - Solid blue line = actual velocity
  - Dashed gray line = mean velocity
  - Shaded band = ±1σ range
  - Red dot markers on outlier sprints (|z| > 1.5)
  - Trend line (linear regression) overlaid
- **Annotation**: Consecutive pattern labels (acceleration/deceleration/plateau zones)
- Table below with columns from Table 2 (statistics)

**5. Section: Schedule Loading Analysis**
- **Donut chart**: First-half vs second-half effort split with loading ratio annotation
- **Side-by-side bar**: First-half total vs second-half total with color coding (green=balanced, yellow=front, red=back)
- **Loading pattern badge**: Front-loaded / Balanced / Back-loaded with risk indicator
- Table below with columns from Table 3

**6. Section: Task Type Mix Evolution**
- **100% stacked area chart**: X-axis = Sprints, Y-axis = % share per task type
  - Shows how the task-type composition shifts across the timeline
  - Highlight sprints where a single type dominates (>60%)
- **Small multiples**: One mini line chart per task type showing its absolute effort trend
- Table below with columns from Table 4

**7. Section: Sprint Anomaly Detection**
- **Lollipop/deviation chart**: X-axis = Sprints, Y-axis = z-score. Dots colored by severity (red/yellow/green). Zero line = mean.
  - Horizontal threshold lines at ±1.5σ and ±2.0σ
- **Detail cards**: For each outlier sprint, show contributing task types and resources
- Table below with columns from Table 5

**8. Section: Consecutive Patterns**
- **Timeline visualization**: Sprint timeline with colored segments showing detected patterns (green=plateau, yellow=acceleration, red=deceleration, purple=oscillation)
- Table below with columns from Table 6

**9. Section: Resource Velocity Contribution**
- **Stacked bar per sprint**: Effort broken down by resource (one color per person)
- **Horizontal bar chart**: Total contribution per resource, sorted descending
- **Variability indicator**: Badge per resource showing CV
- Table below with columns from Table 7

**10. Section: Per-Epic Velocity Breakdown**
- **Grouped bar chart**: Per sprint, showing effort split by Epic (one color per Epic)
- **Donut chart**: Total effort share per Epic
- **Loading pattern badge per Epic**
- Table below with columns from Table 8

**11. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 9

**12. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

**13. Section: Data Quality Report**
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
- `velocityMatrix`: Sprint × Task Type effort matrix with totals and percentages
- `statistics`: mean, median, σ, CV, min, max, range, stability rating
- `taskTypeStats`: per-type mean, σ, CV, trend, peak sprint
- `loadingPattern`: first-half, second-half, ratio, pattern classification
- `anomalies`: per-sprint z-scores, deviations, contributing factors
- `consecutivePatterns`: detected acceleration/deceleration/plateau/oscillation segments
- `resourceContribution`: per-resource per-sprint effort, variability, primary type
- `epicBreakdown`: per-Epic per-sprint effort, loading pattern, dominant type
- `riskFlags`: array of all detected risk flags with severity, detail, mitigation
- `risks`: array of risk assessment objects
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, capacity reference

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data on items | Group all under "Unassigned Sprint"; log: "⚠️ No iteration data — velocity distribution not meaningful" |
| Single sprint in scope | Cannot compute variance/trend; report raw values only; log: "ℹ️ Only 1 sprint — variance analysis requires ≥2 sprints" |
| Task type classification < 30% | Use single "General" category; log: "⚠️ Task type classification failed — type-level breakdown disabled" |
| No Parent field on items | Cannot resolve Feature/Epic; log: "⚠️ No Parent links — Epic-level breakdown limited" |
| No AssignedTo on items | Fall back to parent's AssignedTo; if still empty, label "Unassigned"; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No items found for specified Epic IDs" |
| All sprints have identical velocity | σ = 0, CV = 0; report as 🟢 Perfectly Stable; log: "ℹ️ Zero variance — all sprints have identical velocity" |
| Sprint with 0 effort | Include as data point (it's meaningful for variance); flag as potential data gap; log: "⚠️ Sprint {name} has 0 effort — verify if data is complete" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Total sprint count | {count} |
| Completed sprints | {count} |
| Epics analyzed | {count} |
| Epic IDs requested | {user-provided list} |
| Features detected | {count} |
| Leaf-level items analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Items with Assigned To | {%} |
| Items with Parent link | {%} |
| Items with Iteration Path | {%} |
| Unique resources detected | {count} |
| Grand total effort | {sum} {unit} |
| Mean velocity | {value} {unit}/sprint |
| CV | {value}% |
| Stability rating | 🟢 / 🟡 / 🔴 |
| Loading pattern | Front / Balanced / Back |
| Outlier sprints | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Velocity Stability** — Is the team's velocity predictable enough for planning? Quantify: "CV of {%}% means sprint-to-sprint velocity varies by ±{σ} {unit}. Planning buffer recommendation: {buffer}%."
2. **Schedule Loading** — Is the project front-loaded (early pressure) or back-loaded (late risk)? Quantify: "First half carries {%}% of effort vs second half {%}% (ratio {value})."
3. **Task Type Mix Progression** — Does the task-type evolution follow a logical development lifecycle? Highlight deviations: "Testing effort is {absent/low/concentrated} in {sprints} — risk of {impact}."
4. **Outlier Sprints** — Which sprints are statistically unusual? Root cause analysis: "{Sprint N} is {X}σ above mean, driven by {task type} ({Y} {unit} vs {Z} {unit} average for that type)."
5. **Consecutive Trends** — Any acceleration, deceleration, or oscillation patterns. Sustainability assessment.
6. **Resource Contribution Patterns** — Are individual resources delivering consistently? Any concerning variability or declining trends.
7. **Per-Epic Distribution** — Which Epics dominate velocity? Any Epics with concerning loading patterns.
8. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Load rebalancing (shift effort between sprints if back-loaded)
   - Velocity stabilization (investigate and address root causes of variability)
   - Task-type sequencing (ensure logical progression from dev to test to integration)
   - Planning buffer calibration (set buffer based on observed CV)
   - Resource leveling (address uneven individual contribution patterns)
