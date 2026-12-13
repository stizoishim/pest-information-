const metaEnv = (typeof import.meta !== "undefined" && import.meta.env) || {};

export function resolveSafeApiBaseUrl(rawUrl, isProd = Boolean(metaEnv.PROD)) {
  const cleaned = (rawUrl || "http://127.0.0.1:8000").trim().replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error("Invalid VITE_API_BASE_URL format.");
  }

  const isLocalHost =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "[::1]";

  if (isProd && parsed.protocol !== "https:" && !isLocalHost) {
    throw new Error(
      "Insecure VITE_API_BASE_URL rejected in production build; HTTPS is required for non-local backends."
    );
  }

  return cleaned;
}

export const env = {
  apiBaseUrl: resolveSafeApiBaseUrl(metaEnv.VITE_API_BASE_URL, Boolean(metaEnv.PROD)),
  supabaseUrl: (metaEnv.VITE_SUPABASE_URL || "").trim(),
  supabaseAnonKey: (metaEnv.VITE_SUPABASE_ANON_KEY || "").trim(),
};
