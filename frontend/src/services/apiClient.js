import { env } from "../config/env.js";
import { ensureClientToken, refreshClientToken } from "./clientAuth.js";

export class ApiError extends Error {
  constructor(message, { status = 0, code = "network_error", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function executeFetch(url, options, token) {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 8000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(!isFormData && options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });

    const contentType = response.headers.get("content-type") || "";
    const isJson = contentType.includes("application/json");
    const payload = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      const errorData = payload?.error;
      throw new ApiError(
        errorData?.message || `Request failed with status ${response.status}`,
        {
          status: response.status,
          code: errorData?.code || "http_error",
          details: errorData?.details || null,
        }
      );
    }

    return payload;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err?.name === "AbortError") {
      throw new ApiError("Request timed out while contacting the backend.", {
        code: "timeout_error",
      });
    }
    throw new ApiError(
      err?.message || "Unable to reach the backend service.",
      { code: "network_error" }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function apiRequest(path, options = {}) {
  const url = `${env.apiBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const requiresAuth = Boolean(options.requiresAuth);

  let token = null;
  if (requiresAuth) {
    token = await ensureClientToken(false);
  }

  try {
    return await executeFetch(url, options, token);
  } catch (err) {
    if (
      requiresAuth &&
      err instanceof ApiError &&
      err.status === 401 &&
      !options._retriedAuth
    ) {
      const freshToken = await refreshClientToken(token || "");
      return executeFetch(url, { ...options, _retriedAuth: true }, freshToken);
    }
    throw err;
  }
}
