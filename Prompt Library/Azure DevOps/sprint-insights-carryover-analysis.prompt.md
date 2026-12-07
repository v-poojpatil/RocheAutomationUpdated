---
description: "Sprint & Iteration Insights - Sprint Carryover & Spillover Analysis: Process-agnostic analysis of work spilling across sprints, carryover pattern detection, chronic spillover identification, planning accuracy assessment, and root cause correlation across any ADO template."
agent: agent
---

<!--
  Prompt ID:    SI-001-U
  Category:     Sprint & Iteration Insights
  Tags:         carryover, spillover, planning-accuracy, chronic, sprint-health, estimation, scope-change, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Sprint & Iteration Insights — Sprint Carryover & Spillover Analysis

## Category
Sprint & Iteration Insights

## Purpose
Identify work items that **spill from one sprint to another**, quantify **carryover rates and trends** over time, detect **chronic spillover items** that have been carried across 3+ consecutive sprints, assess **sprint planning accuracy** (commitment vs completion), correlate carryover with **item size, resource, and Epic** to surface root causes, detect **mid-sprint scope additions**, and provide actionable recommendations for improving planning discipline — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Revision-based carryover detection** — uses work item revision history to detect Iteration Path changes, confirming true carryover vs re-assignment
- **Adaptive resource detection** — extracts resource identity from AssignedTo with parent fallback
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `sprintList` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze in chronological order (e.g., `Sprint 1, Sprint 2, Sprint 3, Sprint 4`). User must explicitly provide this value every time. Minimum 2 sprints required — carryover analysis requires consecutive sprint pairs. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis (e.g., `2502, 2503`). If omitted, all work items in the specified sprints are analyzed regardless of Epic ancestry. |
| `chronicThreshold` | 3 | Number of consecutive sprints an item must appear in (without completion) to be flagged as "chronic carryover". |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if sprints were mentioned earlier):
> Please provide:
> 1. **Sprints to analyze** — list all sprint names in chronological order, separated by commas. Minimum 2 sprints required for carryover analysis (items are tracked across consecutive sprint boundaries).
>    Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated list to scope analysis to specific Epics, e.g., `2502, 2503`. Leave blank to analyze all work in the sprints)
> - **Chronic carryover threshold** (optional — number of consecutive sprints for chronic flag, default 3)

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
- **Velocity-bearing level** — the work item type where story-level effort is tracked (typically Level 3: User Story / PBI)
- **Leaf-level type** — the lowest-level type for granular tracking (typically Level 4: Task)

#### Step 1.2: Detect Available Effort Fields

Sample velocity-bearing and leaf-level items and check which effort fields are populated:

| Priority | Field Name | Display Name | Typical Level |
|----------|------------|-------------|--------------|
| 1 | Story Points | Story Points | Velocity-bearing (Level 3) |
| 2 | Effort | Effort (points) |  Velocity-bearing (Level 3) |
| 3 | Original Estimate | Original Estimate (hours) | Leaf-level (Level 4) |
| 4 | *(fallback)* | Work Item Count | Any |

Select the **first field with >50% population rate** across sampled items. If none meet threshold, fall back to **work item count** and log a warning.

Record as `CONFIG.effortField` and `CONFIG.effortUnit`.

#### Step 1.3: Detect State Model

Collect distinct State values observed across velocity-bearing work items.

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

Compute sprint duration in days from the date ranges. Assign each sprint a **sequential index** (1-based) for ordering. Record:
- `CONFIG.sprintPairs` — list of consecutive sprint pairs (Sprint N → Sprint N+1) for carryover boundary analysis
- `CONFIG.totalSprintCount` — total sprints in scope
- `CONFIG.completedSprints` — sprints already finished (end date < today)
- `CONFIG.currentSprint` — the in-progress sprint (if any)

#### Step 1.5: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  velocityBearingType: "{detected type, e.g., User Story}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type or null}",
    level3: "{execution-level type}",
    level4: "{leaf-level type or null}"
  },
  effortField: "{best available field}",
  effortUnit: "SP | Hours | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  sprintList: ["{resolved iteration paths}"],
  sprintIndices: { "{Sprint 1}": 1, "{Sprint 2}": 2, ... },
  sprintPairs: [["Sprint 1","Sprint 2"], ["Sprint 2","Sprint 3"], ...],
  totalSprintCount: {count},
  completedSprints: {count},
  currentSprint: "{name or null}",
  epicScope: "{user-provided IDs or 'All'}",
  chronicThreshold: {value}
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Velocity-Bearing Work Items per Sprint

For each sprint in the `sprintList`, query all velocity-bearing work items assigned to that sprint's Iteration Path.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target work item type, project, and iteration, ordered by ID ascending.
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
- Tags — for additional classification
- Parent — for Feature/Epic ancestry mapping
- Created Date — when item was created
- Changed Date — last modification

#### Step 2.2: Retrieve Revision History for Carryover Detection

For work items that appear in multiple sprints OR that are NOT in a Done state at the end of their sprint, retrieve **revision history** to detect Iteration Path changes.

For each such item, check revisions to determine:
1. **Original sprint assignment** — the first Iteration Path value recorded
2. **Sprint change timestamps** — when the Iteration Path was changed
3. **State at sprint boundary** — what state the item was in at the sprint's end date

This is critical for distinguishing:
- **True carryover** — item was in Sprint N, not completed, moved to Sprint N+1
- **Re-assignment** — item was moved between non-consecutive sprints
- **Late addition** — item was added to a sprint after the sprint started

#### Step 2.3: Traverse Hierarchy to Features & Epics

For each velocity-bearing item, resolve the parent chain:
- **Feature** — the mid-level ancestor. Cache all parent lookups to avoid redundant calls.
- **Epic** — walk up the Parent field chain to the top-level ancestor.

If `epicIds` was provided, discard items whose resolved Epic ID is not in the user-provided list.

If the Parent field is empty, label as "Unknown Feature" / "Unknown Epic" and log a warning.

#### Step 2.4: Detect Mid-Sprint Additions

For each sprint, identify items whose **Created Date** falls after the sprint start date, or whose revision history shows the Iteration Path was changed TO this sprint after the sprint start date.

Classify as:
- **Planned** — item was assigned to the sprint before the sprint start date
- **Mid-Sprint Addition** — item was added to the sprint after it started
- **Late Addition** — item was added in the second half of the sprint

#### Step 2.5: Build Dataset

Build a dataset of `{itemId, title, effort, sprint, sprintIndex, state, stateCategory, resource, feature, featureId, epic, epicId, areaPath, createdDate, isPlanned, isMidSprintAddition, originalSprint, sprintHistory[]}` records.

---

### PHASE 3: Carryover Analysis

#### Analysis 3.1: Sprint-by-Sprint Carryover Classification

For each sprint, classify every work item:

| Classification | Definition |
|---------------|-----------|
| **Planned & Completed** | Item was assigned to this sprint before sprint start AND reached Done state within the sprint |
| **Planned & Carried Over** | Item was assigned to this sprint before sprint start AND did NOT reach Done state by sprint end AND appears in the next sprint |
| **Planned & Still Open** | Item was assigned to this sprint AND is still not Done AND has NOT moved to a later sprint (stuck) |
| **Added & Completed** | Item was added mid-sprint AND completed within the same sprint |
| **Added & Carried Over** | Item was added mid-sprint AND did NOT complete AND was moved to the next sprint |
| **Incoming Carryover** | Item was carried over FROM the previous sprint (was classified as "Carried Over" in Sprint N−1) |

#### Analysis 3.2: Per-Sprint Carryover Metrics

For each sprint, compute:

| Metric | Formula |
|--------|---------|
| **Planned Effort** | Sum of effort for all items planned (assigned before sprint start) |
| **Completed Effort** | Sum of effort for all items with Done state |
| **Carryover-Out Effort** | Sum of effort for items NOT Done that moved to the next sprint |
| **Carryover-In Effort** | Sum of effort for items that came FROM the previous sprint |
| **Mid-Sprint Added Effort** | Sum of effort for items added after sprint start |
| **Net Scope Change** | Mid-Sprint Added − Removed (if any items were removed mid-sprint) |
| **Carryover-Out Rate** | (Carryover-Out Effort / Planned Effort) × 100 |
| **Planning Accuracy** | (Completed Effort / Planned Effort) × 100 |
| **Completion Rate** | Completed Effort / (Planned Effort + Mid-Sprint Added Effort) × 100 |
| **Planned Item Count** | Count of planned items |
| **Completed Item Count** | Count of completed items |
| **Carried-Over Item Count** | Count of items carried to next sprint |
| **Mid-Sprint Addition Count** | Count of items added mid-sprint |

#### Analysis 3.3: Carryover Rate Rating

| Carryover-Out Rate | Rating | Interpretation |
|-------------------|--------|---------------|
| < 10% | 🟢 Excellent | Strong planning discipline — minimal spillover |
| 10–25% | 🟡 Acceptable | Some spillover — monitor for improvement |
| > 25% | 🔴 Poor | Significant planning issues — investigate root causes |

#### Analysis 3.4: Chronic Carryover Items

Identify items that have appeared in `chronicThreshold` or more consecutive sprints without reaching Done state:

For each chronic item, compute:
- **Sprints carried** — count of consecutive sprints the item appeared in
- **First sprint** — earliest sprint where the item was assigned
- **Current sprint** — most recent sprint assignment
- **Total age (days)** — from first sprint start date to today
- **Effort** — the item's effort value (highlighting the planning cost of carrying it)
- **Current state** — where the item stands now
- **Owner** — assigned resource

Chronic carryover indicates one or more of:
- Estimation failure (item is much larger than estimated)
- Persistent blockers (dependencies, unclear requirements)
- Low priority in practice (deprioritized each sprint but never removed from backlog)
- Scope creep (item keeps growing)

#### Analysis 3.5: Carryover Trend

Analyze how the carryover rate is changing across the sprint range:

| Condition | Trend | Risk |
|-----------|-------|------|
| Carryover rate decreasing for ≥2 consecutive sprints | **Improving** | 🟢 Planning discipline getting better |
| Carryover rate within ±5% across all sprints | **Flat** | 🟡 Consistent pattern — may be structural |
| Carryover rate increasing for ≥2 consecutive sprints | **Worsening** | 🔴 Growing planning gap — needs intervention |

---

### PHASE 4: Root Cause & Pattern Detection

#### Analysis 4.1: Carryover by Story Size

Group velocity-bearing items into size buckets based on their effort value:

| Bucket | Effort Range (SP/Hours) | Effort Range (Count fallback) |
|--------|------------------------|------------------------------|
| **Small** | 1–3 | 1 item |
| **Medium** | 4–8 | 2–3 items |
| **Large** | 9–13 | 4–5 items |
| **Extra Large** | 14+ | 6+ items |

For each bucket, compute:
- Count of planned items
- Count of carried-over items
- Carryover rate by bucket
- Compare: is the carryover rate significantly higher for larger items?

**Expected finding**: Larger items carry over at a higher rate. If confirmed, recommend splitting stories.

#### Analysis 4.2: Carryover by Resource

For each resource (AssignedTo), aggregate:

| Metric | Formula |
|--------|---------|
| **Total Planned** | Count/effort of items assigned to this person across all sprints |
| **Total Completed** | Count/effort of items completed by this person |
| **Total Carried Over** | Count/effort of items carried over |
| **Personal Carryover Rate** | (Carried Over / Planned) × 100 |
| **Chronic Items Owned** | Count of chronic carryover items assigned to this person |

Flag resources with carryover rate significantly above the team average.

#### Analysis 4.3: Carryover by Epic

For each Epic, aggregate:

| Metric | Formula |
|--------|---------|
| **Total Planned** | Count/effort of items under this Epic across all sprints |
| **Total Completed** | Items completed |
| **Total Carried Over** | Items carried over |
| **Epic Carryover Rate** | (Carried Over / Planned) × 100 |
| **Chronic Items** | Count of chronic items under this Epic |

Identify Epics with disproportionately high carryover — may indicate unclear requirements, complex dependencies, or insufficient resource allocation.

#### Analysis 4.4: Mid-Sprint Scope Change Analysis

Quantify scope changes per sprint:

| Metric | Formula |
|--------|---------|
| **Items Added** | Count of items added after sprint start |
| **Effort Added** | Sum of effort for added items |
| **Scope Change %** | (Effort Added / Original Planned Effort) × 100 |
| **Added & Completed Rate** | % of mid-sprint additions that were completed in the same sprint |

Correlate scope change with carryover: do sprints with high mid-sprint additions also have high carryover rates?

#### Analysis 4.5: Planning Accuracy Assessment

Evaluate planning health per sprint:

| Condition | Flag | Severity |
|-----------|------|----------|
| Planning Accuracy < 60% | `SEVERE_OVERCOMMIT` | 🔴 Critical |
| Planning Accuracy 60–80% | `OVERCOMMIT` | 🟡 Warning |
| Planning Accuracy 80–100% | `HEALTHY_PLAN` | 🟢 Healthy |
| Planning Accuracy > 100% | `UNDERCOMMIT` | 🔵 Under-planned |
| Scope Change > 30% | `EXCESSIVE_SCOPE_CHANGE` | 🔴 Critical |
| Scope Change 15–30% | `NOTABLE_SCOPE_CHANGE` | 🟡 Warning |
| Scope Change < 15% | `STABLE_SCOPE` | 🟢 Healthy |

#### Analysis 4.6: Carryover Chain Analysis

Track the **journey** of carried-over items across sprints. Identify:

| Pattern | Description | Risk |
|---------|-------------|------|
| **Single Hop** | Carried from Sprint N to N+1, completed in N+1 | 🟢 Minor estimation miss |
| **Double Hop** | Carried from N to N+1 to N+2 | 🟡 Significant estimation or blocker issue |
| **Chronic** | Carried across `chronicThreshold`+ sprints | 🔴 Systemic problem — needs intervention |
| **Bounce Back** | Completed in N+1 but a related item reappears in N+2 | 🟡 Possible scope fragmentation |

For each carried-over item, build a chain: `Sprint 1 → Sprint 2 → Sprint 3 → ...` showing the full spillover path.

#### Analysis 4.7: Risk Indicators

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Average carryover rate > 25% across all sprints | 🔴 Critical | `HIGH_CARRYOVER_RATE` |
| 2 | Carryover rate worsening for 2+ consecutive sprints | 🔴 Critical | `WORSENING_CARRYOVER` |
| 3 | Chronic items exist (3+ sprint carry) | 🔴 Critical | `CHRONIC_SPILLOVER` |
| 4 | Planning accuracy < 60% in any sprint | 🔴 Critical | `SEVERE_OVERCOMMIT` |
| 5 | Scope change > 30% in any sprint | 🔴 Critical | `EXCESSIVE_SCOPE_CHANGE` |
| 6 | Average carryover rate 10–25% | 🟡 At Risk | `MODERATE_CARRYOVER` |
| 7 | Large items (13+ SP) carry over at >50% rate | 🟡 At Risk | `LARGE_ITEM_SPILLOVER` |
| 8 | Single resource carryover rate >2× team average | 🟡 At Risk | `RESOURCE_CARRYOVER_HOTSPOT` |
| 9 | Single Epic carryover rate >2× project average | 🟡 At Risk | `EPIC_CARRYOVER_HOTSPOT` |
| 10 | Mid-sprint additions correlate with carryover increase | 🟡 At Risk | `SCOPE_DISRUPTION` |
| 11 | Carryover rate improving for 2+ consecutive sprints | 🟢 Healthy | `IMPROVING_TREND` |
| 12 | Average carryover rate < 10% | 🟢 Healthy | `EXCELLENT_PLANNING` |

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Velocity-Bearing Type | {detected type, e.g., User Story} |
| Effort Field | {field} ({unit}) |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Sprint List | {user-provided list} |
| Total Sprints | {count} |
| Sprint Pairs Analyzed | {count} (for carryover boundaries) |
| Epic Scope | {user-provided IDs or "All"} |
| Chronic Threshold | {value} consecutive sprints |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Sprint-by-Sprint Carryover Summary

| Sprint | Status | Planned ({Unit}) | Completed ({Unit}) | Carried Over Out ({Unit}) | Carryover In ({Unit}) | Mid-Sprint Added ({Unit}) | Carryover-Out Rate | Planning Accuracy | Items (Done/Total) | Rating |
|--------|--------|------------------|--------------------|--------------------------|----------------------|--------------------------|-------------------|--------------------|--------------------| ------|

Rows: one per sprint (chronological).

Rating:
- 🟢 Carryover-Out Rate < 10%
- 🟡 Carryover-Out Rate 10–25%
- 🔴 Carryover-Out Rate > 25%

Bottom rows:
- **Average** — mean of each metric across sprints
- **Total** — sum of effort columns
- **Trend** — carryover rate trend arrow: ↑ Worsening / → Flat / ↓ Improving

---

### Table 2: Carryover Trend Analysis

| Metric | Value |
|--------|-------|
| Average Carryover-Out Rate | {value}% |
| Best Sprint | {name} ({rate}%) |
| Worst Sprint | {name} ({rate}%) |
| Carryover Trend | ↓ Improving / → Flat / ↑ Worsening |
| Average Planning Accuracy | {value}% |
| Average Completion Rate | {value}% |
| Average Mid-Sprint Scope Change | {value}% |
| Total Items Carried Over | {count} across all sprint boundaries |
| Unique Items Carried Over | {count} distinct items (some carried multiple times) |

---

### Table 3: Chronic Carryover Items

| Work Item ID | Title | {Effort Unit} | Sprints Carried | First Sprint | Current Sprint | Age (Days) | Current State | Owner | Recommendation |
|-------------|-------|---------------|----------------|-------------|----------------|-----------|---------------|-------|----------------|

Sorted by Sprints Carried descending. Only items carried ≥ `chronicThreshold` consecutive sprints.

Recommendations:
- "Split into smaller deliverables" — if effort is large
- "Remove from backlog if deprioritized" — if carried but never started
- "Investigate blocker" — if InProgress for multiple sprints
- "Re-estimate and re-scope" — if effort appears underestimated

---

### Table 4: Carryover by Story Size

| Size Bucket | Effort Range | Planned Count | Completed Count | Carried Over Count | Carryover Rate | Correlation |
|------------|-------------|--------------|-----------------|-------------------|----------------|------------|

Correlation: `Strong` (carryover rate >2× small bucket rate), `Moderate` (1.5–2×), `Weak` (<1.5×)

---

### Table 5: Carryover by Resource

| Resource | Planned ({Unit}) | Completed ({Unit}) | Carried Over ({Unit}) | Carryover Rate | Chronic Items | vs Team Avg | Flag |
|----------|------------------|--------------------|----------------------|----------------|---------------|------------|------|

Flag: 🔴 >2× team avg / 🟡 >1.5× team avg / 🟢 at or below team avg

---

### Table 6: Carryover by Epic

| Epic | Planned ({Unit}) | Completed ({Unit}) | Carried Over ({Unit}) | Carryover Rate | Chronic Items | vs Project Avg | Flag |
|------|------------------|--------------------|----------------------|----------------|---------------|---------------|------|

Flag: 🔴 >2× project avg / 🟡 >1.5× project avg / 🟢 at or below project avg

---

### Table 7: Mid-Sprint Scope Change

| Sprint | Original Planned ({Unit}) | Mid-Sprint Added ({Unit}) | Scope Change % | Added & Completed | Added & Carried Over | Carryover-Out Rate | Correlation |
|--------|--------------------------|--------------------------|----------------|-------------------|--------------------|-------------------| ------------|

Correlation: Does higher scope change correlate with higher carryover? `Positive` / `None` / `Inverse`

---

### Table 8: Carryover Chain Tracker

| Work Item ID | Title | {Effort Unit} | Sprint Path | Hops | Current State | Owner | Pattern |
|-------------|-------|---------------|-------------|------|---------------|-------|---------|

Sprint Path: `Sprint 1 → Sprint 2 → Sprint 3`
Pattern: Single Hop / Double Hop / Chronic

---

### Table 9: Planning Accuracy Assessment

| Sprint | Committed ({Unit}) | Completed ({Unit}) | Planning Accuracy | Commitment Health | Scope Change % | Scope Stability |
|--------|--------------------|--------------------|-------------------|-------------------|----------------|----------------|

Commitment Health: 🔴 Severe Overcommit / 🟡 Overcommit / 🟢 Healthy / 🔵 Under-planned
Scope Stability: 🔴 Excessive / 🟡 Notable / 🟢 Stable

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `HIGH_CARRYOVER_RATE` → "Average carryover rate of {%}% indicates systematic planning gaps. Reduce sprint commitment by 15–25% to match demonstrated completion capacity. Focus on completing fewer items rather than starting many."
- `WORSENING_CARRYOVER` → "Carryover rate has increased for {N} consecutive sprints. Investigate: are requirements getting more complex? Is the team losing capacity? Are mid-sprint additions disrupting focus?"
- `CHRONIC_SPILLOVER` → "{N} items have been carried across {threshold}+ sprints. Review each chronic item: split if too large, remove if deprioritized, escalate if blocked."
- `SEVERE_OVERCOMMIT` → "Sprint {name} had only {%}% planning accuracy. The team committed to significantly more than it can deliver. Calibrate commitment to 80% of demonstrated velocity."
- `EXCESSIVE_SCOPE_CHANGE` → "Sprint {name} had {%}% scope change after start. Establish a sprint scope freeze policy. Additions should go to the next sprint unless they are critical blockers."
- `MODERATE_CARRYOVER` → "Carryover rate of {%}% is within acceptable range but should be monitored. Target <10% for mature planning."
- `LARGE_ITEM_SPILLOVER` → "Large items ({size}+ {unit}) carry over at {%}% rate vs {%}% for small items. Enforce a story splitting policy: no item should exceed {recommended max} {unit}."
- `RESOURCE_CARRYOVER_HOTSPOT` → "{resource} has a carryover rate of {%}% vs team average of {%}%. Investigate: capacity issues, task complexity, or estimation gaps for this person."
- `EPIC_CARRYOVER_HOTSPOT` → "Epic '{name}' has a carryover rate of {%}% vs project average of {%}%. Requirements in this Epic may be unclear or dependencies unresolved."
- `SCOPE_DISRUPTION` → "Sprints with >15% mid-sprint additions show {correlation} correlation with higher carryover. Reduce mid-sprint scope changes to improve delivery predictability."
- `IMPROVING_TREND` → "Carryover rate has decreased for {N} consecutive sprints. Planning discipline is improving. Continue current practices."
- `EXCELLENT_PLANNING` → "Average carryover rate of {%}% indicates strong planning discipline. Team is consistently delivering on commitments."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\sprint-carryover-analysis.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall carryover health badge (🟢🟡🔴)
- Summary KPI cards: Sprints Analyzed | Avg Carryover Rate | Carryover Trend (with arrow) | Avg Planning Accuracy | Chronic Items Count | Unique Items Carried Over | Avg Scope Change %

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Size Bucket Filter**: Checkboxes — Small / Medium / Large / Extra Large. Default: all checked
- **Carryover Status Filter**: Checkboxes — Completed / Carried Over / Mid-Sprint Added / Chronic. Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Sprint Carryover Overview (Stacked Bar)**
- **Stacked bar chart**: X-axis = Sprint names (chronological), Y-axis = Effort ({unit})
  - Green segment = Completed effort
  - Red segment = Carried-over-out effort
  - Blue segment = Mid-sprint additions (completed)
  - Orange segment = Mid-sprint additions (carried over)
  - Tooltip showing: sprint name, category, effort, % of planned
- **Overlay line**: Carryover-out rate % per sprint (secondary Y-axis, dashed red line)
- **Reference band**: 10% (green threshold) and 25% (red threshold) horizontal lines
- Table below with columns from Table 1

**4. Section: Carryover Rate Trend**
- **Line chart**: X-axis = Sprints, Y-axis = Rate %
  - Solid red line = Carryover-out rate per sprint
  - Solid blue line = Planning accuracy per sprint
  - Dashed gray line = Average carryover rate
  - Shaded zones: Green (<10%), Yellow (10–25%), Red (>25%)
- **Trend annotation**: Arrow showing improving/worsening direction with magnitude
- Table below with columns from Table 2

**5. Section: Chronic Carryover Items**
- **Card layout**: One card per chronic item showing ID, title, owner, sprints carried, effort, current state
  - Cards sorted by sprints carried (highest first)
  - Color-coded borders: more sprints = darker red
  - Each card shows the sprint path (e.g., "Sprint 1 → Sprint 2 → Sprint 3 → Sprint 4")
- **Summary donut**: Chronic effort as % of total planned effort
- Table below with columns from Table 3

**6. Section: Carryover by Story Size**
- **Grouped bar chart**: Per size bucket — Planned (light) vs Carried Over (dark)
  - Carryover rate % as label above each group
- **Scatter plot**: Item effort (X) vs carryover probability (Y), showing correlation
- Table below with columns from Table 4

**7. Section: Carryover by Resource**
- **Horizontal bar chart**: Carryover rate per resource, sorted descending
  - Color-coded by flag (red/yellow/green)
  - Team average as vertical dashed line
- **Stacked bars per resource**: Completed vs Carried Over effort breakdown
- Table below with columns from Table 5

**8. Section: Carryover by Epic**
- **Horizontal bar chart**: Carryover rate per Epic, sorted descending
  - Color-coded by flag (red/yellow/green)
  - Project average as vertical dashed line
- **Donut chart**: Carried-over effort share by Epic
- Table below with columns from Table 6

**9. Section: Mid-Sprint Scope Changes**
- **Dual-axis chart**: X-axis = Sprint, Left Y = Scope change % (bars), Right Y = Carryover rate (line)
  - Shows correlation between scope changes and carryover
- **Scatter plot**: Scope change % (X) vs Carryover rate (Y) per sprint with trend line
- Table below with columns from Table 7

**10. Section: Carryover Chain Tracker**
- **Sankey/flow diagram** (or horizontal bar with sprint segments): Shows items flowing from sprint to sprint
  - Each item is a flow path from its first sprint to its current sprint
  - Width proportional to effort
  - Color by pattern (green = single hop, yellow = double hop, red = chronic)
- If Sankey is too complex, use a **horizontal timeline chart** with color-coded segments per item
- Table below with columns from Table 8

**11. Section: Planning Accuracy Dashboard**
- **Grouped bar chart**: Committed vs Completed per sprint (side-by-side bars)
  - Completion % as text label above each group
  - Red/yellow/green status indicator per sprint
- **Gauge chart**: Average planning accuracy with target zone (80–100% = green)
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
4. Show a "Showing X of Y items across N sprints" counter that updates with filters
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
- `sprintSummary`: per-sprint planned/completed/carriedOver/addedMidSprint with rates and ratings
- `carryoverTrend`: rates across sprints, trend direction, best/worst sprints
- `chronicItems`: array of chronic carryover item objects with sprint paths
- `sizeAnalysis`: per-bucket planned/carriedOver/rate with correlation
- `resourceAnalysis`: per-resource planned/completed/carriedOver/rate with flags
- `epicAnalysis`: per-epic planned/completed/carriedOver/rate with flags
- `scopeChanges`: per-sprint scope change metrics with carryover correlation
- `carryoverChains`: per-item sprint journey with hop count and pattern
- `planningAccuracy`: per-sprint commitment/completion/accuracy with health flags
- `riskFlags`: array of all detected risk flags with severity, detail, mitigation
- `risks`: array of risk assessment objects
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, chronic threshold

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data on items | Cannot perform carryover analysis; report error: "❌ Iteration Path required for carryover analysis" |
| Fewer than 2 sprints provided | Cannot detect carryover (need consecutive pairs); report error: "❌ Minimum 2 sprints required — carryover analysis needs consecutive sprint boundaries" |
| Revision history unavailable | Fall back to snapshot comparison: if same item ID appears in Sprint N (not Done) and Sprint N+1 → classify as carryover; log: "⚠️ Revision history unavailable — using snapshot comparison for carryover detection" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Empty sprint (no items) | Include sprint with zero values; log: "⚠️ Sprint '{name}' has no assigned items" |
| No Parent field on items | Cannot resolve Feature/Epic; log: "⚠️ No Parent links — Epic/Feature breakdown limited" |
| No AssignedTo on items | Fall back to parent's AssignedTo; if still empty, label "Unassigned"; log count |
| Epic IDs match no items | Report full analysis without Epic filter; log: "ℹ️ Specified Epic IDs matched no items — analyzing all items in sprints" |
| No mid-sprint additions detected | Report all items as Planned; log: "ℹ️ No mid-sprint additions detected — all items were pre-planned" |
| Sprint with 0 carryover | Include as data point (it's a healthy sprint); no warning needed |
| All items completed (0% carryover) | Report as 🟢 Excellent; log: "ℹ️ Perfect sprint — zero carryover" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Sprint list provided | {user-provided list} |
| Sprint pairs analyzed | {count} (carryover boundaries) |
| Completed sprints | {count} |
| Epic scope | {IDs or "All"} |
| Epics detected | {count} |
| Features detected | {count} |
| Total items analyzed | {count} |
| Effort field used | {field name} |
| Effort field population rate | {%} |
| Items with revision history | {%} |
| Items with Assigned To | {%} |
| Items with Parent link | {%} |
| Items with Iteration Path | {%} |
| Unique resources detected | {count} |
| Total planned effort | {sum} {unit} |
| Total carried-over effort | {sum} {unit} |
| Average carryover rate | {%} |
| Chronic items detected | {count} |
| Mid-sprint additions detected | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables, provide:

1. **Carryover Health** — Is the team's carryover rate within acceptable bounds? Quantify: "Average carryover rate of {%}% means approximately {X} {unit} of work spills each sprint. Target: <10%."
2. **Carryover Trend** — Is the team getting better or worse at planning? Quantify the direction and magnitude of change across the analyzed sprints.
3. **Chronic Items** — Highlight specific items stuck across multiple sprints. For each: recommend split, re-scope, remove, or escalate with reasoning.
4. **Size Correlation** — Do larger items carry over more frequently? Quantify: "Items >{X} {unit} carry over at {Y}% rate vs {Z}% for smaller items." Recommend a maximum story size.
5. **Resource Patterns** — Are specific people consistently carrying over work? Distinguish between capacity issues, estimation gaps, and complexity assignment.
6. **Epic Patterns** — Which Epics have the worst carryover? Correlate with requirement clarity, dependency complexity, or resource allocation gaps.
7. **Scope Discipline** — Are mid-sprint additions disrupting delivery? Quantify the correlation between scope change and carryover rate. Recommend a scope freeze policy if correlation is strong.
8. **Planning Calibration** — Based on demonstrated velocity and carryover patterns, recommend a specific commitment level (as % of capacity) for future sprints.
9. **Actionable Recommendations** — 3–5 specific, prioritized actions:
   - Story splitting policy (enforce max size based on observed carryover correlation)
   - Commitment calibration (reduce commitment to {X}% of demonstrated velocity)
   - Scope freeze enforcement (limit mid-sprint additions to {threshold})
   - Chronic item triage (specific items to split, remove, or escalate)
   - Estimation improvement (if planning accuracy is consistently low, suggest techniques)
