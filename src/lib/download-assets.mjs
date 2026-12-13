// @ts-check

import ora from "ora";

import { promises as fs } from "node:fs";
import path from "node:path";

import {
  readManifest,
  writeManifest,
  findStaleFiles,
  removeFiles,
} from "./manifest.mjs";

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
  const base = baseFileName(name, id);

  /** @param {number} n @returns {string} */
  const candidate = (n) => (n === 1 ? base : `${base}_${n}`);

  /** @param {number} n @returns {string} */
  const firstFree = (n) =>
    used.has(candidate(n).toLowerCase()) ? firstFree(n + 1) : candidate(n);

  return firstFree(1);
};

/**
 * @typedef {import('../types').AssetConfig} AssetConfig
 * @typedef {AssetConfig & { file: string, base: string }} PlannedAsset
 */

/**
 * @param {string} name
 * @param {string} id
 * @returns {string} sanitized name, or an id-based fallback if nothing is left
 */
const baseFileName = (name, id) =>
  sanitizeFileName(name) || sanitizeFileName(`component_${id.replace(/:/g, "-")}`);

/**
 * Assign every component its output file name up front, so names are
 * deterministic and don't shift when an individual download fails.
 * @param {AssetConfig[]} config
 * @param {string} fileType
 * @returns {PlannedAsset[]}
 */
export const planFiles = (config, fileType) =>
  config.reduce(
    // The accumulator is local to this call, so growing it in place keeps
    // planFiles pure from the outside while staying O(n) on large files
    (acc, item) => {
      const fileName = uniqueFileName(item.name, item.id, acc.used);
      acc.used.add(fileName.toLowerCase());
      acc.planned.push({
        ...item,
        base: baseFileName(item.name, item.id),
        file: `${fileName}.${fileType}`,
      });
      return acc;
    },
    { planned: /** @type {PlannedAsset[]} */ ([]), used: new Set() }
  ).planned;

/**
 * Groups of components whose names collide (case-insensitively) on disk.
 * @param {PlannedAsset[]} planned
 * @returns {PlannedAsset[][]}
 */
export const findDuplicateNames = (planned) =>
  [
    ...planned
      .reduce((groups, item) => {
        const key = item.base.toLowerCase();
        return groups.set(key, [...(groups.get(key) ?? []), item]);
      }, /** @type {Map<string, PlannedAsset[]>} */ (new Map()))
      .values(),
  ].filter((group) => group.length > 1);

/**
 * @param {PlannedAsset[][]} duplicates
 * @returns {string}
 */
const formatDuplicates = (duplicates) =>
  [
    `${duplicates.length} name(s) are used by more than one component; extra copies got a numeric suffix.`,
    "Rename them in Figma for stable file names:",
    ...duplicates.map(
      (group) =>
        `  - "${group[0].name}" ×${group.length} → ${group.map((item) => item.file).join(", ")}`
    ),
  ].join("\n");

/**
 * @param {string[]} files
 * @returns {string}
 */
const formatList = (files) => files.map((file) => `\n  - ${file}`).join("");

/**
 * @param {AssetConfig[]} config
 * @param {string} directory
 * @param {string} fileType
 * @param {{ clean?: boolean }} [options]
 * @returns {Promise<void>}
 * @throws {Error} after downloading everything else, if any asset failed
 */
export const downloadAssets = async (config, directory, fileType, { clean = false } = {}) => {
  const spinner = ora("Downloading assets from Figma").start();
  const planned = planFiles(config, fileType);

  /** @type {string[]} */
  const skipped = [];
  /** @type {string[]} */
  const written = [];

  try {
    await fs.mkdir(directory, { recursive: true });

    // Sequential on purpose to respect rate limits
    for (const [i, { name, file, downloadLink }] of planned.entries()) {
      spinner.text = `Downloading assets from Figma (${i + 1}/${planned.length}): ${name}`;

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

      await fs.writeFile(
        path.join(directory, file),
        Buffer.from(await response.arrayBuffer())
      );
      written.push(file);
    }

    if (planned.length === 0) {
      spinner.info("No assets to download");
    } else if (skipped.length > 0) {
      spinner.warn(
        `Downloaded ${written.length}/${planned.length} assets to ${directory}`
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

  const duplicates = findDuplicateNames(planned);
  if (duplicates.length > 0) {
    ora().warn(formatDuplicates(duplicates));
  }

  if (clean) {
    await cleanDirectory(directory, written, skipped.length > 0);
  }

  // Everything that could be downloaded has been; still report failure so
  // scripts and CI don't silently ship an incomplete asset set
  if (skipped.length > 0) {
    throw new Error(
      `${skipped.length} of ${planned.length} assets failed to download:${formatList(skipped)}`
    );
  }
};

/**
 * Remove files fiado wrote previously that this run no longer produces.
 * When some downloads failed, nothing is deleted (a transient failure must
 * not remove a still-valid asset); the old entries stay tracked instead.
 * When nothing was downloaded at all, nothing is deleted either.
 * @param {string} directory
 * @param {string[]} written
 * @param {boolean} hadFailures
 * @returns {Promise<void>}
 */
const cleanDirectory = async (directory, written, hadFailures) => {
  const previous = await readManifest(directory);
  const stale = findStaleFiles(previous, written);

  // Never wipe everything because a run found nothing (e.g. a typo in
  // --pattern or an unexpected API response)
  if (written.length === 0) {
    if (stale.length > 0) {
      ora().warn("Clean skipped because no assets were downloaded; nothing was removed.");
    }
    return;
  }

  if (hadFailures) {
    await writeManifest(directory, [...previous, ...written]);
    ora().warn("Clean skipped because some downloads failed; nothing was removed.");
    return;
  }

  await removeFiles(directory, stale);
  await writeManifest(directory, written);

  if (stale.length > 0) {
    ora().info(`Removed ${stale.length} file(s) no longer in Figma:${formatList(stale)}`);
  }
};
