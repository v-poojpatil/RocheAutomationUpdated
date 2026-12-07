import { parseStringPromise } from 'xml2js';
import { getLogger } from '../../utils/logger.js';

const log = getLogger('d365-forms');

/**
 * D365 CE Forms service — fetch and parse form layouts for entities.
 */
export class FormsService {
  /** @param {import('./client.js').DataverseClient} client */
  constructor(client) {
    this.client = client;
  }

  /**
   * Get form definition for an entity by form name.
   * @param {string} entityName - Entity logical name
   * @param {string} formName - Form name (optional, defaults to first main form)
   * @returns {Promise<object>} Parsed form structure
   */
  async getFormLayout(entityName, formName) {
    log.info({ entity: entityName, form: formName }, 'Fetching form layout');

    let filter = `objecttypecode eq '${entityName}' and type eq 2`; // type 2 = Main form
    if (formName) {
      filter += ` and name eq '${formName}'`;
    }

    const data = await this.client.get('systemforms', {
      queryParams: {
        '$filter': filter,
        '$select': 'name,formxml,objecttypecode,type',
        '$top': '1',
      },
    });

    const forms = (data && data.value) || [];
    if (forms.length === 0) {
      throw new Error(`No form found for entity '${entityName}'${formName ? ` named '${formName}'` : ''}`);
    }

    const form = forms[0];
    const parsed = await this._parseFormXml(form.formxml);

    return {
      name: form.name,
      entity: entityName,
      ...parsed,
    };
  }

  /**
   * Parse FormXML into a structured representation of tabs, sections, controls.
   */
  async _parseFormXml(formXml) {
    const result = await parseStringPromise(formXml, { explicitArray: false });
    const form = result.form || result;

    const tabs = [];
    const rawTabs = this._ensureArray(form.tabs?.tab);

    for (const tab of rawTabs) {
      const tabObj = {
        name: tab.labels?.label?.description || tab.$.name || 'Unnamed Tab',
        id: tab.$.id,
        visible: tab.$.visible !== 'false',
        sections: [],
      };

      const rawSections = this._ensureArray(tab.columns?.column?.sections?.section ||
                                             tab.sections?.section);

      for (const section of rawSections) {
        const sectionObj = {
          name: section.labels?.label?.description || section.$.name || 'Unnamed Section',
          id: section.$.id,
          visible: section.$.visible !== 'false',
          controls: [],
        };

        const rawRows = this._ensureArray(section.rows?.row);
        for (const row of rawRows) {
          const rawCells = this._ensureArray(row.cell);
          for (const cell of rawCells) {
            if (cell.control) {
              const ctrl = cell.control;
              sectionObj.controls.push({
                id: ctrl.$.id,
                classId: ctrl.$.classid,
                fieldName: ctrl.$.datafieldname || ctrl.$.id,
                disabled: ctrl.$.disabled === 'true',
                visible: cell.$.visible !== 'false',
              });
            }
          }
        }

        tabObj.sections.push(sectionObj);
      }

      tabs.push(tabObj);
    }

    return { tabs };
  }

  /**
   * Ensure a value is an array (XML parsing quirk: single items aren't arrays).
   */
  _ensureArray(val) {
    if (!val) return [];
    return Array.isArray(val) ? val : [val];
  }

  /**
   * Get a simplified form summary — suitable for LLM context.
   * Returns field names grouped by tab/section with visibility info.
   */
  async getFormSummary(entityName, formName) {
    const layout = await this.getFormLayout(entityName, formName);
    const summary = [];

    for (const tab of layout.tabs) {
      if (!tab.visible) continue;
      for (const section of tab.sections) {
        if (!section.visible) continue;
        for (const control of section.controls) {
          if (!control.visible) continue;
          summary.push({
            field: control.fieldName,
            tab: tab.name,
            section: section.name,
            disabled: control.disabled,
          });
        }
      }
    }

    return { entity: entityName, form: layout.name, fields: summary };
  }
}
