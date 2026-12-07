---
description: "Work Item Management - Work Item Hygiene Audit: Process-agnostic detection of incomplete, stale, orphaned, or misconfigured work items with hygiene scoring, root cause correlation, per-resource and per-Epic breakdown, and cleanup recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    WM-001-U
  Category:     Work Item Management
  Tags:         hygiene, audit, data-quality, stale, orphaned, missing-fields, cleanup, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Work Item Management — Work Item Hygiene Audit

## Category
Work Item Management

## Purpose
Detect and classify **work item hygiene violations** across sprints — including missing required fields, broken or incomplete hierarchy links, stale items with no recent activity, unassigned active work, unplanned items without iteration assignments, inconsistent state transitions, and estimation gaps — calculate an **overall hygiene score** with per-area, per-resource, and per-Epic breakdowns, identify **repeat offenders and systemic patterns**, quantify the **reporting impact** of poor data quality, and generate a **prioritized cleanup action plan** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure and validate hierarchy integrity
- **No estimation method assumptions** — cascading effort field fallback logic; detects which fields are expected vs populated
- **No state name assumptions** — maps states to normalized categories dynamically
- **No field name hardcoding** — discovers required fields from the project's work item type definitions at runtime
- **Adaptive staleness detection** — uses sprint duration to calibrate staleness thresholds rather than fixed day counts
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `sprintList` | **Always ask user** | Comma-separated list of sprint/iteration names to audit (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. Work items assigned to these sprints will be audited. Also include unplanned items (assigned to root iteration path) in the audit scope. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `areaPath` | All areas | Scope audit to a specific Area Path (e.g., `ProjectName\ModuleA`). If omitted, all area paths are included. |
| `staleDaysThreshold` | Auto (1.5× sprint duration) | Number of days without any change to flag an active item as "stale". If omitted, automatically calculated as 1.5× the average sprint duration. |
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the audit (e.g., `2502, 2503`). If omitted, all work items in the specified sprints are audited regardless of Epic ancestry. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if sprints were mentioned earlier):
> Please provide:
> 1. **Sprints to audit** — list all sprint names to include in the hygiene audit, separated by commas. Work items assigned to these sprints (plus any unplanned items) will be checked for data quality issues.
>    Example: `Sprint 1, Sprint 2, Sprint 3`

Ask only if relevant:
> - **Area Path** (optional — scope audit to a specific area, e.g., `ProjectName\ModuleA`)
> - **Stale days threshold** (optional — days without change to flag as stale; default: auto-calculated from sprint duration)
> - **Epic IDs** (optional — comma-separated list to scope audit to specific Epics)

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

Determine the **expected hierarchy chain** — e.g., Epic → Feature → User Story → Task. This becomes the reference for hierarchy integrity checks.

Record:
- `CONFIG.expectedHierarchy` — ordered list of types forming the expected parent-child chain
- `CONFIG.allTypes` — all work item types discovered

#### Step 1.2: Detect Available Effort Fields & Expected Fields

Sample items at each hierarchy level and check which effort fields are populated:

| Priority | Field Name | Display Name | Typical Level |
|----------|------------|-------------|--------------|
| 1 | Story Points | Story Points | Execution-level (Level 3) |
| 2 | Effort | Effort (points) | Execution-level (Level 3) |
| 3 | Original Estimate | Original Estimate (hours) | Leaf-level (Level 4) |
| 4 | Completed Work | Completed Work (hours) | Leaf-level (Level 4) |
| 5 | Remaining Work | Remaining Work (hours) | Leaf-level (Level 4) |

For each work item type, determine which fields are **expected** (populated on >30% of items of that type) vs **missing** (populated on <30%). This builds the "expected fields" baseline for hygiene checks.

Record:
- `CONFIG.expectedFields` — per work item type, which fields should be populated
- `CONFIG.effortField` — primary effort field and unit
- `CONFIG.effortUnit` — SP / Hours / Count

#### Step 1.3: Detect State Model

Collect distinct State values observed across all work item types.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

Log any unmapped states as warnings.

#### Step 1.4: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Sprint List:** Cross-check the user-provided `sprintList` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Calculate:
- `CONFIG.avgSprintDurationDays` — average sprint length
- `CONFIG.staleDaysThreshold` — user-provided or 1.5× average sprint duration
- `CONFIG.rootIterationPath` — the project-level iteration path (items here are "unplanned")

#### Step 1.5: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  expectedHierarchy: ["{Level 1}", "{Level 2}", "{Level 3}", "{Level 4}"],
  allTypes: ["{all discovered types}"],
  expectedFields: {
    "{Type 1}": ["field1", "field2", ...],
    "{Type 2}": ["field1", "field2", ...],
    ...
  },
  effortField: "{best available field}",
  effortUnit: "SP | Hours | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  sprintList: ["{resolved iteration paths}"],
  avgSprintDurationDays: {days},
  staleDaysThreshold: {days},
  rootIterationPath: "{project root path}",
  areaScope: "{user-provided or 'All'}",
  epicScope: "{user-provided IDs or 'All'}"
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve All In-Scope Work Items

Query work items across the specified sprints and any unplanned items at the root iteration path. Include ALL work item types (not just one level) — hygiene audit must cover the full hierarchy.

**Query Strategy:**
1. For each sprint in `sprintList`, query all work items assigned to that sprint's Iteration Path (all types).
2. Additionally query active/open items at the root Iteration Path (unplanned items).
3. If `areaPath` is provided, add it as a filter.
4. If `epicIds` is provided, filter to items under those Epics after hierarchy resolution.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target project and iteration, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — work item description
- Work Item Type — for type classification
- State — current state
- Effort fields (all detected in Phase 1) — effort values
- Iteration Path — sprint assignment
- Assigned To — resource identity
- Area Path — component/module
- Tags — for classification
- Parent — for hierarchy integrity checks
- Created Date — when item was created
- Changed Date — last modification date
- Description — to check for empty descriptions

#### Step 2.2: Traverse Hierarchy

For each work item, resolve the parent chain:
- **Immediate Parent** — the direct parent work item. Cache all parent lookups to avoid redundant calls.
- **Parent Type** — the work item type of the immediate parent
- **Epic** — walk up the Parent field chain to the top-level ancestor

If `epicIds` was provided, discard items whose resolved Epic ID is not in the user-provided list.

Build a **hierarchy map**: for each item, record `{itemId, type, parentId, parentType, epicId, epicName}`.

#### Step 2.3: Extract Resource & Area Path

For each work item:
- **Resource** — from AssignedTo. If empty, record as "Unassigned"
- **Area Path Component** — extract the leaf-level area path segment as the "component" name
- **Sprint** — from Iteration Path. If at root path, record as "Unplanned"

#### Step 2.4: Build Dataset

Build a dataset of `{itemId, title, type, state, stateCategory, sprint, resource, areaPath, component, epicId, epicName, parentId, parentType, createdDate, changedDate, effortValue, hasDescription, allFieldValues{}}` records.

---

### PHASE 3: Hygiene Rule Evaluation

Apply each hygiene rule to every work item. A single item can trigger multiple violations.

#### Rule Category A: Missing Required Fields

| Rule ID | Rule Name | Applies To | Violation Condition | Severity |
|---------|-----------|-----------|-------------------|----------|
| A1 | Missing Effort Estimate | Execution-level (e.g., User Story) with expected effort field | Effort field is empty or zero AND state is not Done | 🟡 Medium |
| A2 | Missing Task Estimate | Leaf-level (e.g., Task) with expected Original Estimate | Original Estimate is empty or zero AND state is not Done | 🟡 Medium |
| A3 | Missing Description | All types (where Description is expected) | Description field is empty or whitespace AND state is InProgress or Done | 🟡 Medium |
| A4 | Missing Assigned To | All types in InProgress state | AssignedTo is empty AND normalized state = InProgress | 🔴 High |
| A5 | Missing Iteration Path | All open items (state ≠ Done) | Iteration Path equals root project path (unplanned) | 🟡 Medium |
| A6 | Missing Tags | All types (where >60% of items have tags) | Tags field is empty when most items of this type use tags | ℹ️ Low |

#### Rule Category B: Hierarchy Integrity

| Rule ID | Rule Name | Applies To | Violation Condition | Severity |
|---------|-----------|-----------|-------------------|----------|
| B1 | Orphaned Item | All types except top-level | No Parent link present | 🟡 Medium |
| B2 | Wrong Parent Type | All types with parent | Parent type does not match expected hierarchy chain (e.g., Task → Epic instead of Task → User Story) | 🔴 High |
| B3 | Broken Parent Link | All types with parent | Parent ID references a non-existent or inaccessible work item | 🔴 High |
| B4 | Skipped Hierarchy Level | Mid/Execution/Leaf levels | Parent type skips a level in the expected chain (e.g., Task → Feature, skipping User Story) | 🟡 Medium |

#### Rule Category C: Staleness & Activity

| Rule ID | Rule Name | Applies To | Violation Condition | Severity |
|---------|-----------|-----------|-------------------|----------|
| C1 | Stale Active Item | Items with state = InProgress | ChangedDate < (today − staleDaysThreshold) | 🔴 High |
| C2 | Stale ToDo Item | Items with state = ToDo assigned to a past sprint | Sprint end date has passed AND state is still ToDo | 🟡 Medium |
| C3 | Ancient Open Item | All open items | ChangedDate < (today − 3× staleDaysThreshold) | 🔴 High |
| C4 | Done but Recently Changed | Items with state = Done | ChangedDate is after the sprint end date (suspicious post-sprint changes) | ℹ️ Low |

#### Rule Category D: State & Consistency

| Rule ID | Rule Name | Applies To | Violation Condition | Severity |
|---------|-----------|-----------|-------------------|----------|
| D1 | Parent-Child State Mismatch | Items with children | All children are Done but parent is NOT Done | 🟡 Medium |
| D2 | Active Without Children | Mid-level/Execution-level in InProgress state | Item has no child work items (may indicate undecomposed work) | ℹ️ Low |
| D3 | Done with Open Children | Items with children | Parent is Done but has children in ToDo or InProgress | 🔴 High |
| D4 | Future Sprint Assignment | All types | Assigned to a future sprint but state is InProgress (should it be in the current sprint?) | ℹ️ Low |
| D5 | Closed Without Effort | Execution/Leaf level items with expected effort field | State is Done but effort field is empty or zero (distorts velocity reporting) | 🟡 Medium |

#### Step 3.1: Evaluate All Rules

For each work item, evaluate every applicable rule. Record violations as:
`{itemId, ruleId, ruleName, ruleCategory, severity, details, suggestedAction}`

#### Step 3.2: Calculate Hygiene Scores

**Per-Sprint Hygiene Score:**
For each sprint:
- `totalItems` — count of items in this sprint
- `itemsWithViolations` — count of items with ≥1 violation
- `hygieneScore` = ((totalItems − itemsWithViolations) / totalItems) × 100

**Per-Area Hygiene Score:**
Same formula grouped by Area Path component.

**Per-Resource Hygiene Score:**
Same formula grouped by Assigned To.

**Per-Epic Hygiene Score:**
Same formula grouped by resolved Epic.

**Overall Hygiene Score:**
- `totalItems` — count of all unique items audited
- `itemsWithViolations` — count of items with ≥1 violation
- `overallScore` = ((totalItems − itemsWithViolations) / totalItems) × 100

**Rating:**

| Score | Rating | Interpretation |
|-------|--------|---------------|
| > 90% | 🟢 Healthy | Good data discipline — minor cleanup needed |
| 70–90% | 🟡 Needs Attention | Notable quality gaps — prioritize cleanup |
| < 70% | 🔴 Poor | Significant data quality issues — urgent remediation needed |

---

### PHASE 4: Pattern Detection & Impact Analysis

#### Analysis 4.1: Violation Distribution by Rule

For each rule, compute:
- Count of violations
- % of total items affected
- Trend across sprints (is this violation type improving or worsening?)

#### Analysis 4.2: Violation Hotspots by Area Path

For each Area Path component:
- Count of violations by category (A/B/C/D)
- Hygiene score
- Dominant violation type
- Flag areas with hygiene score < 70%

#### Analysis 4.3: Per-Resource Violation Profile

For each resource:
- Count of violations by category
- Personal hygiene score
- Most common violation type
- Comparison to team average
- Flag resources with hygiene score >15 points below team average

#### Analysis 4.4: Per-Epic Violation Breakdown

For each Epic:
- Count of violations by category
- Epic hygiene score
- Comparison to project average
- Flag Epics with hygiene score >15 points below project average

#### Analysis 4.5: Reporting Impact Assessment

Quantify how hygiene violations affect other analyses:

| Violation | Reporting Impact |
|-----------|-----------------|
| Missing effort estimates | ⚠️ Velocity calculations undercount actual work by ~{%}% |
| Orphaned items | ⚠️ {N} items invisible to Epic/Feature rollup reports |
| Missing Assigned To | ⚠️ Resource utilization reports miss {N} active items |
| Stale active items | ⚠️ In-progress count inflated by {N} likely-abandoned items |
| Unplanned items | ⚠️ {N} items not reflected in sprint capacity planning |
| State mismatches | ⚠️ Completion % distorted — {N} Epics/Features show wrong progress |
| Done without effort | ⚠️ Velocity underreported — {N} completed items have no effort recorded |

#### Analysis 4.6: Hygiene Trend (Cross-Sprint)

If multiple sprints are in scope, track hygiene score across sprints:

| Condition | Trend | Risk |
|-----------|-------|------|
| Score improving for ≥2 consecutive sprints | **Improving** | 🟢 Team is addressing hygiene |
| Score within ±5% across all sprints | **Flat** | 🟡 Consistent but not improving — may need process changes |
| Score declining for ≥2 consecutive sprints | **Worsening** | 🔴 Growing technical data debt — needs intervention |

#### Analysis 4.7: Quick Win Identification

Classify violations by remediation effort:

| Category | Remediation | Examples |
|----------|-------------|---------|
| **Bulk-Fixable** | Can be fixed with a batch update (no judgment required) | Missing Iteration Path (assign to backlog sprint), Missing Tags |
| **Quick Manual** | Can be fixed in <2 minutes per item | Missing Assigned To, Missing Description |
| **Requires Review** | Needs human judgment | Orphaned items (find correct parent), State mismatches, Wrong parent type |
| **Structural** | Requires process change | Chronic staleness, Systematic hierarchy violations |

#### Analysis 4.8: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Overall hygiene score < 70% | 🔴 Critical | `POOR_HYGIENE` |
| 2 | Hygiene score worsening across sprints | 🔴 Critical | `WORSENING_HYGIENE` |
| 3 | >20% of active items are stale | 🔴 Critical | `WIDESPREAD_STALENESS` |
| 4 | >15% of items have broken/missing hierarchy | 🔴 Critical | `BROKEN_HIERARCHY` |
| 5 | >30% of execution-level items missing effort | 🟡 At Risk | `ESTIMATION_GAP` |
| 6 | >20% of items unassigned while InProgress | 🟡 At Risk | `UNOWNED_WORK` |
| 7 | >25% of active items are unplanned (root iteration) | 🟡 At Risk | `PLANNING_GAP` |
| 8 | Single resource hygiene score >20pts below average | 🟡 At Risk | `RESOURCE_HYGIENE_HOTSPOT` |
| 9 | Single area path hygiene score >20pts below average | 🟡 At Risk | `AREA_HYGIENE_HOTSPOT` |
| 10 | Hygiene score improving across sprints | 🟢 Healthy | `IMPROVING_HYGIENE` |
| 11 | Overall hygiene score > 90% | 🟢 Healthy | `EXCELLENT_HYGIENE` |
| 12 | All parent-child relationships valid | 🟢 Healthy | `CLEAN_HIERARCHY` |

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Expected Hierarchy | {e.g., Epic → Feature → User Story → Task} |
| All Work Item Types | {list} |
| Expected Fields per Type | {summary} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Sprint List | {user-provided list} |
| Total Sprints Audited | {count} |
| Stale Threshold | {days} days |
| Area Scope | {user-provided or "All"} |
| Epic Scope | {user-provided IDs or "All"} |
| Total Items Audited | {count} |
| Overall Hygiene Score | {%} {rating} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Overall Hygiene Dashboard

| Sprint | Total Items | Items with Issues | Violation Count | Hygiene Score | Rating | Trend |
|--------|-------------|-------------------|----------------|---------------|--------|-------|

Bottom row: **Overall** across all sprints.
Trend: ↑ Improving / → Flat / ↓ Worsening (vs previous sprint)

---

### Table 2: Violation Summary by Rule

| Rule ID | Rule Name | Category | Severity | Count | % of Items | Sprints Affected | Trend | Remediation Type |
|---------|-----------|----------|----------|-------|-----------|-----------------|-------|-----------------|

Sorted by Severity (🔴 first), then Count descending.

---

### Table 3: Detailed Violation List

| Work Item ID | Title | Type | Sprint | Assigned To | Area Path | Rule ID | Violation | Severity | Suggested Action |
|-------------|-------|------|--------|------------|-----------|---------|-----------|----------|-----------------|

Sorted by Severity (🔴 first), then Sprint, then Work Item ID.

---

### Table 4: Hygiene by Area Path

| Area Path | Total Items | Violations | Hygiene Score | Rating | Dominant Issue | vs Project Avg |
|-----------|-------------|-----------|---------------|--------|---------------|---------------|

Flag: 🔴 >20pts below avg / 🟡 >10pts below / 🟢 at or above

---

### Table 5: Hygiene by Resource

| Resource | Total Items | Violations | Hygiene Score | Rating | Most Common Issue | vs Team Avg | Flag |
|----------|-------------|-----------|---------------|--------|-------------------|------------|------|

Flag: 🔴 >15pts below avg / 🟡 >10pts below / 🟢 at or above

---

### Table 6: Hygiene by Epic

| Epic | Total Items | Violations | Hygiene Score | Rating | Dominant Issue | vs Project Avg | Flag |
|------|-------------|-----------|---------------|--------|---------------|---------------|------|

Flag: 🔴 >15pts below avg / 🟡 >10pts below / 🟢 at or above

---

### Table 7: Reporting Impact Assessment

| Impact Area | Affected Items | Impact Description | Estimated Distortion | Severity |
|------------|---------------|-------------------|---------------------|----------|

---

### Table 8: Quick Win Action Plan

| Priority | Action | Items Affected | Effort ({Unit}) at Risk | Remediation Type | Estimated Fix Time |
|----------|--------|---------------|------------------------|------------------|--------------------|

Sorted by Priority (bulk-fixable first, then quick manual, then review, then structural).

---

### Table 9: Hygiene Trend (Cross-Sprint)

| Sprint | Total Items | Violations | Hygiene Score | Δ from Previous | Category A (Fields) | Category B (Hierarchy) | Category C (Staleness) | Category D (State) |
|--------|-------------|-----------|---------------|-----------------|--------------------|-----------------------|-----------------------|-------------------|

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `POOR_HYGIENE` → "Overall hygiene score of {%}% indicates widespread data quality issues. Schedule a dedicated cleanup sprint or allocate 10–15% of sprint capacity to hygiene remediation. Start with bulk-fixable items for quick wins."
- `WORSENING_HYGIENE` → "Hygiene has declined for {N} consecutive sprints. Implement Definition of Done checks that include field completeness. Consider adding required field policies in ADO."
- `WIDESPREAD_STALENESS` → "{N} active items ({%}%) have not been updated in {days}+ days. Review each stale item: close if abandoned, reassign if blocked, update if still in progress."
- `BROKEN_HIERARCHY` → "{N} items ({%}%) have missing or invalid parent links. This causes Epic/Feature progress reports to undercount work. Fix parent links or create missing mid-level items."
- `ESTIMATION_GAP` → "{N} execution-level items ({%}%) are missing effort estimates. Velocity and capacity reports are underreporting by approximately {impact}%. Add estimates during backlog refinement."
- `UNOWNED_WORK` → "{N} in-progress items ({%}%) have no Assigned To. Resource utilization reports are incomplete. Assign owners to all active work."
- `PLANNING_GAP` → "{N} active items ({%}%) are at the root iteration path (unplanned). These items are invisible to sprint planning and capacity calculations. Assign to appropriate sprints or move to backlog."
- `RESOURCE_HYGIENE_HOTSPOT` → "{resource} has a hygiene score of {%}% vs team average of {%}%. Provide coaching on field completion and work item management practices."
- `AREA_HYGIENE_HOTSPOT` → "Area '{path}' has a hygiene score of {%}% vs project average of {%}%. Investigate whether this area has unclear process or insufficient tooling support."
- `IMPROVING_HYGIENE` → "Hygiene score has improved for {N} consecutive sprints. Current practices are working — continue and formalize as team standards."
- `EXCELLENT_HYGIENE` → "Overall hygiene score of {%}% indicates strong data discipline. Team maintains high-quality work item data."
- `CLEAN_HIERARCHY` → "All parent-child relationships follow the expected hierarchy. Epic/Feature rollup reports are accurate."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\work-item-hygiene-audit.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall hygiene score badge (🟢🟡🔴)
- Summary KPI cards: Items Audited | Violations Found | Hygiene Score (%) | Trend (with arrow) | 🔴 High Severity Count | 🟡 Medium Count | ℹ️ Low Count | Quick Wins Available

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Violation Severity Filter**: Checkboxes — 🔴 High / 🟡 Medium / ℹ️ Low. Default: all checked
- **Rule Category Filter**: Checkboxes — Missing Fields (A) / Hierarchy (B) / Staleness (C) / State (D). Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Hygiene Score Overview**
- **Gauge chart**: Large central gauge showing overall hygiene score (0–100%) with color zones (red < 70%, yellow 70–90%, green > 90%)
- **KPI cards row**: One card per sprint showing hygiene score with color-coded badge and trend arrow
- **Line chart** (if multiple sprints): Hygiene score trend across sprints with target zone (green > 90%)
- Table below with columns from Table 1

**4. Section: Violation Distribution (Donut + Bar)**
- **Donut chart**: Violations by rule category (A = Missing Fields, B = Hierarchy, C = Staleness, D = State)
  - Center text: total violation count
  - Tooltip: category name, count, % of total
- **Horizontal bar chart**: Violations by rule (sorted by count descending)
  - Color-coded by severity (red/yellow/blue)
  - Labels showing count and % of items affected
- Table below with columns from Table 2

**5. Section: Detailed Violations**
- **Searchable, sortable table**: All violations with columns from Table 3
  - Client-side search box for filtering by Work Item ID, Title, or Assigned To
  - Column header sorting (click to sort)
  - Severity badges with color coding
  - Row grouping toggle: by Sprint / by Rule / by Resource / flat list
- Pagination (25 rows per page with previous/next)

**6. Section: Hygiene by Area Path**
- **Horizontal bar chart**: Hygiene score per area path, sorted ascending (worst first)
  - Color-coded by rating (red/yellow/green)
  - Project average as vertical dashed line
- **Heatmap**: Area Path × Rule Category matrix showing violation density (darker = more violations)
- Table below with columns from Table 4

**7. Section: Hygiene by Resource**
- **Horizontal bar chart**: Hygiene score per resource, sorted ascending (worst first)
  - Color-coded by flag (red/yellow/green)
  - Team average as vertical dashed line
- **Stacked bar per resource**: Violation count by category (A/B/C/D)
- Table below with columns from Table 5

**8. Section: Hygiene by Epic**
- **Horizontal bar chart**: Hygiene score per Epic, sorted ascending (worst first)
  - Color-coded by flag (red/yellow/green)
  - Project average as vertical dashed line
- **Donut chart**: Violation share per Epic
- Table below with columns from Table 6

**9. Section: Reporting Impact**
- **Impact cards**: One card per affected reporting area
  - Color-coded severity border (red/yellow)
  - Shows: affected count, impact description, estimated distortion
- **Bar chart**: Estimated reporting distortion by impact area
- Table below with columns from Table 7

**10. Section: Quick Win Action Plan**
- **Prioritized action cards**: Grouped by remediation type (Bulk-Fixable → Quick Manual → Requires Review → Structural)
  - Each card shows: action description, items affected, effort at risk, estimated fix time
  - Progress bar showing % of total violations this action would fix
- **Waterfall chart**: Cumulative violation reduction as each action category is addressed
- Table below with columns from Table 8

**11. Section: Hygiene Trend (Cross-Sprint)**
- **Stacked area chart**: X-axis = Sprint, Y-axis = Violation count
  - One layer per rule category (A/B/C/D) showing how violation composition changes
- **Line chart overlay**: Hygiene score % trend (secondary Y-axis)
- Table below with columns from Table 9

**12. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 10

**13. Section: Key Insights & Recommendations**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended action
- Cards filterable by the global filters

**14. Section: Data Quality Report**
- Compact table with all Data Quality metrics
- Color-coded confidence badge

### Filter Implementation Requirements

```
Filters must:
1. Be rendered at the top of the page in a sticky/collapsible bar
2. Apply instantly via JavaScript (no server round-trips)
3. Update all charts (via Chart.js .update()), tables (via row visibility toggle),
   and KPI cards (via recalculation from filtered dataset)
4. Show a "Showing X of Y violations across N items" counter that updates with filters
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
- `sprintSummary`: per-sprint items/violations/score/rating/trend
- `violationSummary`: per-rule counts/severity/trend/remediation type
- `violations`: array of all individual violation records
- `areaAnalysis`: per-area items/violations/score/dominant issue
- `resourceAnalysis`: per-resource items/violations/score/common issue
- `epicAnalysis`: per-epic items/violations/score/dominant issue
- `reportingImpact`: per-impact-area affected count/description/distortion
- `quickWins`: prioritized action list with affected items and effort
- `hygieneTrend`: per-sprint violation composition and score trend
- `riskFlags`: array of all detected risk flags with severity, detail, mitigation
- `risks`: array of risk assessment objects
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, stale threshold

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Skip effort-related rules (A1, A2, D5); log: "⚠️ No effort fields detected — estimation hygiene checks disabled" |
| No iteration data on items | Cannot scope by sprint; audit all open items; log: "⚠️ No iteration data — auditing all active items regardless of sprint" |
| Single sprint in scope | Cannot compute trend; report single-sprint snapshot; log: "ℹ️ Single sprint — trend analysis requires ≥2 sprints" |
| No Parent field on items | Skip hierarchy rules (B1–B4); log: "⚠️ No Parent links detected — hierarchy integrity checks disabled" |
| No AssignedTo on items | Flag all as "Unassigned" for rule A4; log count |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Audit all items without Epic filter; log: "ℹ️ Specified Epic IDs matched no items — auditing all items in sprints" |
| Zero violations found | Report as 🟢 Excellent (100% hygiene score); log: "ℹ️ No hygiene violations detected — data quality is excellent" |
| All items in Done state | Skip staleness rules (C1–C3); log: "ℹ️ All items are Done — staleness checks not applicable" |
| Area Path not found | Ignore area filter and audit all; log: "⚠️ Area Path '{path}' not found — auditing all areas" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints audited | {count} |
| Sprint list provided | {user-provided list} |
| Area scope | {path or "All"} |
| Epic scope | {IDs or "All"} |
| Total items audited | {count} |
| Items by type | {type: count, ...} |
| Unique resources detected | {count} |
| Unique area paths detected | {count} |
| Unique Epics detected | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Items with Assigned To | {%} |
| Items with Parent link | {%} |
| Items with Iteration Path | {%} |
| Items with Description | {%} |
| Stale threshold applied | {days} days |
| Total violations detected | {count} |
| Violations by severity | 🔴 {count} / 🟡 {count} / ℹ️ {count} |
| Overall hygiene score | {%} |
| Hygiene rating | 🟢 Healthy / 🟡 Needs Attention / 🔴 Poor |
| Rules evaluated | {count} of {total applicable} |
| Rules skipped (insufficient data) | {count} ({list}) |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Overall Hygiene Health** — Summarize the project's data quality posture. Quantify: "Hygiene score of {%}% — {N} items of {total} have at least one violation. {%}% of violations are high-severity."
2. **Top Violation Types** — Which rules are violated most frequently? Rank the top 3 and quantify each. Recommend targeted fixes.
3. **Staleness Problem** — How many items are stale? Quantify the "phantom work" effect: "{N} items appear in-progress but haven't been touched in {days}+ days. These inflate capacity utilization and in-progress counts."
4. **Hierarchy Integrity** — Are parent-child links complete and correct? Quantify orphaned items and their impact on rollup reporting.
5. **Estimation Coverage** — What % of items have effort estimates? Quantify the velocity undercount: "With {%}% estimation coverage, velocity reports may undercount by {X}–{Y}%."
6. **Resource Patterns** — Are specific people consistently creating hygiene issues? Distinguish between process gaps and individual habits.
7. **Area Path Patterns** — Are specific modules/components worse than others? May indicate different team cultures or tooling gaps.
8. **Reporting Impact** — What analyses are distorted by current hygiene violations? Prioritize fixes that unblock the most important reports.
9. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Quick wins (bulk-fix items with clear remediation — enumerate specific fix actions)
   - Field enforcement (recommend required field policies for top violated fields)
   - Process integration (add hygiene checks to Definition of Done)
   - Staleness sweep (specific items to close, reassign, or update)
   - Hierarchy repair (specific orphaned items to link or structural changes needed)
