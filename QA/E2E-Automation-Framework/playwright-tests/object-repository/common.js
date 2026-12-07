/**
 * D365 CE Object Repository — Common Selectors
 * 
 * Centralized selectors for D365 CE UI elements shared across all entities.
 * These cover the D365 form chrome: command bar, navigation, notifications, dialogs.
 */

export const D365Common = {
  // ─── Form Chrome ───
  form: {
    header:            '[data-id="form-header"]',
    commandBar:        '[data-id="form-command-bar"]',
    saveBtn:           '[data-id="edit-form-save-btn"]',
    saveCloseBtn:      '[data-id="edit-form-save-and-close-btn"]',
    newBtn:            '[data-id="edit-form-new-btn"]',
    deleteBtn:         '[data-id="edit-form-delete-btn"]',
    deactivateBtn:     '[data-id="edit-form-deactivate-btn"]',
    refreshBtn:        '[data-id="edit-form-refresh-btn"]',
  },

  // ─── Notifications ───
  notification: {
    wrapper:           '[data-id="notificationWrapper"]',
    headerWrapper:     '[data-id="header_notificationWrapper"]',
    inlineNotification:'[data-id="inline-notification"]',
    errorNotification: '[data-id="error-notification"]',
    warningIcon:       '.cc-required-icon-error',
  },

  // ─── Navigation / Tabs ───
  nav: {
    tabList:           (tabName) => `[data-id="tablist-${tabName}"]`,
    tabLabel:          (tabName) => `[aria-label="${tabName}"]`,
    appBreadCrumb:     '[data-id="appBreadCrumb"]',
    topBar:            '[data-id="topBar"]',
    mainContent:       '[id="mainContent"]',
    siteMap:           '[data-id="sitemap-entity-area"]',
  },

  // ─── Dialogs ───
  dialog: {
    confirmBtn:        '[data-id="confirmButton"]',
    cancelBtn:         '[data-id="cancelButton"]',
    okBtn:             '[data-id="okButton"]',
    dialogContainer:   '[role="dialog"]',
    // D365 Save-related dialogs
    ignoreAndSaveBtn:  '[data-id="ignore_save"], button:has-text("Ignore and save"), button:has-text("Ignore and Save")',
    duplicateDetection:'[data-id="duplicate_detection_dialog"], [data-id="modalDialogContentContainer"]',
    saveAndCloseBtn:   '[data-id="save_and_close"]',
    discardChangesBtn: '[data-id="discard_changes"]',
    unsavedChangesDialog: '[data-id="unsaved_changes_warning_dialog"]',
  },

  // ─── Record Status (after save) ───
  record: {
    // Read-only form header shows after save — indicates record was created
    headerTitle:       '[data-id="header_title"]',
    formSelector:      '[data-id="form-selector"]',
    // The record ID in the URL pattern
    savedUrlPattern:   /id=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i,
    // Status badge
    statusBadge:       '[data-id="header_statuscode"]',
    // Created notification
    savedNotification: '[data-id="notificationWrapper"]:has-text("saved")',
  },

  // ─── Grid / List View ───
  grid: {
    container:         '[data-id="grid-container"]',
    row:               '.wj-row[role="row"]',
    cell:              '.wj-cell',
    newRecordBtn:      '[data-id="gridNewRecordButton"]',
    searchBox:         '[data-id="quickFind_text_0"]',
    searchBtn:         '[data-id="quickFind_button_0"]',
  },

  // ─── Lookup ───
  lookup: {
    input:             (fieldName) => `[data-id="${fieldName}"] input`,
    results:           (fieldName) => `[data-id="${fieldName}"] ul[role="listbox"] li`,
    clearBtn:          (fieldName) => `[data-id="${fieldName}"] button[data-id="clear"]`,
  },

  // ─── Field Helpers ───
  field: {
    byDataId:          (fieldName) => `[data-id="${fieldName}"]`,
    input:             (fieldName) => `[data-id="${fieldName}"] input`,
    errorMessage:      (fieldName) => `[data-id="${fieldName}-error-message"]`,
    label:             (fieldName) => `[data-id="${fieldName}-field-label"]`,
    optionSet:         (fieldName) => `[data-id="${fieldName}"] select`,
  },

  // ─── Login ───
  login: {
    emailInput:        'input[name="loginfmt"], input[type="email"]',
    passwordInput:     'input[name="passwd"], input[type="password"]',
    submitBtn:         'input[type="submit"], #idSIButton9',
    backBtn:           '#idBtn_Back',
    otpInput:          'input[name="otc"], input#idTxtBx_SAOTCC_OTC, input[autocomplete="one-time-code"]',
    otpVerifyBtn:      'input[type="submit"], #idSubmit_SAOTCC_Continue, #idSIButton9',
    errorUsername:     '#usernameError',
    errorPassword:     '#passwordError',
    errorGeneric:      '#error',
    accountTile:       (email) => `[data-test-id="${email}"]`,
    firstAccountTile:  '.table[role="button"]',
  },
};
