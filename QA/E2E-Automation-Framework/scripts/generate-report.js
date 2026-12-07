/**
 * HTML Report Generator — Creates a standalone HTML email report
 * for test execution results. Can be opened in browser or sent via email.
 *
 * Usage: import { generateHtmlReport } from './generate-report.js';
 */

import { writeFileSync } from 'fs';

/**
 * Generate a self-contained HTML report.
 * @param {object} data - Execution data
 * @param {string} outputPath - Where to write the HTML file
 */
export function generateHtmlReport(data, outputPath) {
  const {
    runId, runName, planId, suiteId, timestamp,
    durationMs, project, environment, appName, results
  } = data;

  const passed = results.filter(r => r.status === 'Passed').length;
  const failed = results.filter(r => r.status === 'Failed').length;
  const total = results.length;
  const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;
  const duration = (durationMs / 1000).toFixed(0);
  const ts = timestamp.slice(0, 19).replace('T', ' ');
  const overallColor = failed === 0 ? '#28a745' : '#dc3545';
  const overallText = failed === 0 ? 'ALL PASSED' : `${failed} FAILED`;

  const resultRows = results.map((r, i) => {
    const color = r.status === 'Passed' ? '#28a745' : '#dc3545';
    const icon = r.status === 'Passed' ? '✅' : '❌';
    const bgColor = r.status === 'Passed' ? '#f6fff6' : '#fff6f6';
    const dur = (r.durationMs / 1000).toFixed(1);

    const evidenceIcons = [
      r.hasScreenshot ? '📸' : '',
      r.hasVideo ? '🎥' : '',
    ].filter(Boolean).join(' ') || '—';

    let errorHtml = '';
    if (r.status === 'Failed') {
      errorHtml = `<div style="margin-top:6px; padding:6px 10px; background:#fff0f0; border-left:3px solid #dc3545; font-size:12px;">`;
      if (r.failedStep) {
        errorHtml += `<b>Failed at:</b> ${esc(r.failedStep)}<br>`;
      }
      if (r.error) {
        errorHtml += `<span style="color:#666;">${esc(r.error.substring(0, 250))}</span>`;
      }
      errorHtml += `</div>`;
    }

    return `
      <tr style="background:${bgColor}; border-bottom:1px solid #e8e8e8;">
        <td style="padding:10px 8px; text-align:center; font-weight:bold; color:#888;">${i + 1}</td>
        <td style="padding:10px 8px;">
          <div style="font-weight:600; color:#333;">TC #${r.tcId}</div>
          <div style="color:#555; margin-top:2px;">${esc(r.tcName)}</div>
          ${errorHtml}
        </td>
        <td style="padding:10px 8px; text-align:center;">
          <span style="color:${color}; font-weight:bold; font-size:14px;">${icon} ${r.status}</span>
        </td>
        <td style="padding:10px 8px; text-align:center; color:#666;">${dur}s</td>
        <td style="padding:10px 8px; text-align:center; font-size:16px;">${evidenceIcons}</td>
      </tr>`;
  }).join('');

  const passRateBg = passRate === 100 ? '#28a745' : passRate >= 80 ? '#5cb85c' : passRate >= 50 ? '#ffc107' : '#dc3545';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Test Execution Report — Run #${runId}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', -apple-system, Arial, sans-serif; margin: 0; padding: 0; background: #f0f2f5; color: #333; }
    .container { max-width: 820px; margin: 24px auto; background: #fff; border-radius: 12px; box-shadow: 0 4px 16px rgba(0,0,0,0.08); overflow: hidden; }
    .header { background: linear-gradient(135deg, ${overallColor}, ${overallColor}dd); color: white; padding: 28px 32px; }
    .header h1 { margin: 0 0 6px 0; font-size: 24px; font-weight: 600; }
    .header .subtitle { opacity: 0.9; font-size: 14px; }
    .summary-bar { display: flex; padding: 0; border-bottom: 1px solid #eee; }
    .summary-item { flex: 1; text-align: center; padding: 18px 12px; border-right: 1px solid #eee; }
    .summary-item:last-child { border-right: none; }
    .summary-item .value { font-size: 28px; font-weight: 700; line-height: 1.2; }
    .summary-item .label { font-size: 11px; color: #888; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px; }
    .summary-item.passed .value { color: #28a745; }
    .summary-item.failed .value { color: #dc3545; }
    .summary-item.rate .value { display: inline-block; background: ${passRateBg}; color: #fff; padding: 4px 14px; border-radius: 16px; font-size: 18px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; padding: 16px 32px; gap: 10px; background: #fafafa; border-bottom: 1px solid #eee; font-size: 13px; }
    .info-grid .item b { color: #444; }
    .info-grid .item span { color: #666; }
    table { width: 100%; border-collapse: collapse; }
    thead th { background: #f5f5f5; padding: 10px 8px; text-align: left; font-size: 12px; color: #777; font-weight: 600; text-transform: uppercase; letter-spacing: 0.3px; border-bottom: 2px solid #eee; }
    .footer { padding: 20px 32px; text-align: center; font-size: 12px; color: #aaa; border-top: 1px solid #eee; background: #fafafa; }
    .footer a { color: #0078d4; text-decoration: none; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
    .badge-pass { background: #e6f4ea; color: #28a745; }
    .badge-fail { background: #fde8e8; color: #dc3545; }
    @media (max-width: 600px) {
      .summary-bar { flex-wrap: wrap; }
      .summary-item { flex: 0 0 50%; }
      .info-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <div class="header">
      <h1>${failed === 0 ? '✅' : '⚠️'} Test Execution Report</h1>
      <div class="subtitle">Run #${runId} &bull; ${ts} &bull; ${esc(project)}</div>
    </div>

    <!-- Summary Bar -->
    <div class="summary-bar">
      <div class="summary-item">
        <div class="value">${total}</div>
        <div class="label">Total Tests</div>
      </div>
      <div class="summary-item passed">
        <div class="value">${passed}</div>
        <div class="label">Passed</div>
      </div>
      <div class="summary-item failed">
        <div class="value">${failed}</div>
        <div class="label">Failed</div>
      </div>
      <div class="summary-item">
        <div class="value">${duration}s</div>
        <div class="label">Duration</div>
      </div>
      <div class="summary-item rate">
        <div class="value">${passRate}%</div>
        <div class="label">Pass Rate</div>
      </div>
    </div>

    <!-- Info Grid -->
    <div class="info-grid">
      <div class="item"><b>Project:</b> <span>${esc(project)}</span></div>
      <div class="item"><b>Environment:</b> <span>${esc(environment)}</span></div>
      <div class="item"><b>App:</b> <span>${esc(appName || 'N/A')}</span></div>
      <div class="item"><b>Overall:</b> <span class="badge ${failed === 0 ? 'badge-pass' : 'badge-fail'}">${overallText}</span></div>
      <div class="item"><b>Test Plan:</b> <span>#${planId}</span></div>
      <div class="item"><b>Test Suite:</b> <span>#${suiteId}</span></div>
    </div>

    <!-- Results Table -->
    <table>
      <thead>
        <tr>
          <th style="width:40px; text-align:center;">#</th>
          <th>Test Case</th>
          <th style="width:90px; text-align:center;">Result</th>
          <th style="width:70px; text-align:center;">Duration</th>
          <th style="width:70px; text-align:center;">Evidence</th>
        </tr>
      </thead>
      <tbody>
        ${resultRows}
      </tbody>
    </table>

    <!-- Footer -->
    <div class="footer">
      Generated by <b>AI Enabled Test Automation Framework</b> &mdash; Agentic QA Platform for Dynamics 365 CE<br>
      <a href="${esc(environment)}">Open D365 CE</a> &bull;
      <a href="https://dev.azure.com/">View in Azure DevOps</a>
    </div>
  </div>
</body>
</html>`;

  writeFileSync(outputPath, html, 'utf-8');
}

function esc(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
