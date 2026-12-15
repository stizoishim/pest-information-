import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Leaf,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  parseAuthRedirectError,
  resendVerificationEmail,
  sendPasswordResetEmail,
  signInWithEmail,
  signUpWithEmail,
  updateAccountPassword,
} from "../services/authService";

export function AuthPage({ mode = "login" }) {
  const {
    authUser,
    authLoading,
    accountConfigured,
    isPasswordRecovery,
    setIsPasswordRecovery,
    navigateTo,
    claimNotice,
  } = useApp();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState("");
  const [showResendPrompt, setShowResendPrompt] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.location) return;
    const redirectErr = parseAuthRedirectError(
      window.location.search || "",
      window.location.hash || "",
      mode
    );
    if (!redirectErr) return;

    setErrorMsg(redirectErr.message);
    if (redirectErr.kind === "recovery") {
      setIsPasswordRecovery(false);
    } else if (redirectErr.kind === "verification") {
      setShowResendPrompt(true);
    }

    // Remove error parameters from URL bar without exposing tokens
    if (window.history?.replaceState) {
      const nextSearchParams = new URLSearchParams(window.location.search || "");
      ["error", "error_code", "error_description"].forEach((k) =>
        nextSearchParams.delete(k)
      );
      const qs = nextSearchParams.toString();
      const nextUrl = `${window.location.pathname || "/"}${qs ? `?${qs}` : ""}`;
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [mode, setIsPasswordRecovery]);

  const resetFeedback = () => {
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    resetFeedback();
    if (!email.trim() || !password) {
      setErrorMsg("Enter your email address and password.");
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail({ email, password });
      setSuccessMsg("Signed in successfully. Loading your account...");
      navigateTo("dashboard");
    } catch (err) {
      const msg = err?.message || "Could not sign in.";
      if (msg.toLowerCase().includes("email not confirmed")) {
        setPendingVerifyEmail(email.trim());
      }
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    resetFeedback();
    if (!displayName.trim()) {
      setErrorMsg("Enter your name so we can personalize your profile.");
      return;
    }
    if (!email.trim()) {
      setErrorMsg("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setErrorMsg("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUpWithEmail({ email, password, displayName });
      if (result.needsEmailVerification) {
        setPendingVerifyEmail(email.trim());
        setSuccessMsg(
          `Verification link sent to ${email.trim()}. Confirm your email address, then sign in.`
        );
      } else {
        setSuccessMsg("Account created and signed in!");
        navigateTo("dashboard");
      }
    } catch (err) {
      setErrorMsg(err?.message || "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetRequest = async (e) => {
    e.preventDefault();
    resetFeedback();
    if (!email.trim()) {
      setErrorMsg("Enter the email address associated with your account.");
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(email);
      setSuccessMsg(
        `If an account exists for ${email.trim()}, a password reset link has been sent.`
      );
    } catch (err) {
      setErrorMsg(err?.message || "Could not send password reset email.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateRecoveryPassword = async (e) => {
    e.preventDefault();
    resetFeedback();
    if (password.length < 8) {
      setErrorMsg("New password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await updateAccountPassword(password);
      setIsPasswordRecovery(false);
      setPassword("");
      setConfirmPassword("");
      setSuccessMsg("Password updated successfully.");
      navigateTo("account");
    } catch (err) {
      setErrorMsg(err?.message || "Could not update password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = (pendingVerifyEmail || email).trim();
    if (!targetEmail) {
      setErrorMsg("Enter your email address first so we can resend your confirmation link.");
      return;
    }
    setResending(true);
    setErrorMsg("");
    try {
      await resendVerificationEmail(targetEmail);
      setPendingVerifyEmail(targetEmail);
      setSuccessMsg(`Confirmation email re-sent to ${targetEmail}.`);
    } catch (err) {
      setErrorMsg(err?.message || "Could not resend confirmation email.");
    } finally {
      setResending(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6faf7] p-4 dark:bg-[#08120d]">
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-900 dark:text-emerald-200">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Checking account session...
        </div>
      </div>
    );
  }

  const showRecoverySetForm = mode === "reset" && isPasswordRecovery;

  return (
    <div className="min-h-screen bg-[#f6faf7] px-4 py-6 text-[#10261b] dark:bg-[#08120d] dark:text-[#e9f5ee] safe-pt safe-pb flex flex-col justify-center">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateTo("landing")}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-emerald-900/75 hover:bg-emerald-50 dark:text-emerald-200/80 dark:hover:bg-emerald-900/35 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </button>

          <button
            type="button"
            onClick={() => navigateTo("assistant")}
            className="inline-flex min-h-[40px] items-center rounded-xl px-2.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
          >
            Continue as Guest
          </button>
        </div>

        <div className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-xl emerald-glow-card dark:border-emerald-500/20 dark:bg-[#101c16] sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white shadow-md">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                {mode === "signup"
                  ? "Create CropCare Account"
                  : showRecoverySetForm
                  ? "Set New Password"
                  : mode === "reset"
                  ? "Reset Password"
                  : "Sign In to CropCare AI"}
              </h1>
              <p className="text-xs text-emerald-800/75 dark:text-emerald-300/75">
                Sync pest inquiries and crop profile across devices
              </p>
            </div>
          </div>

          {!accountConfigured && (
            <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-50/85 p-3.5 text-xs text-amber-950 dark:border-amber-400/20 dark:bg-amber-950/35 dark:text-amber-200">
              Account sign-in is unavailable in this local configuration. You can still use
              CropCare AI in guest mode.
            </div>
          )}

          {claimNotice && (
            <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-950/45 dark:text-emerald-200">
              {claimNotice}
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/45 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-950/45 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {(pendingVerifyEmail || showResendPrompt) && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-900/10 bg-emerald-50/50 px-3 py-2 text-xs dark:border-emerald-500/20 dark:bg-[#0b1610]">
              <span>
                {pendingVerifyEmail
                  ? "Didn't receive the email?"
                  : "Enter your email above and resend confirmation:"}
              </span>
              <button
                type="button"
                disabled={resending}
                onClick={handleResendVerification}
                className="font-semibold text-emerald-700 hover:underline disabled:opacity-50 dark:text-emerald-400 cursor-pointer"
              >
                {resending ? "Sending..." : "Resend Verification"}
              </button>
            </div>
          )}

          {authUser && !showRecoverySetForm ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-50/70 p-4 text-xs dark:bg-emerald-950/35">
                <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                  Signed in as {authUser.email}
                </p>
                <p className="mt-1 text-emerald-900/75 dark:text-emerald-200/75">
                  Your account session is active and protected.
                </p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => navigateTo("account")}
                  className="min-h-[44px] rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
                >
                  Open Account
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo("assistant")}
                  className="min-h-[44px] rounded-xl border border-emerald-900/15 px-4 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/25 dark:text-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
                >
                  Open AI Assistant
                </button>
              </div>
            </div>
          ) : mode === "login" ? (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Email Address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      resetFeedback();
                      navigateTo("resetPassword");
                    }}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !accountConfigured}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Signing In..." : "Sign In"}
              </button>

              <p className="text-center text-xs text-emerald-900/70 dark:text-emerald-200/70">
                New to CropCare AI?{" "}
                <button
                  type="button"
                  onClick={() => {
                    resetFeedback();
                    navigateTo("signup");
                  }}
                  className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </form>
          ) : mode === "signup" ? (
            <form onSubmit={handleSignup} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Full Name</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name or farm name"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Email Address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Password (min 8 characters)</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Confirm Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !accountConfigured}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Creating Account..." : "Create Account"}
              </button>

              <p className="text-center text-xs text-emerald-900/70 dark:text-emerald-200/70">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    resetFeedback();
                    navigateTo("login");
                  }}
                  className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  Sign in
                </button>
              </p>
            </form>
          ) : showRecoverySetForm ? (
            <form onSubmit={handleUpdateRecoveryPassword} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">New Password (min 8 chars)</label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Confirm New Password</label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Updating Password..." : "Update Password"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetRequest} className="mt-5 space-y-4">
              <p className="text-xs leading-relaxed text-emerald-900/75 dark:text-emerald-200/75">
                Enter your registered email address and we will send a secure link to reset your
                password.
              </p>

              <div>
                <label className="mb-1 block text-xs font-semibold">Email Address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-[44px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !accountConfigured}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Sending Reset Link..." : "Send Reset Link"}
              </button>

              <p className="text-center text-xs text-emerald-900/70 dark:text-emerald-200/70">
                Remembered your password?{" "}
                <button
                  type="button"
                  onClick={() => {
                    resetFeedback();
                    navigateTo("login");
                  }}
                  className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  Back to Sign In
                </button>
              </p>
            </form>
          )}
        </div>

        <p className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-900/60 dark:text-emerald-200/60">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Guest conversations can be synced automatically when you sign in.
        </p>
      </div>
    </div>
  );
}
