#!/usr/bin/env node
// @ts-check

import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import init, { parseArgs } from "./init.mjs";

/**
 * Whether this module is the process entry point. Resolves symlinks so it also
 * works when invoked through the npm bin shim (node_modules/.bin/fiado).
 * @returns {boolean}
 */
const isMain = () => {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
};

if (isMain()) {
  await init({}, parseArgs(process.argv));
}

export default init;
export { init };
