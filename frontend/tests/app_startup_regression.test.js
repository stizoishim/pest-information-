import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parse as babelParse } from "@babel/parser";
import * as esbuild from "esbuild";
import React from "react";
import { renderToString } from "react-dom/server";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(TESTS_DIR, "..");
const SRC_DIR = path.join(FRONTEND_DIR, "src");

const BROWSER_GLOBALS = new Set([
  // Standard ECMAScript & Node/Browser builtins
  "Array",
  "Boolean",
  "Date",
  "Error",
  "Infinity",
  "Intl",
  "JSON",
  "Map",
  "Math",
  "NaN",
  "Number",
  "Object",
  "Promise",
  "RegExp",
  "Set",
  "String",
  "Symbol",
  "URL",
  "URLSearchParams",
  "clearTimeout",
  "console",
  "decodeURIComponent",
  "encodeURIComponent",
  "globalThis",
  "isNaN",
  "parseFloat",
  "parseInt",
  "setTimeout",
  "undefined",
  // Browser Web APIs used cleanly in frontend components/services
  "AbortController",
  "Blob",
  "File",
  "FileReader",
  "FormData",
  "Response",
  "SpeechSynthesisUtterance",
  "document",
  "fetch",
  "localStorage",
  "navigator",
  "speechSynthesis",
  "window",
]);

function collectBindingNames(pattern, targetSet) {
  if (!pattern) return;
  switch (pattern.type) {
    case "Identifier":
      targetSet.add(pattern.name);
      break;
    case "AssignmentPattern":
      collectBindingNames(pattern.left, targetSet);
      break;
    case "RestElement":
      collectBindingNames(pattern.argument, targetSet);
      break;
    case "ArrayPattern":
      for (const el of pattern.elements) {
        if (el) collectBindingNames(el, targetSet);
      }
      break;
    case "ObjectPattern":
      for (const prop of pattern.properties) {
        if (prop.type === "RestElement") {
          collectBindingNames(prop.argument, targetSet);
        } else {
          collectBindingNames(prop.value, targetSet);
        }
      }
      break;
    default:
      break;
  }
}

function findUndefinedIdentifiers(sourceCode, filePath) {
  const ast = babelParse(sourceCode, {
    sourceType: "module",
    plugins: ["jsx"],
  });

  const moduleScope = new Set(BROWSER_GLOBALS);
  const blockScopes = [moduleScope];

  // Pass 1: hoist module-level imports, functions, classes, vars
  for (const stmt of ast.program.body) {
    if (stmt.type === "ImportDeclaration") {
      for (const spec of stmt.specifiers) {
        moduleScope.add(spec.local.name);
      }
    } else if (stmt.type === "ExportNamedDeclaration" && stmt.declaration) {
      hoistDeclaration(stmt.declaration, moduleScope);
    } else if (stmt.type === "ExportDefaultDeclaration" && stmt.declaration) {
      if (stmt.declaration.id) {
        moduleScope.add(stmt.declaration.id.name);
      }
    } else {
      hoistDeclaration(stmt, moduleScope);
    }
  }

  function hoistDeclaration(node, scope) {
    if (!node) return;
    if (node.type === "FunctionDeclaration" && node.id) {
      scope.add(node.id.name);
    } else if (node.type === "ClassDeclaration" && node.id) {
      scope.add(node.id.name);
    } else if (node.type === "VariableDeclaration") {
      for (const decl of node.declarations) {
        collectBindingNames(decl.id, scope);
      }
    }
  }

  function isDeclared(name) {
    for (let i = blockScopes.length - 1; i >= 0; i -= 1) {
      if (blockScopes[i].has(name)) return true;
    }
    return false;
  }

  const undefinedRefs = [];

  function visitBlockStatements(statements, scope) {
    for (const s of statements) {
      hoistDeclaration(s, scope);
    }
    for (const s of statements) {
      visit(s);
    }
  }

  function visit(node) {
    if (!node || typeof node !== "object") return;

    switch (node.type) {
      case "BlockStatement": {
        const s = new Set();
        blockScopes.push(s);
        visitBlockStatements(node.body, s);
        blockScopes.pop();
        return;
      }
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression": {
        const fnScope = new Set();
        if (node.id) fnScope.add(node.id.name);
        for (const param of node.params) {
          collectBindingNames(param, fnScope);
        }
        blockScopes.push(fnScope);
        if (node.body.type === "BlockStatement") {
          visitBlockStatements(node.body.body, fnScope);
        } else {
          visit(node.body);
        }
        blockScopes.pop();
        return;
      }
      case "CatchClause": {
        const catchScope = new Set();
        if (node.param) collectBindingNames(node.param, catchScope);
        blockScopes.push(catchScope);
        visitBlockStatements(node.body.body, catchScope);
        blockScopes.pop();
        return;
      }
      case "ForStatement":
      case "ForOfStatement":
      case "ForInStatement": {
        const loopScope = new Set();
        if (node.init?.type === "VariableDeclaration") hoistDeclaration(node.init, loopScope);
        if (node.left?.type === "VariableDeclaration") hoistDeclaration(node.left, loopScope);
        blockScopes.push(loopScope);
        visit(node.init);
        visit(node.left);
        visit(node.right);
        visit(node.test);
        visit(node.update);
        visit(node.body);
        blockScopes.pop();
        return;
      }
      case "VariableDeclarator":
        visit(node.init);
        return;
      case "MemberExpression":
      case "OptionalMemberExpression":
        visit(node.object);
        if (node.computed) visit(node.property);
        return;
      case "ObjectProperty":
        if (node.computed) visit(node.key);
        visit(node.value);
        return;
      case "MetaProperty":
        return;
      case "ClassMethod":
      case "ObjectMethod":
        if (node.computed) visit(node.key);
        {
          const mScope = new Set();
          for (const param of node.params) collectBindingNames(param, mScope);
          blockScopes.push(mScope);
          visitBlockStatements(node.body.body, mScope);
          blockScopes.pop();
        }
        return;
      case "ClassProperty":
      case "PropertyDefinition":
        if (node.computed) visit(node.key);
        visit(node.value);
        return;
      case "ImportDeclaration":
      case "ExportSpecifier":
      case "ExportAllDeclaration":
        return;
      case "ExportNamedDeclaration":
        if (node.declaration) visit(node.declaration);
        return;
      case "ExportDefaultDeclaration":
        visit(node.declaration);
        return;
      case "JSXOpeningElement":
        if (node.name?.type === "JSXIdentifier" && /^[A-Z]/.test(node.name.name)) {
          if (!isDeclared(node.name.name)) {
            undefinedRefs.push({
              name: node.name.name,
              line: node.name.loc?.start?.line || 0,
              file: filePath,
            });
          }
        } else if (node.name?.type === "JSXMemberExpression") {
          let cur = node.name;
          while (cur.type === "JSXMemberExpression") cur = cur.object;
          if (cur.type === "JSXIdentifier" && !isDeclared(cur.name)) {
            undefinedRefs.push({
              name: cur.name,
              line: cur.loc?.start?.line || 0,
              file: filePath,
            });
          }
        }
        for (const attr of node.attributes) visit(attr);
        return;
      case "JSXClosingElement":
      case "JSXAttribute":
        if (node.type === "JSXAttribute" && node.value) visit(node.value);
        return;
      case "UnaryExpression":
        // typeof x is safe for undeclared globals in JS
        if (node.operator === "typeof" && node.argument?.type === "Identifier") {
          return;
        }
        visit(node.argument);
        return;
      case "Identifier":
        if (!isDeclared(node.name)) {
          undefinedRefs.push({
            name: node.name,
            line: node.loc?.start?.line || 0,
            file: filePath,
          });
        }
        return;
      default:
        for (const [k, val] of Object.entries(node)) {
          if (k === "loc" || k === "start" || k === "end" || k === "leadingComments" || k === "trailingComments") {
            continue;
          }
          if (Array.isArray(val)) {
            for (const item of val) visit(item);
          } else if (val && typeof val === "object" && typeof val.type === "string") {
            visit(val);
          }
        }
    }
  }

  for (const stmt of ast.program.body) {
    visit(stmt);
  }
  return undefinedRefs;
}

function listAllSrcFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listAllSrcFiles(full));
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".jsx")) {
      results.push(full);
    }
  }
  return results;
}

describe("Production startup & undefined identifier regression checks", () => {
  it("contains zero undefined identifiers or missing function references across all frontend/src files", () => {
    const files = listAllSrcFiles(SRC_DIR);
    assert.ok(files.length >= 20, "expected full frontend/src tree");

    const allUndefined = [];
    for (const file of files) {
      const code = fs.readFileSync(file, "utf8");
      const issues = findUndefinedIdentifiers(code, path.relative(FRONTEND_DIR, file));
      allUndefined.push(...issues);
    }

    assert.deepEqual(
      allUndefined,
      [],
      `Found undefined identifier references: ${JSON.stringify(allUndefined)}`
    );
  });

  it("renders App without ReferenceError and syncs server conversations cleanly", async () => {
    const tmpDir = fs.mkdtempSync(path.join(TESTS_DIR, ".tmp-startup-"));
    const prevWindow = globalThis.window;
    const prevDoc = globalThis.document;
    const prevStorage = globalThis.localStorage;

    try {
      const appOut = path.join(tmpDir, "App.mjs");
      const ctxOut = path.join(tmpDir, "AppContext.mjs");

      await esbuild.build({
        entryPoints: [path.join(SRC_DIR, "App.jsx")],
        bundle: true,
        format: "esm",
        jsx: "automatic",
        platform: "node",
        packages: "external",
        outfile: appOut,
      });

      await esbuild.build({
        entryPoints: [path.join(SRC_DIR, "context", "AppContext.jsx")],
        bundle: true,
        format: "esm",
        jsx: "automatic",
        platform: "node",
        packages: "external",
        outfile: ctxOut,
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
      globalThis.window = { scrollTo: () => {} };
      globalThis.document = {
        documentElement: {
          classList: { add: () => {}, remove: () => {} },
        },
      };

      const { default: App } = await import(pathToFileURL(appOut).href);
      const html = renderToString(React.createElement(App));
      assert.ok(typeof html === "string" && html.length > 0);

      const { syncConversationsWithServer } = await import(pathToFileURL(ctxOut).href);

      // With live server conversations: must succeed without ReferenceError and not inject extra demos
      const syncedWithServer = syncConversationsWithServer([], [
        {
          id: "uuid-server-1",
          title: "Persisted Rice Inquiry",
          language: "English (India)",
          message_count: 2,
          last_message_preview: "Stem borer guidance",
          created_at: "2026-12-13T10:00:00Z",
          updated_at: "2026-12-13T10:01:00Z",
        },
      ]);
      assert.equal(syncedWithServer.length, 1);
      assert.equal(syncedWithServer[0].id, "uuid-server-1");
      assert.equal(syncedWithServer[0].isPersisted, true);

      // With empty server history: fallback demos work cleanly unless dismissed
      const syncedEmpty = syncConversationsWithServer([], []);
      assert.ok(syncedEmpty.some((c) => c.isDemo));
    } finally {
      globalThis.window = prevWindow;
      globalThis.document = prevDoc;
      globalThis.localStorage = prevStorage;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
