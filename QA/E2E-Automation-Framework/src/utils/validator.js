import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MODELS_DIR = resolve(__dirname, '..', 'models');

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

// Pre-compile all schemas
const schemas = {
  NormalizedStorySpec: ajv.compile(
    JSON.parse(readFileSync(resolve(MODELS_DIR, 'normalized-story-spec.schema.json'), 'utf-8'))
  ),
  TestCaseDesign: ajv.compile(
    JSON.parse(readFileSync(resolve(MODELS_DIR, 'test-case-design.schema.json'), 'utf-8'))
  ),
  ExecutionResult: ajv.compile(
    JSON.parse(readFileSync(resolve(MODELS_DIR, 'execution-result.schema.json'), 'utf-8'))
  ),
};

/**
 * Validate data against a named schema.
 * @param {string} schemaName - 'NormalizedStorySpec' | 'TestCaseDesign' | 'ExecutionResult'
 * @param {object} data - Object to validate
 * @returns {{ valid: boolean, errors: object[]|null }}
 */
export function validate(schemaName, data) {
  const validateFn = schemas[schemaName];
  if (!validateFn) {
    throw new Error(`Unknown schema: ${schemaName}. Available: ${Object.keys(schemas).join(', ')}`);
  }
  const valid = validateFn(data);
  return {
    valid,
    errors: valid ? null : validateFn.errors,
  };
}

/**
 * Validate and throw if invalid.
 */
export function assertValid(schemaName, data) {
  const result = validate(schemaName, data);
  if (!result.valid) {
    const msg = result.errors.map(e => `${e.instancePath} ${e.message}`).join('; ');
    throw new Error(`Schema validation failed for ${schemaName}: ${msg}`);
  }
  return data;
}

/**
 * Validate an array of TestCaseDesign objects.
 */
export function validateTestCaseDesigns(designs) {
  const results = [];
  for (let i = 0; i < designs.length; i++) {
    const r = validate('TestCaseDesign', designs[i]);
    if (!r.valid) {
      results.push({ index: i, externalKey: designs[i].externalKey, errors: r.errors });
    }
  }
  return { valid: results.length === 0, invalidItems: results };
}

// CLI handler for npm run validate:schemas
if (process.argv[1]?.endsWith('validator.js')) {
  const hasCheckFlag = process.argv.includes('--check');
  if (!hasCheckFlag) {
    console.log('Usage: node src/utils/validator.js --check');
    process.exit(1);
  }
  console.log('✅ Validator CLI handler registered. Schemas loaded and ready.');
}
