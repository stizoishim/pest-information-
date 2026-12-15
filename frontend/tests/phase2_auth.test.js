import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";
import React from "react";
import { renderToString } from "react-dom/server";

import { parseRouteFromLocation, buildUrlForRoute } from "../src/config/navigation.js";
import {
  clearStoredClientToken,
  registerUserTokenRefresher,
  setActiveUserSessionToken,
  setStoredClientToken,
} from "../src/services/clientAuth.js";
import {
  claimGuestConversations,
  fetchAccountProfile,
  parseAuthRedirectError,
  updateAccountProfile,
} from "../src/services/authService.js";
import { fetchConversations } from "../src/services/chatService.js";
import { isFreshActorResponse } from "../src/services/conversationSync.js";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(TESTS_DIR, "..");
const SRC_DIR = path.join(FRONTEND_DIR, "src");

class MockStorage {
  constructor() {
    this.map = new Map();
  }
  get length() {
    return this.map.size;
  }
  key(i) {
    return Array.from(this.map.keys())[i] ?? null;
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}

describe("CropCare AI 3.0 Phase 2 auth & account UI protection", () => {
  it("parses /login, /signup, /reset-password, and /account routes cleanly", () => {
    assert.equal(parseRouteFromLocation("/login").page, "login");
    assert.equal(parseRouteFromLocation("/signup").page, "signup");
    assert.equal(parseRouteFromLocation("/reset-password").page, "resetPassword");
    assert.equal(parseRouteFromLocation("/account").page, "account");
    assert.equal(buildUrlForRoute("account"), "/account");
    assert.equal(buildUrlForRoute("resetPassword"), "/reset-password");
  });

  it("renders Auth screens and protects Account page when logged out", async () => {
    const tmpDir = fs.mkdtempSync(path.join(TESTS_DIR, ".tmp-auth-ui-"));
    const prevWindow = globalThis.window;
    const prevDoc = globalThis.document;
    const prevStorage = globalThis.localStorage;

    try {
      const bundleEntry = path.join(tmpDir, "bundle-entry.js");
      const bundleOut = path.join(tmpDir, "bundle.mjs");
      fs.writeFileSync(
        bundleEntry,
        [
          `export { AppProvider } from ${JSON.stringify(path.join(SRC_DIR, "context", "AppContext.jsx"))};`,
          `export { AuthPage } from ${JSON.stringify(path.join(SRC_DIR, "pages", "AuthPage.jsx"))};`,
          `export { AccountPage } from ${JSON.stringify(path.join(SRC_DIR, "pages", "AccountPage.jsx"))};`,
        ].join("\n"),
        "utf8",
      );

      await esbuild.build({
        entryPoints: [bundleEntry],
        bundle: true,
        format: "esm",
        jsx: "automatic",
        platform: "node",
        packages: "external",
        outfile: bundleOut,
      });

      globalThis.localStorage = new MockStorage();
      globalThis.window = {
        location: { pathname: "/account", search: "", hash: "" },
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

      const { AppProvider, AuthPage, AccountPage } = await import(pathToFileURL(bundleOut).href);

      const loginHtml = renderToString(
        React.createElement(AppProvider, null, React.createElement(AuthPage, { mode: "login" }))
      );
      assert.ok(loginHtml.includes("Sign In to CropCare AI"));

      const signupHtml = renderToString(
        React.createElement(AppProvider, null, React.createElement(AuthPage, { mode: "signup" }))
      );
      assert.ok(signupHtml.includes("Create CropCare Account"));

      const resetHtml = renderToString(
        React.createElement(AppProvider, null, React.createElement(AuthPage, { mode: "reset" }))
      );
      assert.ok(resetHtml.includes("Reset Password"));

      // AccountPage while unauthenticated must block private settings and show sign-in prompt
      const protectedHtml = renderToString(
        React.createElement(AppProvider, null, React.createElement(AccountPage))
      );
      assert.ok(protectedHtml.includes("Sign In to Access Your Account"));
      assert.equal(protectedHtml.includes("Update Password"), false);
    } finally {
      globalThis.window = prevWindow;
      globalThis.document = prevDoc;
      globalThis.localStorage = prevStorage;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("CropCare AI 3.0 Phase 2 authenticated API & guest claim client", () => {
  beforeEach(() => {
    globalThis.localStorage = new MockStorage();
    clearStoredClientToken();
    setActiveUserSessionToken("");
    registerUserTokenRefresher(null);
  });

  it("sends user Bearer JWT, claims guest chats with X-Guest-Token, and refreshes expired JWT on 401", async () => {
    setStoredClientToken("v1.guestpayload.guestsig");
    setActiveUserSessionToken("expired.user.jwt");
    registerUserTokenRefresher(async () => "fresh.user.jwt");

    const seenCalls = [];
    const originalFetch = globalThis.fetch;

    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      seenCalls.push({
        target,
        method: init.method || "GET",
        auth: init.headers?.Authorization,
        guest: init.headers?.["X-Guest-Token"],
      });

      if (init.headers?.Authorization === "Bearer expired.user.jwt") {
        return new Response(
          JSON.stringify({ error: { code: "invalid_auth_token", message: "Expired" } }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      }

      if (target.endsWith("/api/account/profile") && (init.method || "GET") === "GET") {
        return new Response(
          JSON.stringify({
            id: "uid-1",
            email: "grower@example.com",
            email_verified: true,
            display_name: "Ravi",
            role: "Farmer",
            location: "Mandya",
            primary_crops: ["Rice"],
            preferred_language: "Kannada",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (target.endsWith("/api/account/profile") && init.method === "POST") {
        return new Response(
          JSON.stringify({
            id: "uid-1",
            email: "grower@example.com",
            email_verified: true,
            display_name: "Ravi Kumar",
            role: "Farmer",
            location: "Mandya",
            primary_crops: ["Rice"],
            preferred_language: "Kannada",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (target.endsWith("/api/auth/claim-anonymous")) {
        return new Response(
          JSON.stringify({
            claimed_count: 2,
            conversation_ids: ["c1", "c2"],
            message: "Synced 2 guest conversations to your account.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (target.endsWith("/api/conversations")) {
        return new Response(JSON.stringify({ conversations: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response("Not found", { status: 404 });
    };

    try {
      const profile = await fetchAccountProfile();
      assert.equal(profile.display_name, "Ravi");

      const updated = await updateAccountProfile({
        display_name: "Ravi Kumar",
        role: "Farmer",
        location: "Mandya",
        primary_crops: ["Rice"],
        preferred_language: "Kannada",
      });
      assert.equal(updated.display_name, "Ravi Kumar");

      const claimRes = await claimGuestConversations("v1.guestpayload.guestsig");
      assert.equal(claimRes.claimed_count, 2);

      await fetchConversations();

      // Verify first call retried on 401 with fresh.user.jwt and later calls used fresh.user.jwt
      assert.equal(seenCalls[0].auth, "Bearer expired.user.jwt");
      assert.equal(seenCalls[1].auth, "Bearer fresh.user.jwt");
      const claimCall = seenCalls.find((c) => c.target.endsWith("/api/auth/claim-anonymous"));
      assert.equal(claimCall.auth, "Bearer fresh.user.jwt");
      assert.equal(claimCall.guest, "v1.guestpayload.guestsig");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("never falls back to guest auth when a user JWT refresh fails on requiresAuth requests", async () => {
    setStoredClientToken("v1.guestpayload.guestsig");
    setActiveUserSessionToken("expired.user.jwt");
    registerUserTokenRefresher(async () => "");

    const seenCalls = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      seenCalls.push({
        target: String(url),
        auth: init.headers?.Authorization || "",
      });
      return new Response(
        JSON.stringify({ error: { code: "invalid_auth_token", message: "Session expired." } }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      );
    };

    try {
      await assert.rejects(
        () => fetchConversations(),
        (err) => err?.status === 401 && err?.code === "invalid_auth_token"
      );
      assert.equal(seenCalls.length, 1);
      assert.equal(seenCalls[0].auth, "Bearer expired.user.jwt");
      assert.equal(
        seenCalls.some((c) => c.target.endsWith("/api/client/token")),
        false
      );
      assert.equal(
        seenCalls.some((c) => c.auth.includes("v1.guestpayload.guestsig")),
        false
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("keeps guest and authenticated conversation requests isolated", async () => {
    const seenAuthHeaders = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (target.endsWith("/api/client/token")) {
        return new Response(JSON.stringify({ token: "v1.freshguest.sig", expires_in: 3600 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      seenAuthHeaders.push(init.headers?.Authorization || "");
      return new Response(JSON.stringify({ conversations: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    try {
      await fetchConversations();
      setActiveUserSessionToken("eyJuser.eyJpay.sig");
      await fetchConversations();

      assert.equal(seenAuthHeaders[0], "Bearer v1.freshguest.sig");
      assert.equal(seenAuthHeaders[1], "Bearer eyJuser.eyJpay.sig");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("CropCare AI 3.0 Phase 2 security remediation checks", () => {
  it("blocks stale guest responses from overwriting authenticated state", () => {
    assert.equal(
      isFreshActorResponse({
        requestSeq: 1,
        currentSeq: 2,
        requestEpoch: 0,
        currentEpoch: 0,
        requestActorKey: "guest",
        currentActorKey: "guest",
      }),
      false
    );
    assert.equal(
      isFreshActorResponse({
        requestSeq: 1,
        currentSeq: 1,
        requestEpoch: 0,
        currentEpoch: 1,
        requestActorKey: "guest",
        currentActorKey: "user:uid-1",
      }),
      false
    );
    assert.equal(
      isFreshActorResponse({
        requestSeq: 2,
        currentSeq: 2,
        requestEpoch: 1,
        currentEpoch: 1,
        requestActorKey: "user:uid-1",
        currentActorKey: "user:uid-1",
      }),
      true
    );
  });

  it("parses expired verification & reset errors safely without leaking URL tokens", () => {
    const verifyErr = parseAuthRedirectError(
      "?code=secret_pkce_code",
      "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&access_token=should_not_leak",
      "login"
    );
    assert.equal(verifyErr.kind, "verification");
    assert.equal(verifyErr.isExpired, true);
    assert.ok(verifyErr.message.includes("email verification link"));
    assert.equal(JSON.stringify(verifyErr).includes("should_not_leak"), false);
    assert.equal(JSON.stringify(verifyErr).includes("secret_pkce_code"), false);

    const resetErr = parseAuthRedirectError(
      "",
      "#error=access_denied&error_code=otp_expired&error_description=Link+expired",
      "reset"
    );
    assert.equal(resetErr.kind, "recovery");
    assert.equal(resetErr.isExpired, true);
    assert.ok(resetErr.message.includes("password reset link"));
  });

  it("registers onAuthStateChange before getSession, skips claim on PASSWORD_RECOVERY, and does not delete DB chats on logout", () => {
    const appCtxSrc = fs.readFileSync(path.join(SRC_DIR, "context", "AppContext.jsx"), "utf8");
    const authSvcSrc = fs.readFileSync(path.join(SRC_DIR, "services", "authService.js"), "utf8");

    const listenerIdx = appCtxSrc.indexOf("client.auth.onAuthStateChange");
    const getSessionIdx = appCtxSrc.indexOf("client.auth.getSession");
    assert.ok(listenerIdx !== -1 && getSessionIdx !== -1 && listenerIdx < getSessionIdx);

    assert.ok(appCtxSrc.includes('eventName === "PASSWORD_RECOVERY"'));
    assert.ok(appCtxSrc.includes("!isRecoveryFlow"));
    assert.ok(authSvcSrc.includes('scope: "local"'));

    // Confirm logoutAccount resets state without ever invoking backend conversation DELETE
    const logoutStart = appCtxSrc.indexOf("const logoutAccount = useCallback");
    const logoutEnd = appCtxSrc.indexOf("resetAuthClearedSessionState", logoutStart);
    assert.ok(logoutStart !== -1 && logoutEnd !== -1);
    const logoutBlock = appCtxSrc.slice(logoutStart, logoutEnd + 40);
    assert.equal(logoutBlock.includes("clearBackendConversation"), false);
    assert.equal(logoutBlock.includes("deleteConversation"), false);
  });
});
