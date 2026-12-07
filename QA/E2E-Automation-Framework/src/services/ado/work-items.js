import { convert } from 'html-to-text';
import { getLogger } from '../../utils/logger.js';
import { assertValid } from '../../utils/validator.js';

const log = getLogger('ado-work-items');

/**
 * ADO Work Items service — read user stories and normalize them.
 */
export class WorkItemsService {
  /** @param {import('./client.js').AdoClient} client */
  constructor(client) {
    this.client = client;
  }

  /**
   * Fetch a work item by ID with all fields and relations.
   * @param {number} id - Work item ID
   * @returns {Promise<object>} Raw ADO work item JSON
   */
  async getWorkItem(id) {
    log.info({ id }, 'Fetching work item');
    const data = await this.client.get(
      `_apis/wit/workitems/${id}`,
      { queryParams: { '$expand': 'relations' } }
    );
    return data;
  }

  /**
   * Normalize a raw ADO User Story into NormalizedStorySpec.
   * Extracts: description (HTML→text), acceptance criteria, FDD/TDD links,
   * tags, areaPath, iterationPath.
   */
  normalizeStory(rawWorkItem) {
    const fields = rawWorkItem.fields || {};
    const id = rawWorkItem.id;
    const project = this.client.project;

    // Parse HTML description to clean text
    const descriptionHtml = fields['System.Description'] || '';
    const description = convert(descriptionHtml, {
      wordwrap: false,
      selectors: [
        { selector: 'a', options: { ignoreHref: true } },
        { selector: 'img', format: 'skip' },
      ],
    }).trim();

    // Parse acceptance criteria — may be HTML or numbered list
    const acHtml = fields['Microsoft.VSTS.Common.AcceptanceCriteria'] || '';
    const acText = convert(acHtml, { wordwrap: false }).trim();
    const acceptanceCriteria = this._parseAcceptanceCriteria(acText);

    // Extract FDD/TDD links from relations
    const relations = rawWorkItem.relations || [];
    const designRefs = this._extractDesignRefs(relations);

    // Tags
    const tagsStr = fields['System.Tags'] || '';
    const tags = tagsStr ? tagsStr.split(';').map(t => t.trim()).filter(Boolean) : [];

    const normalized = {
      source: { adoWorkItemId: id, project },
      title: fields['System.Title'] || '',
      description,
      acceptanceCriteria,
      designRefs,
      tags,
      areaPath: fields['System.AreaPath'] || '',
      iterationPath: fields['System.IterationPath'] || '',
    };

    // Validate against schema
    assertValid('NormalizedStorySpec', normalized);
    log.info({ id, acCount: acceptanceCriteria.length }, 'Story normalized');
    return normalized;
  }

  /**
   * Parse acceptance criteria text into an array of individual criteria.
   * Handles numbered lists, bullet points, and line-separated criteria.
   */
  _parseAcceptanceCriteria(text) {
    if (!text) return ['No acceptance criteria specified'];

    const lines = text
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[\d]+[.)]\s*/, '').replace(/^\s*[-*•]\s*/, '').trim())
      .filter(Boolean);

    if (lines.length === 0) return [text.trim()];

    const sections = [];
    let current = [];

    const flush = () => {
      if (current.length === 0) return;
      sections.push(current.join(' ').replace(/\s+/g, ' ').trim());
      current = [];
    };

    for (const line of lines) {
      if (/^[-=_]{3,}$/.test(line)) {
        continue;
      }

      const acMatch = /^AC\s*\d+\b[:.)-]?\s*(.*)$/i.exec(line);
      if (acMatch) {
        flush();
        // Preserve any criterion text that follows the AC label on the same line.
        const remainder = acMatch[1].trim();
        if (remainder) {
          current.push(remainder);
        }
        continue;
      }

      current.push(line);
    }

    flush();

    if (sections.length > 0) {
      return sections;
    }

    return lines;
  }

  /**
   * Extract FDD and TDD document links from work item relations.
   */
  _extractDesignRefs(relations) {
    const fddLinks = [];
    const tddLinks = [];

    for (const rel of relations) {
      const name = (rel.attributes?.name || '').toLowerCase();
      const url = rel.url || '';

      if (name.includes('fdd') || name.includes('functional design')) {
        fddLinks.push(url);
      } else if (name.includes('tdd') || name.includes('technical design')) {
        tddLinks.push(url);
      } else if (rel.rel === 'Hyperlink' || rel.rel === 'ArtifactLink') {
        // Check if the URL contains FDD/TDD hints
        const lowerUrl = url.toLowerCase();
        if (lowerUrl.includes('fdd')) fddLinks.push(url);
        else if (lowerUrl.includes('tdd')) tddLinks.push(url);
      }
    }

    return { fddLinks, tddLinks };
  }

  /**
   * Create a Test Case work item in ADO from a TestCaseDesign.
   * @param {object} testCaseDesign - TestCaseDesign object
   * @param {string} areaPath - AreaPath to assign
   * @param {string} iterationPath - IterationPath to assign
   * @returns {Promise<object>} Created work item
   */
  async createTestCase(testCaseDesign, areaPath, iterationPath) {
    const stepsXml = this._buildTestStepsXml(testCaseDesign.steps, testCaseDesign.preconditions);
    const tags = (testCaseDesign.tags || []).join('; ');
    const priority = this._toAdoPriority(testCaseDesign.priority);

    const patchDoc = [
      { op: 'add', path: '/fields/System.Title', value: testCaseDesign.title },
      { op: 'add', path: '/fields/System.AreaPath', value: areaPath },
      { op: 'add', path: '/fields/System.IterationPath', value: iterationPath },
      { op: 'add', path: '/fields/Microsoft.VSTS.Common.Priority', value: priority },
      { op: 'add', path: '/fields/Microsoft.VSTS.TCM.Steps', value: stepsXml },
      { op: 'add', path: '/fields/System.Tags', value: tags },
    ];

    // Add automation status
    if (testCaseDesign.automationFeasibility === 'high' || testCaseDesign.automationFeasibility === 'medium' || testCaseDesign.automationFeasibility === 'full' || testCaseDesign.automationFeasibility === 'partial') {
      patchDoc.push({ op: 'add', path: '/fields/Microsoft.VSTS.TCM.AutomationStatus', value: 'Planned' });
    }

    try {
      const result = await this.client.post(
        '_apis/wit/workitems/$Test Case',
        patchDoc,
        { contentType: 'application/json-patch+json' }
      );
      log.info({ testCaseId: result.id, title: testCaseDesign.title }, 'Test case created in ADO');
      return result;
    } catch (err) {
      // If tag creation fails due to permissions, retry without tags
      if (err.responseBody && err.responseBody.includes('permissions to create tags')) {
        log.warn({ title: testCaseDesign.title }, 'Tag permission denied — retrying without tags');
        const patchDocNoTags = patchDoc.filter(p => p.path !== '/fields/System.Tags');
        const result = await this.client.post(
          '_apis/wit/workitems/$Test Case',
          patchDocNoTags,
          { contentType: 'application/json-patch+json' }
        );
        log.info({ testCaseId: result.id, title: testCaseDesign.title }, 'Test case created in ADO (without tags)');
        return result;
      }
      throw err;
    }
  }

  /**
   * Build ADO Test Steps XML from step objects.
   */
  _buildTestStepsXml(steps, preconditions = []) {
    let xml = '<steps id="0" last="' + (steps.length + preconditions.length) + '">';

    // Add preconditions as initial steps
    let stepId = 1;
    for (const pre of preconditions) {
      xml += `<step id="${stepId}" type="ActionStep"><parameterizedString isformatted="true">[Precondition] ${this._escapeXml(pre)}</parameterizedString><parameterizedString isformatted="true">Precondition met</parameterizedString></step>`;
      stepId++;
    }

    // Add test steps
    for (const step of steps) {
      xml += `<step id="${stepId}" type="ActionStep"><parameterizedString isformatted="true">${this._escapeXml(step.action)}</parameterizedString><parameterizedString isformatted="true">${this._escapeXml(step.expected)}</parameterizedString></step>`;
      stepId++;
    }

    xml += '</steps>';
    return xml;
  }

  _escapeXml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  _toAdoPriority(priority) {
    if (typeof priority === 'number' && Number.isInteger(priority)) {
      return Math.min(Math.max(priority, 1), 4);
    }

    const value = String(priority || '').toUpperCase();
    const mapping = {
      P1: 1,
      P2: 2,
      P3: 3,
      P4: 4,
    };

    return mapping[value] || 2;
  }

  /**
   * Add a comment to a work item.
   * Note: Comments API requires preview version.
   */
  async addComment(workItemId, comment) {
    const result = await this.client.post(
      `_apis/wit/workitems/${workItemId}/comments`,
      { text: comment },
      { queryParams: { 'api-version': '7.1-preview.4' } }
    );
    log.info({ workItemId }, 'Comment added to work item');
    return result;
  }
}
