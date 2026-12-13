// @ts-check

/**
 * @typedef {import('../types').FigmaApiResponse} FigmaApiResponse
 * @typedef {import('../types').FigmaApi} FigmaApi
 */

const ERROR_PREFIX = "Something went wrong while fetching data from Figma";
const DEFAULT_BASE_URL = "https://api.figma.com/v1/";
const MAX_NETWORK_RETRIES = 3;

/**
 * Sleep helper function for retrying requests
 * @param {number} ms - milliseconds to sleep
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {string} accessToken
 * @param {string} endpoint
 * @param {number} [maxRetries=10] - Maximum number of retry attempts for 429 errors
 * @returns {Promise<FigmaApiResponse>}
 * @throws {Error}
 */
export const figmaApi = async (accessToken, endpoint, maxRetries = 10) => {
  const url = `${process.env.FIGMA_API_BASE_URL || DEFAULT_BASE_URL}${endpoint}`;
  let rateLimitAttempts = 0;
  let networkAttempts = 0;

  while (true) {
    /** @type {Response} */
    let res;

    try {
      res = await fetch(url, {
        method: "GET",
        headers: {
          "X-Figma-Token": accessToken,
        },
      });
    } catch (err) {
      // Network-level failure (DNS, connection reset, ...): retry with backoff
      if (networkAttempts < MAX_NETWORK_RETRIES) {
        networkAttempts++;
        const delaySec = 2 ** (networkAttempts - 1);
        console.log(
          `Network error. Retrying after ${delaySec} seconds (attempt ${networkAttempts}/${MAX_NETWORK_RETRIES})...`
        );
        await sleep(delaySec * 1000);
        continue;
      }

      throw new Error(
        `${ERROR_PREFIX}: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err }
      );
    }

    // Handle rate limiting with retry logic
    if (res.status === 429) {
      if (rateLimitAttempts >= maxRetries) {
        const upgradeLink = res.headers.get("x-figma-upgrade-link") || "";
        const rateLimitType =
          res.headers.get("x-figma-rate-limit-type") || "unknown";
        const planTier = res.headers.get("x-figma-plan-tier") || "unknown";

        throw new Error(
          `Rate limit exceeded after ${rateLimitAttempts} attempts. ` +
            `Plan: ${planTier}, Rate limit type: ${rateLimitType}. ` +
            (upgradeLink
              ? `Consider upgrading: ${upgradeLink}`
              : "Consider upgrading your Figma plan or using a different access token.")
        );
      }

      const retryAfterSec = Number(res.headers.get("retry-after")) || 1;
      console.log(
        `Rate limited. Retrying after ${retryAfterSec} seconds (attempt ${rateLimitAttempts + 1}/${maxRetries})...`
      );

      await sleep(retryAfterSec * 1000);
      rateLimitAttempts++;
      continue;
    }

    if (!res.ok) {
      throw new Error(`${ERROR_PREFIX}: ${res.status} ${res.statusText}`);
    }

    try {
      return /** @type {FigmaApiResponse} */ (await res.json());
    } catch (err) {
      throw new Error(
        `${ERROR_PREFIX}: invalid JSON response (${
          err instanceof Error ? err.message : String(err)
        })`,
        { cause: err }
      );
    }
  }
};
