---
description: "Quality & Risk Analysis - Sprint Bug Trend & Hotspot Analysis: Process-agnostic bug creation/resolution tracking, severity trend analysis, area-path hotspot identification, root cause analysis, per-resource & per-Epic/Feature quality breakdown, and corrective action recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    QR-001-U
  Category:     Quality & Risk Analysis
  Tags:         bug-trend, quality, severity, hotspot, MTTR, RCA, root-cause, resource, epic, feature, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Quality & Risk Analysis — Sprint Bug Trend & Hotspot Analysis

## Category
Quality & Risk Analysis

## Purpose
Provide a consolidated, **process-agnostic** analysis of bug creation and resolution trends across sprints, track severity distribution and aging, identify **area-path hotspots** with the highest defect density, calculate **Mean Time to Resolve (MTTR)** by severity, perform **Root Cause Analysis (RCA)** on closed bugs, break down quality metrics **per resource**, **per Epic**, and **per Feature**, and surface actionable **corrective actions** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure and map bugs to Epics/Features
- **No state name assumptions** — maps bug states to normalized categories dynamically
- **No severity field assumptions** — detects severity/priority field naming at runtime
- **Multi-dimensional breakdown** — analyzes bugs across resource, Epic, Feature, and area-path dimensions
- **Adaptive RCA field detection** — discovers Root Cause and Sub-Root Cause fields dynamically from the project schema
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. Minimum 2 sprints recommended for trend analysis. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if previously mentioned):
> Please provide the **sprints to analyze** for Bug Trend & Hotspot Analysis.
> List the sprint names separated by commas (minimum 2 for trend analysis).
> Example: `Sprint 1, Sprint 2, Sprint 3, Sprint 4`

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

#### Step 1.1: Detect Bug Work Item Type & Fields

Retrieve a sample of work items from the project to discover:
- The **Bug work item type** name (usually "Bug" but may differ in custom templates)
- Available fields on the Bug type, specifically:
  - **Severity field** — commonly `Severity` (values like `1 - Critical`, `2 - High`, `3 - Medium`, `4 - Low`)
  - **Priority field** — commonly `Priority` (values like `1`, `2`, `3`, `4`)
  - **Area Path** — for component/module classification
  - **Tags** — for additional classification
  - **Created Date** — when the bug was filed
  - **Closed Date** — when the bug was resolved/closed
  - **Resolved Date** — if available, when the bug was moved to resolved state
  - **Changed Date** — last modification timestamp
  - **Assigned To** — bug owner
  - **Parent** — for Epic/Feature ancestry mapping
  - **Root Cause** — the primary root cause category (e.g., `Code Defect`, `Design Issue`, `Requirements Gap`, `Configuration Error`, `Data Issue`, `Third Party`). Field name varies by template — commonly `Root Cause`, `RootCause`, `Microsoft.VSTS.Common.RootCause`, or a custom field.
  - **Sub-Root Cause** — the secondary/detailed root cause classification  Field name varies — commonly `Sub Root Cause`, `SubRootCause`, or a custom field.

If the project uses a custom bug type name, detect it from the sample and use throughout.

#### Step 1.1b: Detect Root Cause Fields

From the sampled bug work items, identify root cause fields:
1. Check for fields matching these patterns (case-insensitive): `Root Cause`, `RootCause`, `Root_Cause`, `Microsoft.VSTS.Common.RootCause`, or any custom field containing "root" and "cause" in its name or reference.
2. Check for sub-root cause fields: `Sub Root Cause`, `SubRootCause`, `Sub_Root_Cause`, or any custom field containing "sub" and "root" and "cause".
3. Collect distinct values from each detected field to understand the RCA taxonomy.
4. If no root cause field is found, log: "⚠️ No Root Cause field detected — RCA analysis will be skipped".
5. Record population rate: what percentage of closed bugs have the Root Cause field populated?

Record findings as `CONFIG.rootCauseField`, `CONFIG.subRootCauseField`, and `CONFIG.rcaPopulationRate`.

#### Step 1.2: Detect Severity Model

Sample bug work items and collect distinct values from the severity field.

Normalize severity into 4 tiers:

| Tier | Matching Values (case-insensitive) |
|------|-----------------------------------|
| **Sev 1 — Critical** | `1 - Critical`, `Critical`, `1`, `Sev1` |
| **Sev 2 — High** | `2 - High`, `High`, `2`, `Sev2` |
| **Sev 3 — Medium** | `3 - Medium`, `Medium`, `3`, `Sev3` |
| **Sev 4 — Low** | `4 - Low`, `Low`, `4`, `Sev4` |

If severity field is not populated, fall back to Priority field with the same tier logic. If neither is populated, classify all bugs as "Unclassified" and log a warning.

#### Step 1.3: Detect State Model

Collect distinct State values observed on bug work items.

Normalize all states into 4 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **New** | New, Proposed, Open, Approved |
| **Active** | Active, Committed, In Progress, Development, Investigation |
| **Resolved** | Resolved, Fixed, Testing, Ready for Test, Verified |
| **Closed** | Closed, Done, Completed, Removed |

Log any unmapped states as warnings.

#### Step 1.4: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path (e.g., `Sprint 1` → `ProjectName\Sprint 1`).

Compute sprint duration in days from the date ranges. Classify sprints as completed (end date < today), in-progress (start ≤ today ≤ end), or future (start > today).

#### Step 1.5: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  bugType: "{detected bug type name}",
  severityField: "{detected field name}",
  severityMapping: {
    sev1: ["{matched values}"],
    sev2: ["{matched values}"],
    sev3: ["{matched values}"],
    sev4: ["{matched values}"]
  },
  stateMapping: {
    new: ["{matched states}"],
    active: ["{matched states}"],
    resolved: ["{matched states}"],
    closed: ["{matched states}"]
  },
  iterationScope: ["{resolved iteration paths}"],
  sprintDurationDays: {14},
  completedSprints: {count},
  currentSprint: "{name or null}",
  futureSprints: {count},
  areaPathsDetected: {count},
  rootCauseField: "{detected field name or null}",
  subRootCauseField: "{detected field name or null}",
  rcaPopulationRate: "{%} of closed bugs"
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve Bug Work Items

Query all bug work items from the project that were **created within the date range** covered by the user-specified `iterationScope` (from the earliest sprint start date to the latest sprint end date). Also include bugs that were **closed/resolved within this date range** regardless of when they were created, to capture resolution activity.

Order results by work item ID ascending.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for bugs in the project within the target date range, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns fewer results than the page size.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — bug description
- State — current state
- Severity/Priority — severity classification
- Area Path — component/module
- Iteration Path — sprint assignment
- Created Date — when filed
- Closed Date — when resolved (if applicable)
- Resolved Date — when moved to resolved (if applicable)
- Changed Date — last update
- Assigned To — current owner
- Tags — for additional classification
- Parent — for Epic/Feature ancestry
- Root Cause — primary root cause category (if detected in Phase 1)
- Sub-Root Cause — detailed root cause classification (if detected in Phase 1)

#### Step 2.2: Classify Each Bug

For each bug work item, derive:
- **Created Sprint** — map Created Date to the sprint whose date range contains it
- **Resolved Sprint** — map Closed Date (or Resolved Date) to the sprint whose date range contains it (null if still open)
- **Severity Tier** — normalize using the mapping from Step 1.2
- **State Category** — normalize using the mapping from Step 1.3
- **Age (Days)** — days from Created Date to Closed Date (if closed), or from Created Date to today (if still open)
- **Resolution Time (Days)** — days from Created Date to Closed Date (null if still open)

#### Step 2.3: Map Dimensional Attributes

For each bug, resolve:
- **Sprint** — from the Iteration Path field (for sprint-assigned analysis)
- **Area Path Component** — extract the leaf-level area path segment as the "component" name
- **Epic** — walk up the Parent field chain to the top-level ancestor. Cache all parent lookups to avoid redundant calls. If the Parent field is empty or leads to a different project, label as "Unknown Epic"
- **Feature** — the mid-level ancestor (if present)
- **Assignee** — from AssignedTo field. If empty, label as "Unassigned"

#### Step 2.4: Build Dataset

Build a dataset of `{bugId, title, sprint, createdSprint, resolvedSprint, severity, stateCategory, areaPath, component, epic, feature, assignee, rootCause, subRootCause, ageDays, resolutionDays, createdDate, closedDate, tags}` records for multi-dimensional analysis.

---

### PHASE 3: Bug Trend Analysis

#### Analysis 3.1: Bug Creation vs Resolution Trend

For each sprint in the `iterationScope`:

| Metric | Formula |
|--------|---------|
| **Bugs Created** | Count of bugs where Created Date falls within the sprint date range |
| **Bugs Resolved** | Count of bugs where Closed/Resolved Date falls within the sprint date range |
| **Net Change** | Created − Resolved |
| **Cumulative Open** | Running total of net change across sprints (starting from open bug count at the beginning of the first sprint) |

#### Analysis 3.2: Bug Trend Classification

Assess the overall bug debt trajectory:

| Condition | Trend | Indicator |
|-----------|-------|-----------|
| Net Change positive for ≥3 consecutive sprints | **Growing Bug Debt** | 🔴 Critical |
| Net Change alternating positive/negative | **Unstable** | 🟡 Warning |
| Net Change near zero (±10% of average created) | **Stable** | 🟡 Neutral |
| Net Change negative for ≥2 consecutive sprints | **Reducing Debt** | 🟢 Healthy |

#### Analysis 3.3: Bug Velocity

Calculate bug resolution velocity:
- **Average Resolution Rate** — mean bugs resolved per sprint
- **Resolution Rate Trend** — increasing, stable, or decreasing (compare last half vs first half of sprints)
- **Bug Creation Rate** — mean bugs created per sprint
- **Creation Rate Trend** — increasing, stable, or decreasing
- **Net Burn Rate** — if resolution > creation, how many sprints to clear current backlog?

---

### PHASE 4: Severity & Aging Analysis

#### Analysis 4.1: Severity Distribution (Current Open Bugs)

For all currently open bugs (state ≠ Closed/Done):

| Metric | Per Severity Tier |
|--------|------------------|
| **Open Count** | Count of open bugs |
| **% of Total** | (Open Count / Total Open) × 100 |
| **Average Age (Days)** | Mean age of open bugs in this tier |
| **Max Age (Days)** | Oldest open bug in this tier |
| **Age Risk** | Sev 1 open >2 days = 🔴, Sev 2 open >7 days = 🟡 |

Flag any open **Sev 1 — Critical** bugs as requiring **immediate attention** regardless of age.

#### Analysis 4.2: Mean Time to Resolve (MTTR)

For bugs resolved within the analysis window, calculate MTTR by severity:

| Severity | Target MTTR | Calculation |
|----------|-------------|-------------|
| Sev 1 — Critical | ≤ 2 days | Mean resolution time for resolved Sev 1 bugs |
| Sev 2 — High | ≤ 5 days | Mean resolution time for resolved Sev 2 bugs |
| Sev 3 — Medium | ≤ 10 days | Mean resolution time for resolved Sev 3 bugs |
| Sev 4 — Low | ≤ 30 days | Mean resolution time for resolved Sev 4 bugs |

MTTR status:
- Within target → 🟢 On Target
- 1–2× target → 🟡 Exceeding
- >2× target → 🔴 Critical

If the project does not have established MTTR targets, use the defaults above and note them as suggested benchmarks.

#### Analysis 4.3: Severity Trend per Sprint

Track how severity distribution changes across sprints:
- Is the proportion of Sev 1/2 bugs increasing? → quality regression signal
- Is Sev 3/4 proportion growing while total decreasing? → healthy sign (less severe bugs remaining)

---

### PHASE 5: Hotspot & Risk Assessment

#### Analysis 5.1: Area Path Hotspot Analysis

Group bugs by Area Path (component) and calculate:

| Metric | Formula |
|--------|---------|
| **Total Bugs** | Count of all bugs for this component |
| **Open Bugs** | Count of currently open bugs |
| **Sev 1+2 Count** | Count of Critical + High severity bugs |
| **MTTR (Avg Days)** | Average resolution time for bugs in this component |
| **Defect Density Score** | Weighted score: (Sev1 × 4) + (Sev2 × 3) + (Sev3 × 2) + (Sev4 × 1) |
| **Risk Level** | Based on defect density score thresholds (top 20% = 🔴, middle 40% = 🟡, bottom 40% = 🟢) |

Sort components by Defect Density Score descending to surface the highest-risk areas.

#### Analysis 5.2: Per-Resource Bug Analysis

For each resource (assignee), calculate per-sprint metrics:

| Metric | Formula |
|--------|--------|
| **Open Bugs** | Count of currently open bugs assigned to this resource |
| **Sev 1+2 Count** | Count of Critical + High severity open bugs assigned |
| **Bugs Created (per Sprint)** | Bugs created and assigned to this resource per sprint |
| **Bugs Resolved (per Sprint)** | Bugs resolved by this resource per sprint |
| **Resolution Rate** | Average bugs resolved per sprint |
| **Personal MTTR** | Average resolution time for bugs resolved by this resource |
| **Average Bug Age** | Mean age of currently open bugs assigned |
| **% of Team Bug Load** | (Resource open bugs / Total open bugs) × 100 |
| **Overload Flag** | If resource holds >40% of open Sev 1+2 bugs → concentration risk |
| **Resolution Trend** | Increasing, stable, or decreasing resolution rate across sprints |

#### Analysis 5.3: Per-Epic Bug Distribution

Map bugs to their parent Epic hierarchy and calculate:

| Metric | Formula |
|--------|--------|
| **Total Bugs** | Count of all bugs mapped to this Epic |
| **Open Bugs** | Count of currently open bugs for this Epic |
| **Sev 1+2 Count** | Critical + High severity bugs for this Epic |
| **Bugs Created per Sprint** | Creation trend across sprints for this Epic |
| **Bugs Resolved per Sprint** | Resolution trend across sprints for this Epic |
| **Bug Debt Trend** | Is this Epic's bug backlog growing, stable, or shrinking? |
| **MTTR (Avg)** | Average resolution time for bugs in this Epic |
| **Bug Density** | Bugs relative to Epic's total work item count (if available) |

Identify Epics with disproportionately high bug counts relative to their size.

#### Analysis 5.4: Per-Feature Bug Distribution

For each Feature (mid-level ancestor), calculate:

| Metric | Formula |
|--------|--------|
| **Total Bugs** | Count of all bugs mapped to this Feature |
| **Open Bugs** | Currently open bugs for this Feature |
| **Sev 1+2 Count** | Critical + High severity bugs |
| **MTTR (Avg)** | Average resolution time |
| **Defect Density Score** | Weighted severity score: (Sev1 × 4) + (Sev2 × 3) + (Sev3 × 2) + (Sev4 × 1) |
| **Parent Epic** | The Epic this Feature belongs to |

Sort Features by Defect Density Score descending. Cross-reference with Area Path hotspots to identify Features that are both functionally and structurally problematic.

#### Analysis 5.5: Resource × Epic Cross-Analysis

Build a matrix of Resource (rows) × Epic (columns) showing bug count in each cell:
- Identify which resources are handling bugs for which Epics
- Flag resources working bugs across **4+ Epics** as context-switching risk
- Flag Epics where all bugs are assigned to a single resource as **bus factor risk**
- Highlight cells with Sev 1+2 concentration

#### Analysis 5.6: Risk Indicators

Evaluate across the analysis window:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Open Sev 1 bugs exist | 🔴 Critical | `CRITICAL_BUGS_OPEN` |
| 2 | Bug backlog growing for 3+ consecutive sprints | 🔴 Critical | `GROWING_BUG_DEBT` |
| 3 | Single Epic has >40% of all Sev 1+2 bugs | 🔴 Critical | `EPIC_QUALITY_CRISIS` |
| 4 | MTTR for Sev 1 exceeds 2× target | 🔴 Critical | `SLOW_CRITICAL_RESOLUTION` |
| 5 | Single component has >30% of all bugs | 🟡 At Risk | `HOTSPOT_CONCENTRATION` |
| 6 | Average MTTR increasing across sprints | 🟡 At Risk | `SLOWING_RESOLUTION` |
| 7 | Bug creation rate increasing for 3+ sprints | 🟡 At Risk | `CREATION_RATE_RISING` |
| 8 | One assignee holds >40% of Sev 1+2 bugs | 🟡 At Risk | `ASSIGNEE_OVERLOAD` |
| 9 | Bug backlog shrinking + MTTR within targets | 🟢 Healthy | `QUALITY_IMPROVING` |
| 10 | No open Sev 1 + MTTR within targets + debt shrinking | 🟢 Healthy | `QUALITY_HEALTHY` |

Assign the **highest severity** flag if multiple conditions match. List all active flags.

---

### PHASE 6: Root Cause Analysis (RCA)

**Scope:** Perform RCA only on **closed/resolved bugs** that have the Root Cause field populated. If `CONFIG.rootCauseField` is null, skip this entire phase and log: "ℹ️ No Root Cause field detected — RCA phase skipped".

#### Analysis 6.1: Root Cause Distribution (Overall)

Aggregate closed bugs by Root Cause value:

| Metric | Formula |
|--------|--------|
| **Bug Count** | Count of closed bugs with this Root Cause |
| **% of Total** | (Count / Total closed bugs with RCA) × 100 |
| **Avg Resolution Time** | Mean resolution days for bugs with this Root Cause |
| **Sev 1+2 Count** | Critical + High severity bugs with this Root Cause |
| **Top Sub-Root Cause** | Most frequent Sub-Root Cause within this category (if Sub-Root Cause field exists) |

Sort by bug count descending. Identify the **top 3 root causes** contributing to the majority of defects.

#### Analysis 6.2: Root Cause by Sprint

For each sprint, show the distribution of root causes among bugs resolved in that sprint:
- Track whether specific root causes are increasing or decreasing across sprints
- Flag root causes that are **growing** — these indicate systemic issues not being addressed
- Flag root causes that are **shrinking** — these indicate successful corrective actions

#### Analysis 6.3: Root Cause by Epic

For each Epic, aggregate root causes of its closed bugs:
- Which root causes dominate each Epic?
- Do different Epics have different root cause profiles? (e.g., one Epic dominated by "Requirements Gap" while another by "Code Defect")
- Flag Epics where a single root cause represents >60% of their bugs — indicates a focused improvement opportunity

#### Analysis 6.4: Root Cause by Feature

For each Feature, aggregate root causes:
- Identify Features where root causes are structurally concentrated
- Cross-reference with Feature defect density to identify Features that are both high-density and dominated by a specific root cause

#### Analysis 6.5: Root Cause by Area Path

For each Area Path (component), aggregate root causes:
- Do specific components have dominant root cause patterns? (e.g., a module with mostly "Design Issue" bugs may need architectural review)
- Cross-reference with hotspot analysis to prioritize corrective actions by component

#### Analysis 6.6: Root Cause by Resource

For each resource (assignee who resolved the bug), aggregate root causes:
- Which root causes does each resource typically resolve?
- Identify resource expertise patterns (e.g., one resource resolves most "Data Issue" bugs)
- Flag if a specific root cause is only resolved by a single resource — knowledge concentration risk

#### Analysis 6.7: Sub-Root Cause Drill-Down

If `CONFIG.subRootCauseField` is not null:
- For each Root Cause category, list the Sub-Root Cause breakdown
- Identify the most frequent Sub-Root Causes overall
- Track Sub-Root Cause trends across sprints
- This provides the actionable detail needed for targeted process improvements

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Bug Work Item Type | {detected type} |
| Severity Field | {field name} |
| State Mapping | New: [...] / Active: [...] / Resolved: [...] / Closed: [...] |
| Iteration Scope | {user-provided sprint list} |
| Sprints Analyzed | {count} ({date range}) |
| Root Cause Field | {field name or "Not detected"} |
| Sub-Root Cause Field | {field name or "Not detected"} |
| RCA Population Rate | {%} of closed bugs |
| Area Paths Detected | {count} |
| Total Bugs in Scope | {count} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Sprint Bug Trend

| Sprint | Status | Created | Resolved | Net Change | Cumulative Open | Sev 1+2 Created | Bug Debt Trend |
|--------|--------|---------|----------|-----------|-----------------|---------|-----------|---------------|

Column definitions:
- Status: PAST / CURRENT / FUTURE
- Net Change: positive (🔴 growing) / zero (🟡 stable) / negative (🟢 shrinking)
- Bug Debt Trend: ↑ Growing / → Stable / ↓ Shrinking

---

### Table 2: Severity Distribution (Current Open Bugs)

| Severity | Open Count | % of Total | Avg Age (Days) | Max Age (Days) | Age Risk |
|----------|-----------|-----------|----------------|----------------|----------|

Age Risk: 🟢 Within norm / 🟡 Aging / 🔴 Critical aging

---

### Table 3: Mean Time to Resolve (MTTR)

| Severity | Bugs Resolved | Avg MTTR (Days) | Median MTTR (Days) | Target (Days) | Variance | Status |
|----------|--------------|-----------------|--------------------|--------------|---------:|--------|

Status: 🟢 On Target / 🟡 Exceeding / 🔴 Critical

---

### Table 4: Area Path Hotspots

| Component / Area Path | Total Bugs | Open | Sev 1+2 | MTTR (Avg Days) | Defect Density Score | Risk Level |
|-----------------------|-----------|------|---------|---------|---------------------|-----------|

Sorted by Defect Density Score descending. Top 3 flagged as primary hotspots.

---

### Table 5: Per-Resource Bug Distribution

| Resource | Open Bugs | Sev 1+2 | Avg Age (Days) | Resolved (Total) | Resolution Rate/Sprint | Personal MTTR (Days) | % of Team Load | Load Flag |
|----------|----------|---------|----------------|------------------|----------------------|---------------------|---------------|----------|

Load Flag: 🟢 Balanced / 🟡 Heavy / 🔴 Overloaded

---

### Table 6: Per-Resource Sprint Breakdown

| Resource | Sprint 1 Created | Sprint 1 Resolved | Sprint 2 Created | Sprint 2 Resolved | ... | Resolution Trend |
|----------|-----------------|-------------------|-----------------|-------------------|-----|------------------|

Trend: ↗ Increasing / → Stable / ↘ Decreasing

---

### Table 7: Per-Epic Bug Distribution

| Epic | Total Bugs | Open | Sev 1+2 | MTTR (Avg Days) | Bug Debt Trend | Bug Density | Risk |
|------|-----------|------|---------|-----------------|----------------|-------------|------|

Bug Density = Bugs relative to the Epic's total work item count (if available). Otherwise, raw count ranking.
Bug Debt Trend: ↑ Growing / → Stable / ↓ Shrinking

---

### Table 8: Per-Feature Bug Distribution

| Feature | Parent Epic | Total Bugs | Open | Sev 1+2 | MTTR (Avg Days) | Defect Density Score | Risk |
|---------|------------|-----------|------|---------|-----------------|---------------------|------|

Sorted by Defect Density Score descending. Top 5 flagged as primary hotspot Features.

---

### Table 9: Resource × Epic Bug Matrix

| Resource | Epic A | Epic B | Epic C | ... | Total | # Epics | Breadth |
|----------|--------|--------|--------|-----|-------|---------|---------|

Breadth: `Specialist` (1 Epic) / `Balanced` (2–3) / `Spread Thin` (4+) ⚠️
Cell values show total bug count. Bold cells where Sev 1+2 bugs exist.

---

### Table 10: Root Cause Distribution (Closed Bugs)

| Root Cause | Bug Count | % of Total | Avg Resolution (Days) | Sev 1+2 | Top Sub-Root Cause | Trend |
|-----------|----------|-----------|----------------------|---------|-------------------|-------|

If Root Cause field not detected → display note: "ℹ️ Root Cause field not available — RCA analysis skipped"
Trend: ↑ Increasing / → Stable / ↓ Decreasing across sprints

---

### Table 11: Root Cause by Sprint

| Sprint | Root Cause A | Root Cause B | Root Cause C | ... | Total Resolved with RCA |
|--------|-------------|-------------|-------------|-----|------------------------|

Cell values show count of bugs resolved with that root cause in that sprint. Highlight cells with growing root causes in amber.

---

### Table 12: Root Cause by Epic

| Epic | Dominant Root Cause | Its % | Root Cause B | Root Cause C | ... | Total with RCA | Concentration Flag |
|------|--------------------|----|-------------|-------------|-----|---------------|-------------------|

Concentration Flag: ⚠️ if single root cause >60% of Epic's bugs

---

### Table 13: Root Cause by Area Path

| Component / Area Path | Dominant Root Cause | Its % | Total with RCA | Corrective Focus |
|-----------------------|--------------------|----|---------------|------------------|

Corrective Focus: Suggested action based on dominant root cause (e.g., "Code Defect" → code review, "Requirements Gap" → requirements review, "Design Issue" → architecture review)

---

### Table 14: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `CRITICAL_BUGS_OPEN` → "Immediately triage and assign open Sev 1 bugs. Escalate if blocked."
- `GROWING_BUG_DEBT` → "Resolution rate is below creation rate. Dedicate capacity to bug fixing or reduce scope."
- `EPIC_QUALITY_CRISIS` → "Prioritize quality improvement for the affected Epic. Schedule code review, add test automation, and consider dedicated bug-fix sprints."
- `SLOW_CRITICAL_RESOLUTION` → "Investigate Sev 1 resolution bottlenecks. Establish war-room process for critical bugs."
- `HOTSPOT_CONCENTRATION` → "Schedule focused code review and refactoring for the hotspot component. Add targeted test automation."
- `SLOWING_RESOLUTION` → "Investigate if bugs are becoming more complex or if team capacity is constrained."
- `CREATION_RATE_RISING` → "Investigate root cause of increasing bug creation. Review recent code changes, deployment frequency, and new feature complexity."
- `ASSIGNEE_OVERLOAD` → "Redistribute Sev 1+2 bugs across team members. Cross-train on hotspot areas."
- `QUALITY_IMPROVING` → "Maintain current practices. Consider raising quality bar or reducing bug fix allocation."
- `QUALITY_HEALTHY` → "Quality metrics are healthy. Document and share best practices across teams."
- `RCA_CONCENTRATION` → "A single root cause dominates defects. Implement targeted corrective action for that root cause category."
- `RCA_NOT_POPULATED` → "Root cause data is incomplete. Enforce RCA completion as part of bug closure workflow."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\bug-trend-analysis.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date, overall quality health badge (🟢🟡🔴)
- Summary KPI cards: Sprints Analyzed | Total Bugs | Open Bugs | Open Sev 1+2 | Avg MTTR | Bug Debt Trend (with arrow) | Quality Health Rating

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Severity Filter**: Checkboxes — Sev 1 / Sev 2 / Sev 3 / Sev 4. Default: all checked
- **Component Filter**: Multi-select dropdown — filter by area path/component. Default: all selected
- **Assignee Filter**: Multi-select dropdown — filter by bug assignee. Default: all selected
- **Root Cause Filter**: Multi-select dropdown — filter by root cause value. Default: all selected. Only shown if Root Cause field was detected.

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Bug Creation vs Resolution Trend**
- **Dual-axis chart**: Bar chart (Created=blue bars, Resolved=green bars) with line overlay (Cumulative Open=red line)
- X-axis = sprints, Left Y-axis = count (bars), Right Y-axis = cumulative count (line)
- Tooltip on hover showing exact created, resolved, net change, and cumulative values
- Table below with columns from Table 1

**4. Section: Severity Distribution**
- **Donut chart**: Sev 1 (red), Sev 2 (orange), Sev 3 (yellow), Sev 4 (green) — center text shows total open count
- **Grouped bar chart**: severity distribution per sprint (shows if quality is improving or regressing)
- Table below with columns from Table 2

**5. Section: MTTR Analysis**
- **Horizontal bar chart**: Actual MTTR vs Target per severity tier with color-coded variance
- **Line chart**: MTTR trend across sprints (is resolution getting faster or slower?)
- Table below with columns from Table 3

**6. Section: Area Path Hotspot Map**
- **Treemap chart**: area-path components sized by total bug count, colored by defect density (green→yellow→red gradient)
- **Heatmap table**: Components (rows) × Severity (columns), cell color by count intensity
- Table below with columns from Table 4

**7. Section: Per-Resource Bug Analysis**
- **Horizontal stacked bar**: bugs per resource segmented by severity
- **Line chart**: per-resource resolution rate trend across sprints
- Highlight resources exceeding overload threshold
- Tables below with columns from Tables 5 and 6

**8. Section: Per-Epic Bug Distribution**
- **Stacked bar chart**: bug count per Epic broken down by severity
- **Grouped bar chart**: bugs created vs resolved per Epic per sprint (shows quality trajectory per Epic)
- Shows which functional areas carry the most defect risk
- Table below with columns from Table 7

**9. Section: Per-Feature Bug Distribution**
- **Treemap**: Features sized by total bug count, colored by defect density (green→yellow→red)
- Cross-reference with Area Path hotspots for structural overlap
- Table below with columns from Table 8

**10. Section: Resource × Epic Matrix**
- **Heatmap grid**: Resources (rows) × Epics (columns), cell intensity by bug count
- Highlight bus-factor risks (single resource per Epic) and context-switching risks (4+ Epics per resource)
- Table below with columns from Table 9

**11. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 14

**12. Section: Root Cause Analysis**
- **Donut chart**: Root Cause distribution (top 5 categories + "Other") for all closed bugs with RCA data
- **Stacked bar chart**: Root Cause distribution per sprint — shows whether specific causes are trending up or down
- **Grouped bar chart**: Root Cause by Epic — shows which Epics are dominated by which root causes
- **Heatmap table**: Area Path (rows) × Root Cause (columns) — cell intensity by bug count
- If Sub-Root Cause available: expandable drill-down within each Root Cause category
- Tables below with columns from Tables 10, 11, 12, and 13
- If Root Cause field not detected, show info banner: "Root Cause field not detected — RCA analysis unavailable"

**13. Section: Key Insights & Corrective Actions**
- Styled insight cards with severity-based coloring (red = critical, amber = warning, green = positive)
- Each card shows: title, description, supporting data, recommended corrective action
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
- `sprints`: array of sprint objects with created, resolved, net, cumulative counts, sev1+2 created
- `severity`: open bug severity distribution with aging metrics
- `mttr`: per-severity resolution time metrics with targets and trends
- `hotspots`: array of area-path objects with bug counts, density scores, risk levels
- `resources`: array of resource objects with bug counts, severity split, resolution rates, personal MTTR, per-sprint breakdown
- `features`: array of feature objects with bug counts, severity breakdown, defect density scores
- `epics`: array of epic objects with bug counts and severity breakdown
- `rca`: root cause analysis data — overall distribution, per-sprint breakdown, per-epic breakdown, per-area-path breakdown, sub-root-cause drill-down
- `risks`: array of risk factor objects with status, details, recommendations
- `insights`: array of insight objects with type, severity, description, corrective action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, analysis window dates

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No bugs found in scope | Report empty analysis; log: "ℹ️ No bugs found in the specified iteration scope" |
| Severity field not populated | Fall back to Priority field; if also empty, classify as "Unclassified"; log: "⚠️ No severity data — using Priority as fallback" |
| No Area Path data | Skip hotspot analysis; log: "⚠️ No Area Path data — hotspot analysis unavailable" |
| No Feature-level ancestors found | Skip per-Feature analysis; log: "⚠️ No Feature-level hierarchy — per-Feature analysis unavailable" |
| No Closed Date on resolved bugs | Use Changed Date as approximation for resolution time; log: "⚠️ No Closed Date — using Changed Date for MTTR calculation" |
| Fewer than 2 sprints | Disable trend analysis; show snapshot only; log: "⚠️ Single sprint — trend analysis requires ≥2 sprints" |
| Unknown/unmapped states | Classify as "New" by default; log: "⚠️ Unmapped state '{state}' treated as New" |
| No Parent field on bugs | Skip Epic/Feature mapping; log: "⚠️ No Parent links — per-Epic analysis unavailable" |
| Root Cause field not detected | Skip PHASE 6 entirely; log: "⚠️ No Root Cause field detected — RCA analysis skipped" |
| Root Cause field detected but <30% populated | Run RCA with available data; log: "⚠️ Root Cause populated on only {%} of closed bugs — RCA results may be incomplete" |
| Sub-Root Cause field not detected | Run RCA without sub-root-cause drill-down; log: "ℹ️ No Sub-Root Cause field — drill-down unavailable" |
| Empty sprint (no bugs created or resolved) | Include sprint row with zero values; log: "⚠️ Sprint '{name}' has no bug activity" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope requested | {user-provided list} |
| Completed sprints (with data) | {count} |
| Total bugs analyzed | {count} |
| Open bugs (current) | {count} |
| Resolved bugs (in scope) | {count} |
| Severity field used | {field name} |
| Severity population rate | {%} |
| Bugs with Area Path | {%} |
| Bugs with Assigned To | {%} |
| Bugs with Parent link | {%} |
| Unique features with bugs | {count} |
| Root Cause field | {field name or "Not detected"} |
| Root Cause population rate (closed bugs) | {%} |
| Sub-Root Cause field | {field name or "Not detected"} |
| Distinct root cause values | {count} |
| Distinct sub-root cause values | {count or "N/A"} |
| Unique area paths/components | {count} |
| Unique assignees | {count} |
| Unique epics with bugs | {count} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Corrective Actions

After all tables, provide:

1. **Bug Debt Trend** — Is the bug backlog growing, stable, or shrinking? Include magnitude and velocity differential.
2. **Quality Regression Signals** — Are Sev 1+2 bugs increasing? Is severity distribution shifting worse?
3. **Per-Epic Quality Risk** — Which Epics carry disproportionate bug counts? Are specific Epics trending worse?
4. **Hotspot Components** — Which area paths need focused testing, code review, or refactoring? Rank by defect density.
5. **MTTR Performance** — Are critical bugs being resolved within targets? Is resolution speed improving or degrading?
6. **Assignee Load Balance** — Is bug resolution effort concentrated on too few people?
7. **Feature-Level Hotspots** — Which Features have the highest defect density? Cross-reference with Area Path hotspots.
8. **Resource × Epic Concentration** — Are bug-fixing responsibilities well-distributed, or are there bus-factor and context-switching risks?
9. **Root Cause Patterns** — What are the top root causes driving defects? Are specific root causes growing or shrinking? Do different Epics/components have different root cause profiles?
10. **RCA-Driven Corrective Focus** — Based on dominant root causes per component and Epic, what targeted interventions will have the highest impact? (e.g., "Code Defect" dominant → improve code review; "Requirements Gap" dominant → strengthen requirements gathering; "Design Issue" dominant → invest in architecture review)
11. **Actionable Corrective Actions** — 3–5 specific, prioritized actions:
   - Test coverage improvement (which components and Features need more automated tests)
   - Code quality initiatives (refactoring candidates based on hotspot and Feature-level data)
   - Resource rebalancing (redistribute bug load across team members, cross-train on hotspot areas)
   - Capacity allocation (whether to dedicate sprint capacity for bug fixing, which Epics need it most)
   - Prevention strategies (static analysis, code review focus areas for high-density Features, shift-left testing)
   - Root-cause-driven improvements (targeted process changes based on dominant RCA categories per component/Epic)
