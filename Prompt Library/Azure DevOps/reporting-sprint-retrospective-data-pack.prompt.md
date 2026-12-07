---
description: "Reporting & Visualization - Sprint Retrospective Data Pack: Process-agnostic, data-driven retrospective summary with delivery metrics, quality indicators, team performance breakdown, anomaly detection, and corrective action recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RV-001-U
  Category:     Reporting & Visualization
  Tags:         retrospective, sprint-review, delivery, quality, team-performance, scorecard, anomaly, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Reporting & Visualization — Sprint Retrospective Data Pack

## Category
Reporting & Visualization

## Purpose
Generate a comprehensive, **process-agnostic** sprint retrospective data pack covering delivery metrics (velocity, commitment accuracy, scope change), quality indicators (bug creation/resolution, severity distribution, MTTR), team performance (per-resource contribution, capacity utilization, estimation accuracy), anomaly detection, and actionable improvement recommendations — across **any Azure DevOps process template** without requiring structural changes. The pack provides sprint-level analysis with historical comparison context, ready for use in sprint retrospective and review meetings.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **Adaptive capacity detection** — discovers team capacity configuration at runtime
- **Multi-dimensional breakdown** — analyzes delivery, quality, and performance across resource, Epic, and component dimensions
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). The **last chronological sprint** is the primary review target; earlier sprints provide historical comparison context. User must explicitly provide this value every time. Minimum 2 sprints recommended for meaningful comparison. |

### Optional (with smart defaults)

*No optional parameters for this prompt.*

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints for this retrospective data pack**.
> List the sprint names separated by commas. The **most recent sprint** will be the primary review target; earlier sprints provide historical comparison.
> Minimum 2 sprints recommended for trend comparison.
> Example: `Sprint 1, Sprint 2, Sprint 3`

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
- **Task-level type** — the leaf-level type for granular effort tracking (typically Level 4: Task)
- **Bug type** — the defect tracking work item type (typically "Bug")

#### Step 1.2: Detect Available Effort Fields

Sample velocity-bearing and leaf-level items and check which effort fields are populated:

| Priority | Field Name | Display Name | Typical Level |
|----------|------------|-------------|--------------|
| 1 | Story Points | Story Points | Velocity-bearing (Level 3) |
| 2 | Effort | Effort (points) | Velocity-bearing (Level 3) |
| 3 | Original Estimate | Original Estimate (hours) | Leaf-level (Level 4) |
| 4 | Completed Work | Completed Work (hours) | Leaf-level (Level 4) |
| 5 | Remaining Work | Remaining Work (hours) | Leaf-level (Level 4) |
| 6 | *(fallback)* | Work Item Count | Any |

Select the **first velocity field (Story Points / Effort) with >50% population rate** for velocity calculation. If none meet threshold, fall back to **work item count** and log a warning.

Additionally, detect if **Original Estimate**, **Completed Work**, and **Remaining Work** fields are populated on leaf-level items — these are needed for estimation accuracy and capacity utilization calculations.

Record findings as:
- `CONFIG.velocityField` — for story-level velocity (SP / Effort / Count)
- `CONFIG.effortFields` — for task-level effort tracking (Original Estimate, Completed Work, Remaining Work)
- `CONFIG.effortUnit` — SP / Hours / Count

#### Step 1.3: Detect State Model

Collect distinct State values observed across velocity-bearing and leaf-level work items.

Normalize all states into 3 categories using these heuristics (case-insensitive):

| Category | Matching States |
|----------|----------------|
| **ToDo** | New, Proposed, Approved, To Do, Backlog, Open |
| **InProgress** | Active, Committed, In Progress, Development, Testing, Resolved |
| **Done** | Done, Closed, Completed, Removed, Cut |

For bug work items, additionally map:

| Category | Matching States |
|----------|----------------|
| **New** | New, Proposed, Open |
| **Active** | Active, In Progress, Investigation |
| **Resolved** | Resolved, Fixed, Testing, Verified |
| **Closed** | Closed, Done, Completed |

Log any unmapped states as warnings.

#### Step 1.4: Detect Bug Severity Model

Sample bug work items and collect distinct values from the severity field.

Normalize severity into 4 tiers:

| Tier | Matching Values (case-insensitive) |
|------|-----------------------------------|
| **Sev 1 — Critical** | `1 - Critical`, `Critical`, `1`, `Sev1` |
| **Sev 2 — High** | `2 - High`, `High`, `2`, `Sev2` |
| **Sev 3 — Medium** | `3 - Medium`, `Medium`, `3`, `Sev3` |
| **Sev 4 — Low** | `4 - Low`, `Low`, `4`, `Sev4` |

If severity field is not populated, fall back to Priority field. If neither is populated, classify as "Unclassified" and log a warning.

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path (e.g., `Sprint 1` → `ProjectName\Sprint 1`).

Compute sprint duration in days from the date ranges. Classify sprints as completed (end date < today), in-progress (start ≤ today ≤ end), or future (start > today).

Identify the **review sprint** — the last chronological sprint in the user-provided list. Earlier sprints serve as **historical context** for trend comparison.

#### Step 1.6: Detect Team Capacity

Attempt to retrieve team capacity data for each sprint in scope:
- Per-member capacity (planned hours per day, days off)
- Total available capacity per sprint

If capacity data is not configured, log: "⚠️ Team capacity not configured — capacity utilization analysis will be estimated from effort data" and fall back to summing Original Estimate as a proxy.

#### Step 1.7: Build Runtime Configuration

Assemble and **output the configuration summary** so the user can see what was detected:

```
CONFIG = {
  velocityBearingType: "{detected type, e.g., User Story}",
  leafLevelType: "{detected type, e.g., Task}",
  bugType: "{detected type, e.g., Bug}",
  hierarchy: {
    level1: "{top-level type}",
    level2: "{mid-level type or null}",
    level3: "{execution-level type}",
    level4: "{leaf-level type or null}"
  },
  velocityField: "{best velocity field}",
  effortFields: {
    originalEstimate: "{field name or null}",
    completedWork: "{field name or null}",
    remainingWork: "{field name or null}"
  },
  effortUnit: "SP | Hours | Count",
  stateMapping: {
    toDo: ["New", ...],
    inProgress: ["Active", ...],
    done: ["Done", "Closed", ...]
  },
  severityMapping: {
    sev1: ["{matched values}"],
    sev2: ["{matched values}"],
    sev3: ["{matched values}"],
    sev4: ["{matched values}"]
  },
  iterationScope: ["{resolved iteration paths}"],
  reviewSprint: "{last chronological sprint}",
  historicalSprints: ["{earlier sprints for comparison}"],
  sprintDurationDays: {14},
  completedSprints: {count},
  currentSprint: "{name or null}",
  teamCapacityAvailable: true | false,
  teamCapacityPerSprint: { "{sprint}": {hours} }
}
```

---

### PHASE 2: Data Retrieval

#### Step 2.1: Retrieve All Work Items per Sprint

For each sprint in `iterationScope`, query all work items assigned to that sprint's Iteration Path — including velocity-bearing items (User Stories / PBIs), leaf-level items (Tasks), and bugs.

**CRITICAL — Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. To retrieve all matching items, you MUST paginate:

1. Run the initial query for the target project and iteration, ordered by ID ascending.
2. Record the last (highest) ID returned.
3. Re-run the query with an additional filter: ID greater than the last recorded ID.
4. Continue until a query returns **0 results**.
5. Combine all collected IDs into a single list.

**CRITICAL — Batch Fetch Limit:** Work item batch retrieval accepts a maximum of **200 IDs per call**. Split the collected ID list into chunks of ≤200 and fetch each chunk separately.

Retrieve the following fields per batch:
- Title — work item description
- Work Item Type — for classification
- State — current state
- Velocity field (Story Points / Effort) — for velocity-bearing items
- Original Estimate — planned effort (hours)
- Completed Work — actual effort logged (hours)
- Remaining Work — remaining effort (hours)
- Iteration Path — sprint assignment
- Assigned To — resource identity
- Created Date — when item was created
- Closed Date — when item was closed
- Changed Date — last modification
- Severity — for bugs
- Area Path — component/module
- Tags — for classification
- Parent — for Epic/Feature ancestry mapping

#### Step 2.2: Classify Work Items

Group fetched items by type and state for each sprint:

**Velocity-Bearing Items (User Stories / PBIs):**
- **Planned** — all items assigned to the sprint
- **Completed** — items whose normalized state = Done
- **Carried Over** — items whose normalized state = ToDo or InProgress (not completed)
- **Added Mid-Sprint** — items whose Created Date falls after the sprint start date

**Leaf-Level Items (Tasks):**
- Total count, completed count, remaining count
- Total Original Estimate, Completed Work, Remaining Work

**Bugs:**
- **Created in sprint** — bugs whose Created Date falls within the sprint date range
- **Resolved in sprint** — bugs whose Closed/Resolved Date falls within the sprint date range
- **Carried Over** — open bugs at sprint end
- **By severity** — breakdown per severity tier

#### Step 2.3: Map Dimensional Attributes

For each work item, resolve:
- **Sprint** — from the Iteration Path field
- **Resource** — from AssignedTo. If empty, label as "Unassigned"
- **Epic** — walk up the Parent field chain to the top-level ancestor. Cache all parent lookups to avoid redundant calls. If the Parent field is empty or leads to a different project, label as "Unknown Epic"
- **Feature** — the mid-level ancestor (if present)
- **Area Path Component** — extract the leaf-level area path segment as the "component" name
- **State Category** — normalize to ToDo / InProgress / Done

#### Step 2.4: Build Dataset

Build a dataset of `{itemId, title, type, sprint, stateCategory, resource, epic, feature, areaPath, component, velocityFieldValue, originalEstimate, completedWork, remainingWork, severity, createdDate, closedDate, tags, isAddedMidSprint}` records for multi-dimensional analysis.

---

### PHASE 3: Sprint Scorecard Metrics

Calculate the following metrics for each sprint in scope (with special focus on the review sprint):

#### Metric 3.1: Velocity

| Metric | Formula |
|--------|---------|
| **Velocity (Completed)** | Sum of velocity field for completed velocity-bearing items |
| **Committed** | Sum of velocity field for all velocity-bearing items in the sprint |
| **Rolling Average** | Mean velocity across all completed historical sprints |
| **Velocity vs Rolling Avg** | (Sprint Velocity / Rolling Avg) × 100 — shows if this sprint was above or below trend |

#### Metric 3.2: Commitment Accuracy

| Metric | Formula |
|--------|---------|
| **Commitment Accuracy** | (Completed velocity / Committed velocity) × 100 |
| **Target** | >85% |
| **Status** | 🟢 ≥85% / 🟡 70–85% / 🔴 <70% |

#### Metric 3.3: Scope Change Rate

| Metric | Formula |
|--------|---------|
| **Added Mid-Sprint Count** | Count of velocity-bearing items created after sprint start |
| **Added Mid-Sprint Effort** | Sum of velocity field for items added mid-sprint |
| **Scope Change Rate** | (Added mid-sprint effort / Original planned effort) × 100 |
| **Target** | <15% |
| **Status** | 🟢 <15% / 🟡 15–25% / 🔴 >25% |

#### Metric 3.4: Capacity Utilization

| Metric | Formula |
|--------|---------|
| **Total Available Capacity** | From team capacity configuration (hours), or sum of Original Estimate as proxy |
| **Total Completed Work** | Sum of Completed Work across all leaf-level items |
| **Capacity Utilization** | (Completed Work / Available Capacity) × 100 |
| **Target** | 85–100% |
| **Status** | 🟢 85–100% / 🟡 70–85% or >100% / 🔴 <70% or >120% |

#### Metric 3.5: Estimation Accuracy

| Metric | Formula |
|--------|---------|
| **Per-Task Accuracy** | 1 − \|Original Estimate − Completed Work\| / Original Estimate (for each task with both fields populated) |
| **Estimation Accuracy** | Mean of per-task accuracy × 100 |
| **Target** | >80% |
| **Status** | 🟢 >80% / 🟡 60–80% / 🔴 <60% |

Only calculate if both Original Estimate and Completed Work are populated on >30% of tasks. Otherwise, log: "⚠️ Insufficient estimation data — estimation accuracy unavailable".

---

### PHASE 4: Delivery Breakdown

#### Analysis 4.1: Work Item Delivery Summary

For each sprint, produce the delivery breakdown:

| Category | Planned | Completed | Carried Over | Added Mid-Sprint |
|----------|---------|-----------|-------------|-----------------|
| **Stories (Count)** | | | | |
| **Stories (Velocity Field)** | | | | |
| **Tasks (Count)** | | | | |
| **Tasks (Hours — OE)** | | | | |
| **Tasks (Hours — CW)** | | | | |
| **Bugs (Count)** | | | | |

#### Analysis 4.2: Sprint-over-Sprint Delivery Trend

Compare the review sprint's delivery metrics against historical sprints:
- Is velocity trending up, down, or stable?
- Is carryover increasing or decreasing?
- Is scope change getting better or worse?

#### Analysis 4.3: Per-Epic Delivery Contribution

For each Epic, calculate how much velocity was completed in the review sprint:
- Completed effort per Epic
- % of total sprint velocity per Epic
- Completion rate per Epic (completed / committed within that Epic)
- Comparison with historical sprint allocation — is Epic focus shifting?

---

### PHASE 5: Quality Indicators

#### Analysis 5.1: Bug Summary

For each sprint:

| Metric | Value |
|--------|-------|
| **Bugs Created** | Count of bugs created during the sprint |
| **Bugs Resolved** | Count of bugs resolved/closed during the sprint |
| **Net Bug Change** | Created − Resolved |
| **Open Bugs at Sprint End** | Cumulative open bugs |
| **Sev 1+2 Bugs Open** | Count of Critical + High severity open bugs |
| **Bug-to-Story Ratio** | Bugs created / Stories planned |

#### Analysis 5.2: Severity Distribution

For bugs in the review sprint:
- Distribution across Sev 1 / Sev 2 / Sev 3 / Sev 4
- Comparison with historical sprint severity patterns
- Flag if Sev 1+2 proportion is growing — quality regression signal

#### Analysis 5.3: Mean Time to Resolve (MTTR)

For bugs resolved within the analysis window, calculate MTTR:

| Severity | Resolved Count | Avg MTTR (Days) | Target (Days) | Status |
|----------|---------------|-----------------|---------------|--------|
| Sev 1 | | | ≤ 2 | |
| Sev 2 | | | ≤ 5 | |
| Sev 3 | | | ≤ 10 | |
| Sev 4 | | | ≤ 30 | |

Compare review sprint MTTR against historical averages — is resolution getting faster or slower?

#### Analysis 5.4: Bug Trend vs Previous Sprints

Track bug creation and resolution trends:
- **Trend Direction** — ↑ Increasing / → Stable / ↓ Decreasing
- **Bug Debt Trajectory** — Is the backlog growing or shrinking?
- Flag if bug creation rate has increased for 3+ consecutive sprints

---

### PHASE 6: Team Performance

#### Analysis 6.1: Individual Contribution Summary

For each resource in the review sprint:

| Metric | Formula |
|--------|---------|
| **Stories Completed** | Count of velocity-bearing items completed by this resource |
| **Story Points Completed** | Sum of velocity field for completed items |
| **Tasks Completed** | Count of leaf-level items completed |
| **Hours Logged** | Sum of Completed Work on their tasks |
| **Capacity Used %** | (Hours Logged / Allocated Capacity) × 100. If no capacity data, show "—" |
| **Bugs Fixed** | Count of bugs resolved by this resource |
| **Estimation Accuracy** | Mean per-task estimation accuracy for this resource's tasks |

#### Analysis 6.2: Resource Contribution Trend

Compare each resource's contribution across sprints:
- Is their velocity contribution increasing, stable, or decreasing?
- Are they consistently over- or under-utilized relative to capacity?
- Are they handling a growing or shrinking bug load?

#### Analysis 6.3: Resource × Epic Contribution

For each resource, show effort breakdown by Epic:
- Which Epics each resource contributed to
- Identify resources spread across too many Epics (context-switching risk: >3 Epics)
- Identify Epics where a single resource did >70% of the work (bus-factor risk)

#### Analysis 6.4: Workload Balance

Assess team-level workload distribution:
- Average effort per resource
- Identify overloaded resources: effort > team average × 1.5
- Identify underutilized resources: effort < team average × 0.5
- Calculate workload balance indicator (even vs skewed)

---

### PHASE 7: Anomaly Detection

Automatically scan the dataset and flag anomalies:

| # | Anomaly | Detection Logic | Severity |
|---|---------|----------------|----------|
| 1 | Stories completed with 0 tasks | Velocity-bearing item with state=Done but no child tasks | ⚠️ Warning |
| 2 | Severe task underestimation | Tasks with Completed Work > 2× Original Estimate | ⚠️ Warning |
| 3 | Team members with 0 completed items | Resource assigned to sprint but no items in Done state | ⚠️ Warning |
| 4 | Late scope injection | Velocity-bearing items added after sprint midpoint (Created Date > sprint start + duration/2) | ⚠️ Warning |
| 5 | Bug regression / reopened bugs | Bugs that moved from Resolved/Closed back to Active during the sprint | 🔴 Critical |
| 6 | Unestimated work items | Velocity-bearing items with no effort/story points assigned | ⚠️ Warning |
| 7 | Stale items | Items in InProgress state with no Changed Date update for >5 days | ⚠️ Warning |
| 8 | Orphan items | Items with no Parent link (not mapped to any Epic/Feature) | ℹ️ Info |
| 9 | Capacity overrun | Resource with Completed Work > 1.5× their allocated capacity | 🔴 Critical |
| 10 | Zero-effort completed tasks | Tasks marked Done with 0 Completed Work logged | ⚠️ Warning |
| 11 | Critical bugs open at sprint end | Sev 1 bugs still open when sprint ends | 🔴 Critical |
| 12 | High carryover rate | >30% of committed effort carried over | ⚠️ Warning |

For each detected anomaly, include:
- Anomaly type and severity
- Affected work item IDs and titles
- Quantitative impact (e.g., "5 of 12 stories have 0 tasks")
- Suggested corrective action

---

### PHASE 8: Risk Assessment

Evaluate across the analysis window and assign risk flags:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | Commitment accuracy <60% | 🔴 Critical | `SEVERE_OVERCOMMIT` |
| 2 | Scope change rate >25% | 🔴 Critical | `EXCESSIVE_SCOPE_CHANGE` |
| 3 | Open Sev 1 bugs at sprint end | 🔴 Critical | `CRITICAL_BUGS_OPEN` |
| 4 | Bug creation rate increasing 3+ sprints | 🔴 Critical | `QUALITY_DEGRADATION` |
| 5 | Commitment accuracy 60–80% | 🟡 At Risk | `OVERCOMMIT` |
| 6 | Estimation accuracy <60% | 🟡 At Risk | `ESTIMATION_ISSUE` |
| 7 | Single resource >40% of sprint velocity | 🟡 At Risk | `BUS_FACTOR_RISK` |
| 8 | >30% carryover for 2+ consecutive sprints | 🟡 At Risk | `PERSISTENT_CARRYOVER` |
| 9 | Capacity utilization <70% | 🟡 At Risk | `UNDERUTILIZED` |
| 10 | Commitment accuracy ≥85% + stable velocity | 🟢 Healthy | `DELIVERY_HEALTHY` |
| 11 | Bug creation decreasing + MTTR within targets | 🟢 Healthy | `QUALITY_HEALTHY` |
| 12 | Workload evenly distributed | 🟢 Healthy | `TEAM_BALANCED` |

Assign the **highest severity** flag if multiple conditions match. List all active flags.

---

## Output Format

### Schema Summary (Always First)

Display the detected/resolved configuration so the user can verify:

| Setting | Resolved Value |
|---------|---------------|
| Velocity-Bearing Type | {detected type, e.g., User Story} |
| Leaf-Level Type | {detected type, e.g., Task} |
| Bug Type | {detected type, e.g., Bug} |
| Velocity Field | {field} ({unit}) |
| Effort Fields | OE: {yes/no}, CW: {yes/no}, RW: {yes/no} |
| State Mapping | ToDo: [...] / InProgress: [...] / Done: [...] |
| Severity Mapping | Sev1: [...] / Sev2: [...] / Sev3: [...] / Sev4: [...] |
| Iteration Scope | {user-provided sprint list} |
| Review Sprint | {last chronological sprint} |
| Historical Sprints | {earlier sprints for comparison} |
| Sprint Duration | {days} |
| Team Capacity Available | Yes / No |
| Total Work Items Analyzed | {count} |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Sprint Scorecard

| Metric | Review Sprint Value | Rolling Avg | Target | vs Avg | Status |
|--------|--------------------|-----------:|--------|--------|--------|
| Velocity ({Unit} Completed) | | | — | ↑/↓/→ | 🟢/🟡/🔴 |
| Commitment Accuracy | X% | | >85% | | 🟢/🟡/🔴 |
| Scope Change Rate | X% | | <15% | | 🟢/🟡/🔴 |
| Capacity Utilization | X% | | 85–100% | | 🟢/🟡/🔴 |
| Estimation Accuracy | X% | | >80% | | 🟢/🟡/🔴 |

---

### Table 2: Delivery Breakdown

| Category | Planned | Completed | Carried Over | Added Mid-Sprint | Completion % |
|----------|---------|-----------|-------------|-----------------|-------------|
| Stories (Count) | | | | | |
| Stories ({Unit}) | | | | | |
| Tasks (Count) | | | | | |
| Tasks (Hours) | | | | | |
| Bugs (Count) | | | | | |

---

### Table 3: Sprint-over-Sprint Velocity

| Sprint | Committed ({Unit}) | Completed ({Unit}) | Completion % | Carryover ({Unit}) | Items (Done/Total) | Sprint Δ | Status |
|--------|--------------------|--------------------|-------------|--------------------|--------------------|----------|--------|

Sprint Δ: `↑` / `↓` / `→` vs previous sprint
Status: 🟢 ≥85% / 🟡 70–85% / 🔴 <70%

---

### Table 4: Individual Contribution Summary

| Resource | Stories Done | SP Completed | Tasks Done | Hours Logged | Capacity Used % | Bugs Fixed | Est. Accuracy | Contribution % |
|----------|-------------|-------------|-----------|-------------|----------------|------------|--------------|----------------|

Sorted by SP Completed descending.

---

### Table 5: Per-Epic Delivery

| Epic | Committed ({Unit}) | Completed ({Unit}) | Completion % | Bugs | Resources | Focus % |
|------|--------------------|--------------------|-------------|------|-----------|---------|

Focus % = Epic's completed effort / total sprint velocity × 100

---

### Table 6: Quality Indicators

| Metric | Review Sprint | Sprint −1 | Sprint −2 | Trend | Target |
|--------|--------------|----------|----------|-------|--------|
| Bugs Created | | | | ↑/↓/→ | — |
| Bugs Resolved | | | | ↑/↓/→ | — |
| Sev 1+2 Open | | | | ↑/↓/→ | 0 |
| Bug-to-Story Ratio | | | | ↑/↓/→ | <0.5 |
| Avg Bug MTTR (Days) | | | | ↑/↓/→ | — |
| Net Bug Change | | | | ↑/↓/→ | ≤0 |

---

### Table 7: Severity Distribution

| Severity | Created | Resolved | Open at Sprint End | % of Open | Avg Age (Days) | MTTR Status |
|----------|---------|----------|-------------------|----------|----------------|-------------|

---

### Table 8: Resource × Epic Contribution Matrix

| Resource | Epic A | Epic B | Epic C | ... | Total | # Epics | Breadth |
|----------|--------|--------|--------|-----|-------|---------|---------|

Cell values show completed effort. Breadth: `Focused` (1 Epic) / `Balanced` (2–3) / `Spread Thin` (4+) ⚠️

---

### Table 9: Anomalies & Flags

| # | Anomaly Type | Severity | Count | Affected Items | Impact | Suggested Action |
|---|-------------|----------|-------|---------------|--------|-----------------|

---

### Table 10: Risk Assessment

| Risk Factor | Status | Details | Recommended Action |
|-------------|--------|---------|-------------------|

Recommended actions by flag:
- `SEVERE_OVERCOMMIT` → "Reduce sprint commitment to demonstrated velocity. Review item sizing and breakdown."
- `EXCESSIVE_SCOPE_CHANGE` → "Enforce sprint scope freeze. Investigate sources of mid-sprint additions."
- `CRITICAL_BUGS_OPEN` → "Immediately triage open Sev 1 bugs. Escalate if blocked."
- `QUALITY_DEGRADATION` → "Investigate rising bug creation. Review test coverage, code review practices, and deployment frequency."
- `OVERCOMMIT` → "Adjust commitment downward by 10–15%. Use rolling average as planning input."
- `ESTIMATION_ISSUE` → "Break down large tasks. Consider Planning Poker or reference class forecasting."
- `BUS_FACTOR_RISK` → "Cross-train team members. Distribute high-effort stories across resources."
- `PERSISTENT_CARRYOVER` → "Investigate incomplete items — are they blocked, mis-estimated, or deprioritized?"
- `UNDERUTILIZED` → "Review capacity allocation. Check for unlogged effort or blocked resources."
- `DELIVERY_HEALTHY` → "Delivery metrics are healthy. Maintain current planning practices."
- `QUALITY_HEALTHY` → "Quality metrics are healthy. Document and share best practices."
- `TEAM_BALANCED` → "Workload is well-distributed. Continue current assignment approach."

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\sprint-retrospective-data-pack.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, review sprint name, sprint dates, generation date
- Overall sprint health badge (🟢🟡🔴) derived from scorecard metrics
- Summary KPI cards: Velocity ({value} {unit}) | Commitment Accuracy | Scope Change Rate | Capacity Utilization | Estimation Accuracy — each with value, trend arrow, and status color

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: review sprint selected; all available for comparison. When multiple sprints are selected, show side-by-side comparison.
- **Resource Filter**: Multi-select dropdown — filter by specific resource(s). Default: all selected
- **Epic Filter**: Multi-select dropdown — filter by specific Epic(s). Default: all selected
- **Work Item Type Filter**: Checkboxes — Stories / Tasks / Bugs. Default: all checked
- **Severity Filter**: Checkboxes — Sev 1 / Sev 2 / Sev 3 / Sev 4. Default: all checked (applies to bug-related sections)

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Sprint Scorecard**
- **5 gauge/meter visualizations** — one for each scorecard metric (velocity, commitment accuracy, scope change, capacity utilization, estimation accuracy)
- Each gauge shows: current value, target zone (green), warning zone (yellow), critical zone (red)
- Below each gauge: comparison with rolling average and trend arrow
- Table below with columns from Table 1

**4. Section: Delivery Breakdown**
- **Stacked bar chart**: Planned vs Completed vs Carried Over vs Added — for stories and tasks
- **Pie chart**: Work distribution — Stories Completed / Stories Carried Over / Bugs / Unplanned Work
- Table below with columns from Table 2

**5. Section: Velocity Trend**
- **Line chart**: X-axis = sprints, Y-axis = effort. Lines: Completed (blue solid), Committed (gray dashed), Rolling Average (orange dotted)
- Review sprint highlighted with a different marker style
- Tooltip showing committed, completed, completion %, carryover
- Table below with columns from Table 3

**6. Section: Team Performance**
- **Grouped bar chart**: Planned hours vs Actual hours per resource
- **Horizontal stacked bar**: Stories completed by resource, segmented by Epic
- Highlight overloaded (🔴) and underutilized (🟡) resources
- Tables below with columns from Tables 4 and 8

**7. Section: Per-Epic Delivery**
- **Stacked bar chart**: committed vs completed per Epic
- **Donut chart**: Sprint velocity distribution across Epics (which Epics consumed the most velocity)
- Table below with columns from Table 5

**8. Section: Quality Dashboard**
- **Dual-axis chart**: Bug creation (bars) vs resolution (bars) across sprints with cumulative open (line)
- **Donut chart**: Severity distribution for the review sprint
- **Horizontal bar chart**: MTTR actual vs target per severity
- Tables below with columns from Tables 6 and 7

**9. Section: Anomalies & Flags**
- **Alert cards**: each anomaly as a card with severity icon (🔴/⚠️/ℹ️), count badge, affected items list, and suggested action
- Cards grouped by severity (Critical first, then Warning, then Info)
- Table below with columns from Table 9

**10. Section: Risk Dashboard**
- Risk summary cards: count of Critical / At Risk / Healthy indicators
- Traffic-light indicator per risk factor with severity badge
- Table below with columns from Table 10

**11. Section: Key Insights & Action Items**
- Three-column layout:
  - **What Went Well** (green cards) — data-driven positives
  - **What Needs Improvement** (amber cards) — data-driven concerns
  - **Action Items** (blue cards) — specific, actionable recommendations with supporting data
- Each card shows: title, description, supporting metric, source data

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
4. Show a "Showing X of Y items" counter that updates with filters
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
- `scorecard`: scorecard metrics with values, targets, status, trend
- `delivery`: per-sprint delivery breakdown (stories, tasks, bugs — planned, completed, carryover, added)
- `velocity`: per-sprint velocity metrics with rolling averages and trend
- `teamPerformance`: array of resource objects with stories, tasks, hours, capacity, bugs, estimation accuracy, per-sprint breakdown
- `epicDelivery`: array of Epic objects with committed, completed, completion rate, resources, focus %
- `quality`: bug summary, severity distribution, MTTR, per-sprint trend
- `anomalies`: array of detected anomaly objects with type, severity, affected items, impact, action
- `risks`: array of risk factor objects with status, details, recommendations
- `insights`: structured insights (wentWell, needsImprovement, actionItems)
- `resourceEpicMatrix`: resource × epic contribution data
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, team name, review sprint, generation date, sprint dates

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using work item count as proxy" |
| No iteration data on items | Group all items under "Unassigned Sprint"; log: "⚠️ No iteration data — sprint-level analysis limited" |
| No team capacity data | Skip capacity utilization; use OE sum as proxy; log: "⚠️ Team capacity not configured — using Original Estimate totals" |
| No Original Estimate or Completed Work | Skip estimation accuracy; log: "⚠️ No task-level effort data — estimation accuracy unavailable" |
| No bugs found | Skip quality sections; log: "ℹ️ No bugs found in scope — quality analysis skipped" |
| No severity data on bugs | Classify all as "Unclassified"; log: "⚠️ No severity data — severity analysis limited" |
| Fewer than 2 sprints | Disable trend comparison; show review sprint only; log: "⚠️ Single sprint — trend comparison requires ≥2 sprints" |
| No Parent field on items | Skip Epic/Feature mapping; log: "⚠️ No Parent links — per-Epic analysis unavailable" |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Empty sprint (no items) | Include sprint row with zero values; log: "⚠️ Sprint '{name}' has no assigned items" |
| Future sprint included | Include in scope but flag as incomplete; log: "ℹ️ Sprint '{name}' is future — data may be incomplete" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Review sprint | {name} ({status: completed/in-progress}) |
| Historical sprints for comparison | {count} |
| Total work items analyzed | {count} |
| Velocity-bearing items | {count} |
| Leaf-level items (tasks) | {count} |
| Bug items | {count} |
| Unique resources detected | {count} |
| Unique Epics | {count} |
| Velocity field used | {field name} |
| Velocity field population rate | {%} |
| Original Estimate population rate | {%} |
| Completed Work population rate | {%} |
| Items with Parent link | {%} |
| Items with Area Path | {%} |
| Team capacity data available | Yes / No |
| Bugs with severity data | {%} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Action Items

After all tables, provide a structured retrospective summary:

### What Went Well
Data-driven positive observations. Examples:
- "Velocity of 42 SP exceeded the rolling average of 38 SP (+10.5%)"
- "Commitment accuracy was 92%, above the 85% target"
- "Bug resolution rate increased by 20% over the previous sprint"

### What Needs Improvement
Data-driven concerns. Examples:
- "Scope change rate was 22%, above the 15% target — 3 stories (12 SP) added after sprint start"
- "Estimation accuracy was 58% — 5 tasks exceeded their estimate by 2×"
- "Resource X had 0 completed items — investigate if blocked or reassigned"

### Action Items (Recommended)
Specific, actionable, prioritized recommendations derived from the data:

1. **Commitment Calibration** — Recommended commitment for next sprint based on rolling average and demonstrated velocity
2. **Scope Control** — If scope change was high, suggest freeze policies or better backlog grooming
3. **Estimation Improvement** — If estimation accuracy is low, suggest breakdown strategies or estimation techniques
4. **Quality Improvement** — If bug escape rate is high, suggest test coverage improvements for affected components
5. **Workload Rebalancing** — If resource distribution is uneven, suggest redistribution strategies
6. **Carryover Mitigation** — If carryover is persistent, suggest root cause investigation and item sizing review
7. **Anomaly Resolution** — For each critical anomaly, specific resolution steps
