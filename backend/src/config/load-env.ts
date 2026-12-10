import * as fs from 'fs';

/**
 * Loads a local .env file into process.env BEFORE any module is evaluated.
 * Import this file first in every entry point: some modules read process.env at load time
 * (e.g. the chaos routes are only registered when ENABLE_CHAOS=true). Variables that are
 * already set in the environment (Docker, Azure) always win over the file.
 */
for (const candidate of ['.env', '../.env']) {
  if (fs.existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}
