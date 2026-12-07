---
description: "Schedule & Timeline - Critical Path Analysis (Features): Process-agnostic critical path scoring for Features using lead time, resource dependencies, effort intensity, and back-loading risk to rank delivery criticality across any ADO template."
agent: agent
---

<!--
  Prompt ID:    ST-004-U
  Category:     Schedule & Timeline Insights
  Tags:         critical-path, feature-risk, dependencies, lead-time, effort-intensity, back-loading, schedule, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Schedule & Timeline — Critical Path Analysis (Features)

## Category
Schedule & Timeline Insights

## Purpose
Compute a **Critical Path Score (CPS)** for each Feature by combining lead time (sprint span), resource dependency count, effort intensity, and effort distribution pattern, then rank Features by schedule criticality to focus delivery management attention on the highest-risk items — across **any Azure DevOps process template** without requiring structural changes. The analysis identifies full-span features with zero slack, single-resource bottlenecks, late-heavy effort distributions, and resource conflicts across critical features.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive resource detection** — extracts resource identity from AssignedTo with parent fallback
- **Multi-dimensional risk scoring** — combines lead time, resource dependency, effort intensity, and back-loading into a composite score
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`). User must explicitly provide this value every time. The full sprint range defines the project timeline for lead time normalization. |
| `epicIds` | **Always ask user** | Comma-separated Epic IDs to scope analysis (e.g., `2502, 2503, 2505`). User must explicitly provide this value every time. Only Features under these Epics will be analyzed and scored. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `cpsWeights` | Lead=0.4, Resource=0.3, Effort=0.3 | Weights for CPS formula components (must sum to 1.0) |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations or Epics were mentioned earlier):
> Please provide:
> 1. **Sprints to analyze** — list all sprint names in the project timeline, separated by commas.
>    The full range defines the schedule horizon for lead time scoring.
>    Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4, Sprint 5`
> 2. **Epic IDs** — comma-separated list of Epic work item IDs to scope the analysis.
>    Example: `2502, 2503, 2505`

Ask only if relevant:
> - **CPS weights** (optional — defaults: Lead=0.4, Resource=0.3, Effort=0.3)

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
- **Feature-level type** — the mid-level work item type being scored (typically Feature)
- **Epic-level type** — the top-level parent for grouping (typically Epic)
- **Leaf-level type** — where effort is tracked in hours (typically Task)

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

Collect distinct State values observed across leaf-level and mid-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

Log any unmapped states as warnings.

#### Step 1.4: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path (e.g., `Sprint 1` → `ProjectName\Sprint 1`).

Assign each sprint a **sequential index** (1-based) for lead time calculation. Record the total sprint count as `CONFIG.totalSprintCount`.

Compute sprint duration in days from the date ranges. Classify sprints as completed (end date < today), in-progress (start ≤ today ≤ end), or future (start > today).

#### Step 1.5: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  featureLevelType: "{detected type, e.g., Feature}",
  epicLevelType: "{detected type, e.g., Epic}",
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
  iterationScope: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  totalSprintCount: {count},
  completedSprints: {count},
  currentSprint: "{name or null}",
  futureSprints: {count},
  cpsWeights: { lead: 0.4, resource: 0.3, effort: 0.3 },
  epicIds: ["{user-provided Epic IDs}"]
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
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created
- Changed Date — last modification

#### Step 2.2: Traverse Hierarchy to Features & Epics

For each leaf-level item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.
- **Parent Story** — the immediate execution-level parent (if present between Feature and Task)

Discard items whose resolved Epic ID is not in the user-provided `epicIds` list.

If the Parent field is empty or leads to a different project, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.3: Extract Resource Names

For each leaf-level item:
1. Extract `AssignedTo` field as the resource identifier
2. If `AssignedTo` is empty, fall back to the parent work item's `AssignedTo`
3. If still empty, label as "Unassigned"

Normalize resource names to consistent display format (e.g., "First Last").

#### Step 2.4: Map Sprint Indices

For each leaf-level item, resolve its Iteration Path to the sprint index from `CONFIG.sprintIndices`.

#### Step 2.5: Build Dataset

Build a dataset of `{itemId, title, sprint, sprintIndex, resource, feature, featureId, epic, epicId, stateCategory, effort, areaPath, component}` records for multi-dimensional analysis.

---

### PHASE 3: Per-Feature Metric Calculation

For each detected Feature, aggregate its descendant leaf-level items and calculate:

#### Metric 3.1: Lead Time & Sprint Span

| Metric | Formula |
|--------|---------|
| **Start Sprint** | Lowest sprint index among the Feature's leaf items |
| **End Sprint** | Highest sprint index among the Feature's leaf items |
| **Lead Time (sprints)** | End Sprint Index − Start Sprint Index + 1 |
| **Sprint Range** | "{Start Sprint Name} → {End Sprint Name}" |
| **Is Full-Span** | true if Lead Time = `CONFIG.totalSprintCount` |

#### Metric 3.2: Effort Metrics

| Metric | Formula |
|--------|---------|
| **Total Effort** | Sum of effort field across all leaf items in this Feature |
| **Effort per Sprint** | Group effort by sprint for the Feature's leaf items |
| **Average Effort per Sprint** | Total Effort / Lead Time |

#### Metric 3.3: Resource Dependencies

| Metric | Formula |
|--------|---------|
| **Resource Count** | Count of distinct resources contributing to this Feature |
| **Resource List** | Names of all contributing resources |
| **Is Single-Resource** | true if Resource Count = 1 |
| **Primary Resource** | Resource with the most effort allocated to this Feature |
| **Primary Resource %** | (Primary Resource Effort / Total Effort) × 100 |

#### Metric 3.4: Effort Distribution Pattern

Divide the Feature's sprint span into first half and second half:

| Metric | Formula |
|--------|---------|
| **First-Half Effort** | Sum of effort in sprints from Start to Midpoint |
| **Second-Half Effort** | Sum of effort in sprints from Midpoint+1 to End |
| **Back-Load Ratio** | Second-Half Effort / Total Effort |
| **Distribution Pattern** | Front-loaded (<0.35) / Balanced (0.35–0.65) / Back-loaded (>0.65) |

#### Metric 3.5: Completion Status

| Metric | Formula |
|--------|---------|
| **Total Items** | Count of leaf items under this Feature |
| **Done Items** | Count of items with normalized state = Done |
| **InProgress Items** | Count of items with normalized state = InProgress |
| **ToDo Items** | Count of items with normalized state = ToDo |
| **Completion %** | (Done / Total) × 100 |
| **Remaining Effort** | Sum of effort for non-Done items |

---

### PHASE 4: Critical Path Score (CPS) Calculation

#### Step 4.1: Normalize Components

Calculate normalization denominators across all Features:

| Component | Normalization | Range |
|-----------|--------------|-------|
| **LeadTime_norm** | Feature Lead Time / CONFIG.totalSprintCount | 0–1 (higher = longer span) |
| **ResourceDep_norm** | Feature Resource Count / Max Resource Count across all Features | 0–1 (higher = more dependencies) |
| **EffortIntensity_norm** | Feature Total Effort / Average Feature Effort | 0–∞ (>1 = above average) |

#### Step 4.2: Compute CPS

For each Feature:

```
CPS = (W_lead × LeadTime_norm + W_resource × ResourceDep_norm + W_effort × min(EffortIntensity_norm, 2.0)) × 100
```

Cap EffortIntensity_norm at 2.0 to prevent outliers from dominating the score.
Scale result to 0–100 for readability.

Default weights: W_lead = 0.4, W_resource = 0.3, W_effort = 0.3

#### Step 4.3: Assign Risk Level

| CPS Range | Risk Level | Indicator |
|-----------|-----------|-----------|
| CPS > 70 | **Critical Path** | 🔴 Critical |
| CPS 40–70 | **High Attention** | 🟡 Warning |
| CPS 20–40 | **Moderate** | 🟢 Standard |
| CPS < 20 | **Low Risk** | ⚪ Minimal |

---

### PHASE 5: Advanced Risk Analysis

#### Analysis 5.1: Full-Span Features

Identify Features where Lead Time = CONFIG.totalSprintCount:
- These Features span the entire project timeline with **zero schedule slack**
- Any delay in any sprint directly impacts the overall schedule
- Flag: ⚠️ "Full-span Feature — zero schedule slack"
- List the sprints where effort is concentrated for mitigation focus

#### Analysis 5.2: Single-Resource Dependencies

Identify Features where Resource Count = 1:
- Single point of failure for that Feature
- Flag: ⚠️ "Single-resource dependency — bus factor = 1"
- Cross-reference: Is this resource also assigned to other critical-path Features?
- Cross-reference: What happens if this resource is unavailable for a sprint?

#### Analysis 5.3: Late-Heavy Effort Distribution

For each Feature, evaluate effort distribution:
- **Back-Load Ratio > 0.65** → ⚠️ "Late-heavy — risk of compressed delivery"
- **Back-Load Ratio > 0.80** → 🔴 "Severely back-loaded — high risk of incomplete delivery"
- Ideal distribution: ~50/50 or slight front-loading
- Identify specific sprints where back-loaded effort concentrates

#### Analysis 5.4: Resource Overlap on Critical Features

Identify resources appearing on multiple critical-path (CPS > 70) or high-attention (CPS > 40) Features:
- Flag: ⚠️ "Resource X is on N critical/high-attention Features — bottleneck risk"
- Calculate total critical hours per resource
- Rank resources by bottleneck severity
- Identify which sprints the overlap occurs in

#### Analysis 5.5: Feature Risk Indicators

Evaluate across all Features:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Feature spans all sprints (full-span) | 🔴 Critical | `FULL_SPAN_ZERO_SLACK` |
| 2 | CPS > 70 + single resource | 🔴 Critical | `CRITICAL_SINGLE_RESOURCE` |
| 3 | CPS > 70 + back-load ratio > 0.65 | 🔴 Critical | `CRITICAL_BACK_LOADED` |
| 4 | Resource on 3+ critical Features | 🔴 Critical | `RESOURCE_BOTTLENECK` |
| 5 | CPS > 70 | 🟡 At Risk | `CRITICAL_PATH` |
| 6 | Single resource + >40 hrs effort | 🟡 At Risk | `SINGLE_RESOURCE_HIGH_EFFORT` |
| 7 | Back-load ratio > 0.65 | 🟡 At Risk | `BACK_LOADED` |
| 8 | Completion % < 30% with >50% sprints elapsed | 🟡 At Risk | `BEHIND_SCHEDULE` |
| 9 | CPS < 20 + completion > 80% | 🟢 Healthy | `ON_TRACK` |
| 10 | Balanced distribution + multi-resource | 🟢 Healthy | `WELL_STRUCTURED` |

Assign the **highest severity** flag if multiple conditions match. List all active flags per Feature.

#### Analysis 5.6: Per-Epic Critical Path Summary

For each Epic, aggregate its Features' critical path data:
- Count of critical-path Features (CPS > 70) within the Epic
- Total effort on critical-path Features
- Dominant risk pattern (full-span? resource bottleneck? back-loaded?)
- Epic-level schedule risk assessment

#### Analysis 5.7: Sprint-Level Effort Concentration

For each sprint, aggregate effort across all Features:
- Which sprints carry the most total effort? (capacity crunch points)
- Which sprints have the most critical-path Feature effort? (highest-risk sprints)
- Flag sprints where critical-path effort exceeds 50% of total sprint effort

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Feature-Level Type | {detected type, e.g., Feature} |
| Epic-Level Type | {detected type, e.g., Epic} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Iteration Scope | {user-provided sprint list} |
| Total Sprints | {count} |
| CPS Weights | Lead: {w} / Resource: {w} / Effort: {w} |
| Epic IDs | {user-provided Epic IDs} |
| Features Detected | {count} |
| Total Effort in Scope | {sum} {unit} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Critical Path Feature Ranking

| Rank | Feature | Epic | Lead Time (sprints) | Sprint Range | Resources | Effort ({Unit}) | Completion % | CPS Score | Risk Level |
|------|---------|------|--------------------|--------------|-----------|-----------------|--------------|-----------| -----------|

Sorted by CPS descending. Column headers dynamically reflect detected effort unit.

---

### Table 2: Feature Effort Timeline

| Feature | Epic | S1 | S2 | S3 | S4 | S5 | ... | Total | Distribution |
|---------|------|----|----|----|----|-----|-----|-------|-------------|

Cell values show effort per sprint. Distribution: Front-loaded / Balanced / ⚠️ Back-loaded / 🔴 Severely back-loaded

---

### Table 3: Risk Flag Summary

| Feature | Flag | Severity | Detail | Impact | Suggested Mitigation |
|---------|------|----------|--------|--------|---------------------|

One row per detected risk flag. Sorted by severity (🔴 first).

---

### Table 4: Resource × Critical Feature Matrix

| Resource | Critical Features (CPS>70) | High-Attention Features (CPS 40–70) | Total Critical Hrs | Total High-Attn Hrs | Overlap Sprints | Bottleneck Risk |
|----------|---------------------------|-------------------------------------|-------------------|--------------------|----------------|----------------|

Sorted by Total Critical Hrs descending. Bottleneck Risk: 🔴 High / 🟡 Moderate / 🟢 Normal

---

### Table 5: Per-Epic Critical Path Summary

| Epic | Total Features | Critical (CPS>70) | High-Attention (CPS 40–70) | Total Effort | Critical Effort % | Dominant Risk Pattern | Epic Risk |
|------|---------------|-------------------|---------------------------|--------------|--------------------|----------------------|-----------|

---

### Table 6: Sprint Effort Concentration

| Sprint | Status | Total Effort | Critical-Path Effort | Critical % | Top Feature | Resource Count | Capacity Risk |
|--------|--------|-------------|---------------------|------------|------------|----------------|--------------|

Capacity Risk: 🔴 if critical % > 50 and high total effort, 🟡 if critical % > 30, 🟢 otherwise

---

### Table 7: Feature Detail Cards

For each critical-path (CPS > 70) Feature, produce a detail summary:

```
Feature: {name} (ID: {id})
Epic:    {epic name}
CPS:     {score} — {risk level}
Lead:    {start sprint} → {end sprint} ({n} sprints)
Effort:  {total} {unit} across {n} sprints
Resources: {list} ({count} total)
Completion: {%} ({done}/{total} items)
Distribution: {pattern} (back-load ratio: {value})
Flags:   {list of active risk flags}
Top Risk: {highest-severity flag description}
```

---

### Table 8: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `FULL_SPAN_ZERO_SLACK` → "Feature spans entire timeline with no slack. Break into phases with intermediate milestones. Prioritize early delivery of highest-risk components."
- `CRITICAL_SINGLE_RESOURCE` → "Critical Feature depends on a single resource. Immediately cross-train a second resource. Pair-program on key deliverables."
- `CRITICAL_BACK_LOADED` → "Critical Feature has majority of effort concentrated in late sprints. Front-load effort by reassigning early-sprint capacity. Identify deliverables that can be pulled forward."
- `RESOURCE_BOTTLENECK` → "Resource is spread across multiple critical Features. Reduce scope or reassign non-critical work. Consider dedicated focus on highest-CPS Feature."
- `CRITICAL_PATH` → "Feature is on the critical path. Monitor closely in daily standups. Escalate blockers immediately."
- `SINGLE_RESOURCE_HIGH_EFFORT` → "Single resource on a substantial Feature. Add backup contributor for knowledge sharing and risk mitigation."
- `BACK_LOADED` → "Effort is back-loaded. Review if deliverables can be resequenced to distribute effort more evenly."
- `BEHIND_SCHEDULE` → "Feature completion is lagging behind elapsed timeline. Investigate blockers and consider scope reduction."
- `ON_TRACK` → "Feature is progressing well with low risk. Continue current approach."
- `WELL_STRUCTURED` → "Feature has balanced effort distribution and multiple resources. Low schedule risk."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\critical-path-analysis.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall critical path health badge (🟢🟡🔴)
- Summary KPI cards: Features Analyzed | Critical Path (CPS>70) Count | High Attention Count | Total Effort | Full-Span Features | Resource Bottlenecks | Avg CPS

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select dropdown — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Risk Level Filter**: Checkboxes — Critical / High Attention / Moderate / Low. Default: all checked
- **CPS Range Slider**: Filter to show only Features within a specific CPS range (e.g., 0–100)

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Critical Path Ranking**
- **Horizontal bar chart**: Features sorted by CPS score, colored by risk level (red/yellow/green/gray). Bar length = CPS value.
- **Annotation markers**: ⚠️ icons for full-span, single-resource, back-loaded flags inline with bars
- Table below with columns from Table 1

**4. Section: Feature Risk Bubble Chart**
- **Bubble/scatter chart**: X-axis = Lead Time (sprints), Y-axis = Effort ({unit}), Bubble size = Resource Count, Color = CPS score (gradient green→yellow→red)
- **Quadrant lines**: Median Lead Time (vertical), Median Effort (horizontal)
- **Quadrant labels**: Top-right = 🔴 Critical, Top-left = 🟡 Intense but contained, Bottom-right = 🟡 Long tail, Bottom-left = 🟢 Low risk
- Tooltip showing Feature name, Epic, CPS, resources, completion %
- Clickable bubbles to highlight Feature in other sections

**5. Section: Effort Timeline Heatmap**
- **Heatmap grid**: Features (rows, sorted by CPS) × Sprints (columns). Cell intensity by effort value (light→dark gradient)
- Color-coded distribution indicator at row end (front-loaded/balanced/back-loaded)
- Column totals showing total effort per sprint
- Highlight cells where critical-path effort is concentrated
- Table below with columns from Table 2

**6. Section: Resource Bottleneck Analysis**
- **Network/chord diagram** (or grouped bar): Resources connected to their critical Features. Link thickness = effort.
- **Horizontal stacked bar**: Per resource, showing effort split across critical Features by sprint
- Highlight resources with overlap on 3+ critical Features
- Table below with columns from Table 4

**7. Section: Per-Epic Summary**
- **Stacked bar chart**: Per Epic showing Feature count by risk level (critical/high/moderate/low)
- **Donut chart**: Effort distribution across Epics for critical-path Features only
- Table below with columns from Table 5

**8. Section: Sprint Effort Concentration**
- **Stacked area chart**: Effort per sprint broken down by Feature risk level (critical=red, high=yellow, moderate=green, low=gray)
- **Line overlay**: % of sprint effort that is critical-path
- Highlight sprints exceeding capacity risk thresholds
- Table below with columns from Table 6

**9. Section: Feature Detail Cards**
- **Expandable card per critical Feature**: CPS score gauge, effort timeline mini-chart, resource list, completion progress bar, active risk flags
- Cards sorted by CPS descending
- Content from Table 7

**10. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 8

**11. Section: Risk Matrix Heatmap**
- **Heatmap**: Features (rows, sorted by CPS) × Risk Dimensions (Lead Time | Resource Dep | Effort Intensity | Back-Loading | Completion Gap)
- Cell color: Red/Yellow/Green based on normalized score per dimension
- Shows which risk dimensions drive each Feature's CPS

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
4. Show a "Showing X of Y Features" counter that updates with filters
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
- `features`: array of Feature objects with CPS, lead time, resources, effort, distribution, completion, flags
- `effortTimeline`: Feature × Sprint effort matrix
- `resourceBottlenecks`: array of resource objects with critical Feature overlap, hours, bottleneck risk
- `epicSummary`: array of Epic objects with Feature risk distribution
- `sprintConcentration`: per-sprint effort breakdown by risk level
- `riskFlags`: array of all detected risk flags with Feature, severity, detail, mitigation
- `riskMatrix`: Feature × risk dimension normalized scores
- `risks`: array of risk assessment objects with status, details, recommendations
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, CPS weights

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data on items | Group all under "Unassigned Sprint"; log: "⚠️ No iteration data — sprint-level analysis limited" |
| Feature with no leaf items | Report Feature with 0 effort, 0 lead time, CPS = 0; log: "⚠️ Feature '{name}' has no child items" |
| No Parent field on items | Cannot resolve Feature/Epic; group under "Unknown Feature"; log: "⚠️ No Parent links — Feature mapping limited" |
| Single Feature in scope | Normalization uses self-reference; CPS may be less meaningful; log: "ℹ️ Only 1 Feature — CPS comparison limited" |
| No AssignedTo on items | Fall back to parent's AssignedTo; if still empty, label "Unassigned"; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No items found for specified Epic IDs" |
| Feature spans 0 sprints | Set Lead Time = 1; log: "⚠️ Feature '{name}' has all items in a single sprint" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Total sprint count (timeline) | {count} |
| Features detected | {count} |
| Features with effort data | {count} ({%}) |
| Leaf-level items analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Items with Assigned To | {%} |
| Items with Parent link | {%} |
| Items with Iteration Path | {%} |
| Unique resources detected | {count} |
| Unique Epics | {count} |
| Critical-path Features (CPS>70) | {count} |
| Full-span Features | {count} |
| Single-resource Features | {count} |
| Back-loaded Features (ratio>0.65) | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Top Critical Path Features** — The 3 highest-CPS Features, why they scored high, and their specific risk profile (lead time? resource dependency? effort intensity?)
2. **Full-Span Risks** — Features with zero schedule slack. Any delay cascades to the release date. Mitigation: break into phases with intermediate milestones.
3. **Single-Resource Bottlenecks** — Features dependent on one person. Impact if that person is unavailable. Mitigation: cross-train a backup contributor.
4. **Late-Heavy Delivery Risks** — Features with back-loaded effort distribution. Risk of compressed, error-prone delivery. Mitigation: front-load effort, pull deliverables forward.
5. **Resource Conflicts** — People spread across multiple critical Features. Sprint-level conflicts. Mitigation: dedicate resources to highest-CPS Feature, redistribute non-critical work.
6. **Sprint Capacity Crunch Points** — Sprints carrying disproportionate critical-path effort. Risk of team overload. Mitigation: level-load effort across sprints.
7. **Per-Epic Risk Profile** — Which Epics carry the most critical-path Features? Are any Epics entirely on the critical path?
8. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Resource augmentation (add capacity to critical-path Features)
   - Effort front-loading (move work to earlier sprints where possible)
   - Scope reduction (defer non-critical Features or reduce scope on back-loaded ones)
   - Cross-training (pair resources on single-resource Features)
   - Milestone insertion (break full-span Features into phased deliverables)
