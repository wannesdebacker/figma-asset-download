// @ts-check

import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Record of the files fiado wrote in the last `--clean` run. Only files listed
 * here are ever deleted, so unrelated files in the target directory are safe.
 */
export const MANIFEST_FILE = ".fiado-manifest.json";

/**
 * A manifest entry is only trusted if it is a plain file name inside the
 * directory (no path separators, no traversal, no dotfiles).
 * @param {unknown} entry
 * @returns {entry is string}
 */
const isSafeEntry = (entry) =>
  typeof entry === "string" &&
  entry.length > 0 &&
  !entry.startsWith(".") &&
  path.basename(entry) === entry;

/**
 * @param {string} directory
 * @returns {Promise<string[]>} files from the previous run ([] if none/invalid)
 */
export const readManifest = async (directory) => {
  try {
    const raw = await fs.readFile(path.join(directory, MANIFEST_FILE), "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.files) ? parsed.files.filter(isSafeEntry) : [];
  } catch {
    return [];
  }
};

/**
 * @param {string} directory
 * @param {string[]} files
 * @returns {Promise<void>}
 */
export const writeManifest = async (directory, files) => {
  await fs.writeFile(
    path.join(directory, MANIFEST_FILE),
    `${JSON.stringify({ files: [...new Set(files)].sort() }, null, 2)}\n`,
    "utf-8"
  );
};

/**
 * Files from the previous run that this run no longer produces. Compared
 * case-insensitively: on macOS/Windows "Icon.svg" and "icon.svg" are the same
 * file, so deleting the old name would delete the freshly written one.
 * @param {string[]} previous
 * @param {string[]} current
 * @returns {string[]}
 */
export const findStaleFiles = (previous, current) => {
  const keep = new Set(current.map((file) => file.toLowerCase()));
  return previous.filter((file) => !keep.has(file.toLowerCase()));
};

/**
 * @param {string} directory
 * @param {string[]} files
 * @returns {Promise<void>}
 */
export const removeFiles = async (directory, files) => {
  await Promise.all(
    files.map((file) => fs.rm(path.join(directory, file), { force: true }))
  );
};
