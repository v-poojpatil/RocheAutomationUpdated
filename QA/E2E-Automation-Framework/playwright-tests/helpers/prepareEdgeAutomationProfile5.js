import { cpSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'fs';
import { basename, dirname, join } from 'path';

const sourceUserDataDir = 'C:\\Users\\v-poojpatil\\AppData\\Local\\Microsoft\\Edge\\User Data';
const automationUserDataDir = 'C:\\Roche\\EdgeAutomationProfile5';
const sourceLocalState = join(sourceUserDataDir, 'Local State');
const sourceProfile = join(sourceUserDataDir, 'Profile 5');
const automationLocalState = join(automationUserDataDir, 'Local State');
const automationProfile = join(automationUserDataDir, 'Profile 5');
const transientFile = /^(?:Singleton.*|lockfile|LOCK|DevToolsActivePort|.*\.lock|.*\.pid)$/i;

if (existsSync(automationUserDataDir)) {
  if (existsSync(automationLocalState) && existsSync(automationProfile)) {
    console.log(`Edge automation Profile 5 is already prepared: ${automationUserDataDir}`);
    process.exit(0);
  }
  throw new Error(`Edge automation directory already exists but is not a prepared Profile 5: ${automationUserDataDir}. Back up or move it aside before running the one-time setup; no existing data was overwritten.`);
}

if (!existsSync(sourceLocalState) || !existsSync(sourceProfile)) {
  throw new Error(`Source Edge Local State or Profile 5 is missing under ${sourceUserDataDir}`);
}

// Encrypted Microsoft or Google login tokens may not survive copying; the first launch may require a permitted manual sign-in.
mkdirSync(dirname(automationUserDataDir), { recursive: true });
const stagingDir = mkdtempSync(join(dirname(automationUserDataDir), 'EdgeAutomationProfile5-setup-'));
try {
  copyFileSync(sourceLocalState, join(stagingDir, 'Local State'));
  cpSync(sourceProfile, join(stagingDir, 'Profile 5'), {
    recursive: true,
    filter: (path) => !transientFile.test(basename(path)),
  });
  renameSync(stagingDir, automationUserDataDir);
  console.log(`Edge automation Profile 5 prepared: ${automationUserDataDir}`);
} finally {
  if (existsSync(stagingDir)) {
    rmSync(stagingDir, { recursive: true });
  }
}
