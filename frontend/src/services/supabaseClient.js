import { env } from "../config/env.js";

let supabaseInstance = null;
let supabasePromise = null;
let initError = null;

export function isFrontendSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

/**
 * Lazy-load @supabase/supabase-js when frontend Supabase public credentials
 * are configured, keeping initial page load lightweight.
 */
export async function getSupabaseClient() {
  if (!isFrontendSupabaseConfigured()) {
    return null;
  }
  if (supabaseInstance) {
    return supabaseInstance;
  }
  if (supabasePromise) {
    return supabasePromise;
  }

  supabasePromise = (async () => {
    try {
      const { createClient } = await import("@supabase/supabase-js");
      supabaseInstance = createClient(env.supabaseUrl, env.supabaseAnonKey, {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
        },
      });
      initError = null;
      return supabaseInstance;
    } catch (err) {
      initError = err?.message || "Failed to initialize authentication client.";
      return null;
    } finally {
      supabasePromise = null;
    }
  })();

  return supabasePromise;
}

export function getFrontendSupabaseStatus() {
  if (!isFrontendSupabaseConfigured()) {
    return {
      configured: false,
      ready: false,
      message: "Guest session mode active.",
    };
  }
  return {
    configured: true,
    ready: true,
    message: initError || "User account authentication configured.",
  };
}
