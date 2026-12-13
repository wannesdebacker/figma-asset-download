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
 * Build a file name that is non-empty and unique within this run, so
 * components sharing a name (e.g. variants) don't overwrite each other.
 * @param {string} name
 * @param {string} id
 * @param {Set<string>} used - lower-cased names already taken (case-insensitive FS safe)
 * @returns {string}
 */
export const uniqueFileName = (name, id, used) => {
  const base = sanitizeFileName(name) || sanitizeFileName(`component_${id.replace(/:/g, "-")}`);

  let candidate = base;
  let counter = 2;

  while (used.has(candidate.toLowerCase())) {
    candidate = `${base}_${counter++}`;
  }

  used.add(candidate.toLowerCase());
  return candidate;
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
    for (let i = 0; i < config.length; i++) {
      const { name, id, downloadLink } = config[i];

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
