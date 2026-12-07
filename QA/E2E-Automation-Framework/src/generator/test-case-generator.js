import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import Handlebars from 'handlebars';
import { getLogger } from '../utils/logger.js';
import { validateTestCaseDesigns } from '../utils/validator.js';
import { createLLMProvider } from '../services/llm/index.js';
import { getConfig } from '../../config/config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const log = getLogger('test-case-generator');

// Load prompt templates
const systemPrompt = readFileSync(
  resolve(__dirname, 'prompts', 'system.txt'), 'utf-8'
);
const userTemplate = Handlebars.compile(
  readFileSync(resolve(__dirname, 'prompts', 'user-template.txt'), 'utf-8')
);

/**
 * Test Case Generator — uses LLM to generate TestCaseDesign[] from a NormalizedStorySpec + D365 context.
 */
export class TestCaseGenerator {
  constructor(llmProvider) {
    this.llm = llmProvider || createLLMProvider(getConfig().llm);
  }

  /**
   * Generate test case designs from a normalized story and D365 CE context.
   * @param {object} storySpec - NormalizedStorySpec
   * @param {object} d365Context - { entityMetadata, formLayout, businessRules, optionSets }
   * @returns {Promise<object[]>} Array of TestCaseDesign objects
   */
  async generate(storySpec, d365Context = {}) {
    log.info({
      storyId: storySpec.source.adoWorkItemId,
      acCount: storySpec.acceptanceCriteria.length,
    }, 'Generating test cases');

    // Build user prompt from template
    const userPrompt = userTemplate({
      storyId: storySpec.source.adoWorkItemId,
      storyTitle: storySpec.title,
      storyDescription: storySpec.description,
      acceptanceCriteria: storySpec.acceptanceCriteria,
      designRefs: storySpec.designRefs || { fddLinks: [], tddLinks: [] },
      entityMetadata: d365Context.entityMetadata || null,
      formLayout: d365Context.formLayout || null,
      businessRules: d365Context.businessRules || null,
      optionSets: d365Context.optionSets || null,
      appName: d365Context.appName || '',
      appId: d365Context.appId || '',
      envUrl: d365Context.envUrl || '',
    });

    // Call LLM
    const response = await this.llm.generate(systemPrompt, userPrompt);

    // Parse JSON response
    let parsed;
    try {
      parsed = JSON.parse(response);
    } catch (err) {
      // Try to extract JSON from markdown code block
      const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[1]);
      } else {
        throw new Error(`Failed to parse LLM response as JSON: ${err.message}`);
      }
    }

    const testCases = parsed.testCases || parsed;
    if (!Array.isArray(testCases)) {
      throw new Error('LLM response does not contain a testCases array');
    }

    // Backfill legacy payloads and enforce deterministic external keys.
    let normalizedCases = this._normalizeGeneratedCases(testCases, storySpec);

    // Validate each test case against schema.
    const validation = validateTestCaseDesigns(normalizedCases);
    if (!validation.valid) {
      log.warn({ invalidItems: validation.invalidItems }, 'Generated test cases failed schema validation');
      throw new Error(`Schema validation failed for generated test cases: ${JSON.stringify(validation.invalidItems)}`);
    }

    const duplicateError = this._findDuplicateExternalKey(normalizedCases);
    if (duplicateError) {
      throw new Error(`Duplicate externalKey detected: ${duplicateError}`);
    }

    let coverageIssues = this._validateCoverage(normalizedCases, storySpec);
    if (coverageIssues.length > 0) {
      log.warn({ coverageIssues }, 'Initial generation missed coverage; attempting repair pass');
      normalizedCases = await this._repairCoverage(storySpec, normalizedCases, coverageIssues);

      const repairedValidation = validateTestCaseDesigns(normalizedCases);
      if (!repairedValidation.valid) {
        throw new Error(`Schema validation failed after coverage repair: ${JSON.stringify(repairedValidation.invalidItems)}`);
      }

      const repairedDuplicate = this._findDuplicateExternalKey(normalizedCases);
      if (repairedDuplicate) {
        throw new Error(`Duplicate externalKey detected after coverage repair: ${repairedDuplicate}`);
      }

      coverageIssues = this._validateCoverage(normalizedCases, storySpec);
      if (coverageIssues.length > 0) {
        log.warn({ coverageIssues }, 'Coverage still incomplete after repair; applying deterministic fallback');
        normalizedCases = this._synthesizeCoverageGaps(storySpec, normalizedCases, coverageIssues);

        const fallbackValidation = validateTestCaseDesigns(normalizedCases);
        if (!fallbackValidation.valid) {
          throw new Error(`Schema validation failed after coverage fallback: ${JSON.stringify(fallbackValidation.invalidItems)}`);
        }

        const fallbackDuplicate = this._findDuplicateExternalKey(normalizedCases);
        if (fallbackDuplicate) {
          throw new Error(`Duplicate externalKey detected after coverage fallback: ${fallbackDuplicate}`);
        }

        coverageIssues = this._validateCoverage(normalizedCases, storySpec);
        if (coverageIssues.length > 0) {
          throw new Error(`CoverageThresholdNotMet: ${coverageIssues.join('; ')}`);
        }
      }
    }

    log.info({ count: normalizedCases.length }, 'Test cases generated successfully');
    return normalizedCases;
  }

  _normalizeGeneratedCases(testCases, storySpec) {
    const storyId = storySpec?.source?.adoWorkItemId;

    return testCases.map(tc => {
      const traceability = tc.traceability || {};
      const acIds = this._resolveAcIds(traceability, storySpec);
      const type = (tc.type || '').toString().toLowerCase();
      const priority = (tc.priority || '').toString().toUpperCase();
      const canonicalTitle = (tc.title || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');

      // External key is always deterministic and idempotent.
      const hashInput = `${storyId}|${acIds.slice().sort().join(',')}|${type}|${priority}|${canonicalTitle}`;
      const externalKey = createHash('sha256').update(hashInput).digest('hex').slice(0, 32);

      const normalizedSteps = Array.isArray(tc.steps)
        ? tc.steps.map((step, index) => ({
          order: Number.isInteger(step.order) ? step.order : index + 1,
          action: step.action,
          expected: step.expected,
          ...(typeof step.data === 'string' ? { data: step.data } : {}),
        }))
        : tc.steps;

      return {
        ...tc,
        type,
        priority,
        externalKey,
        steps: normalizedSteps,
        traceability: {
          storyId,
          acceptanceCriteriaIds: acIds,
        },
      };
    });
  }

  _resolveAcIds(traceability, storySpec) {
    if (Array.isArray(traceability.acceptanceCriteriaIds) && traceability.acceptanceCriteriaIds.length > 0) {
      return this._normalizeAcIds(traceability.acceptanceCriteriaIds);
    }

    if (Number.isInteger(traceability.acceptanceCriteriaIndex)) {
      return [`AC${traceability.acceptanceCriteriaIndex + 1}`];
    }

    const acCount = Array.isArray(storySpec?.acceptanceCriteria) ? storySpec.acceptanceCriteria.length : 0;
    if (acCount > 0) {
      // Legacy fallback: map to first AC when traceability is absent.
      return ['AC1'];
    }

    return ['AC1'];
  }

  /**
   * Normalize acceptance criteria IDs to 1-based AC numbering.
   * If any ID is 0-based (e.g. AC0 present), shift the whole set up by one so
   * coverage validation (which expects AC1..ACn) does not report false gaps.
   */
  _normalizeAcIds(acIds) {
    const parsed = acIds
      .map(id => {
        const match = /^AC(\d+)$/i.exec(String(id).trim());
        return match ? Number.parseInt(match[1], 10) : null;
      })
      .filter(n => Number.isInteger(n));

    if (parsed.length === 0) {
      return acIds;
    }

    const shift = parsed.some(n => n === 0) ? 1 : 0;
    return parsed.map(n => `AC${n + shift}`);
  }

  _findDuplicateExternalKey(testCases) {
    const seen = new Set();
    for (const tc of testCases) {
      if (seen.has(tc.externalKey)) {
        return tc.externalKey;
      }
      seen.add(tc.externalKey);
    }
    return null;
  }

  async _repairCoverage(storySpec, existingCases, coverageIssues) {
    const repairPrompt = [
      'You are repairing coverage gaps in a test case set.',
      'Return JSON only in this shape: {"testCases": [ ... ]}.',
      'Generate ONLY additional test cases required to fix missing positive/negative coverage.',
      'Do not repeat existing cases, and do not add markdown fences.',
      '',
      `Story ID: ${storySpec?.source?.adoWorkItemId}`,
      `Story Title: ${storySpec?.title || ''}`,
      `Acceptance Criteria (${storySpec?.acceptanceCriteria?.length || 0}):`,
      JSON.stringify(storySpec?.acceptanceCriteria || [], null, 2),
      '',
      'Coverage issues to fix:',
      JSON.stringify(coverageIssues, null, 2),
      '',
      'Existing cases summary:',
      JSON.stringify(existingCases.map(tc => ({
        title: tc.title,
        type: tc.type,
        priority: tc.priority,
        acceptanceCriteriaIds: tc.traceability?.acceptanceCriteriaIds || [],
      })), null, 2),
      '',
      'Each new test case must include:',
      '- externalKey (deterministic idempotency key, 16-128 chars)',
      '- title',
      '- type (positive|negative|boundary|security|integration)',
      '- priority (P1|P2|P3)',
      '- executionMode (ui|api|hybrid)',
      '- automationFeasibility (high|medium|low)',
      '- tags (string[])',
      '- preconditions (string[])',
      '- steps (array of {order, action, expected, data?})',
      '- expectedResult',
      '- traceability.storyId (integer) and traceability.acceptanceCriteriaIds (array of "AC<n>")',
      '',
      'Important: For every AC listed in coverage issues, add the missing type exactly (positive or negative).',
    ].join('\n');

    const response = await this.llm.generate(systemPrompt, repairPrompt);

    let parsed;
    try {
      parsed = JSON.parse(response);
    } catch (err) {
      const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[1]);
      } else {
        throw new Error(`Coverage repair parse failed: ${err.message}`);
      }
    }

    const repairCases = parsed.testCases || parsed;
    if (!Array.isArray(repairCases)) {
      throw new Error('Coverage repair response does not contain a testCases array');
    }

    const normalizedRepairCases = this._normalizeGeneratedCases(repairCases, storySpec);
    const merged = [...existingCases];
    const seen = new Set(existingCases.map(tc => tc.externalKey));

    for (const tc of normalizedRepairCases) {
      if (!seen.has(tc.externalKey)) {
        merged.push(tc);
        seen.add(tc.externalKey);
      }
    }

    return merged;
  }

  _synthesizeCoverageGaps(storySpec, existingCases, coverageIssues) {
    const storyId = storySpec?.source?.adoWorkItemId;
    const missing = new Map();

    for (const issue of coverageIssues) {
      const match = issue.match(/^(AC\d+) has no (positive|negative) test$/i);
      if (!match) continue;
      const acId = match[1].toUpperCase();
      const kind = match[2].toLowerCase();

      if (!missing.has(acId)) {
        missing.set(acId, new Set());
      }
      missing.get(acId).add(kind);
    }

    const synthetic = [];
    for (const [acId, kinds] of missing.entries()) {
      const acIndex = Number(acId.replace('AC', '')) - 1;
      const acText = storySpec?.acceptanceCriteria?.[acIndex] || acId;

      if (kinds.has('positive')) {
        synthetic.push({
          title: `${acId} Positive Coverage Fallback`,
          type: 'positive',
          priority: 'P2',
          executionMode: 'ui',
          preconditions: ['User can access the relevant form and required entities.'],
          steps: [
            { order: 1, action: `Navigate to the scenario covered by ${acId}.`, expected: 'Relevant form or flow is available.' },
            { order: 2, action: `Execute valid user actions matching: ${acText}`, expected: 'Inputs are accepted without validation errors.' },
            { order: 3, action: 'Save/submit the operation.', expected: 'Operation succeeds and expected data is persisted.' },
          ],
          expectedResult: 'Positive path completes successfully.',
          traceability: { storyId, acceptanceCriteriaIds: [acId] },
          tags: ['coverage-fallback', 'positive'],
          automationFeasibility: 'medium',
        });
      }

      if (kinds.has('negative')) {
        synthetic.push({
          title: `${acId} Negative Coverage Fallback`,
          type: 'negative',
          priority: 'P2',
          executionMode: 'ui',
          preconditions: ['User can access the relevant form and required entities.'],
          steps: [
            { order: 1, action: `Navigate to the scenario covered by ${acId}.`, expected: 'Relevant form or flow is available.' },
            { order: 2, action: `Execute invalid or restricted action related to: ${acText}`, expected: 'System blocks invalid input or action.' },
            { order: 3, action: 'Attempt to save/submit the operation.', expected: 'Validation or permission error is shown and no invalid data is saved.' },
          ],
          expectedResult: 'Negative path is handled with clear blocking behavior.',
          traceability: { storyId, acceptanceCriteriaIds: [acId] },
          tags: ['coverage-fallback', 'negative'],
          automationFeasibility: 'medium',
        });
      }
    }

    const normalizedSynthetic = this._normalizeGeneratedCases(synthetic, storySpec);
    const seen = new Set(existingCases.map(tc => tc.externalKey));
    const merged = [...existingCases];

    for (const tc of normalizedSynthetic) {
      if (!seen.has(tc.externalKey)) {
        merged.push(tc);
        seen.add(tc.externalKey);
      }
    }

    return merged;
  }

  _validateCoverage(testCases, storySpec) {
    const issues = [];
    const acCount = Array.isArray(storySpec?.acceptanceCriteria) ? storySpec.acceptanceCriteria.length : 0;

    for (let i = 1; i <= acCount; i++) {
      const acId = `AC${i}`;
      const covered = testCases.filter(tc =>
        Array.isArray(tc.traceability?.acceptanceCriteriaIds)
        && tc.traceability.acceptanceCriteriaIds.includes(acId)
      );

      const hasPositive = covered.some(tc => tc.type === 'positive');
      const hasNegative = covered.some(tc => tc.type === 'negative');

      if (!hasPositive) {
        issues.push(`${acId} has no positive test`);
      }
      if (!hasNegative) {
        issues.push(`${acId} has no negative test`);
      }
    }

    return issues;
  }
}
