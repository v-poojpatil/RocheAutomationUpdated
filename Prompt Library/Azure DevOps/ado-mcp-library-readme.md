# Azure DevOps MCP — Prompt Library

A curated collection of **34 reusable, process-agnostic prompt files** for Project Managers and Delivery Leads using Azure DevOps via the MCP (Model Context Protocol) Server in GitHub Copilot. Every prompt auto-detects your project's schema at runtime — no hardcoded field names, no process-template lock-in — and produces structured markdown analysis with interactive HTML dashboards.

**Author:** Manmath (mapand@microsoft.com)

---

## Table of Contents

- [Pre-requisites](#pre-requisites)
- [Installation & Setup](#installation--setup)
- [How Prompts Work](#how-prompts-work)
- [Prompt Categories at a Glance](#prompt-categories-at-a-glance)
- [Delivery Analytics](#1-delivery-analytics)
  - [DA-003-U · Epic Progress & Completion Forecast](#da-003-u--epic-progress--completion-forecast)
  - [DA-003-L · Epic Progress Snapshot (Lite)](#da-003-l--epic-progress-snapshot-lite)
  - [DA-005-U · Resource Load Balancing Index](#da-005-u--resource-load-balancing-index)
  - [DA-004 · Resource Utilization Heatmap](#da-004--resource-utilization-heatmap)
  - [DA-002-U · Sprint Velocity Trend Analysis](#da-002-u--sprint-velocity-trend-analysis)
- [Delivery Optimization Insights](#2-delivery-optimization-insights)
  - [DOI-002-U · Effort Efficiency by Task Type](#doi-002-u--effort-efficiency-by-task-type)
  - [DOI-001-U · Parallel Workstream Map](#doi-001-u--parallel-workstream-map)
- [Quality & Risk Analysis](#3-quality--risk-analysis)
  - [QR-001-U · Sprint Bug Trend & Hotspot Analysis](#qr-001-u--sprint-bug-trend--hotspot-analysis)
  - [QR-002-U · Skill Concentration Risk](#qr-002-u--skill-concentration-risk)
- [Reporting & Visualization](#4-reporting--visualization)
  - [RV-001-U · Sprint Retrospective Data Pack](#rv-001-u--sprint-retrospective-data-pack)
- [Resource Management](#5-resource-management)
  - [RM-002-U · Bus Factor Analysis](#rm-002-u--bus-factor-analysis)
  - [RM-001-U · Capacity vs Allocation Gap Analysis](#rm-001-u--capacity-vs-allocation-gap-analysis)
  - [RM-003-U · Idle Capacity Windows](#rm-003-u--idle-capacity-windows)
- [Risk Management Insights](#6-risk-management-insights)
  - [RMI-001-U · Data-Driven Risk Register](#rmi-001-u--data-driven-risk-register)
  - [RMI-004-U · Epic Risk Scorecard](#rmi-004-u--epic-risk-scorecard)
  - [RMI-003-U · Sprint Overcommit Probability](#rmi-003-u--sprint-overcommit-probability)
  - [RMI-002-U · Task Dependency Chain Analysis](#rmi-002-u--task-dependency-chain-analysis)
- [Scope & Complexity Insights](#7-scope--complexity-insights)
  - [SCI-005-U · Effort per Functional Module](#sci-005-u--effort-per-functional-module)
  - [SCI-002-U · Epic Effort Comparison](#sci-002-u--epic-effort-comparison)
  - [SCI-003-U · High-Effort Outlier Stories](#sci-003-u--high-effort-outlier-stories)
  - [DA-006-U · Story Complexity Distribution](#da-006-u--story-complexity-distribution)
  - [SCI-004-U · Task Type Distribution](#sci-004-u--task-type-distribution)
- [Sprint & Iteration Insights](#8-sprint--iteration-insights)
  - [SI-001-U · Carryover & Spillover Analysis](#si-001-u--carryover--spillover-analysis)
- [Schedule & Timeline Insights](#9-schedule--timeline-insights)
  - [ST-004-U · Critical Path Analysis (Features)](#st-004-u--critical-path-analysis-features)
  - [ST-002-U · Epic Completion Forecast](#st-002-u--epic-completion-forecast)
  - [ST-001-U · Feature Delivery Timeline (Gantt)](#st-001-u--feature-delivery-timeline-gantt)
  - [ST-005-U · Spillover Simulation](#st-005-u--spillover-simulation)
  - [ST-003-U · Sprint Velocity Distribution](#st-003-u--sprint-velocity-distribution)
- [Stakeholder & Executive Reporting](#10-stakeholder--executive-reporting)
  - [SER-001-U · Executive Summary Dashboard](#ser-001-u--executive-summary-dashboard)
  - [SER-002-U · Readiness Timeline](#ser-002-u--readiness-timeline)
  - [SER-003-U · Sprint Planning Cheat Sheet](#ser-003-u--sprint-planning-cheat-sheet)
  - [SER-004-U · Weekly Status Report Template](#ser-004-u--weekly-status-report-template)
- [Work Item Management](#11-work-item-management)
  - [WM-001-U · Work Item Hygiene Audit](#wm-001-u--work-item-hygiene-audit)
- [Prompt Template](#prompt-template)
- [Tips & Best Practices](#tips--best-practices)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Pre-requisites

Before using the prompt library, ensure the following are in place:

### 1. Visual Studio Code

- **VS Code** 1.100 or later — [Download VS Code](https://code.visualstudio.com/download)

### 2. GitHub Copilot Extension

- **GitHub Copilot** and **GitHub Copilot Chat** extensions installed and activated.
- A valid **GitHub Copilot license** (Individual, Business, or Enterprise).
- Install from the [VS Code Marketplace — GitHub Copilot Chat](https://marketplace.visualstudio.com/items?itemName=GitHub.copilot-chat)).

### 3. Azure DevOps MCP Server

- An **Azure DevOps MCP Server** connected and authenticated in VS Code.
- The MCP server provides the runtime tools that the prompts use to query work items, iterations, and project data.
- For installation and setup instructions, see the official repository: [Azure DevOps MCP](https://github.com/microsoft/azure-devops-mcp).

### 4. Azure DevOps Project Access

- **Read access** to the Azure DevOps project you want to analyze.
- The project should have:
  - Work items (Epics, Features, User Stories, Tasks) with populated fields.
  - Iteration paths (sprints) configured with date ranges.
  - Work items assigned to iterations and resources.

### 5. Chart.js CDN Access (for HTML Dashboards)

- Prompts generate interactive HTML dashboards that load **Chart.js 4.x** from CDN:
  ```
  https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js
  ```
- Ensure your network allows access to `cdn.jsdelivr.net` for dashboard rendering.

---

## Installation & Setup

### Step 1: Download the Prompt Files

Clone or download this repository to a local folder:

```powershell
git clone <repository-url> "C:\path\to\prompts"
```

### Step 2: Register the Prompt Folder in VS Code

VS Code discovers `.prompt.md` files from specific locations. Choose **one** of the following methods:

**Option A — User-Level Prompts (Recommended)**

Copy all `.prompt.md` files to your VS Code user prompts folder:

```powershell
# Windows
Copy-Item "C:\path\to\prompts\*.prompt.md" "$env:APPDATA\Code\User\prompts\" -Force
```

```bash
# macOS / Linux
cp /path/to/prompts/*.prompt.md ~/Library/Application\ Support/Code/User/prompts/
```

**Option B — Workspace-Level Prompts**

Place the `.prompt.md` files in a `.github/prompts/` folder at the root of your workspace:

```
my-project/
├── .github/
│   └── prompts/
│       ├── delivery-analytics-velocity-trend.prompt.md
│       ├── quality-risk-bug-trend-analysis.prompt.md
│       └── ...
```

### Step 3: Verify Prompts Are Loaded

1. Open VS Code.
2. Open **GitHub Copilot Chat** (Ctrl+Shift+I / Cmd+Shift+I).
3. Type `@` or `/` in the chat input — your prompts should appear in the suggestions list.
4. Alternatively, use the **Attach** button in Copilot Chat and browse to a `.prompt.md` file.

### Step 4: Configure the MCP Server

Ensure your Azure DevOps MCP Server is connected:

1. Open the **Command Palette** (Ctrl+Shift+P / Cmd+Shift+P).
2. Search for `MCP: List Servers` to verify the ADO MCP Server is listed and connected.
3. If not configured, follow your organization's MCP Server setup guide.

### Step 5: Run Your First Prompt

1. Open any `.prompt.md` file (e.g., `delivery-analytics-velocity-trend.prompt.md`).
2. Click the **Run** button at the top of the file, or invoke it from Copilot Chat.
3. Provide the required parameters when prompted (sprint names, etc.).
4. Review the generated analysis — markdown tables, insights, and an HTML dashboard saved to `C:\temp\`.

> **Screenshot: Setup**
>
> ![Setup placeholder](screenshots/setup-prompt-run.png)
> <!-- TODO: Add actual screenshot showing prompt invocation in Copilot Chat -->

---

## How Prompts Work

Every prompt in this library follows a **standardized 3-phase execution model**:

```
┌─────────────────────────┐
│  PHASE 1                │
│  Schema Discovery       │
│  • Detect hierarchy     │
│  • Detect effort fields │
│  • Detect state model   │
│  • Detect task types    │
│  • Validate iterations  │
└──────────┬──────────────┘
           │
┌──────────▼──────────────┐
│  PHASE 2                │
│  Data Retrieval         │
│  • Paginated queries    │
│  • Batch fetch (≤200)   │
│  • Hierarchy traversal  │
│  • Task classification  │
│  • Aggregation          │
└──────────┬──────────────┘
           │
┌──────────▼──────────────┐
│  PHASE 3                │
│  Analysis & Output      │
│  • Prompt-specific logic│
│  • Risk assessment      │
│  • Markdown tables      │
│  • HTML dashboard       │
│  • Key insights         │
└─────────────────────────┘
```

### Key Design Principles

| Principle | Description |
|-----------|-------------|
| **Process-agnostic** | Works with Scrum, Agile, CMMI, and Custom process templates |
| **No hardcoded fields** | Effort fields, state names, and hierarchy types are detected at runtime |
| **Cascading task-type detection** | Discipline → Activity/TaskType → Title/Description inference |
| **Pagination-safe** | Queries paginate at 50 IDs; batch fetches cap at 200 IDs |
| **Graceful degradation** | Missing data triggers fallbacks and warnings, not failures |
| **Dual output** | Markdown tables for chat + interactive HTML dashboard with Chart.js 4.x |

### Common Parameters

All prompts accept these core parameters:

| Parameter | Source | Description |
|-----------|--------|-------------|
| `projectName` | Auto-detected | Azure DevOps project name (resolved from context) |
| `orgName` | Auto-detected | Azure DevOps organization name (resolved from context) |
| `TeamName` | Auto-detected | Azure DevOps Team name (resolved from context; user is asked if unavailable) |
| `iterationScope` | **Always asked** | Comma-separated sprint names (e.g., `Sprint 1, Sprint 2, Sprint 3`) |
| `epicIds` | Optional | Comma-separated Epic IDs to scope the analysis (blank = all Epics) |

---

## Prompt Categories at a Glance

| # | Category | Prompts | Focus Area |
|---|----------|---------|------------|
| 1 | [Delivery Analytics](#1-delivery-analytics) | 5 | Epic progress, velocity trends, resource utilization, load balancing |
| 2 | [Delivery Optimization Insights](#2-delivery-optimization-insights) | 2 | Estimation efficiency, parallel workstream mapping |
| 3 | [Quality & Risk Analysis](#3-quality--risk-analysis) | 2 | Bug trends, skill concentration risk |
| 4 | [Reporting & Visualization](#4-reporting--visualization) | 1 | Sprint retrospective data packs |
| 5 | [Resource Management](#5-resource-management) | 3 | Capacity gaps, bus factor, idle capacity |
| 6 | [Risk Management Insights](#6-risk-management-insights) | 4 | Risk registers, Epic risk scores, overcommit probability, dependency chains |
| 7 | [Scope & Complexity Insights](#7-scope--complexity-insights) | 5 | Story complexity, task-type distribution, effort outliers, module effort |
| 8 | [Sprint & Iteration Insights](#8-sprint--iteration-insights) | 1 | Carryover and spillover analysis |
| 9 | [Schedule & Timeline Insights](#9-schedule--timeline-insights) | 5 | Gantt timelines, critical path, completion forecasts, spillover simulation |
| 10 | [Stakeholder & Executive Reporting](#10-stakeholder--executive-reporting) | 4 | Executive dashboards, readiness timelines, cheat sheets, status reports |
| 11 | [Work Item Management](#11-work-item-management) | 1 | Hygiene audits, data quality |
| | **Total** | **33** | |

---

## 1. Delivery Analytics

### DA-003-U · Epic Progress & Completion Forecast

| | |
|---|---|
| **File** | `delivery-analytics-epic-progress-tracker.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Provides a consolidated view of top-level work item progress (Epic, Initiative, or equivalent), estimates remaining effort using adaptive field resolution, projects completion dates based on velocity, and flags deliveries at risk.

#### How It Works

1. **Schema Discovery** — detects hierarchy (Epic → Feature → Story → Task), effort fields, state model, and iteration structure.
2. **Data Retrieval** — retrieves all leaf-level items per Epic, traverses parent chains, aggregates effort by state category.
3. **Analysis** — calculates per-Epic completion %, remaining effort, velocity-based forecast, confidence intervals, and risk flags.

#### How to Use

1. Open `delivery-analytics-epic-progress-tracker.prompt.md` in VS Code.
2. Run the prompt via Copilot Chat.
3. Provide the **Epic IDs** and **sprint names** when asked.
4. Review the progress tables, forecast charts, and risk assessment.

#### Key Outputs

- Per-Epic progress table (total / done / remaining effort, % complete)
- Velocity-based completion forecast with confidence bands
- Risk assessment with 12 indicators
- Interactive HTML dashboard at `C:\temp\epic-progress-tracker.html`

> **Screenshot: Example Usage**
>
> ![Epic Progress placeholder](screenshots/epic-progress-tracker.png)
> <!-- TODO: Add screenshot of Epic progress output -->

---

### DA-003-L · Epic Progress Snapshot (Lite)

| | |
|---|---|
| **File** | `delivery-analytics-epic-progress-tracker-lite.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Standard |

#### Overview

A lightweight version of the full Epic Progress Tracker. Produces a quick progress snapshot for all active top-level work items with auto-detected schema — minimal configuration, fast results.

#### How It Works

1. Auto-detects work item types, effort fields, and state model from a sample.
2. Traverses parent/child links to find all leaf-level descendants.
3. Computes total / done / remaining effort and % complete per Epic.
4. Applies simple risk flags (Critical / Stalled / On Track).

#### How to Use

1. Open the file and run the prompt.
2. Provide **Project Name**, **Organization Name**, and **Epic IDs**.
3. Review the concise progress summary table.

#### Key Outputs

- Schema detection summary
- Progress summary table with status flags
- Top 5 items needing attention

> **Note:** For detailed forecasting and HTML dashboards, use the full [Epic Progress Tracker](#da-003-u--epic-progress--completion-forecast).

---

### DA-005-U · Resource Load Balancing Index

| | |
|---|---|
| **File** | `delivery-analytics-resource-load-balancing-index.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Calculates a comprehensive Resource Load Balancing Index using statistical measures to quantify how evenly effort is distributed across team members. Identifies overloaded and underutilized resources and generates specific task-level rebalancing recommendations.

#### How It Works

1. Computes the **Gini coefficient** (overall and per sprint) — 0 = perfectly balanced, 1 = one person does everything.
2. Calculates **Coefficient of Variation** per sprint for dispersion measurement.
3. Constructs a **Lorenz Curve** comparing actual vs perfect equality distribution.
4. Builds a **Sprint-Level Balance Score** (max/min effort ratio).
5. Generates specific **rebalancing recommendations** with task-level suggestions.

#### Key Outputs

- Gini coefficient per sprint with trend
- Lorenz Curve data points
- Per-resource deviation from ideal equal-share
- Task-level rebalancing recommendations
- Interactive HTML dashboard at `C:\temp\resource-load-balancing-index.html`

---

### DA-004 · Resource Utilization Heatmap

| | |
|---|---|
| **File** | `delivery-analytics-resource-utilization-heatmap.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Provides a heatmap view of how resources are distributed across sprints, identifies workload imbalances (overloaded or underutilized), detects concentration risks (single-point dependencies), and surfaces capacity gaps.

#### How It Works

1. Retrieves all leaf-level work items and aggregates effort per resource per sprint.
2. Builds a resource × sprint heatmap with color-coded utilization.
3. Flags resources exceeding capacity thresholds and those with idle capacity.
4. Detects single-resource Epics (bus factor = 1).

#### Key Outputs

- Resource × Sprint utilization heatmap
- Overload and under-utilization flags
- Concentration risk indicators
- Interactive HTML dashboard at `C:\temp\resource-utilization-heatmap.html`

---

### DA-002-U · Sprint Velocity Trend Analysis

| | |
|---|---|
| **File** | `delivery-analytics-velocity-trend.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Tracks team delivery velocity across sprints, measures commitment vs completion accuracy, detects acceleration or deceleration trends, calculates rolling averages with confidence bands, forecasts future sprint capacity, and flags delivery risks.

#### How It Works

1. Measures velocity using the best available effort field (Story Points → Effort → Original Estimate → Count).
2. Computes commitment accuracy (planned vs delivered per sprint).
3. Calculates rolling averages, standard deviation bands, and trend direction.
4. Forecasts capacity for upcoming sprints based on observed velocity.

#### Key Outputs

- Sprint-by-sprint velocity table with commitment accuracy
- Rolling average with confidence bands
- Trend detection (accelerating / decelerating / stable)
- Capacity forecast for next sprints
- Interactive HTML dashboard at `C:\temp\velocity-trend.html`

---

## 2. Delivery Optimization Insights

### DOI-002-U · Effort Efficiency by Task Type

| | |
|---|---|
| **File** | `delivery-opt-effort-efficiency-by-task-type.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Determines whether effort estimates are consistent, calibrated, and proportionate to complexity. Detects common estimation anti-patterns like uniform padding, bimodal distributions, inflated testing, and underestimated integration.

#### How It Works

1. Groups tasks by detected task type (Development, Testing, Configuration, etc.).
2. Computes per-type statistics: min, max, mean, median, std dev, mode.
3. Calculates **Coefficient of Variation (CV)** per type — high CV = inconsistent estimation.
4. Cross-checks effort against Feature complexity (Complex vs Simple Features).
5. Detects 6 anti-patterns: Uniform Padding, Bimodal Distribution, Inflated Testing, Underestimated Integration, Extreme Outliers, Sprint Drift.
6. Generates calibration benchmark ranges per task type.

#### Key Outputs

- Effort distribution table per task type
- Consistency scores (CV) with thresholds
- Estimation anti-pattern detection results
- Calibration benchmarks and recommendations
- Interactive HTML dashboard at `C:\temp\effort-efficiency-by-task-type.html`

---

### DOI-001-U · Parallel Workstream Map

| | |
|---|---|
| **File** | `delivery-opt-parallel-workstream-map.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Builds a parallel workstream map by analyzing resource-to-Epic affinity, Feature-level execution patterns, and sprint-level concurrency to define independent delivery workstreams that can execute in parallel.

#### How It Works

1. Computes **Epic Concurrency Matrix** — which Epics run simultaneously and share resources.
2. Performs **Feature Dependency Analysis** — intra-Epic sequential vs parallel Features, cross-Epic coupling.
3. Defines **automated workstreams** (3–4) based on resource affinity clustering.
4. Builds a **workstream timeline** with Feature-level Gantt.
5. Detects **resource conflicts** where workstreams compete for the same person.
6. Identifies **merge/synchronization points** where workstreams must coordinate.
7. Generates **Mermaid swim-lane diagrams**.

#### Key Outputs

- Epic concurrency matrix
- Feature dependency analysis
- Workstream definitions with resource assignment
- Workstream timeline (Gantt)
- Resource conflict detection
- Mermaid diagram
- Interactive HTML dashboard at `C:\temp\parallel-workstream-map.html`

---

## 3. Quality & Risk Analysis

### QR-001-U · Sprint Bug Trend & Hotspot Analysis

| | |
|---|---|
| **File** | `quality-risk-bug-trend-analysis.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Tracks bug creation and resolution trends across sprints, identifies area-path hotspots with the highest defect density, calculates Mean Time to Resolve (MTTR) by severity, performs root cause analysis on closed bugs, and breaks down quality metrics per resource, per Epic, and per Feature.

#### How It Works

1. Retrieves all bug work items across sprints in scope.
2. Classifies by severity (auto-detected), state, and area path.
3. Computes creation/resolution rates, net bug flow, and aging.
4. Identifies hotspot areas with disproportionate defect density.
5. Calculates MTTR by severity tier.
6. Performs RCA field analysis on resolved bugs.

#### Key Outputs

- Bug creation vs resolution trend per sprint
- Severity distribution and aging analysis
- Area-path hotspot map
- MTTR by severity
- Per-resource and per-Epic quality breakdown
- Interactive HTML dashboard at `C:\temp\bug-trend-analysis.html`

---

### QR-002-U · Skill Concentration Risk

| | |
|---|---|
| **File** | `quality-risk-skill-concentration.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Analyzes how dependent the project is on specific skill sets by identifying single-point-of-failure skills, plotting skill demand curves across sprints, building a cross-skilling feasibility matrix, and calculating composite Skill Risk Scores.

#### How It Works

1. Maps task types to skill sets and identifies which resources cover which skills.
2. Detects **SPOF skills** — skills where only one resource is assigned.
3. Quantifies the delivery delay if a SPOF resource becomes unavailable.
4. Builds a **skill demand curve** per sprint to detect demand spikes.
5. Generates a **cross-skilling feasibility matrix** (which resources could cover which skills).
6. Computes a composite **Skill Risk Score** per skill type.

#### Key Outputs

- Skill distribution matrix
- SPOF skills with impact quantification
- Skill demand curve across sprints
- Cross-skilling feasibility matrix
- Risk-ranked mitigation recommendations
- Interactive HTML dashboard at `C:\temp\skill-concentration-risk.html`

---

## 4. Reporting & Visualization

### RV-001-U · Sprint Retrospective Data Pack

| | |
|---|---|
| **File** | `reporting-sprint-retrospective-data-pack.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Generates a comprehensive data-driven retrospective summary covering delivery metrics, quality indicators, team performance breakdowns, anomaly detection, and actionable improvement recommendations. Ready for use in sprint retrospective and review meetings.

#### How It Works

1. Analyzes the **review sprint** (last in scope) against **historical sprints** for trend comparison.
2. Computes velocity, commitment accuracy, scope change, and burn-down.
3. Tracks bug creation/resolution and severity distribution.
4. Breaks down per-resource contribution, capacity utilization, and estimation accuracy.
5. Detects anomalies — statistical outliers in effort, velocity, or resource loading.
6. Generates improvement recommendations based on observed patterns.

#### Key Outputs

- Delivery metrics (velocity, commitment accuracy, scope change)
- Quality indicators (bugs, severity, MTTR)
- Team performance breakdown per resource
- Anomaly detection with flags
- Corrective action recommendations
- Interactive HTML dashboard at `C:\temp\sprint-retrospective-data-pack.html`

---

## 5. Resource Management

### RM-002-U · Bus Factor Analysis

| | |
|---|---|
| **File** | `resource-mgmt-bus-factor-analysis.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Quantifies resource dependency risk by calculating the blast radius of losing any single team member, computing substitutability scores, simulating 1-sprint absence impact, calculating bus factor per Epic, and generating prioritized mitigation recommendations.

#### How It Works

1. Maps each resource to their assigned effort, tasks, Features, and Epics.
2. Calculates **blast radius** — how much effort, how many Features/Epics are impacted if a resource is lost.
3. Computes **substitutability score** — task-type overlap with other team members.
4. Simulates **1-sprint absence** — delayed tasks, slipping Features, downstream testing delays.
5. Calculates **bus factor per Epic** — minimum resources whose absence halts the Epic.
6. Generates **mitigation recommendations** — knowledge transfer priorities and backup assignments.

#### Key Outputs

- Per-resource blast radius table
- Substitutability scores
- Absence simulation results
- Per-Epic bus factor
- Cross-training recommendations
- Interactive HTML dashboard at `C:\temp\bus-factor-analysis.html`

---

### RM-001-U · Capacity vs Allocation Gap Analysis

| | |
|---|---|
| **File** | `resource-mgmt-capacity-gap-analysis.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Compares each team member's available capacity against their allocated and remaining work across sprints. Detects over-allocation and under-utilization patterns, identifies unassigned work, and recommends specific rebalancing actions.

#### Key Outputs

- Per-resource capacity vs allocation comparison per sprint
- Over-allocation and under-utilization flags
- Unassigned work inventory
- Rebalancing recommendations
- Interactive HTML dashboard at `C:\temp\capacity-gap-analysis.html`

---

### RM-003-U · Idle Capacity Windows

| | |
|---|---|
| **File** | `resource-mgmt-idle-capacity-windows.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Identifies unused resource hours per sprint by comparing planned effort against available capacity. Quantifies total available slack (rebalancing budget), generates skill-aware rebalancing recommendations, and simulates a best-case rebalanced schedule.

#### Key Outputs

- Capacity utilization matrix (planned vs capacity vs free/overload per resource per sprint)
- Total available slack quantification
- Skill-aware rebalancing recommendations
- Before vs after sprint loading simulation
- Interactive HTML dashboard at `C:\temp\idle-capacity-windows.html`

---

## 6. Risk Management Insights

### RMI-001-U · Data-Driven Risk Register

| | |
|---|---|
| **File** | `risk-mgmt-data-driven-risk-register.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Generates an automated Risk Register by detecting and scoring risks across 10 categories — resource overload, sprint overload, bus factor, late concentration, skill bottleneck, testing lag, scope dominance, feature complexity, cross-sprint dependencies, and unbalanced sprints. Each risk is quantified with severity, likelihood, and impact.

#### Key Outputs

- Scored risk register with 10-category detection
- 5×5 risk heatmap (probability × impact)
- Top-10 detailed mitigation plans
- Executive risk summary
- Interactive HTML dashboard at `C:\temp\data-driven-risk-register.html`

---

### RMI-004-U · Epic Risk Scorecard

| | |
|---|---|
| **File** | `risk-mgmt-epic-risk-scorecard.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Calculates a composite Risk Score per Epic by evaluating 7 weighted factors — Size Risk, Resource Concentration, Sprint Concentration, Timeline Spread, Skill Diversity, Testing Adequacy, and Late Delivery Risk. Each factor is scored 1–10, combined into an overall score, and classified into Green/Amber/Red tiers.

#### Key Outputs

- Per-Epic composite risk score table
- Per-factor breakdown (7 factors × N Epics)
- Radar charts for top riskiest Epics
- Cross-Epic comparison
- Targeted mitigation recommendations
- Interactive HTML dashboard at `C:\temp\epic-risk-scorecard.html`

---

### RMI-003-U · Sprint Overcommit Probability

| | |
|---|---|
| **File** | `risk-mgmt-sprint-overcommit-probability.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Calculates a composite Sprint Overcommit Probability score for each sprint by evaluating 6 weighted factors — Load Factor, Concentration Factor, Complexity Factor, Dependency Factor, Resource Spread, and Historical Buffer.

#### Key Outputs

- Per-sprint overcommit probability scores
- Per-factor breakdown (6 factors × N sprints)
- Radar chart comparison across sprints
- Per-sprint mitigation recommendations
- Trend analysis
- Interactive HTML dashboard at `C:\temp\sprint-overcommit-probability.html`

---

### RMI-002-U · Task Dependency Chain Analysis

| | |
|---|---|
| **File** | `risk-mgmt-task-dependency-chain.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Analyzes implicit task dependency chains within user stories — mapping Dev→Test execution order, detecting sprint boundary crossings, simulating testing bottleneck cascades, and discovering critical dependency paths.

#### Key Outputs

- Intra-story dependency mapping (Dev → Test chains)
- Dependency chain length quantification
- Sprint boundary crossing detection
- Testing bottleneck cascade simulation
- Critical dependency path identification
- Mermaid dependency flowchart
- Interactive HTML dashboard at `C:\temp\task-dependency-chain.html`

---

## 7. Scope & Complexity Insights

### SCI-005-U · Effort per Functional Module

| | |
|---|---|
| **File** | `scope-complexity-effort-per-functional-module.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Analyzes effort distribution across functional modules (Epics and Features), validates Epic-Feature mapping (orphan stories, cross-Epic splits), compares complexity via effort-per-requirement ratios, builds an Epic sprint timeline, and generates a Feature priority matrix for management attention.

#### Key Outputs

- Per-Epic and per-Feature effort breakdown
- Epic-Feature mapping validation (orphan/misaligned stories)
- Effort-per-requirement complexity comparison
- Epic sprint timeline (delivery concentration vs spread)
- Feature priority matrix
- Interactive HTML dashboard at `C:\temp\effort-per-functional-module.html`

---

### SCI-002-U · Epic Effort Comparison

| | |
|---|---|
| **File** | `scope-complexity-epic-effort-comparison.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Compares functional complexity across modules (Epics) by calculating average effort per story, producing per-Feature breakdowns, cross-Epic distribution comparisons, a normalization index for requirement density, and sprint planning implications.

#### Key Outputs

- Per-Epic average effort per story
- Per-Feature statistical breakdowns
- Cross-Epic effort distribution comparison (box plots)
- Normalization index (effort vs requirement density)
- Sprint planning capacity guidance
- Interactive HTML dashboard at `C:\temp\epic-effort-comparison.html`

---

### SCI-003-U · High-Effort Outlier Stories

| | |
|---|---|
| **File** | `scope-complexity-high-effort-outlier-stories.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Identifies high-effort outlier stories using statistical detection (mean + 1.5σ and P90 thresholds), classifies root causes (task-type diversity, high individual estimates, excessive task count), provides splitting recommendations, and assesses sprint/resource/critical-path risk.

#### Key Outputs

- Outlier stories ranked by effort
- Root cause classification per outlier
- Splitting recommendations
- Multi-dimensional risk assessment
- Interactive HTML dashboard at `C:\temp\high-effort-outlier-stories.html`

---

### DA-006-U · Story Complexity Distribution

| | |
|---|---|
| **File** | `scope-complexity-story-complexity-distribution.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Analyzes User Story complexity distribution based on task decomposition patterns — task count and effort distributions, per-Epic complexity ratings, task-type mix classification (simple vs medium vs complex), and complexity flag detection for stories that are candidates for splitting.

#### Key Outputs

- Story complexity distribution table
- Per-Epic complexity ratings
- Task-type mix classification
- Complexity flags (splitting candidates, integration risk, under-decomposed)
- Interactive HTML dashboard at `C:\temp\story-complexity-distribution.html`

---

### SCI-004-U · Task Type Distribution

| | |
|---|---|
| **File** | `scope-complexity-task-type-distribution.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Analyzes task-type distribution across the project — effort split between Configuration, Development, Integration, Testing, and other types at overall, per-Epic, and per-Sprint levels. Calculates dev-to-test ratios against industry benchmarks and detects phasing patterns.

#### Key Outputs

- Task-type distribution (overall, per-Epic, per-Sprint)
- Dev-to-test ratio benchmarking (60–70% dev / 30–40% test)
- Effort calibration assessment per task type
- Phasing pattern detection (Configuration early, Integration late)
- Interactive HTML dashboard at `C:\temp\task-type-distribution.html`

---

## 8. Sprint & Iteration Insights

### SI-001-U · Carryover & Spillover Analysis

| | |
|---|---|
| **File** | `sprint-insights-carryover-analysis.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Identifies work items spilling from one sprint to another, quantifies carryover rates and trends, detects chronic spillover items (3+ consecutive sprints), assesses sprint planning accuracy, and correlates carryover with item size, resource, and Epic to surface root causes.

#### Key Outputs

- Sprint-by-sprint carryover rates with trend
- Chronic spillover items (repeat offenders)
- Planning accuracy assessment (commitment vs completion)
- Root cause correlation (size, resource, Epic)
- Mid-sprint scope addition detection
- Interactive HTML dashboard at `C:\temp\carryover-analysis.html`

---

## 9. Schedule & Timeline Insights

### ST-004-U · Critical Path Analysis (Features)

| | |
|---|---|
| **File** | `schedule-timeline-critical-path-features.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Computes a Critical Path Score (CPS) for each Feature by combining lead time (sprint span), resource dependency count, effort intensity, and effort distribution pattern. Ranks Features by schedule criticality to focus management attention on the highest-risk items.

#### Key Outputs

- Per-Feature Critical Path Score
- Lead time, resource dependency, effort intensity, and distribution pattern scores
- Full-span features with zero slack
- Single-resource bottleneck identification
- Resource conflicts across critical features
- Interactive HTML dashboard at `C:\temp\critical-path-features.html`

---

### ST-002-U · Epic Completion Forecast

| | |
|---|---|
| **File** | `schedule-timeline-epic-completion-forecast.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Builds cumulative burnup models for each Epic, forecasts the completion sprint using observed velocity, detects scope creep, identifies fragile effort concentration patterns, and flags Epics at risk of missing their delivery window.

#### Key Outputs

- Per-Epic cumulative burnup chart
- Velocity-based completion forecast
- Scope creep detection
- Effort concentration risk analysis
- At-risk delivery flags
- Early-completion candidates for capacity reallocation
- Interactive HTML dashboard at `C:\temp\epic-completion-forecast.html`

---

### ST-001-U · Feature Delivery Timeline (Gantt)

| | |
|---|---|
| **File** | `schedule-timeline-feature-delivery-gantt.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Derives each Feature's effective start and end sprint from leaf-level task data, builds an effort-density Gantt timeline, computes sprint-level load profiles, and detects scheduling risks (late starts, long spans, overloads, resource contention).

#### Key Outputs

- Feature-level Gantt timeline (start sprint → end sprint)
- Sprint load profile
- Scheduling risk detection
- Per-Epic grouping
- Interactive HTML dashboard at `C:\temp\feature-delivery-gantt.html`

---

### ST-005-U · Spillover Simulation

| | |
|---|---|
| **File** | `schedule-timeline-spillover-simulation.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Simulates multiple capacity and resource scenarios to forecast whether remaining work will spill beyond a target sprint, quantifies additional sprints required under each scenario, detects dependency-chain bottlenecks, and recommends the optimal staffing strategy.

#### Key Outputs

- Multi-scenario simulation results
- Additional sprints required per scenario
- Dependency-chain bottleneck identification
- Resource role constraint analysis
- Cost-benefit recommendation for optimal staffing
- Interactive HTML dashboard at `C:\temp\spillover-simulation.html`

---

### ST-003-U · Sprint Velocity Distribution

| | |
|---|---|
| **File** | `schedule-timeline-sprint-velocity-distribution.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Analyzes velocity distribution across sprints with task-type breakdowns, computes statistical variance and stability metrics (mean, std dev, CV), detects front-loaded vs back-loaded patterns, identifies outlier sprints, and tracks task-type mix evolution.

#### Key Outputs

- Sprint velocity distribution with task-type breakdown
- Statistical stability metrics
- Schedule loading pattern detection (front/back-loaded)
- Outlier sprint identification
- Task-type mix evolution trend
- Interactive HTML dashboard at `C:\temp\sprint-velocity-distribution.html`

---

## 10. Stakeholder & Executive Reporting

### SER-001-U · Executive Summary Dashboard

| | |
|---|---|
| **File** | `stakeholder-executive-summary-dashboard.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Generates a steering-committee-ready Executive Summary Dashboard that condenses an entire Azure DevOps project into a single presentation-grade document. Designed for leadership review with traffic-light status indicators throughout.

#### How It Works

1. Produces a **Project Snapshot** — scope counts, planned effort, team size, sprint structure.
2. Builds a **Scope by Module** table — per-Epic/Feature completion and status.
3. Generates a **condensed Gantt Timeline** — one row per Epic with sprint span and traffic-light health.
4. Compiles a **Resource Summary** — utilization, auto-detected roles, risk flags.
5. Identifies **Top 3 Risks** — data-driven, scored by likelihood × impact.
6. Calculates **Key Delivery Metrics** — effort per requirement, Dev:Test ratio, Schedule Balance Index, Resource Gini Coefficient.
7. Generates a **Decisions Needed** section — auto-generated from data triggers.

#### Key Outputs

- Presentation-grade markdown (suitable for PowerPoint conversion)
- Project snapshot, scope by module, condensed Gantt
- Resource summary, top risks, key metrics
- Decision points with recommended actions
- Interactive HTML dashboard at `C:\temp\executive-summary-dashboard.html`

---

### SER-002-U · Readiness Timeline

| | |
|---|---|
| **File** | `stakeholder-readiness-timeline.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Determines when each functional module reaches key delivery milestones — Dev Start, Dev Complete, Test Start, Test Complete, Module Ready. Produces readiness waterfalls, demo readiness assessments, integration readiness checks, and Go-Live readiness scores.

#### Key Outputs

- Module milestone table (per Epic/Feature phase boundaries)
- Readiness waterfall (cumulative module completion by sprint)
- Demo readiness per sprint with Sprint Review content suggestions
- Integration readiness with cross-module dependency checks
- Go-Live readiness score curve
- Interactive HTML dashboard at `C:\temp\readiness-timeline.html`

---

### SER-003-U · Sprint Planning Cheat Sheet

| | |
|---|---|
| **File** | `stakeholder-sprint-planning-cheat-sheet.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Generates a per-sprint one-page Sprint Planning Cheat Sheet suitable for sprint planning meetings and print-out. Each cheat sheet is self-contained with sprint header, scope hierarchy, resource allocation, auto-generated goals, risks, decisions, and success criteria.

#### Key Outputs (per sprint)

- Sprint header (dates, effort, utilization, scope, Dev:Test, carryover)
- What's Being Delivered table (Epic → Feature → Story → Task)
- Resource allocation with role detection and utilization
- Auto-generated sprint goals (top 3)
- Dependencies and risks (max 5)
- Key decisions (descoping, rebalancing, demo priorities)
- Success criteria checklist
- Print-optimized with page breaks between sprints
- Interactive HTML dashboard at `C:\temp\sprint-planning-cheat-sheets.html`

---

### SER-004-U · Weekly Status Report Template

| | |
|---|---|
| **File** | `stakeholder-weekly-status-report.prompt.md` |
| **Version** | v1.0.0 |
| **Complexity** | Advanced |

#### Overview

Generates a pre-filled Weekly Status Report Template populated with current Azure DevOps project data. Combines auto-generated content with clearly marked `[_____]` placeholders for manual input. Formatted for direct email or SharePoint posting.

#### Key Outputs

- Report header with overall Green/Amber/Red status
- Sprint progress (planned vs actual vs variance)
- Accomplishments (auto-generated from completed items)
- Planned next period (auto-generated from remaining work)
- Epic status summary with traffic-light health
- Resource utilization (planned pre-filled, actuals as placeholders)
- Risks & issues (data-driven, max 7, with mitigation suggestions)
- Decisions required (auto-generated from triggers)
- Key metrics trend (velocity, bugs, utilization vs prior sprint)
- Interactive HTML dashboard at `C:\temp\weekly-status-report.html`

---

## 11. Work Item Management

### WM-001-U · Work Item Hygiene Audit

| | |
|---|---|
| **File** | `work-item-mgmt-hygiene-audit.prompt.md` |
| **Version** | v2.0.0 |
| **Complexity** | Advanced |

#### Overview

Detects and classifies work item hygiene violations — missing required fields, broken hierarchy links, stale items, unassigned active work, unplanned items, inconsistent state transitions, and estimation gaps. Calculates an overall hygiene score and generates a prioritized cleanup action plan.

#### Key Outputs

- Hygiene violation inventory by category
- Overall hygiene score with per-area, per-resource, and per-Epic breakdowns
- Repeat offender identification
- Reporting impact quantification
- Prioritized cleanup action plan
- Interactive HTML dashboard at `C:\temp\hygiene-audit.html`

---

## Prompt Template

| | |
|---|---|
| **File** | `_template-ado-mcp-prompt.md` |
| **Purpose** | Reusable blank template for creating new prompts |

Use this template when creating new prompts for the library. It includes:

- YAML frontmatter structure (`agent: agent` — no `tools:` or `mode:` fields)
- Comment block with Prompt ID, Category, Tags, Author, Version, Complexity, Compatibility
- Full 3-phase execution structure (Schema Discovery → Data Retrieval → Analysis)
- Standard sections: Purpose, Design Principles, Inputs, Phase 1–3, Output Format, HTML Dashboard, Error Handling, Data Quality Report, Key Insights
- Guidance comments with examples and common patterns

### Creating a New Prompt

1. Copy `_template-ado-mcp-prompt.md` to a new file following the naming convention:
   ```
   {category-prefix}-{descriptive-name}.prompt.md
   ```
2. Replace all `[PLACEHOLDER]` values.
3. Delete guidance comments (lines starting with `<!--`).
4. Assign a Prompt ID using the next available number in the category prefix.
5. Test with a real Azure DevOps project.

---

## Tips & Best Practices

### Getting the Best Results

1. **Provide at least 2 sprints** — most prompts need multiple sprints for trend analysis and comparison.
2. **Scope with Epic IDs** — for large projects, use `epicIds` to focus on specific modules.
3. **Check the Schema Summary** — always review the detected configuration to ensure fields and states mapped correctly.
4. **Review the Data Quality Report** — the confidence badge (🟢/🟡/🔴) tells you how reliable the analysis is.

### Common Pitfalls

| Pitfall | Solution |
|---------|----------|
| Effort fields not populated on Tasks | Prompts fall back to item count, but analysis quality degrades. Populate Original Estimate on Tasks for best results. |
| Sprint names don't match | Provide sprint names exactly as they appear in Azure DevOps. Check the error log for suggested corrections. |
| Too many work items (slow queries) | Scope with `epicIds` to reduce the dataset. Pagination handles large datasets but takes time. |
| HTML dashboard doesn't render charts | Ensure network access to `cdn.jsdelivr.net` for Chart.js CDN. |
| Missing parent links | Some analyses require Epic → Feature → Story → Task hierarchy. Ensure work items have Parent links set. |

### Recommended Prompt Combinations

| Scenario | Prompts to Run |
|----------|---------------|
| **Sprint Planning** | Sprint Planning Cheat Sheet → Capacity Gap Analysis → Sprint Overcommit Probability |
| **Sprint Retrospective** | Sprint Retrospective Data Pack → Carryover Analysis → Velocity Trend |
| **Executive Review** | Executive Summary Dashboard → Epic Risk Scorecard → Readiness Timeline |
| **Risk Assessment** | Data-Driven Risk Register → Bus Factor Analysis → Skill Concentration Risk |
| **Estimation Review** | Effort Efficiency by Task Type → Story Complexity Distribution → High-Effort Outlier Stories |
| **Resource Planning** | Resource Utilization Heatmap → Load Balancing Index → Idle Capacity Windows |

---

## Troubleshooting

| Issue | Resolution |
|-------|-----------|
| Prompt doesn't appear in Copilot Chat | Ensure `.prompt.md` files are in the correct folder (user prompts or `.github/prompts/`). Restart VS Code. |
| MCP Server not connected | Check `MCP: List Servers` in Command Palette. Re-authenticate if needed. |
| "No work items found" | Verify project name, organization name, and sprint names are correct. Check access permissions. |
| HTML dashboard is blank | Open the `.html` file in a browser. Check browser console for Chart.js loading errors. |
| Query pagination seems incomplete | The prompt auto-paginates (50 IDs/query, 200 IDs/batch). If data still seems missing, verify iteration path assignments in ADO. |
| Wrong effort field detected | The prompt uses the first field with >50% population. Populate your preferred effort field on more items. |

---

## License

This prompt library is provided for internal use. See your organization's licensing terms for redistribution guidelines.
