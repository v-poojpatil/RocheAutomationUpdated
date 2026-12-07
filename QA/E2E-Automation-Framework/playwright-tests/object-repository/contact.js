/**
 * D365 CE Object Repository — Contact Entity
 *
 * All selectors for the Contact form (OOB fields) and Quick Create form.
 * Used by Contact and Account-Contact relationship test specs.
 */

export const ContactEntity = {
  logicalName: 'contact',
  displayName: 'Contact',

  // ─── OOB Fields ───
  fields: {
    firstName:       'firstname',
    lastName:        'lastname',
    fullName:        'fullname',
    email:           'emailaddress1',
    phone:           'telephone1',
    mobilePhone:     'mobilephone',
    jobTitle:        'jobtitle',
    accountId:       'parentcustomerid',
    address1Street:  'address1_line1',
    address1City:    'address1_city',
    address1State:   'address1_stateorprovince',
    address1Zip:     'address1_postalcode',
    address1Country: 'address1_country',
  },

  // ─── Mandatory Fields ───
  mandatoryFields: ['lastname'],

  // ─── Quick Create Form ───
  quickCreate: {
    formContainer:   '[data-id="quickCreateRoot"], [data-id="MscrmControls.Containers.QuickFormContainer"]',
    saveBtn:         '[data-id="quickCreateSaveAndCloseBtn"]',
    saveAndNewBtn:   '[data-id="quickCreateSaveAndNewBtn"]',
    cancelBtn:       '[data-id="quickCreateCancelBtn"]',
  },

  // ─── Test Data Templates ───
  testData: {
    valid: {
      firstName:   'AutoTest',
      lastName:    `Contact_${Date.now()}`,
      email:       'autotest.contact@example.com',
      phone:       '555-0200',
      jobTitle:    'QA Tester',
    },
    invalid: {
      emptyLastName: '',
    },
  },
};
