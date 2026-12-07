/**
 * D365 CE Object Repository — Account Entity
 * 
 * All selectors for the Account form (OOB fields, sections, tabs).
 * Used by Account test specs to avoid hardcoding selectors.
 */

export const AccountEntity = {
  logicalName: 'account',
  displayName: 'Account',

  // ─── OOB Fields ───
  fields: {
    // Summary tab — key fields
    accountName:     'name',
    accountNumber:   'accountnumber',
    phone:           'telephone1',
    fax:             'fax',
    website:         'websiteurl',
    email:           'emailaddress1',

    // Address section
    street1:         'address1_line1',
    street2:         'address1_line2',
    street3:         'address1_line3',
    city:            'address1_city',
    state:           'address1_stateorprovince',
    zip:             'address1_postalcode',
    country:         'address1_country',

    // Details tab
    industry:        'industrycode',
    ownership:       'ownershipcode',
    description:     'description',
    numberOfEmployees: 'numberofemployees',
    annualRevenue:   'revenue',
    sic:             'sic',
    tickerSymbol:    'tickersymbol',

    // Relationships
    parentAccount:   'parentaccountid',
    primaryContact:  'primarycontactid',

    // System fields
    owner:           'header_ownerid',
    status:          'header_statuscode',
    createdOn:       'createdon',
    modifiedOn:      'modifiedon',
  },

  // ─── Mandatory Fields ───
  mandatoryFields: ['name'],

  // ─── Tabs ───
  tabs: {
    summary:    'SUMMARY_TAB',
    details:    'DETAILS_TAB',
    related:    'RELATED_TAB',
  },

  // ─── Sections ───
  sections: {
    accountInfo:     'ACCOUNT_INFORMATION',
    address:         'ADDRESS',
    communication:   'COMMUNICATION',
    companyProfile:  'COMPANY_PROFILE',
  },

  // ─── Views ───
  views: {
    activeAccounts:     'Active Accounts',
    allAccounts:        'All Accounts',
    myActiveAccounts:   'My Active Accounts',
  },

  // ─── Test Data Templates ───
  testData: {
    valid: {
      accountName:   'AutoTest_Account',
      phone:         '555-0100',
      website:       'https://autotest.example.com',
      email:         'test@autotest.example.com',
      city:          'Redmond',
      state:         'WA',
      country:       'US',
    },
    invalid: {
      email:         'not-a-valid-email',
      phone:         '',
    },
    boundary: {
      maxLengthName: 'A'.repeat(160),   // Account Name max is 160 chars
      emptyName:     '',
    },
  },
};
