/**
 * D365 CE Object Repository — Central Index
 * 
 * Import this single file to access all entity selectors and common elements.
 * 
 * Usage in specs:
 *   import { D365, Account } from '../object-repository/index.js';
 *   await page.locator(D365.field.input(Account.fields.accountName)).fill('Test');
 */

export { D365Common as D365 } from './common.js';
export { AccountEntity as Account } from './account.js';
export { ContactEntity as Contact } from './contact.js';

// ─── Add more entities as you build them ───
// export { ContactEntity as Contact } from './contact.js';
// export { LeadEntity as Lead } from './lead.js';
// export { OpportunityEntity as Opportunity } from './opportunity.js';
// export { IncidentEntity as Case } from './incident.js';
