import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  STORAGE_KEYS,
  cleanupLocalStorageOnStartup,
  containsBase64ImageData,
  sanitizeConversationsForStorage,
} from "../src/services/storageService.js";
import {
  appendUniqueMessages,
  mapBackendDetailMessage,
  mergeServerConversations,
  preserveSessionImagePreviews,
  sortMessagesChronologically,
} from "../src/services/conversationSync.js";
import { clearStoredClientToken, getStoredClientToken, setStoredClientToken } from "../src/services/clientAuth.js";
import {
  clearBackendConversation,
  fetchConversationDetail,
  fetchConversations,
} from "../src/services/chatService.js";
import { resolveSafeApiBaseUrl } from "../src/config/env.js";

class MockStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }
  get length() {
    return this.map.size;
  }
  key(index) {
    return Array.from(this.map.keys())[index] ?? null;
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

describe("Phase 6.2 localStorage optimization & cleanup", () => {
  it("strips base64 image previews and demo/persisted copies while preserving settings", () => {
    const mockStorage = new MockStorage({
      [STORAGE_KEYS.theme]: "dark",
      [STORAGE_KEYS.preferences]: JSON.stringify({ language: "Kannada", enterToSend: true }),
      [STORAGE_KEYS.profile]: JSON.stringify({ name: "Ravi", primaryCrops: ["Rice"] }),
      [STORAGE_KEYS.clientToken]: "v1.payload.signature",
      [STORAGE_KEYS.conversations]: JSON.stringify([
        {
          id: "demo-conv-ipm",
          title: "Sample Demo",
          isDemo: true,
          isPersisted: false,
          messages: [{ id: "m1", role: "user", content: "hi" }],
        },
        {
          id: "11111111-1111-1111-1111-111111111111",
          title: "Saved DB chat",
          isDemo: false,
          isPersisted: true,
          messages: [
            {
              id: "m2",
              role: "user",
              content: "check leaf",
              imagePreview: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD",
            },
          ],
        },
        {
          id: "local-draft-1",
          title: "Offline draft",
          isDemo: false,
          isPersisted: false,
          messages: [
            {
              id: "m3",
              role: "user",
              content: "What are aphids?",
              imagePreview: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA",
              imageName: "aphids.png",
            },
          ],
        },
      ]),
      cropcare_legacy_cache_v0: "x".repeat(70000),
    });

    const report = cleanupLocalStorageOnStartup(mockStorage);
    assert.ok(report.cleanedKeys.includes(STORAGE_KEYS.conversations));
    assert.ok(report.removedKeys.includes("cropcare_legacy_cache_v0"));

    // Protected user settings & auth token remain untouched
    assert.equal(mockStorage.getItem(STORAGE_KEYS.theme), "dark");
    assert.equal(JSON.parse(mockStorage.getItem(STORAGE_KEYS.preferences)).language, "Kannada");
    assert.equal(JSON.parse(mockStorage.getItem(STORAGE_KEYS.profile)).name, "Ravi");
    assert.equal(mockStorage.getItem(STORAGE_KEYS.clientToken), "v1.payload.signature");

    // Stored conversations contain only the sanitized offline draft without base64 data
    const remaining = JSON.parse(mockStorage.getItem(STORAGE_KEYS.conversations));
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, "local-draft-1");
    assert.equal(remaining[0].messages[0].imagePreview, undefined);
    assert.equal(remaining[0].messages[0].imageName, "aphids.png");
    assert.equal(containsBase64ImageData(remaining), false);
  });

  it("removes blob: URLs and empties storage key when only demo/persisted chats remain", () => {
    const sanitized = sanitizeConversationsForStorage([
      {
        id: "local-2",
        title: "Blob check",
        isDemo: false,
        isPersisted: false,
        messages: [
          {
            id: "m10",
            role: "user",
            content: "analyze",
            imagePreview: "blob:http://127.0.0.1:5173/abc-123",
            imageName: "tomato.jpg",
          },
        ],
      },
    ]);
    assert.equal(sanitized[0].messages[0].imagePreview, undefined);
    assert.equal(sanitized[0].messages[0].imageName, "tomato.jpg");

    const storageOnlyDemo = new MockStorage({
      [STORAGE_KEYS.conversations]: JSON.stringify([
        { id: "demo-1", isDemo: true, messages: [{ id: "1", role: "user", content: "test" }] },
      ]),
    });
    const report = cleanupLocalStorageOnStartup(storageOnlyDemo);
    assert.ok(report.removedKeys.includes(STORAGE_KEYS.conversations));
    assert.equal(storageOnlyDemo.getItem(STORAGE_KEYS.conversations), null);
  });
});

describe("Phase 6.2 conversation sync, ordering & preview preservation", () => {
  it("never overwrites newer server history with stale local cache", () => {
    const prev = [
      {
        id: "conv-1",
        title: "Aphids",
        isDemo: false,
        isPersisted: true,
        needsHydration: false,
        updatedAt: "2026-12-13T10:00:00Z",
        messages: [
          { id: "m1", role: "user", content: "q1", timestamp: "2026-12-13T10:00:00Z" },
          { id: "m2", role: "assistant", content: "a1", timestamp: "2026-12-13T10:00:05Z" },
        ],
      },
    ];
    const server = [
      {
        id: "conv-1",
        title: "Aphids Updated",
        language: "English (India)",
        message_count: 4,
        last_message_preview: "follow-up answer",
        created_at: "2026-12-13T10:00:00Z",
        updated_at: "2026-12-13T10:05:00Z",
      },
    ];

    const merged = mergeServerConversations(prev, server);
    const synced = merged.find((c) => c.id === "conv-1");
    assert.equal(synced.needsHydration, true);
    assert.equal(synced.messageCount, 4);
    assert.equal(synced.title, "Aphids Updated");
  });

  it("sorts messages chronologically, deduplicates retries, and preserves session blob previews", () => {
    const existing = [
      {
        id: "local-m1",
        role: "user",
        content: "Check leaf",
        imagePreview: "blob:http://127.0.0.1:5173/live-leaf-uuid",
        imageName: "leaf.jpg",
        timestamp: "2026-12-13T10:00:00Z",
      },
    ];
    const unorderedServer = [
      mapBackendDetailMessage({
        id: "srv-m2",
        role: "assistant",
        content: "Possible aphid activity.",
        model: "gemini-3.5-flash-lite",
        provider: "gemini",
        created_at: "2026-12-13T10:00:05Z",
      }),
      mapBackendDetailMessage({
        id: "srv-m1",
        role: "user",
        content: "Check leaf",
        image_filename: "leaf.jpg",
        created_at: "2026-12-13T10:00:00Z",
      }),
    ];

    const sorted = sortMessagesChronologically(unorderedServer);
    assert.deepEqual(
      sorted.map((m) => m.id),
      ["srv-m1", "srv-m2"]
    );

    const withBlob = preserveSessionImagePreviews(existing, unorderedServer);
    assert.equal(withBlob[0].id, "srv-m1");
    assert.equal(withBlob[0].imagePreview, "blob:http://127.0.0.1:5173/live-leaf-uuid");

    const deduped = appendUniqueMessages(withBlob, [
      { id: "srv-m2", role: "assistant", content: "Duplicate retry", timestamp: "2026-12-13T10:00:05Z" },
      { id: "srv-m3", role: "user", content: "Follow-up", timestamp: "2026-12-13T10:01:00Z" },
    ]);
    assert.equal(deduped.length, 3);
    assert.equal(deduped[1].content, "Possible aphid activity.");
  });
});

describe("Phase 6.2 API client history loading, reopening, deletion & 401 refresh", () => {
  beforeEach(() => {
    globalThis.localStorage = new MockStorage();
    clearStoredClientToken();
  });

  it("loads history, reopens a conversation, deletes it, and recovers cleanly from an expired 401 token", async () => {
    setStoredClientToken("expired.token.sig");
    const authHeadersSeen = [];
    let tokenIssues = 0;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (target.endsWith("/api/client/token")) {
        tokenIssues += 1;
        return new Response(JSON.stringify({ token: "fresh.token.sig" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      const auth = init.headers?.Authorization || "";
      authHeadersSeen.push({ target, auth });

      if (auth === "Bearer expired.token.sig") {
        return new Response(
          JSON.stringify({ error: { code: "invalid_client_token", message: "Expired token" } }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      }

      if (target.endsWith("/api/conversations")) {
        return new Response(
          JSON.stringify({
            conversations: [
              {
                id: "conv-uuid-1",
                title: "Tomato Leaf Holes",
                language: "English (India)",
                message_count: 2,
                last_message_preview: "Possible caterpillar injury",
                created_at: "2026-12-13T11:00:00Z",
                updated_at: "2026-12-13T11:01:00Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (target.endsWith("/api/conversations/conv-uuid-1")) {
        return new Response(
          JSON.stringify({
            id: "conv-uuid-1",
            title: "Tomato Leaf Holes",
            language: "English (India)",
            created_at: "2026-12-13T11:00:00Z",
            updated_at: "2026-12-13T11:01:00Z",
            messages: [
              {
                id: "m1",
                role: "user",
                content: "Holes on tomato leaves",
                created_at: "2026-12-13T11:00:00Z",
              },
              {
                id: "m2",
                role: "assistant",
                content: "Possible caterpillar injury.",
                created_at: "2026-12-13T11:01:00Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (target.endsWith("/api/chat/conv-uuid-1") && init.method === "DELETE") {
        return new Response(
          JSON.stringify({ deleted: true, conversation_id: "conv-uuid-1" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response("Not Found", { status: 404 });
    };

    try {
      const list = await fetchConversations();
      assert.equal(tokenIssues, 1);
      assert.equal(getStoredClientToken(), "fresh.token.sig");
      assert.equal(list.conversations.length, 1);
      assert.equal(list.conversations[0].id, "conv-uuid-1");

      const detail = await fetchConversationDetail("conv-uuid-1");
      assert.equal(detail.messages.length, 2);
      assert.equal(detail.messages[0].role, "user");

      const deleted = await clearBackendConversation("conv-uuid-1");
      assert.equal(deleted.deleted, true);

      assert.equal(authHeadersSeen[0].auth, "Bearer expired.token.sig");
      assert.equal(authHeadersSeen[1].auth, "Bearer fresh.token.sig");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("Phase 6.2 production bundle hygiene", () => {
  it("contains no backend secrets or inline base64 image data in built JS chunks", () => {
    const testsDir = path.dirname(fileURLToPath(import.meta.url));
    const assetsDir = path.resolve(testsDir, "..", "dist", "assets");
    assert.ok(fs.existsSync(assetsDir), "frontend/dist/assets must exist (run npm run build first)");

    const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith(".js"));
    assert.ok(jsFiles.length >= 2, "expected multiple lazy-loaded JS chunks");

    const forbiddenPatterns = [
      "SUPABASE_SERVICE_ROLE_KEY",
      "CLIENT_TOKEN_SECRET",
      "AIzaSy",
      "sk-proj-",
      "data:image/jpeg;base64,",
      "data:image/png;base64,",
      "data:image/webp;base64,",
    ];
    // Match actual token-shaped Supabase secret keys without flagging @supabase/supabase-js's built-in browser guard string.
    const forbiddenRegexes = [
      /sb_secret_[A-Za-z0-9_-]{12,}/,
    ];

    const secretEnvKeys = new Set([
      "GEMINI_API_KEY",
      "OPENAI_API_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "CLIENT_TOKEN_SECRET",
    ]);
    const loadedSecretEntries = [];
    const backendEnvPath = path.resolve(testsDir, "..", "..", "backend", ".env");
    if (fs.existsSync(backendEnvPath)) {
      for (const line of fs.readFileSync(backendEnvPath, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
        const eqIdx = trimmed.indexOf("=");
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
        if (secretEnvKeys.has(key) && val.length >= 8) {
          loadedSecretEntries.push({ key, val });
        }
      }
    }

    for (const file of jsFiles) {
      const contents = fs.readFileSync(path.join(assetsDir, file), "utf8");
      for (const pattern of forbiddenPatterns) {
        assert.equal(
          contents.includes(pattern),
          false,
          `Bundle asset ${file} must not contain ${pattern}`
        );
      }
      for (const regex of forbiddenRegexes) {
        assert.equal(
          regex.test(contents),
          false,
          `Bundle asset ${file} must not match secret pattern ${regex}`
        );
      }
      for (const { key, val } of loadedSecretEntries) {
        assert.equal(
          contents.includes(val),
          false,
          `Bundle asset ${file} must not contain secret value for ${key}`
        );
      }
    }
  });

  it("enforces HTTPS for non-local backend URLs in production and contains no secret prefixes in src/", () => {
    assert.equal(
      resolveSafeApiBaseUrl("https://api.cropcare.example.com/", true),
      "https://api.cropcare.example.com"
    );
    assert.equal(
      resolveSafeApiBaseUrl("http://127.0.0.1:8000", true),
      "http://127.0.0.1:8000"
    );
    assert.throws(
      () => resolveSafeApiBaseUrl("http://api.cropcare.example.com", true),
      /HTTPS is required/
    );

    const testsDir = path.dirname(fileURLToPath(import.meta.url));
    const srcRoot = path.resolve(testsDir, "..", "src");
    const walk = (dir) => {
      const files = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walk(full));
        else files.push(full);
      }
      return files;
    };
    const secretPrefixes = ["AIzaSy", "sb_secret_", "sk-proj-"];
    for (const file of walk(srcRoot)) {
      const text = fs.readFileSync(file, "utf8");
      for (const prefix of secretPrefixes) {
        assert.equal(text.includes(prefix), false, `${file} must not contain secret prefix ${prefix}`);
      }
    }
  });
});
