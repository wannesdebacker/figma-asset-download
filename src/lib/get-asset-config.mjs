// @ts-check

import { figmaApi } from "./api.mjs";

import ora from "ora";

/**
 * @typedef {import('../types.d').AssetConfig} AssetConfig
 * @typedef {import('../types.d').FigmaNode} FigmaNode
 * @typedef {import('../types.d').Config} UserConfig
 */

const DEFAULT_BATCH_SIZE = 8;

/**
 * Compile a user-supplied pattern once, with a clear error for invalid input.
 * @param {string | RegExp | null | undefined} pattern
 * @returns {RegExp | null}
 */
const toRegExp = (pattern) => {
  if (!pattern) return null;
  if (pattern instanceof RegExp) return pattern;
  try {
    return new RegExp(pattern, "i");
  } catch (err) {
    throw new Error(
      `Invalid pattern "${pattern}": ${err instanceof Error ? err.message : String(err)}`,
      { cause: err }
    );
  }
};

/**
 * @param {FigmaNode} node
 * @param {AssetConfig[]} components
 * @param {string | RegExp | null} [pattern]
 * @returns {AssetConfig[]}
 */
export const findComponents = (node, components = [], pattern) => [
  ...components,
  ...collectComponents(node, toRegExp(pattern)),
];

/**
 * Pure depth-first collection of matching COMPONENT nodes.
 * @param {FigmaNode} node
 * @param {RegExp | null} regex
 * @returns {AssetConfig[]}
 */
const collectComponents = (node, regex) => {
  const self =
    node.type === "COMPONENT" &&
    node.name &&
    node.id &&
    (!regex || regex.test(node.name))
      ? [{ name: node.name, id: node.id }]
      : [];

  return [
    ...self,
    ...(node.children ?? []).flatMap((child) => collectComponents(child, regex)),
  ];
};

/**
 * @param {{ children: FigmaNode[] }} document
 * @param {string | RegExp | null} [pattern]
 * @returns {AssetConfig[]}
 * @throws {Error}
 */
export const getPageObject = (document, pattern) => {
  try {
    const regex = toRegExp(pattern);

    return document.children.flatMap((page) => collectComponents(page, regex));
  } catch (err) {
    throw new Error(
      `Something went wrong while creating asset config: ${
        err instanceof Error ? err.message : "Unknown error"
      }`,
      { cause: err }
    );
  }
};

/**
 * @param {UserConfig} userConfig
 * @returns {Promise<AssetConfig[]>}
 * @throws {Error}
 */
export const getAssetConfig = async (userConfig) => {
  const spinner = ora("Getting asset configuration").start();

  try {
    const { accessToken, fileId, fileType, pattern, batchSize } = userConfig;

    if (!accessToken || !fileId) {
      throw new Error("Please provide an access token and file ID");
    }

    const rawData = await figmaApi(
      accessToken,
      `files/${encodeURIComponent(fileId)}`
    );

    if (!rawData.document) {
      throw new Error("Document not found");
    }

    const data = getPageObject(rawData.document, pattern);

    spinner.text = `Fetching download links for ${data.length} components`;

    const enriched = await enrichData(
      data,
      accessToken,
      fileId,
      fileType,
      batchSize
    );

    spinner.succeed("Successfully fetched asset configuration");

    return enriched;
  } catch (err) {
    spinner.fail("Something went wrong during getting asset configuration");

    throw new Error(
      `Something went wrong while fetching asset config: ${
        err instanceof Error ? err.message : "Unknown error"
      }`,
      { cause: err }
    );
  }
};

/**
 * @param {AssetConfig[]} data
 * @param {string} accessToken
 * @param {string} fileId
 * @param {string} fileType
 * @param {number} [batchSize]
 * @returns {Promise<AssetConfig[]>}
 * @throws {Error}
 */
export const enrichData = async (
  data,
  accessToken,
  fileId,
  fileType,
  batchSize = DEFAULT_BATCH_SIZE
) => {
  try {
    if (data.length === 0) {
      console.warn("No matching components found. Skipping enrichment step.");
      return [];
    }

    const size =
      Number.isInteger(batchSize) && batchSize > 0
        ? batchSize
        : DEFAULT_BATCH_SIZE;

    const batches = Array.from(
      { length: Math.ceil(data.length / size) },
      (_, i) => data.slice(i * size, (i + 1) * size)
    );

    /** @type {Record<string, string | null>[]} */
    const results = [];

    // Sequential on purpose: one request at a time keeps us under rate limits
    // and avoids overly long URLs / render timeouts on large files
    for (const batch of batches) {
      const ids = batch.map((item) => encodeURIComponent(item.id)).join(",");

      const response = await figmaApi(
        accessToken,
        `images/${encodeURIComponent(fileId)}?ids=${ids}&format=${encodeURIComponent(fileType)}`
      );

      if (response.err) {
        throw new Error(String(response.err));
      }

      results.push(response.images ?? {});
    }

    const images = Object.assign({}, ...results);

    return data.map((item) => ({
      ...item,
      downloadLink: images[item.id] ?? undefined,
    }));
  } catch (err) {
    throw new Error(
      `Something went wrong while enriching data: ${
        err instanceof Error ? err.message : "Unknown error"
      }`,
      { cause: err }
    );
  }
};
