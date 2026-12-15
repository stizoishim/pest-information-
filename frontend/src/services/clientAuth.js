import { env } from "../config/env.js";
import { STORAGE_KEYS } from "./storageService.js";

const TOKEN_STORAGE_KEY = STORAGE_KEYS.clientToken;

let pendingTokenPromise = null;
let activeUserAccessToken = "";
let userTokenRefresher = null;

export function setActiveUserSessionToken(token) {
  activeUserAccessToken = typeof token === "string" ? token.trim() : "";
}

export function getActiveUserSessionToken() {
  return activeUserAccessToken;
}

export function registerUserTokenRefresher(fn) {
  userTokenRefresher = typeof fn === "function" ? fn : null;
}

export async function tryRefreshUserSessionToken() {
  if (!userTokenRefresher) return "";
  try {
    const refreshed = await userTokenRefresher();
    const clean = typeof refreshed === "string" ? refreshed.trim() : "";
    activeUserAccessToken = clean;
    return clean;
  } catch {
    return "";
  }
}

export function getStoredClientToken() {
  try {
    return typeof localStorage !== "undefined"
      ? localStorage.getItem(TOKEN_STORAGE_KEY) || ""
      : "";
  } catch {
    return "";
  }
}

export function setStoredClientToken(token) {
  try {
    if (token && typeof localStorage !== "undefined") {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredClientToken() {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function fetchNewClientToken() {
  if (pendingTokenPromise) {
    return pendingTokenPromise;
  }

  pendingTokenPromise = (async () => {
    const response = await fetch(`${env.apiBaseUrl}/api/client/token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to initialize guest session (${response.status}).`);
    }

    const data = await response.json();
    if (!data?.token) {
      throw new Error("Server did not return a valid session token.");
    }

    setStoredClientToken(data.token);
    return data.token;
  })();

  try {
    return await pendingTokenPromise;
  } finally {
    pendingTokenPromise = null;
  }
}

export async function refreshClientToken(failedToken = "") {
  if (pendingTokenPromise) {
    return pendingTokenPromise;
  }
  const current = getStoredClientToken();
  if (!failedToken || current === failedToken) {
    clearStoredClientToken();
  } else if (current) {
    return current;
  }
  return fetchNewClientToken();
}

export async function ensureClientToken(forceRefresh = false) {
  if (forceRefresh) {
    return refreshClientToken();
  }
  const existing = getStoredClientToken();
  if (existing) {
    return existing;
  }
  return fetchNewClientToken();
}
