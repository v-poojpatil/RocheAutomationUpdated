---
description: "Delivery Analytics - Epic Progress (Lite): Quick process-agnostic Epic progress snapshot with auto-detected schema."
agent: agent
---

<!--
  Prompt ID:    DA-001-U
  Category:     Delivery Analytics
  Tags:         epic-progress, quick, lightweight, universal
  Author:       Manmath (mapand@microsoft.com)
  Version:      v2.0.0
  Complexity:   Standard
  Compatibility: Scrum, Agile, CMMI, Custom
  Note:         Lightweight version of delivery-analytics-epic-progress-tracker.prompt.md
-->

# Delivery Analytics — Epic Progress Snapshot (Lite)

## Purpose
Quick, process-agnostic progress snapshot for all active top-level work items (Epics or equivalent). Auto-detects schema, calculates progress, and flags risks — minimal configuration required.

## Inputs

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `projectName` | Yes | — | Azure DevOps project name |
| `orgName` | Yes | — | Azure DevOps organization name |
| `epicIds` | Yes | All active | Filter to specific IDs |
| `teamName` | No | Default team | Team for iteration lookup |

Ask the user or use from context:
> Please provide your **Project Name** and **Organization Name**.

Ask the user each time (do not use from context):
> Please provide **Epic IDs (Comma Separated)**.
---

## Execution Instructions

### PHASE 1: Schema Discovery

1. **Top-level type**: Inspect the work item type of the provided IDs (and a small sample of related items) — identify Epic, Initiative, or equivalent
2. **Effort field**: Sample leaf-level items → use first populated field from: Story Points → Effort → Original Estimate → item count
3. **States**: Map all discovered states to `ToDo` / `InProgress` / `Done` using heuristics:
   - ToDo: New, Proposed, Approved, Open, Backlog
   - InProgress: Active, Committed, In Progress, Resolved, Development, Testing
   - Done: Done, Closed, Completed, Removed

Display a brief schema summary before proceeding.

### PHASE 2: Data Retrieval & Calculate

1. Retrieve the top-level items for the provided IDs (or all active top-level items if none specified)
2. Traverse Parent/Child links to find all leaf-level descendants (skip missing intermediate levels)

**CRITICAL - Query Pagination:** Work item queries may return a maximum of **50 IDs per call**. Paginate by re-running the query with an ID filter greater than the last returned ID until 0 results. **Batch Fetch Limit:** Batch retrieval accepts a maximum of **200 IDs per call** - split collected IDs into chunks of 200 or fewer.

3. For each top-level item, compute:
   - Total / Done / InProgress / Remaining effort (using detected unit)
   - % Complete

### PHASE 3: Quick Risk Assessment

| Condition | Flag |
|-----------|------|
| % Complete < 30% past midpoint | 🔴 Critical |
| No changes in last 2 sprints | 🟡 Stalled |
| Otherwise | 🟢 On Track |

---

## Output

### Schema Detected

| Setting | Value |
|---------|-------|
| Top-Level Type | {type} |
| Effort Field | {field} ({unit}) |
| State Mapping | {summary} |

### Progress Summary

| # | {Work Item Type} | Total ({Unit}) | Done | Remaining | % Complete | Status |
|---|--------|---------------|------|-----------|-----------|--------|

### Key Takeaways

- List top 5 items needing attention
- Highlight any stalled work
- Flag data quality issues if found
- Provide recommendations for next steps (e.g., review with team, adjust scope, investigate blockers)
- Note: This is a snapshot — for detailed analysis, consider using the full Epic Progress Tracker.

---

## Error Handling

- No effort fields → use item count, note in output
- No iterations → skip forecast, show progress only
- Missing children → report 0 effort with warning
