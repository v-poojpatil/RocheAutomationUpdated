---
description: "Risk Management Insights - Task Dependency Chain Analysis: Process-agnostic intra-story dependency mapping (Dev→Test implicit chains), dependency chain length quantification, sprint boundary crossing detection, testing bottleneck cascade simulation, critical dependency path identification with Mermaid diagrams, and buffer placement recommendations across any ADO template."
agent: agent
---

<!--
  Prompt ID:    RMI-002-U
  Category:     Risk Management Insights
  Tags:         dependency, chain, dev-test, cascade, bottleneck, cross-sprint, critical-path, buffer, mermaid, universal, process-agnostic
  Author:       Manmath (mapand@microsoft.com)
  Version:      v1.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Custom
-->

# Risk Management Insights — Task Dependency Chain Analysis

## Category
Risk Management Insights

## Purpose
Analyze **implicit task dependency chains** within user stories — mapping the Dev→Test execution order that naturally exists when a story contains both development-type tasks (Configuration, Custom Development, Integration) and testing-type tasks. Detect **intra-story dependency coupling** (same-sprint tight coupling vs cross-sprint explicit dependencies), quantify **dependency chain length** by task-type diversity, identify **sprint boundary dependencies** where dev-to-test handoffs cross sprint lines, simulate **testing bottleneck cascades** (how a single dev delay propagates to downstream test tasks and resources), and discover **critical dependency paths** (longest sequential chains with the most downstream impact). Produces a Mermaid dependency flowchart, cascade impact matrix, and buffer placement recommendations — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hierarchy assumptions** — traverses Parent/Child links at runtime to discover work structure
- **No estimation method assumptions** — cascading effort field fallback logic
- **No state name assumptions** — maps states to normalized categories dynamically
- **No task-type name assumptions** — discovers task-type categories dynamically, then classifies into Dev/Test groups
- **Implicit dependency model** — dependencies are inferred from task-type ordering within stories (Dev completes before Test starts), not from explicit ADO predecessor/successor links
- **Graceful degradation** — missing data triggers fallbacks, not failures

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Context (auto-detect) | Azure DevOps project name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `orgName` | Context (auto-detect) | Azure DevOps organization name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `TeamName` | Context (auto-detect) | Azure DevOps Team name — resolve from prior conversation context, active MCP connection, or ask user if unavailable |
| `iterationScope` | **Always ask user** | Comma-separated list of sprint/iteration names to analyze (e.g., `Sprint 1, Sprint 2, Sprint 3`). User must explicitly provide this value every time. Minimum 2 sprints recommended for cross-sprint analysis. |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `epicIds` | All Epics | Comma-separated Epic IDs to scope the analysis. If omitted, all Epics in the specified sprints are included. |
| `cascadeDelayDays` | 1 | Assumed delay (in working days) for cascade simulation. When a dev task delays by this amount, compute the downstream impact on test tasks. |
| `topN` | 15 | Number of top critical dependency paths and cascade scenarios to display in detail tables. |

### User Prompt

Resolve from context (do NOT ask if already known):
- **Project Name** — detect from prior tool calls, MCP connection, or conversation history
- **Organization Name** — detect from prior tool calls, MCP connection, or conversation history
- **Team Name** — detect from prior tool calls, MCP connection, or conversation history

**Gating rule:** If TeamName cannot be resolved from context, ask: *"Please provide your Azure DevOps **Team Name** (required)."* Do not continue until TeamName is provided.

**Always ask the user** (even if iterations were mentioned earlier):
> Please provide the **sprints to analyze** for Task Dependency Chain Analysis.
> List the sprint names separated by commas (minimum 2 recommended for cross-sprint analysis).
> Example: `Sprint 1, Sprint 2, Sprint 3`

Ask only if relevant:
> - **Epic IDs** (optional — comma-separated Epic IDs to scope the analysis; blank for all Epics in the sprints)
> - **Cascade delay days** (optional — default: 1 day; assumed dev delay for cascade simulation)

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

**Dev vs Test Classification (CRITICAL for this prompt):**

Classify each detected task-type category into a Dev or Test group:

| Group | Typical Categories |
|-------|-------------------|
| **Dev** | Configuration, Development, Custom, Integration, Documentation, Other |
| **Test** | Testing, QA, Verification, Validation, UAT |

Record as `CONFIG.devCategories` and `CONFIG.testCategories`.

⚠️ **If fewer than 2 groups are detected** (i.e., all tasks are Dev or all are Test), this prompt's analysis is severely limited. Log: "⚠️ Only one task-type group detected ({group}). Dev→Test dependency analysis requires both Dev and Test tasks. Results will be limited."

#### Step 1.5: Retrieve Iteration Structure

List all iterations/sprints in the project with their date ranges. Identify which are past, current, and future.

**Validate Iteration Scope:** Cross-check the user-provided `iterationScope` values against the discovered iterations. If any user-specified sprint name does not match, report the mismatch and suggest the closest match. Resolve each sprint name to its full Iteration Path.

Compute sprint duration in days from the date ranges. Assign each sprint a sequential index (1-based). Build a sprint adjacency map: for each sprint index N, identify sprint N+1 (if it exists).

#### Step 1.6: Build Runtime Configuration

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
  sprintDates: { "{Sprint 1}": { start: "...", end: "..." }, ... },
  totalSprintCount: {count},
  cascadeDelayDays: {value},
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

#### Step 2.4: Retrieve Story Metadata

For each unique Story discovered, fetch:
- Title — display name
- State — current state (normalized)
- Iteration Path — sprint assignment (for comparison with child task sprints)

Cache to avoid redundant lookups.

#### Step 2.5: Build Per-Story Task Groups

For each Story, group all its child tasks and build:

```
{
  storyId, storyTitle, storyState, storySprint,
  featureId, featureTitle,
  epicId, epicTitle,
  tasks: [
    { taskId, taskTitle, taskType, devOrTest, effort, sprint, sprintIndex, resource, state }
  ],
  devTasks: [ ...subset where devOrTest = "Dev" ],
  testTasks: [ ...subset where devOrTest = "Test" ],
  hasDevTasks: true/false,
  hasTestTasks: true/false,
  hasBothGroups: true/false,
  distinctTaskTypes: [ ...unique task-type categories ],
  chainLength: count of distinct task-type categories,
  totalEffort: sum of all task efforts,
  devEffort: sum of Dev group efforts,
  testEffort: sum of Test group efforts,
  devSprints: [ ...unique sprint indices of Dev tasks ],
  testSprints: [ ...unique sprint indices of Test tasks ],
  devResources: [ ...unique resources on Dev tasks ],
  testResources: [ ...unique resources on Test tasks ]
}
```

---

### PHASE 3: Task Dependency Chain Analysis

#### Step 3.1: Intra-Story Dependency Classification

For each Story that has `hasBothGroups = true` (contains both Dev and Test tasks), determine the **dependency coupling pattern**:

**Same-Sprint Coupling:**
If ALL Dev and Test tasks are in the SAME sprint:
- Classification: `SAME_SPRINT`
- Implication: Tight coupling — test can only start after dev completes within the sprint
- Risk: If dev tasks are delayed, test tasks have no time buffer within the sprint

**Cross-Sprint Dependency:**
If Dev tasks are in sprint index N and Test tasks are in sprint index M where M > N:
- Classification: `CROSS_SPRINT`
- Sprint gap: M − N (how many sprints apart)
- If M = N+1: `ADJACENT` (next sprint — standard handoff)
- If M > N+1: `DISTANT` (gap of M−N−1 sprints between dev and test — unusual)
- Implication: Hard cross-sprint dependency — if dev in Sprint N slips, test in Sprint M slips too

**Mixed-Sprint:**
If Dev tasks span multiple sprints, or Test tasks span multiple sprints, or some Dev and Test are co-located while others are split:
- Classification: `MIXED`
- Detail: List which dev tasks are in which sprints, and which test tasks are in which sprints
- Implication: Partial dependency — some test may start independently, but overall chain is complex

**Reversed:**
If Test task sprint index < Dev task sprint index (test planned before dev):
- Classification: `REVERSED`
- Implication: Scheduling anomaly — test is planned before dev completes. Flag as a planning issue.

For Stories with only Dev tasks: Classification = `DEV_ONLY` (no downstream test dependency)
For Stories with only Test tasks: Classification = `TEST_ONLY` (no upstream dev dependency — potentially orphaned tests)

**Summary:**

| Classification | Count | Stories | Total Effort | Dev Effort | Test Effort |
|---------------|-------|---------|-------------|-----------|------------|
| SAME_SPRINT | {count} | {list} | {sum} | {sum} | {sum} |
| CROSS_SPRINT (Adjacent) | {count} | {list} | {sum} | {sum} | {sum} |
| CROSS_SPRINT (Distant) | {count} | {list} | {sum} | {sum} | {sum} |
| MIXED | {count} | {list} | {sum} | {sum} | {sum} |
| REVERSED | {count} | {list} | {sum} | {sum} | {sum} |
| DEV_ONLY | {count} | {list} | {sum} | {sum} | — |
| TEST_ONLY | {count} | {list} | {sum} | — | {sum} |

#### Step 3.2: Dependency Chain Length Analysis

For each Story, the chain length = count of **distinct task-type categories** present (not just Dev/Test, but the specific types like Configuration, Development, Testing, Integration, etc.).

**Chain Pattern Discovery:**

For each Story with `hasBothGroups = true`, determine the ordered chain of task types. Order by:
1. Dev group types first (ordered by the natural execution sequence: Configuration → Development/Custom → Integration)
2. Test group types last (Testing → Validation)

Build chain patterns like:
- `Configuration → Testing` (2-link chain)
- `Configuration → Development → Testing` (3-link chain)
- `Configuration → Development → Integration → Testing` (4-link chain)
- `Development → Testing` (2-link chain)
- etc.

**Chain Length Distribution:**

| Chain Length | Chain Pattern | Story Count | Avg Total Effort | Avg Dev Effort | Avg Test Effort | Risk Level |
|-------------|--------------|------------|-----------------|---------------|----------------|-----------|
| 2 | {pattern} | {count} | {avg} | {avg} | {avg} | 🟢 Low |
| 3 | {pattern} | {count} | {avg} | {avg} | {avg} | 🟡 Medium |
| 4+ | {pattern} | {count} | {avg} | {avg} | {avg} | 🔴 High |

Risk Level assignment:
- Chain Length 1 (single type) → 🟢 Low
- Chain Length 2 → 🟢 Low
- Chain Length 3 → 🟡 Medium
- Chain Length 4+ → 🔴 High

**Per-Epic Chain Profile:**

| Epic | Avg Chain Length | Max Chain Length | Dominant Pattern | Stories with 4+ Types | Chain Risk |
|------|-----------------|-----------------|-----------------|---------------------|-----------|

Chain Risk = 🔴 if Max Chain Length ≥ 4 or avg ≥ 3; 🟡 if avg ≥ 2.5 or max = 3; 🟢 otherwise.

#### Step 3.3: Sprint Boundary Dependency Analysis

Identify all Stories where dev-to-test handoff crosses a sprint boundary.

**Cross-Sprint Dependency List:**

For each CROSS_SPRINT or MIXED story, detail:

| Story ID | Story Title | Epic | Dev Sprint(s) | Dev Task Count | Dev Effort | Dev Resource(s) | Test Sprint(s) | Test Task Count | Test Effort | Test Resource(s) | Sprint Gap | Coupling Type |
|----------|-----------|------|-------------|--------------|-----------|----------------|--------------|---------------|------------|-----------------|-----------|--------------|

Sprint Gap = (earliest test sprint index) − (latest dev sprint index). Positive = normal, 0 = same sprint (should not appear here), negative = reversed.

**Sprint Bridge Summary:**

Aggregate cross-sprint dependencies by sprint pair (bridge):

| Bridge | Dev Sprint (Source) | Test Sprint (Target) | Stories Crossing | Total Dev Effort at Source | Total Test Effort at Target | Resources Involved | Bridge Risk |
|--------|--------------------|--------------------|-----------------|--------------------------|---------------------------|-------------------|-----------|

Bridge Risk:
- 🔴 Critical: ≥5 stories crossing, or total test effort at target > 50% of sprint capacity
- 🟡 At Risk: 3–4 stories crossing, or total test effort at target 30–50% of sprint capacity
- 🟢 Normal: ≤2 stories crossing

**Reversed Dependency Flags:**

List all REVERSED stories (test planned before dev) with:
- Story ID, Title, Dev sprint(s), Test sprint(s), explanation of the scheduling anomaly

#### Step 3.4: Testing Bottleneck Cascade Simulation

For each **dev resource**, simulate the downstream impact if their dev tasks are delayed by `cascadeDelayDays`:

**Step 3.4.1: Build Dev→Test Dependency Map**

For each dev task, find all test tasks within the same Story. This creates an implicit dependency edge: dev task → test task(s).

```
{
  devTaskId, devTaskTitle, devTaskType, devResource, devSprint, devEffort,
  downstreamTestTasks: [
    { testTaskId, testTaskTitle, testTaskType, testResource, testSprint, testEffort }
  ]
}
```

**Step 3.4.2: Resource-Level Cascade**

For each dev resource, aggregate:

| Dev Resource | Dev Tasks | Dev Effort | Downstream Test Tasks | Downstream Test Effort | Test Resources Affected | Cascade Multiplier |
|-------------|----------|-----------|----------------------|----------------------|----------------------|-------------------|

Cascade Multiplier = Downstream Test Effort / Dev Effort — how much test effort is at risk per unit of dev effort delayed.

**Step 3.4.3: Cascade Impact Simulation**

For each dev resource, simulate: "If {resource} delays by {cascadeDelayDays} day(s), what is the downstream impact?"

| Dev Resource | Delay (days) | Dev Tasks Impacted | Dev Effort Impacted | Test Tasks Cascaded | Test Effort at Risk | Test Resources Blocked | Sprints Affected | Cascade Severity |
|-------------|-------------|-------------------|--------------------|--------------------|--------------------|-----------------------|-----------------|-----------------|

Cascade Severity:
- 🔴 Critical: Test effort at risk > 30% of a sprint's total test effort, OR ≥3 test resources blocked
- 🟡 At Risk: Test effort at risk 15–30%, OR 2 test resources blocked
- 🟢 Low: Test effort at risk < 15%, AND ≤1 test resource blocked

**Step 3.4.4: Resource-to-Resource Dependency Matrix**

Build a heatmap matrix: Dev Resource (rows) × Test Resource (columns), cell value = count of implicit dependency edges (dev task → test task pairs within the same story).

| Dev Resource ↓ \ Test Resource → | {TestRes1} | {TestRes2} | {TestRes3} | Total |
|----------------------------------|-----------|-----------|-----------|-------|
| {DevRes1} | {count} ({effort}) | ... | ... | {total} |
| {DevRes2} | ... | ... | ... | {total} |
| **Total** | {total} | {total} | {total} | {grand} |

Cell with the highest count = strongest coupling (highest cascade risk).

#### Step 3.5: Critical Dependency Path Analysis

Identify the **longest and highest-impact dependency chains** across the project.

**Step 3.5.1: Compute Per-Story Dependency Path**

For each Story with `hasBothGroups = true`, the dependency path is:

```
[Dev Task 1 (type, effort, resource, sprint)] → [Dev Task 2 ...] → ... → [Test Task 1 (type, effort, resource, sprint)] → [Test Task 2 ...]
```

Order: Dev tasks first (by task type natural order), then Test tasks. This represents the implicit sequential execution within the story.

Path metrics:
- **Path Length** = total number of tasks in the chain
- **Path Effort** = sum of all task efforts in the chain
- **Path Span** = (latest sprint index) − (earliest sprint index) + 1 (how many sprints the chain spans)
- **Path Slack** = (sprint duration days × sprint gap between dev and test) − cascadeDelayDays. Positive = buffer exists. Negative or 0 = no buffer.
- **Path Resources** = count of unique resources in the chain
- **Path Risk Score** = Path Length × (1 + max(0, Path Span − 1)) × (1 if Path Slack > 0 else 2)

**Step 3.5.2: Rank Critical Paths**

Sort all dependency paths by Path Risk Score descending, then by Path Effort descending. Select top `topN`.

| Rank | Story ID | Story Title | Epic | Chain Pattern | Path Length | Path Effort | Path Span (Sprints) | Slack (Days) | Resources | Path Risk Score |
|------|----------|-----------|------|-------------|-----------|-----------|--------------------|----|----------|---------------|

**Step 3.5.3: Generate Mermaid Dependency Flowchart**

For the top 5 critical dependency paths, generate a **Mermaid flowchart** showing:

```mermaid
graph LR
  subgraph "Story: {storyTitle} (ID: {storyId})"
    direction LR
    T{devTaskId}["{devTaskType}<br/>{devResource}<br/>{devEffort} {unit}<br/>{devSprint}"]
    T{testTaskId}["{testTaskType}<br/>{testResource}<br/>{testEffort} {unit}<br/>{testSprint}"]
    T{devTaskId} -->|"implicit dep"| T{testTaskId}
  end
```

Style nodes by sprint:
- Sprint 1 nodes → blue
- Sprint 2 nodes → green
- Sprint 3 nodes → orange
- Cross-sprint edges → dashed red

Group stories under Epic subgraphs if multiple stories share the same Epic.

#### Step 3.6: Buffer Recommendations

Based on the analysis, recommend where to add time/effort buffers:

**Step 3.6.1: Sprint Boundary Buffers**

For each sprint bridge (Step 3.3) with Bridge Risk ≥ 🟡:
- **Where**: Between {devSprint} and {testSprint}
- **Why**: {N} stories cross this boundary with {effort} {unit} of test effort dependent on dev completion
- **Recommendation**: Add {bufferDays} days of slack by completing dev tasks {bufferDays} days before {devSprint} ends, or move {N} low-priority dev tasks to an earlier sprint
- **Priority**: based on Bridge Risk

**Step 3.6.2: Resource Buffers**

For each dev resource with Cascade Severity ≥ 🟡 (Step 3.4.3):
- **Who**: {devResource}
- **Why**: {cascadeMultiplier}× cascade multiplier — {devEffort} {unit} of dev effort blocks {testEffort} {unit} of test effort across {testResourceCount} test resources
- **Recommendation**: Reduce {devResource}'s load by {percentage}% or redistribute {N} tasks to {alternativeResource}. Cross-train {testResource} on {devTaskType} tasks as backup.
- **Priority**: based on Cascade Severity

**Step 3.6.3: Chain Decomposition**

For each story with chain length ≥ 4 or Path Risk Score in top `topN`:
- **Story**: {storyId} — {storyTitle}
- **Current Chain**: {chainPattern} ({pathLength} tasks, {pathEffort} {unit})
- **Recommendation**: Split into 2 stories — one for {devTypes} tasks ({devEffort} {unit}) and one for {testTypes} tasks ({testEffort} {unit}). Schedule the dev story one sprint ahead of the test story.
- **Expected Impact**: Reduces chain length from {current} to {reduced}, adds {sprintDuration} days of implicit buffer

#### Step 3.7: Risk Assessment

Evaluate across the full dataset:

| # | Condition | Risk Level | Flag |
|---|-----------|-----------|------|
| 1 | >50% of stories have SAME_SPRINT coupling (tight coupling dominance) | 🔴 Critical | `TIGHT_COUPLING_DOMINANT` |
| 2 | Any sprint bridge has ≥5 cross-sprint dependencies | 🔴 Critical | `HEAVY_BRIDGE` |
| 3 | Any dev resource has Cascade Multiplier > 3× | 🔴 Critical | `CASCADE_AMPLIFIER` |
| 4 | Any dependency chain length ≥ 5 | 🔴 Critical | `EXTREME_CHAIN` |
| 5 | >30% of stories have cross-sprint dev→test dependency | 🟡 At Risk | `CROSS_SPRINT_HEAVY` |
| 6 | Any story has REVERSED dependency (test before dev) | 🟡 At Risk | `REVERSED_DEPENDENCY` |
| 7 | Path Slack ≤ 0 for any top-5 critical path | 🟡 At Risk | `ZERO_BUFFER` |
| 8 | Single test resource handles >60% of downstream test effort | 🟡 At Risk | `TEST_BOTTLENECK` |
| 9 | Average chain length across stories > 3 | 🟡 At Risk | `HIGH_AVG_CHAIN` |
| 10 | >20% of stories are DEV_ONLY (no test coverage) | 🟡 At Risk | `UNTESTED_STORIES` |
| 11 | All stories have chain length ≤ 2 and no cross-sprint deps | 🟢 Healthy | `LOW_DEPENDENCY_RISK` |
| 12 | All sprint bridges have ≤2 crossing stories | 🟢 Healthy | `CLEAN_HANDOFFS` |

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
| Cascade Delay | {value} day(s) |
| Epic Scope | {Epic IDs or "All"} |
| Epics Detected | {count} ({names}) |
| Features Detected | {count} |
| Stories Detected | {count} (with Dev+Test: {count}, Dev-only: {count}, Test-only: {count}) |
| Tasks Detected | {count} (Dev: {count}, Test: {count}) |
| Resources Detected | {count} ({names}) |
| Data Quality | 🟢 / 🟡 / 🔴 |

---

### Table 1: Dependency Pattern Distribution

| Classification | Story Count | % of Total | Total Effort | Dev Effort | Test Effort | Avg Chain Length | Top Epic |
|---------------|------------|-----------|-------------|-----------|------------|-----------------|---------|
| SAME_SPRINT | {count} | {%}% | {sum} | {sum} | {sum} | {avg} | {epic} |
| CROSS_SPRINT (Adjacent) | {count} | {%}% | {sum} | {sum} | {sum} | {avg} | {epic} |
| CROSS_SPRINT (Distant) | {count} | {%}% | {sum} | {sum} | {sum} | {avg} | {epic} |
| MIXED | {count} | {%}% | {sum} | {sum} | {sum} | {avg} | {epic} |
| REVERSED | {count} | {%}% | {sum} | {sum} | {sum} | {avg} | {epic} |
| DEV_ONLY | {count} | {%}% | {sum} | {sum} | — | {avg} | {epic} |
| TEST_ONLY | {count} | {%}% | {sum} | — | {sum} | {avg} | {epic} |
| **Total** | {total} | 100% | {total} | {total} | {total} | {avg} | — |

---

### Table 2: Intra-Story Dependency Detail

| Story ID | Story Title | Epic | Feature | Classification | Dev Types | Test Types | Chain Pattern | Dev Sprint(s) | Test Sprint(s) | Sprint Gap | Dev Effort | Test Effort | Dev Resources | Test Resources |
|----------|-----------|------|---------|---------------|----------|-----------|-------------|-------------|--------------|-----------|-----------|------------|--------------|---------------|

Sorted by Classification (REVERSED first, then CROSS_SPRINT Distant, Cross-Sprint Adjacent, MIXED, SAME_SPRINT, DEV_ONLY, TEST_ONLY), then by Sprint Gap descending.

---

### Table 3: Chain Length Distribution

| Chain Length | Chain Pattern(s) | Story Count | % of Stories | Avg Total Effort | Avg Dev Effort | Avg Test Effort | Risk Level |
|-------------|-----------------|------------|-------------|-----------------|---------------|----------------|-----------|

Bottom row: Weighted average chain length across all stories.

---

### Table 4: Cross-Sprint Dependency List

| Story ID | Story Title | Epic | Dev Sprint | Dev Task(s) | Dev Resource(s) | Dev Effort | Test Sprint | Test Task(s) | Test Resource(s) | Test Effort | Sprint Gap | Slip Risk |
|----------|-----------|------|-----------|-----------|----------------|-----------|-----------|------------|-----------------|------------|-----------|----------|

Slip Risk: 🔴 if dev tasks are InProgress/ToDo in the latest sprint (no buffer), 🟡 if dev tasks are InProgress in earlier sprints, 🟢 if dev tasks are Done.

Only includes CROSS_SPRINT and MIXED stories. Sorted by Sprint Gap descending, then Slip Risk severity.

---

### Table 5: Sprint Bridge Summary

| Bridge ID | Source Sprint (Dev) | Target Sprint (Test) | Stories Crossing | Dev Tasks | Test Tasks | Total Dev Effort | Total Test Effort | Dev Resources | Test Resources | Bridge Risk |
|-----------|--------------------|--------------------|-----------------|----------|-----------|-----------------|------------------|---------------|---------------|-----------|

Sorted by Bridge Risk (🔴 first), then by Stories Crossing descending.

---

### Table 6: Testing Bottleneck Cascade

| Dev Resource | Dev Tasks | Dev Effort | Downstream Test Tasks | Downstream Test Effort | Test Resources Affected | Cascade Multiplier | Sprints Affected | Cascade Severity |
|-------------|----------|-----------|----------------------|----------------------|----------------------|-------------------|-----------------|-----------------|

Sorted by Cascade Multiplier descending. Cascade Multiplier = Downstream Test Effort / Dev Effort.

---

### Table 7: Resource-to-Resource Dependency Matrix

| Dev Resource ↓ \ Test Resource → | {TestRes1} | {TestRes2} | ... | Total Dependencies | Total Downstream Effort |
|----------------------------------|-----------|-----------|-----|-------------------|----------------------|
| {DevRes1} | {count} ({effort}) | ... | ... | {total} | {total} |
| {DevRes2} | ... | ... | ... | {total} | {total} |
| **Total** | {total} | {total} | ... | {grand} | {grand} |

Highlight the cell with the highest dependency count — this is the **strongest coupling** (highest cascade risk pair).

---

### Table 8: Critical Dependency Paths (Top N)

| Rank | Story ID | Story Title | Epic | Chain Pattern | Path Length | Path Effort | Path Span (Sprints) | Slack (Days) | Resources | Dev State | Path Risk Score |
|------|----------|-----------|------|-------------|-----------|-----------|--------------------|----|----------|---------|---------------|

Sorted by Path Risk Score descending. Dev State = normalized state of the earliest dev task in the chain (ToDo/InProgress/Done).

---

### Table 9: Buffer Recommendations

| Priority | Type | Target | Current Risk | Recommendation | Expected Impact | Effort to Implement |
|----------|------|--------|-------------|---------------|----------------|-------------------|
| 1 | Sprint Buffer | {bridge} | 🔴 Critical | {action} | {impact} | Low/Medium/High |
| 2 | Resource Buffer | {resource} | 🟡 At Risk | {action} | {impact} | Low/Medium/High |
| 3 | Chain Decomposition | Story {id} | 🔴 Critical | {action} | {impact} | Low/Medium/High |

Sorted by Priority (highest risk first).

---

### Table 10: Risk Assessment

| # | Risk Indicator | Condition | Value | Status |
|---|---------------|-----------|-------|--------|
| 1 | Tight Coupling Dominance | >50% SAME_SPRINT stories | {%}% | 🔴 / 🟢 |
| 2 | Heavy Sprint Bridge | ≥5 cross-sprint deps at any bridge | {max} | 🔴 / 🟢 |
| 3 | Cascade Amplifier | Any dev resource cascade >3× | {max}× | 🔴 / 🟢 |
| 4 | Extreme Chain | Any chain length ≥5 | {max} | 🔴 / 🟢 |
| 5 | Cross-Sprint Heavy | >30% stories cross-sprint | {%}% | 🟡 / 🟢 |
| 6 | Reversed Dependency | Any test-before-dev | {count} | 🟡 / 🟢 |
| 7 | Zero Buffer | Top-5 path slack ≤0 | {count} | 🟡 / 🟢 |
| 8 | Test Bottleneck | Single test resource >60% | {%}% | 🟡 / 🟢 |
| 9 | High Avg Chain | Avg chain length >3 | {avg} | 🟡 / 🟢 |
| 10 | Untested Stories | >20% DEV_ONLY | {%}% | 🟡 / 🟢 |
| 11 | Low Dependency Risk | All chains ≤2, no cross-sprint | {status} | 🟢 |
| 12 | Clean Handoffs | All bridges ≤2 stories | {status} | 🟢 |

---

### Mermaid Dependency Flowchart

After the tables, render a **Mermaid flowchart** for the top 5 critical dependency paths (from Step 3.5.3).

Use the following conventions:
- **Subgraph per Epic** — group stories under their parent Epic
- **Node per task** — label with task type, resource, effort, and sprint
- **Solid arrow** — same-sprint dependency (dev→test within one sprint)
- **Dashed red arrow** — cross-sprint dependency (dev→test across sprints)
- **Node color by sprint** — visually distinguish which sprint each task belongs to
- **Style reversed dependencies** with a distinctive warning marker

```mermaid
graph LR
  subgraph Epic: {epicTitle}
    subgraph "Story {storyId}: {storyTitle}"
      T1["{taskType1}<br/>{resource1}<br/>{effort1} {unit}<br/>{sprint1}"]
      T2["{taskType2}<br/>{resource2}<br/>{effort2} {unit}<br/>{sprint2}"]
      T1 -->|"dev→test"| T2
    end
  end
  style T1 fill:#4A90D9
  style T2 fill:#E67E22
  linkStyle 0 stroke:#ff0000,stroke-dasharray:5
```

---

## Interactive HTML Dashboard (Required Output)

Generate a **self-contained `.html` file** saved to `c:\temp\task-dependency-chain.html`. The file must work offline (inline all CSS/JS) except for Chart.js loaded from CDN.

### Technology Stack
- **Chart.js 4.x** via CDN (`https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js`)
- All styles inlined in `<style>` block
- All logic inlined in `<script>` block
- All data embedded as a `const DATA = {...}` JSON object

### Layout Structure

**1. Header Bar**
- Project name, organization, generation date
- Summary KPI cards: Total Stories | Stories with Dev+Test | Cross-Sprint Dependencies | Avg Chain Length | Max Chain Length | Strongest Resource Coupling | Most Critical Path Score | REVERSED Stories

**2. Global Filter Bar** (applies to all sections below)
- **Sprint Filter**: Multi-select checkboxes — filter by specific sprint(s). Default: all selected
- **Epic Filter**: Multi-select checkboxes — filter by specific Epic(s). Default: all selected
- **Task Type Filter**: Checkboxes per detected task-type category. Default: all checked
- **Resource Filter**: Multi-select checkboxes — filter by resource(s). Default: all selected
- **Chain Length Filter**: Checkboxes per chain length value (1, 2, 3, 4+). Default: all checked

All filters must update every table, chart, KPI card, and insight section in real-time using JavaScript event listeners. No page reload.

**3. Section: Dependency Pattern Distribution**
- **Donut chart**: Story count by classification (SAME_SPRINT, CROSS_SPRINT Adjacent, CROSS_SPRINT Distant, MIXED, REVERSED, DEV_ONLY, TEST_ONLY)
  - Color per classification
  - Hover tooltip: classification, story count, total effort
- **Horizontal bar chart**: Effort by classification (stacked Dev vs Test effort per classification)
- Table below with columns from Table 1

**4. Section: Chain Length Distribution**
- **Bar chart**: Story count per chain length
  - Color by Risk Level (green for 1–2, yellow for 3, red for 4+)
  - Hover tooltip: chain length, count, avg effort
- **Grouped bar chart**: Per-Epic chain length profile (avg chain length per Epic)
  - Color by Epic
- Table below with columns from Table 3

**5. Section: Sprint Boundary Dependencies**
- **Sankey-style flow diagram** (implemented as a custom Chart.js visualization or styled HTML): Source sprints (left) → Target sprints (right), with flow width proportional to story count
  - If Chart.js cannot render Sankey natively, use a styled HTML representation: horizontal bars connecting source to target with width encoding
- **Grouped bar chart**: Per bridge — dev effort vs test effort bars, with stories-crossing count as labels
- Table below with columns from Table 5

**6. Section: Intra-Story Dependency Map**
- **Scatter plot**: X = Dev Effort, Y = Test Effort, point size = Chain Length, color = Classification
  - Hover tooltip: Story ID, title, chain pattern, classification
  - Quadrant lines at median Dev effort and median Test effort — highlights high-dev/high-test stories
- Table below with columns from Table 2 (paginated if >20 rows)

**7. Section: Testing Bottleneck Cascade**
- **Horizontal bar chart**: Per dev resource — downstream test effort (bar length), cascade multiplier as label
  - Color by Cascade Severity (red/yellow/green)
- **Waterfall/cascade chart**: For the top-3 highest cascade multiplier resources, show: Dev Effort → Downstream Test Effort → Total at Risk
  - Visual cascade: each bar builds on the previous
- Table below with columns from Table 6

**8. Section: Resource-to-Resource Dependency Heatmap**
- **Heatmap (Matrix chart)**: Dev Resources (rows) × Test Resources (columns), cell color = dependency count
  - Color scale: light (few deps) → dark red (many deps)
  - Hover tooltip: dev resource, test resource, dependency count, total downstream effort
  - Highlight the maximum cell with a border
- Table below with columns from Table 7

**9. Section: Critical Dependency Paths**
- **Horizontal bar chart**: Top N paths by Path Risk Score
  - Bar length = Path Risk Score
  - Color by Dev State (red = ToDo, yellow = InProgress, green = Done)
  - Hover tooltip: Story ID, chain pattern, path effort, span, slack
- **Timeline/Gantt visualization**: For top 5 paths, show horizontal bars per task spanning the sprint timeline
  - Dev tasks in blue
  - Test tasks in orange
  - Arrows between dev→test
  - Sprint gridlines
- Table below with columns from Table 8

**10. Section: Buffer Recommendations**
- **Action cards**: One card per recommendation, sorted by priority
  - Card header: Priority badge (1, 2, 3...), Type icon (Sprint/Resource/Chain), severity badge
  - Card body: Target, current risk, recommendation
  - Card footer: Expected impact, effort to implement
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
4. Show a "Showing X of Y stories across N sprints" counter that updates with filters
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
- `dependencyPatterns`: per-classification summary (count, effort, avgChainLength)
- `storyDependencies`: array of all story dependency objects (storyId, title, epic, feature, classification, chainPattern, chainLength, devSprints, testSprints, sprintGap, devEffort, testEffort, devResources, testResources)
- `chainDistribution`: per-chain-length summary (count, avgEffort, riskLevel, patterns)
- `epicChainProfile`: per-Epic chain length profile (avg, max, dominantPattern)
- `sprintBridges`: per-bridge summary (sourceSprintDev, targetSprintTest, storiesCrossing, devEffort, testEffort, bridgeRisk)
- `crossSprintDeps`: detailed cross-sprint dependency records
- `cascadeByResource`: per-dev-resource cascade data (devTasks, devEffort, downstreamTestTasks, testEffort, testResources, cascadeMultiplier, severity)
- `resourceMatrix`: dev×test resource dependency matrix (counts and effort)
- `criticalPaths`: top N critical dependency paths (rank, storyId, chainPattern, pathLength, pathEffort, pathSpan, slack, pathRiskScore)
- `bufferRecommendations`: prioritized buffer recommendations (type, target, risk, action, impact, effort)
- `riskAssessment`: 12 risk indicator evaluations (condition, value, status)
- `insights`: array of insight objects with type, severity, description, action
- `dataQuality`: all data quality metrics
- `metadata`: project name, org name, generation date, sprint range, parameters

---

## Error Handling & Graceful Degradation

| Condition | Behavior |
|-----------|----------|
| No effort fields populated | Switch to item count; log: "⚠️ No effort data — using task count as proxy." |
| Only one task-type group detected (all Dev or all Test) | Skip Steps 3.1–3.5 dependency chain analysis; report only task distribution; log: "⚠️ Only {group} tasks detected — Dev→Test dependency analysis requires both Dev and Test task types." |
| Task type classification < 30% | Log: "⚠️ Task type classification coverage is {%}%. Dependency chain results may be incomplete." Proceed with available classifications. |
| No Parent links on tasks | Cannot group tasks by Story; skip all analysis; log: "⚠️ No Parent links — cannot build intra-story dependency chains." |
| No cross-sprint dependencies found | Tables 4 and 5 report empty; log: "ℹ️ All Dev→Test dependencies are within the same sprint — no cross-sprint dependencies detected." |
| Only 1 sprint in scope | Skip sprint boundary analysis (Step 3.3) and cross-sprint cascade; log: "ℹ️ Single sprint — cross-sprint dependency analysis not applicable." |
| No Assigned To on tasks | Skip resource cascade analysis (Step 3.4) and resource matrix (Step 3.4.4); log: "⚠️ No resource assignments — resource-level cascade analysis not available." |
| All stories are DEV_ONLY or TEST_ONLY | No chains to analyze; log: "⚠️ No stories contain both Dev and Test tasks — dependency chain analysis yields no results." |
| No iteration data on tasks | Group all under single bucket; skip sprint boundary analysis; log: "⚠️ No iteration data — sprint-based dependency analysis not available." |
| Unknown/unmapped states | Classify as ToDo by default; log: "⚠️ Unmapped state '{state}' treated as ToDo" |
| Epic IDs match no items | Report empty analysis; log: "ℹ️ No work items found for specified Epic IDs" |
| Mermaid diagram too large (>50 nodes) | Limit to top 5 paths only; log: "ℹ️ Mermaid diagram limited to top 5 critical paths for readability" |

---

## Data Quality Report (Always Last)

| Metric | Value |
|--------|-------|
| Sprints analyzed | {count} |
| Iteration scope provided | {user-provided list} |
| Sprint indices | {Sprint 1: 1, Sprint 2: 2, ...} |
| Epic scope | {Epic IDs or "All"} |
| Epics analyzed | {count} ({names}) |
| Features analyzed | {count} |
| Stories analyzed | {count} |
| Stories with Dev+Test tasks | {count} ({%}% of total) |
| Stories DEV_ONLY | {count} ({%}%) |
| Stories TEST_ONLY | {count} ({%}%) |
| Tasks analyzed | {count} (Dev: {count}, Test: {count}) |
| Effort field used | {field name} |
| Effort field population rate | {%} (across tasks) |
| Task type source | {Discipline / Activity / TaskType / Inferred} |
| Task type categories detected | {count} ({list}) |
| Task type classification coverage | {%} |
| Dev categories | {list} |
| Test categories | {list} |
| Resources analyzed | {count} ({names}) |
| Grand total effort | {sum} {unit} (Dev: {sum}, Test: {sum}) |
| Cross-sprint dependencies | {count} stories |
| Sprint bridges detected | {count} |
| Max chain length observed | {value} |
| Avg chain length (Dev+Test stories) | {value} |
| Cascade delay parameter | {value} day(s) |
| Reversed dependencies | {count} stories |
| Mermaid paths rendered | {count} of {total} |
| Assumptions applied | {list} |
| Warnings issued | {count} |
| Overall data confidence | 🟢 High / 🟡 Medium / 🔴 Low |

---

## Key Insights & Recommendations

After all tables and the Mermaid diagram, provide:

1. **Dependency Coupling Profile** — "Of {total} stories, {devTestCount} ({%}%) have both Dev and Test tasks. {sameSprint} are tightly coupled within a single sprint, {crossSprint} have cross-sprint dependencies, and {reversed} have reversed scheduling (test before dev). {assessment}."
2. **Chain Complexity** — "Average chain length is {avg} with a maximum of {max}. {highChainCount} stories have chains of 4+ distinct task types, creating elevated coordination risk. {chainAssessment}."
3. **Sprint Boundary Risk** — "{bridgeCount} sprint bridges carry cross-sprint dependencies. The heaviest bridge ({source}→{target}) has {count} stories and {effort} {unit} of test effort dependent on dev completion. {bridgeAssessment}."
4. **Cascade Amplification** — "{resource} has the highest cascade multiplier ({multiplier}×): a {cascadeDelayDays}-day delay impacts {testTasks} test tasks ({testEffort} {unit}) across {testResources} test resources. {cascadeAssessment}."
5. **Strongest Resource Coupling** — "The {devResource}→{testResource} pair has the highest dependency count ({count} implicit edges, {effort} {unit} downstream). This is the single largest coordination bottleneck. {couplingAssessment}."
6. **Critical Path** — "The most critical dependency path is Story {storyId} ('{storyTitle}'): {chainPattern} spanning {span} sprints with {slack} days of slack. Path Risk Score: {score}. {pathAssessment}."
7. **Buffer Priorities** — "Top 3 buffer recommendations: (1) {rec1}, (2) {rec2}, (3) {rec3}. Implementing these would reduce cross-sprint dependency risk by an estimated {%}%."
