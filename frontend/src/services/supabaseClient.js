import { env } from "../config/env";

let supabaseInstance = null;
let initError = null;

export function isFrontendSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

/**
 * Lazy-load @supabase/supabase-js only when frontend Supabase credentials are
 * explicitly configured, keeping the initial bundle lightweight.
 */
export async function getSupabaseClient() {
  if (!isFrontendSupabaseConfigured()) {
    return null;
  }
  if (supabaseInstance) {
    return supabaseInstance;
  }
  try {
    const { createClient } = await import("@supabase/supabase-js");
    supabaseInstance = createClient(env.supabaseUrl, env.supabaseAnonKey);
    initError = null;
    return supabaseInstance;
  } catch (err) {
    initError = err?.message || "Failed to initialize Supabase client.";
    return null;
  }
}

export function getFrontendSupabaseStatus() {
  if (!isFrontendSupabaseConfigured()) {
    return {
      configured: false,
      ready: false,
      message: "Backend service-role persistence active (no frontend Supabase key needed).",
    };
  }
  return {
    configured: true,
    ready: true,
    message: initError || "Frontend Supabase client configured.",
  };
}
