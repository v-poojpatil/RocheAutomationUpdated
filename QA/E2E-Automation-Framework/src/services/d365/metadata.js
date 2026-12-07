import { getLogger } from '../../utils/logger.js';

const log = getLogger('d365-metadata');

/**
 * D365 CE Metadata service — fetch entity definitions, field metadata, option set values.
 */
export class MetadataService {
  /** @param {import('./client.js').DataverseClient} client */
  constructor(client) {
    this.client = client;
  }

  /**
   * Get entity definition with all attribute metadata.
   * @param {string} logicalName - Entity logical name (e.g. 'account', 'contact')
   * @returns {Promise<object>} Entity metadata with attributes
   */
  async getEntityDefinition(logicalName) {
    log.info({ entity: logicalName }, 'Fetching entity definition');

    const entity = await this.client.get(
      `EntityDefinitions(LogicalName='${logicalName}')`,
      {
        queryParams: {
          '$select': 'LogicalName,DisplayName,PrimaryIdAttribute,PrimaryNameAttribute,SchemaName',
        },
      }
    );

    // Fetch attributes separately for full detail
    const attributes = await this.client.get(
      `EntityDefinitions(LogicalName='${logicalName}')/Attributes`,
      {
        queryParams: {
          '$select': 'LogicalName,DisplayName,AttributeType,RequiredLevel,SchemaName,IsValidForCreate,IsValidForUpdate,MaxLength',
        },
      }
    );

    entity.attributes = (attributes && attributes.value) || [];
    log.info({ entity: logicalName, attributeCount: entity.attributes.length },
      'Entity definition fetched');
    return entity;
  }

  /**
   * Get simplified field list — useful for LLM context.
   * Returns only the essential info: name, type, required, maxLength.
   */
  async getFieldSummary(logicalName) {
    const definition = await this.getEntityDefinition(logicalName);
    return definition.attributes
      .filter(attr => attr.IsValidForCreate || attr.IsValidForUpdate)
      .map(attr => ({
        logicalName: attr.LogicalName,
        displayName: attr.DisplayName?.UserLocalizedLabel?.Label || attr.LogicalName,
        type: attr.AttributeType,
        required: attr.RequiredLevel?.Value === 'ApplicationRequired' ||
                  attr.RequiredLevel?.Value === 'SystemRequired',
        maxLength: Number.isInteger(attr.MaxLength) ? attr.MaxLength : null,
      }));
  }

  /**
   * Get option set (picklist) values for a specific attribute.
   * @param {string} entityName - Entity logical name
   * @param {string} attributeName - Attribute logical name
   * @returns {Promise<Array<{value: number, label: string}>>}
   */
  async getOptionSetValues(entityName, attributeName) {
    log.info({ entity: entityName, attribute: attributeName }, 'Fetching option set values');

    const data = await this.client.get(
      `EntityDefinitions(LogicalName='${entityName}')/Attributes(LogicalName='${attributeName}')/Microsoft.Dynamics.CRM.PicklistAttributeMetadata`,
      {
        queryParams: {
          '$select': 'LogicalName',
          '$expand': 'OptionSet',
        },
      }
    );

    if (!data || !data.OptionSet || !data.OptionSet.Options) {
      return [];
    }

    return data.OptionSet.Options.map(opt => ({
      value: opt.Value,
      label: opt.Label?.UserLocalizedLabel?.Label || String(opt.Value),
    }));
  }

  /**
   * Get business rules for an entity (via process/workflow metadata).
   */
  async getBusinessRules(entityName) {
    log.info({ entity: entityName }, 'Fetching business rules');

    const data = await this.client.get('workflows', {
      queryParams: {
        '$filter': `primaryentity eq '${entityName}' and category eq 2 and statecode eq 1`,
        '$select': 'name,description,primaryentity,xaml',
      },
    });

    return ((data && data.value) || []).map(rule => ({
      name: rule.name,
      description: rule.description || '',
      entity: rule.primaryentity,
    }));
  }

  /**
   * Resolve a model-driven app's ID (GUID) from its display name.
   * Queries the appmodule entity in Dataverse.
   * @param {string} appName - Display name of the app (e.g. "Clinic Services")
   * @returns {Promise<{ appId: string, uniqueName: string, name: string } | null>}
   */
  async resolveAppByName(appName) {
    log.info({ appName }, 'Resolving model-driven app by name');

    const data = await this.client.get('appmodules', {
      queryParams: {
        '$filter': `name eq '${appName}'`,
        '$select': 'appmoduleid,name,uniquename,description',
      },
    });

    const apps = (data && data.value) || [];
    if (apps.length === 0) {
      log.warn({ appName }, 'No app found with this name');
      return null;
    }

    const app = apps[0];
    log.info({ appId: app.appmoduleid, name: app.name, uniqueName: app.uniquename },
      'App resolved');
    return {
      appId: app.appmoduleid,
      uniqueName: app.uniquename,
      name: app.name,
      description: app.description || '',
    };
  }

  /**
   * List all model-driven apps in the environment.
   * @returns {Promise<Array<{ appId: string, name: string, uniqueName: string }>>}
   */
  async listApps() {
    log.info('Listing all model-driven apps');

    const data = await this.client.get('appmodules', {
      queryParams: {
        '$select': 'appmoduleid,name,uniquename,description',
        '$orderby': 'name',
      },
    });

    return ((data && data.value) || []).map(app => ({
      appId: app.appmoduleid,
      name: app.name,
      uniqueName: app.uniquename,
      description: app.description || '',
    }));
  }
}
