# AI-Led-Delivery
This prompt library provides reusable, parameterized prompts for Project Managers using Azure DevOps via MCP Server in GitHub Copilot. All prompts follow a standardized structure for consistency, governance, and extensibility. For more details review Read Me -
https://github.com/mcaps-microsoft/AI-Led-Delivery/blob/main/Prompt%20Library/Azure%20DevOps/ado-mcp-library-readme.md

## Hosted Windows Extension Tests

The GitHub Actions workflow at `.github/workflows/roche-extension.yml` uses
`windows-latest` and a fresh bundled Chromium profile. It does not copy a personal
Edge profile or reuse its installed extensions. Local test runs continue to use
the existing Edge Profile 5 setup.

The repository includes Roche Google Link Redirector version `2.8.0` under
`extensions/roche-link-redirector`, imported from `extension-071226.zip`. Only
runtime files are included; no browser profile or authentication state was copied.
The original manifest public key is retained to preserve the extension ID. Its
supplied `env.json` points to `szn-tst-movelinkremedia-app-api.azurewebsites.net`;
confirm this is the intended test environment before running authenticated tests.

### Required Setup

1. Make the approved unpacked Roche Google Link Redirector extension available
	in the repository, including `manifest.json` and its referenced files. The
	default repository-relative directory is `extensions/roche-link-redirector`.
	For another directory, set the GitHub Actions repository variable
	`LINK_REMEDIATION_EXTENSION_PATH`, or enter `extensionPath` during a manual run.
	A path on your laptop is not available on a hosted runner. Only commit the
	extension if its license and your organization permit it; do not include
	credentials or personal browser data.
2. With organizational approval, capture a dedicated test account's application
	session locally. From this framework directory, run:

	```powershell
	New-Item -ItemType Directory -Force playwright-tests/.auth | Out-Null
	npx playwright install chromium
	npx playwright codegen --channel=chromium --save-storage=playwright-tests/.auth/roche-session.json https://lnkrmd-admin-68644af6.azurewebsites.net/
	```

	Complete the normal sign-in and any required MFA in the browser, verify the
	Links view loads, then close the browser to save the session. The `.auth`
	directory is ignored by Git. Never commit or share the session file.
3. In repository Settings > Secrets and variables > Actions, create the secret
	`LINK_REMEDIATION_STORAGE_STATE` containing the complete saved JSON object
	(`cookies` and `origins` arrays). Do not use a raw Edge profile, a list of
	cookies alone, or IndexedDB-based state. GitHub secrets are limited to 48 KB;
	larger state requires a separately approved secure delivery mechanism.
4. Set the repository secret `D365_USERNAME` to the same test account's email.
	Push the workflow changes, then use Actions > Roche Extension Tests > Run
	workflow, or push to `main`.

The workflow validates the extension and authentication configuration before
installing dependencies. It restores cookies and localStorage before navigation,
uses a temporary browser profile, and removes the temporary profile and session
file after the run. Playwright reports are retained for seven days and may contain
authenticated application content; restrict access accordingly.

Refresh the session secret when it expires. Device-bound sessions, Conditional
Access, or an extension's separate authentication may require an approved
alternative; this setup does not bypass those requirements or automate MFA.