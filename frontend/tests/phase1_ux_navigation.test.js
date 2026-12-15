import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";
import React from "react";
import { renderToString } from "react-dom/server";

import { buildUrlForRoute, parseRouteFromLocation } from "../src/config/navigation.js";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(TESTS_DIR, "..");
const SRC_DIR = path.join(FRONTEND_DIR, "src");

function listSourceFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSourceFiles(full));
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".jsx")) {
      results.push(full);
    }
  }
  return results;
}

describe("CropCare AI 3.0 Phase 1 navigation & URL synchronization", () => {
  it("parses and builds routes cleanly without exposing sensitive query state", () => {
    assert.deepEqual(parseRouteFromLocation("/"), {
      page: "landing",
      pestId: null,
      cropId: null,
    });
    assert.deepEqual(parseRouteFromLocation("/assistant/"), {
      page: "assistant",
      pestId: null,
      cropId: null,
    });
    assert.deepEqual(parseRouteFromLocation("/pests", "?pest=aphids"), {
      page: "pests",
      pestId: "aphids",
      cropId: null,
    });
    assert.deepEqual(parseRouteFromLocation("/crops", "?crop=tomato"), {
      page: "crops",
      pestId: null,
      cropId: "tomato",
    });
    assert.deepEqual(parseRouteFromLocation("/unknown-route"), {
      page: "landing",
      pestId: null,
      cropId: null,
    });

    assert.equal(buildUrlForRoute("assistant", { prompt: "secret prompt" }), "/assistant");
    assert.equal(buildUrlForRoute("pests", { pestId: "aphids" }), "/pests?pest=aphids");
    assert.equal(buildUrlForRoute("experts"), "/experts");
  });

  it("initializes App directly on deep-linked routes like /assistant without error", async () => {
    const tmpDir = fs.mkdtempSync(path.join(TESTS_DIR, ".tmp-nav-"));
    const prevWindow = globalThis.window;
    const prevDoc = globalThis.document;
    const prevStorage = globalThis.localStorage;

    try {
      const appOut = path.join(tmpDir, "App.mjs");
      await esbuild.build({
        entryPoints: [path.join(SRC_DIR, "App.jsx")],
        bundle: true,
        format: "esm",
        jsx: "automatic",
        platform: "node",
        packages: "external",
        outfile: appOut,
      });

      const store = new Map();
      globalThis.localStorage = {
        get length() {
          return store.size;
        },
        key: (i) => Array.from(store.keys())[i] ?? null,
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      };
      globalThis.window = {
        location: { pathname: "/history", search: "" },
        history: { pushState: () => {}, replaceState: () => {} },
        addEventListener: () => {},
        removeEventListener: () => {},
        scrollTo: () => {},
      };
      globalThis.document = {
        documentElement: { classList: { add: () => {}, remove: () => {} } },
        addEventListener: () => {},
        removeEventListener: () => {},
      };

      const { default: App } = await import(pathToFileURL(appOut).href);
      const html = renderToString(React.createElement(App));
      assert.ok(html.includes("Chat History"));
    } finally {
      globalThis.window = prevWindow;
      globalThis.document = prevDoc;
      globalThis.localStorage = prevStorage;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("CropCare AI 3.0 Phase 1 UI cleanup & mobile UX checks", () => {
  it("contains zero internal phase labels, developer strings, or fabricated sample expert profiles", () => {
    const forbiddenRegexes = [
      /\bPhase\s+[1-6]\b/i,
      /backend\/\.env/i,
      /\bFastAPI\b/,
      /Pending Phase/i,
      /SAMPLE_EXPERT_PROFILES/,
      /Sample Profile/,
    ];

    for (const file of listSourceFiles(SRC_DIR)) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(FRONTEND_DIR, file);
      for (const regex of forbiddenRegexes) {
        assert.equal(
          regex.test(content),
          false,
          `${rel} must not contain leftover internal/placeholder text matching ${regex}`
        );
      }
    }
  });

  it("includes mobile safe-area support, notification dismissal, and compact chat controls", () => {
    const html = fs.readFileSync(path.join(FRONTEND_DIR, "index.html"), "utf8");
    assert.ok(html.includes("viewport-fit=cover"));

    const css = fs.readFileSync(path.join(SRC_DIR, "index.css"), "utf8");
    assert.ok(css.includes(".safe-pt"));
    assert.ok(css.includes(".safe-pb"));
    assert.ok(css.includes("safe-area-inset-bottom"));

    const layout = fs.readFileSync(path.join(SRC_DIR, "components", "AppLayout.jsx"), "utf8");
    assert.ok(layout.includes("fixed inset-x-3"));
    assert.ok(layout.includes('"Escape"'));
    assert.ok(layout.includes('isChatPage ? "hidden lg:block"'));

    const assistant = fs.readFileSync(path.join(SRC_DIR, "pages", "AIAssistantPage.jsx"), "utf8");
    assert.ok(assistant.includes("mobileDrawerOpen"));
    assert.ok(assistant.includes("detailsOpen"));
    assert.ok(assistant.includes("hasUserMessage ? suggestionsOpen : true"));
  });
});
