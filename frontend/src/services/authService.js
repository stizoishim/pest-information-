import { apiRequest } from "./apiClient.js";
import { getSupabaseClient, isFrontendSupabaseConfigured } from "./supabaseClient.js";

function getRedirectUrl(path) {
  if (typeof window === "undefined" || !window.location?.origin) {
    return undefined;
  }
  return `${window.location.origin}${path}`;
}

async function requireSupabaseAuthClient() {
  if (!isFrontendSupabaseConfigured()) {
    throw new Error(
      "Account authentication is not configured for this environment. You can continue using guest mode."
    );
  }
  const client = await getSupabaseClient();
  if (!client) {
    throw new Error("Could not initialize the authentication client.");
  }
  return client;
}

export async function signUpWithEmail({ email, password, displayName }) {
  const client = await requireSupabaseAuthClient();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: getRedirectUrl("/login"),
      data: displayName ? { display_name: displayName.trim() } : undefined,
    },
  });
  if (error) {
    throw new Error(error.message || "Could not create account.");
  }
  return {
    user: data?.user || null,
    session: data?.session || null,
    needsEmailVerification: Boolean(data?.user && !data?.session),
  };
}

export async function signInWithEmail({ email, password }) {
  const client = await requireSupabaseAuthClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    throw new Error(error.message || "Invalid email or password.");
  }
  return {
    user: data?.user || null,
    session: data?.session || null,
  };
}

export async function resendVerificationEmail(email) {
  const client = await requireSupabaseAuthClient();
  const { error } = await client.auth.resend({
    type: "signup",
    email: email.trim(),
    options: {
      emailRedirectTo: getRedirectUrl("/login"),
    },
  });
  if (error) {
    throw new Error(error.message || "Could not resend verification email.");
  }
}

export async function sendPasswordResetEmail(email) {
  const client = await requireSupabaseAuthClient();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: getRedirectUrl("/reset-password"),
  });
  if (error) {
    throw new Error(error.message || "Could not send password reset email.");
  }
}

export async function updateAccountPassword(newPassword) {
  const client = await requireSupabaseAuthClient();
  const { data, error } = await client.auth.updateUser({
    password: newPassword,
  });
  if (error) {
    throw new Error(error.message || "Could not update password.");
  }
  return data?.user || null;
}

export function parseAuthRedirectError(search = "", hash = "", mode = "login") {
  const hashQuery = typeof hash === "string" ? hash.replace(/^#/, "") : "";
  const searchQuery = typeof search === "string" ? search.replace(/^\?/, "") : "";
  const hashParams = new URLSearchParams(hashQuery);
  const searchParams = new URLSearchParams(searchQuery);

  // Inspect only error metadata; never read, log, or expose URL auth tokens/codes
  const rawError = hashParams.get("error") || searchParams.get("error") || "";
  const errorCode = hashParams.get("error_code") || searchParams.get("error_code") || "";
  const errorDescRaw =
    hashParams.get("error_description") || searchParams.get("error_description") || "";

  if (!rawError && !errorCode && !errorDescRaw) {
    return null;
  }

  const descLower = errorDescRaw.toLowerCase();
  const isExpired =
    errorCode === "otp_expired" ||
    descLower.includes("expired") ||
    descLower.includes("invalid");

  if (mode === "reset" || descLower.includes("recovery") || descLower.includes("reset")) {
    return {
      errorCode: errorCode || rawError || "invalid_reset_link",
      isExpired,
      kind: "recovery",
      message: isExpired
        ? "This password reset link is invalid or has expired. Enter your email below to request a new reset link."
        : "We could not verify your password reset link. Please request a new reset link below.",
    };
  }

  return {
    errorCode: errorCode || rawError || "invalid_verification_link",
    isExpired,
    kind: "verification",
    message: isExpired
      ? "This email verification link is invalid or has expired. Enter your email below to resend a new confirmation link."
      : "We could not complete email sign-in from that link. Try signing in or resending your verification email.",
  };
}

export async function signOutAccount() {
  if (!isFrontendSupabaseConfigured()) return;
  const client = await getSupabaseClient();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) {
    // Always fall back to local sign-out so browser session tokens are cleared safely
    await client.auth.signOut({ scope: "local" }).catch(() => {});
    throw new Error(error.message || "Could not complete server sign out; local session cleared.");
  }
}

export async function fetchAccountProfile() {
  return apiRequest("/api/account/profile", {
    method: "GET",
    timeoutMs: 10000,
    requiresUserAuth: true,
  });
}

export async function updateAccountProfile(profileData) {
  return apiRequest("/api/account/profile", {
    method: "POST",
    timeoutMs: 10000,
    requiresUserAuth: true,
    body: JSON.stringify(profileData),
  });
}

export async function claimGuestConversations(guestToken) {
  if (!guestToken) {
    return { claimed_count: 0, conversation_ids: [], message: "No guest session to sync." };
  }
  return apiRequest("/api/auth/claim-anonymous", {
    method: "POST",
    timeoutMs: 15000,
    requiresUserAuth: true,
    headers: {
      "X-Guest-Token": guestToken,
    },
  });
}
