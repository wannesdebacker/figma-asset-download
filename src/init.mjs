// @ts-check

import {
  getUserConfig,
  getAssetConfig,
  logo,
  downloadAssets,
  resolveDirectory,
  planFiles,
  readManifest,
  findStaleFiles,
} from "./lib/index.mjs";
import { log, time, timeEnd } from "./helpers/index.js";
import yargs from "yargs/yargs";
import { hideBin } from "yargs/helpers";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Parse CLI arguments. Pass `process.argv` from the CLI entry point; when
 * called with no argument it only returns the option defaults, so importing
 * fiado as a library never reads (or exits on) the host process's arguments.
 * @param {string[]} [rawArgv]
 * @returns {import('./types.d').Argv}
 */
export const parseArgs = (rawArgv) =>
  yargs(rawArgv ? hideBin(rawArgv) : [])
    .option("directory", {
      alias: "dir",
      type: "string",
      description: "Directory to save the assets",
    })
    .option("dryRun", {
      alias: "d",
      type: "boolean",
      default: false,
      description: "Run the script without downloading the assets",
    })
    .option("batchSize", {
      alias: "b",
      type: "number",
      default: 8,
      description: "Number of components per Figma image request",
    })
    .option("accessToken", {
      alias: "a",
      type: "string",
      description: "Figma access token",
    })
    .option("fileId", {
      alias: "f",
      type: "string",
      description: "Figma file ID",
    })
    .option("fileType", {
      alias: "e",
      type: "string",
      choices: ["svg", "png"],
      description: "File type for the assets",
      default: "svg",
    })
    .option("customLogo", {
      alias: "l",
      type: "string",
      description: "Custom logo to display",
    })
    .option("hideLogo", {
      alias: "hl",
      type: "boolean",
      default: false,
      description: "Hide the logo",
    })
    .option("clean", {
      alias: "c",
      type: "boolean",
      default: false,
      description:
        "Remove files from a previous run that are no longer in Figma (only files fiado wrote)",
    })
    .option("pattern", {
      alias: "p",
      type: "string",
      description: "Pattern to filter components (optional, e.g., ^icon-)",
    })
    .alias("h", "help")
    .help()
    .parseSync();

/**
 * @param {import('./types.d').Argv} config
 * @param {import('./types.d').Argv} [argv] - parsed CLI args (defaults only when omitted)
 * @returns {Promise<void>}
 */
const init = async (config = {}, argv = parseArgs()) => {
  const dryRun = config.dryRun ?? argv.dryRun;
  const customLogo = config.customLogo ?? argv.customLogo;
  const hideLogo = config.hideLogo ?? argv.hideLogo;
  const clean = config.clean ?? argv.clean ?? false;

  if (!hideLogo) {
    log(customLogo ?? logo);
  }

  const userConfig = /** @type {import('./types.d').Config} */ (
    await getUserConfig({
      ...argv,
      ...config,
    })
  );

  if (!userConfig.accessToken || !userConfig.fileId) {
    log("Please provide an access token and file ID");
    return;
  }

  time("Figma Asset Download");

  const { directory, fileType } = userConfig;

  if (!directory) {
    throw new Error("Please provide a directory to save the assets");
  }

  const resolvedDirectory = resolveDirectory(directory);
  await fs.mkdir(resolvedDirectory, { recursive: true });

  const assetConfig = await getAssetConfig(userConfig);

  if (dryRun) {
    log("Dry run enabled, skipping download");

    if (clean) {
      const planned = planFiles(assetConfig, fileType).map((item) => item.file);
      const stale = findStaleFiles(await readManifest(resolvedDirectory), planned);
      log(
        stale.length > 0
          ? `--clean would remove:\n${stale.map((file) => `  - ${file}`).join("\n")}`
          : "--clean would not remove any files"
      );
    }

    await fs.writeFile(
      path.join(resolvedDirectory, "config.json"),
      JSON.stringify(assetConfig, null, 2),
      "utf-8"
    );

    timeEnd("Figma Asset Download");
    return;
  }

  await downloadAssets(assetConfig, resolvedDirectory, fileType, { clean });

  timeEnd("Figma Asset Download");
};

export default init;
