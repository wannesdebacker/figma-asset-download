import { describe, it, expect, vi } from "vitest";
import path from "node:path";
import os from "node:os";

import {
  findComponents,
  getPageObject,
  resolveDirectory,
} from "../src/lib/index.mjs";

describe("findComponents", () => {
  it("should find components in a nested structure", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "COMPONENT",
          name: "icon-button",
          id: "123",
        },
        {
          type: "FRAME",
          children: [
            {
              type: "COMPONENT",
              name: "icon-clock",
              id: "456",
            },
            {
              type: "FRAME",
              name: "not-an-icon",
              id: "789",
            },
          ],
        },
      ],
    };

    const result = findComponents(mockNode);
    expect(result).toEqual([
      { name: "icon-button", id: "123" },
      { name: "icon-clock", id: "456" },
    ]);
  });

  it("should return an empty array if no components are found", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "FRAME",
          children: [
            {
              type: "FRAME",
              name: "not-an-icon",
              id: "789",
            },
          ],
        },
      ],
    };

    const result = findComponents(mockNode);
    expect(result).toEqual([]);
  });

  it("should find components matching a pattern", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "COMPONENT",
          name: "icon-button",
          id: "123",
        },
        {
          type: "COMPONENT",
          name: "icon-clock",
          id: "456",
        },
        {
          type: "COMPONENT",
          name: "button-primary",
          id: "789",
        },
      ],
    };

    const result = findComponents(mockNode, [], "^icon-");
    expect(result).toEqual([
      { name: "icon-button", id: "123" },
      { name: "icon-clock", id: "456" },
    ]);
  });

  it("should return an empty array if no components match the pattern", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "COMPONENT",
          name: "button-primary",
          id: "123",
        },
        {
          type: "COMPONENT",
          name: "card-header",
          id: "456",
        },
      ],
    };

    const result = findComponents(mockNode, [], "^icon-");
    expect(result).toEqual([]);
  });

  it("should find components with a case-insensitive pattern", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "COMPONENT",
          name: "Icon-Button",
          id: "123",
        },
        {
          type: "COMPONENT",
          name: "ICON-Clock",
          id: "456",
        },
        {
          type: "COMPONENT",
          name: "button-primary",
          id: "789",
        },
      ],
    };

    const result = findComponents(mockNode, [], "^icon-", "i"); // Case-insensitive
    expect(result).toEqual([
      { name: "Icon-Button", id: "123" },
      { name: "ICON-Clock", id: "456" },
    ]);
  });

  it("should include all components if pattern is null", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "COMPONENT",
          name: "icon-button",
          id: "123",
        },
        {
          type: "COMPONENT",
          name: "button-primary",
          id: "456",
        },
      ],
    };

    const result = findComponents(mockNode, [], null);
    expect(result).toEqual([
      { name: "icon-button", id: "123" },
      { name: "button-primary", id: "456" },
    ]);
  });

  it("should handle a pattern that matches no components gracefully", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "COMPONENT",
          name: "card-header",
          id: "123",
        },
        {
          type: "COMPONENT",
          name: "footer-link",
          id: "456",
        },
      ],
    };

    const result = findComponents(mockNode, [], "nonexistent-pattern");
    expect(result).toEqual([]);
  });

  it("should handle special characters in regex patterns", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        { type: "COMPONENT", name: "my.component", id: "123" },
        { type: "COMPONENT", name: "my-component", id: "456" },
        { type: "COMPONENT", name: "my_component", id: "789" },
      ],
    };

    const result = findComponents(mockNode, [], "my\\.component");
    expect(result).toEqual([{ name: "my.component", id: "123" }]);
  });

  it("should match components with digits in their names", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        { type: "COMPONENT", name: "icon-123", id: "123" },
        { type: "COMPONENT", name: "icon-456", id: "456" },
        { type: "COMPONENT", name: "button-789", id: "789" },
      ],
    };

    const result = findComponents(mockNode, [], "icon-\\d+");
    expect(result).toEqual([
      { name: "icon-123", id: "123" },
      { name: "icon-456", id: "456" },
    ]);
  });

  it("should handle deeply nested components with patterns", () => {
    const mockNode = {
      type: "FRAME",
      children: [
        {
          type: "FRAME",
          children: [
            { type: "COMPONENT", name: "icon-clock", id: "123" },
            {
              type: "FRAME",
              children: [
                { type: "COMPONENT", name: "icon-settings", id: "456" },
                { type: "COMPONENT", name: "button-save", id: "789" },
              ],
            },
          ],
        },
      ],
    };

    const result = findComponents(mockNode, [], "^icon-");
    expect(result).toEqual([
      { name: "icon-clock", id: "123" },
      { name: "icon-settings", id: "456" },
    ]);
  });
});

describe("getPageObject", () => {
  it("should aggreggate all components from a document", () => {
    const mockDocument = {
      children: [
        {
          type: "FRAME",
          children: [
            {
              type: "COMPONENT",
              name: "icon-1",
              id: "1",
            },
          ],
        },
      ],
    };

    const result = getPageObject(mockDocument);
    expect(result).toEqual([{ name: "icon-1", id: "1" }]);
  });

  it("should throw error if the document is malformed", () => {
    expect(() => getPageObject(null)).toThrowError();
  });
});

describe("resolveDirectory", () => {
  it("should resolve a relative path", () => {
    const result = resolveDirectory("./test-path");
    const expected = path.resolve("./test-path");
    expect(result).toBe(expected);
  });

  it("should resolve an absolute path", () => {
    const absolutePath = path.resolve("/absolute/test-path");
    const result = resolveDirectory(absolutePath);
    expect(result).toBe(absolutePath);
  });

  it("should resolve a home directory path", () => {
    const mockedHomeDir = "/mocked/home";
    vi.spyOn(os, "homedir").mockReturnValue(mockedHomeDir);

    const result = resolveDirectory("~/test-path");
    expect(result).toBe(path.resolve(mockedHomeDir, "test-path"));

    vi.restoreAllMocks();
  });

  it("should resolve paths with redundant slashes", () => {
    const result = resolveDirectory("./test-path///sub-path");
    const expected = path.resolve("./test-path/sub-path");
    expect(result).toBe(expected);
  });

  it("should resolve paths with `..` segments", () => {
    const result = resolveDirectory("./test-path/sub-path/../final-path");
    const expected = path.resolve("./test-path/final-path");
    expect(result).toBe(expected);
  });

  it("should throw an error if the path is null or undefined", () => {
    expect(() => resolveDirectory(null)).toThrow(
      "Path is required but was not provided."
    );
    expect(() => resolveDirectory(undefined)).toThrow(
      "Path is required but was not provided."
    );
  });

  it("should handle empty strings as paths", () => {
    expect(() => resolveDirectory("")).toThrow(
      "Path is required but was not provided."
    );
  });
});

describe("uniqueFileName", async () => {
  const { uniqueFileName } = await import("../src/lib/download-assets.mjs");

  it("suffixes duplicate names instead of overwriting", () => {
    const used = new Set();
    const take = (name, id) => {
      const fileName = uniqueFileName(name, id, used);
      used.add(fileName.toLowerCase());
      return fileName;
    };
    expect(take("Size=24", "1:1")).toBe("Size24");
    expect(take("Size=24", "1:2")).toBe("Size24_2");
    expect(take("size=24", "1:3")).toBe("size24_3");
  });

  it("does not mutate the set of used names", () => {
    const used = new Set(["icon"]);
    expect(uniqueFileName("icon", "1:1", used)).toBe("icon_2");
    expect([...used]).toEqual(["icon"]);
  });

  it("falls back to the node id when the name sanitizes to nothing", () => {
    expect(uniqueFileName("###", "2:1", new Set())).toBe("component_2-1");
  });
});

describe("getPageObject pattern validation", () => {
  it("throws a clear error for an invalid regex pattern", () => {
    expect(() =>
      getPageObject({ children: [{ type: "COMPONENT", name: "a", id: "1" }] }, "(")
    ).toThrow(/Invalid pattern "\("/);
  });
});

describe("planFiles / findDuplicateNames", async () => {
  const { planFiles, findDuplicateNames } = await import("../src/lib/download-assets.mjs");

  const config = [
    { name: "Size=24", id: "1:1" },
    { name: "arrow", id: "1:2" },
    { name: "Size=24", id: "1:3" },
    { name: "size 24", id: "1:4" },
  ];

  it("assigns deterministic unique file names to every component", () => {
    expect(planFiles(config, "svg").map((item) => item.file)).toEqual([
      "Size24.svg",
      "arrow.svg",
      "Size24_2.svg",
      "size_24.svg",
    ]);
  });

  it("groups only names that collide on disk", () => {
    const groups = findDuplicateNames(planFiles(config, "svg"));
    expect(groups.map((group) => group.map((item) => item.id))).toEqual([["1:1", "1:3"]]);
  });
});

describe("manifest", async () => {
  const { readManifest, writeManifest, findStaleFiles, MANIFEST_FILE } = await import(
    "../src/lib/manifest.mjs"
  );
  const fs = await import("node:fs/promises");

  it("finds stale files case-insensitively", () => {
    expect(findStaleFiles(["Icon.svg", "old.svg"], ["icon.svg"])).toEqual(["old.svg"]);
  });

  it("round-trips and ignores unsafe entries", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fiado-"));
    expect(await readManifest(dir)).toEqual([]);

    await writeManifest(dir, ["b.svg", "a.svg", "a.svg"]);
    expect(await readManifest(dir)).toEqual(["a.svg", "b.svg"]);

    await fs.writeFile(
      path.join(dir, MANIFEST_FILE),
      JSON.stringify({ files: ["ok.svg", "../escape.svg", "/etc/passwd", ".env", 3] })
    );
    expect(await readManifest(dir)).toEqual(["ok.svg"]);

    await fs.rm(dir, { recursive: true });
  });
});

describe("downloadAssets partial failure", async () => {
  const { downloadAssets } = await import("../src/lib/download-assets.mjs");
  const fs = await import("node:fs/promises");

  it("downloads every good asset, then rejects listing the failures", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fiado-"));
    vi.stubGlobal("fetch", async (url) =>
      url.endsWith("/missing")
        ? new Response("", { status: 404 })
        : new Response("<svg/>", { status: 200 })
    );

    await expect(
      downloadAssets(
        [
          { name: "a", id: "1:1", downloadLink: "https://x/a" },
          { name: "gone", id: "1:2", downloadLink: "https://x/missing" },
          { name: "norender", id: "1:3" },
          { name: "b", id: "1:4", downloadLink: "https://x/b" },
        ],
        dir,
        "svg"
      )
    ).rejects.toThrow(/2 of 4 assets failed to download:[\s\S]*gone \(HTTP 404\)[\s\S]*norender/);

    expect((await fs.readdir(dir)).sort()).toEqual(["a.svg", "b.svg"]);

    vi.unstubAllGlobals();
    await fs.rm(dir, { recursive: true });
  });
});
