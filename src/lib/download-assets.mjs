// @ts-check

import ora from "ora";

import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * @param {string} name
 * @returns {string}
 */
export const sanitizeFileName = (name) => {
  return name
    .trim()
    .replace(/[#,=]/g, "")
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .replace(/_{2,}/g, "_");
};

/**
 * Pick a file name that is non-empty and not yet in `used`, so components
 * sharing a name (e.g. variants) don't overwrite each other. Pure: the caller
 * records the result. Comparison is case-insensitive for macOS/Windows.
 * @param {string} name
 * @param {string} id
 * @param {ReadonlySet<string>} used - lower-cased names already taken
 * @returns {string}
 */
export const uniqueFileName = (name, id, used) => {
  const base =
    sanitizeFileName(name) ||
    sanitizeFileName(`component_${id.replace(/:/g, "-")}`);

  /** @param {number} n @returns {string} */
  const candidate = (n) => (n === 1 ? base : `${base}_${n}`);

  /** @param {number} n @returns {string} */
  const firstFree = (n) =>
    used.has(candidate(n).toLowerCase()) ? firstFree(n + 1) : candidate(n);

  return firstFree(1);
};

/**
 * @typedef {import('../types').AssetConfig} AssetConfig
 * @param {AssetConfig[]} config
 * @param {string} directory
 * @param {string} fileType
 * @returns {Promise<void>}
 * @throws {Error}
 */
export const downloadAssets = async (config, directory, fileType) => {
  const spinner = ora("Downloading assets from Figma").start();

  /** @type {string[]} */
  const skipped = [];
  /** @type {Set<string>} */
  const usedNames = new Set();

  try {
    await fs.mkdir(directory, { recursive: true });

    // Process downloads serially to respect rate limits
    for (const [i, { name, id, downloadLink }] of config.entries()) {
      spinner.text = `Downloading assets from Figma (${i + 1}/${config.length}): ${name}`;

      // Figma returns null for nodes it failed to render; skip, don't abort
      if (!downloadLink) {
        skipped.push(`${name} (no download link)`);
        continue;
      }

      const response = await fetch(downloadLink);

      if (!response.ok) {
        skipped.push(`${name} (HTTP ${response.status})`);
        continue;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      const fileName = uniqueFileName(name, id, usedNames);
      usedNames.add(fileName.toLowerCase());

      await fs.writeFile(path.join(directory, `${fileName}.${fileType}`), buffer);
    }

    const downloaded = config.length - skipped.length;

    if (skipped.length > 0) {
      spinner.warn(
        `Downloaded ${downloaded}/${config.length} assets to ${directory}. Skipped:\n  - ${skipped.join("\n  - ")}`
      );
    } else {
      spinner.succeed(`Assets successfully downloaded to ${directory}`);
    }
  } catch (err) {
    spinner.fail(
      `Something went wrong during asset download: ${
        err instanceof Error ? err.message : "Unknown error"
      }`
    );

    throw new Error(
      `Something went wrong while downloading assets${
        err instanceof Error ? `: ${err.message}` : ""
      }`,
      { cause: err }
    );
  }
};
