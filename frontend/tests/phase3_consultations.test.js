import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";
import React from "react";
import { renderToString } from "react-dom/server";

import { buildUrlForRoute, parseRouteFromLocation } from "../src/config/navigation.js";
import {
  setActiveUserSessionToken,
  registerUserTokenRefresher,
} from "../src/services/clientAuth.js";
import {
  cancelConsultationRequest,
  createConsultationRequest,
  fetchConsultationDetail,
  fetchConsultations,
  fetchVerifiedExperts,
} from "../src/services/consultationService.js";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(TESTS_DIR, "..");
const SRC_DIR = path.join(FRONTEND_DIR, "src");

describe("CropCare AI 3.0 Phase 3 Expert Consultations routing & UI safety", () => {
  it("parses and builds /consultations route cleanly", () => {
    assert.deepEqual(parseRouteFromLocation("/consultations"), {
      page: "consultations",
      pestId: null,
      cropId: null,
    });
    assert.equal(buildUrlForRoute("consultations"), "/consultations");
    assert.equal(buildUrlForRoute("experts"), "/experts");
  });

  it("renders Expert Assistance and Consultation History pages cleanly on SSR", async () => {
    const tmpDir = fs.mkdtempSync(path.join(TESTS_DIR, ".tmp-p3-"));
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
        location: { pathname: "/consultations", search: "" },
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
      assert.ok(html.includes("Consultation History"));
    } finally {
      globalThis.window = prevWindow;
      globalThis.document = prevDoc;
      globalThis.localStorage = prevStorage;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("contains zero fabricated expert profiles or placeholder local-scouting wording", () => {
    const expertsData = fs.readFileSync(path.join(SRC_DIR, "data", "expertsData.js"), "utf8");
    const expertPage = fs.readFileSync(
      path.join(SRC_DIR, "pages", "ExpertAssistancePage.jsx"),
      "utf8"
    );

    assert.equal(/\bDr\.\s+[A-Z]/.test(expertsData), false);
    assert.equal(/\bDr\.\s+[A-Z]/.test(expertPage), false);
    assert.equal(/Saved Locally on Device/i.test(expertPage), false);
    assert.equal(expertPage.includes("Not Yet Assigned") || expertPage.includes("Not yet assigned"), true);
  });
});

describe("CropCare AI 3.0 Phase 3 consultationService auth & API contract", () => {
  it("requires authenticated user JWT for consultation calls and never falls back to guest tokens", async () => {
    const prevFetch = globalThis.fetch;
    let fetchCalls = 0;

    globalThis.fetch = async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({}), { status: 200 });
    };

    try {
      setActiveUserSessionToken("");
      registerUserTokenRefresher(null);

      await assert.rejects(() => fetchConsultations(), { code: "account_auth_required" });
      await assert.rejects(
        () =>
          createConsultationRequest({
            crop: "Rice",
            pestOrProblem: "Stem borer",
            description: "Deadheart symptoms observed in paddy tillers.",
            location: "Mandya",
          }),
        { code: "account_auth_required" }
      );
      await assert.rejects(() => fetchConsultationDetail("00000000-0000-0000-0000-000000000001"), {
        code: "account_auth_required",
      });
      await assert.rejects(() => cancelConsultationRequest("00000000-0000-0000-0000-000000000001"), {
        code: "account_auth_required",
      });

      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it("sends multipart create request with user JWT, loads directory, and cancels cleanly", async () => {
    const prevFetch = globalThis.fetch;
    const calls = [];

    globalThis.fetch = async (url, init = {}) => {
      calls.push({
        url,
        method: init.method,
        auth: init.headers?.Authorization,
        isFormData: typeof FormData !== "undefined" && init.body instanceof FormData,
      });

      if (url.endsWith("/api/experts")) {
        return new Response(
          JSON.stringify({
            experts: [],
            verified_available: false,
            notice: "No verified live agronomists are connected yet.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/api/consultations") && init.method === "POST") {
        return new Response(
          JSON.stringify({
            id: "req-1",
            user_id: "user-1",
            crop: "Tomato",
            pest_or_problem: "Leaf holes",
            description: "Caterpillar chewing damage on upper foliage.",
            location: "Ujire",
            urgency: "high",
            status: "submitted",
            assigned_expert_id: null,
            assigned_expert: null,
            responses: [],
            response_count: 0,
            created_at: "2026-12-16T18:00:00Z",
            updated_at: "2026-12-16T18:00:00Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/api/consultations/req-1/cancel") && init.method === "POST") {
        return new Response(
          JSON.stringify({
            consultation: {
              id: "req-1",
              user_id: "user-1",
              crop: "Tomato",
              pest_or_problem: "Leaf holes",
              description: "Caterpillar chewing damage on upper foliage.",
              location: "Ujire",
              urgency: "high",
              status: "cancelled",
              assigned_expert_id: null,
              assigned_expert: null,
              responses: [],
              response_count: 0,
              created_at: "2026-12-16T18:00:00Z",
              updated_at: "2026-12-16T18:05:00Z",
              cancelled_at: "2026-12-16T18:05:00Z",
            },
            message: "Consultation request cancelled.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ consultations: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    try {
      const dir = await fetchVerifiedExperts();
      assert.equal(dir.verified_available, false);
      assert.deepEqual(dir.experts, []);

      setActiveUserSessionToken("user-jwt-token");
      const created = await createConsultationRequest({
        crop: "Tomato",
        pestOrProblem: "Leaf holes",
        description: "Caterpillar chewing damage on upper foliage.",
        location: "Ujire",
        urgency: "high",
      });
      assert.equal(created.status, "submitted");

      const postCall = calls.find((c) => c.url.endsWith("/api/consultations") && c.method === "POST");
      assert.equal(postCall.auth, "Bearer user-jwt-token");
      assert.equal(postCall.isFormData, true);

      const cancelled = await cancelConsultationRequest("req-1", "Resolved");
      assert.equal(cancelled.consultation.status, "cancelled");
    } finally {
      setActiveUserSessionToken("");
      globalThis.fetch = prevFetch;
    }
  });
});
