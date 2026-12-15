import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  MailCheck,
  RefreshCw,
  Shield,
  User,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { DEMONSTRATION_CROPS } from "../data/cropsData";
import { VOICE_LANGUAGES } from "../config/languages";
import {
  resendVerificationEmail,
  updateAccountPassword,
} from "../services/authService";
import { getStoredClientToken } from "../services/clientAuth";

const LANGUAGES = VOICE_LANGUAGES.map((l) => l.promptLanguage);

export function AccountPage() {
  const {
    authUser,
    authLoading,
    accountProfileLoading,
    profile,
    preferences,
    saveAccountProfile,
    logoutAccount,
    syncGuestChatsToAccount,
    claimNotice,
    navigateTo,
  } = useApp();

  const [formState, setFormState] = useState({
    display_name: profile.name || "",
    role: profile.role || "Grower / Field Scout",
    location: profile.location || "Not specified",
    preferred_language: preferences.language || "English (India)",
    primary_crops: profile.primaryCrops || [],
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const [resendingVerify, setResendingVerify] = useState(false);
  const [syncingGuest, setSyncingGuest] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setFormState({
      display_name: profile.name || "",
      role: profile.role || "Grower / Field Scout",
      location: profile.location || "Not specified",
      preferred_language: preferences.language || "English (India)",
      primary_crops: Array.isArray(profile.primaryCrops) ? profile.primaryCrops : [],
    });
  }, [profile, preferences.language]);

  if (authLoading) {
    return (
      <div className="mx-auto flex max-w-4xl items-center justify-center py-16 text-sm text-emerald-900/75 dark:text-emerald-200/75">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Loading account...
      </div>
    );
  }

  // Protected route guard: prompt sign in when logged out
  if (!authUser) {
    return (
      <div className="mx-auto max-w-2xl">
        <section className="rounded-3xl border border-emerald-900/10 bg-white p-6 text-center shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
            <Shield className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-emerald-950 dark:text-emerald-50">
            Sign In to Access Your Account
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-emerald-900/75 dark:text-emerald-200/75 sm:text-sm">
            Create an account or sign in to save your farmer profile, manage your password, and
            sync your pest inquiries across devices. Guest chat remains available anytime.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateTo("login")}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => navigateTo("signup")}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-900/15 px-5 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/25 dark:text-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </section>
      </div>
    );
  }

  const emailVerified = Boolean(
    authUser.email_confirmed_at || authUser.confirmed_at || authUser.emailVerified
  );
  const hasGuestToken = Boolean(getStoredClientToken());

  const toggleCrop = (cropName) => {
    setFormState((prev) => {
      const exists = prev.primary_crops.includes(cropName);
      return {
        ...prev,
        primary_crops: exists
          ? prev.primary_crops.filter((c) => c !== cropName)
          : [...prev.primary_crops, cropName],
      };
    });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError("");
    setProfileMessage("");
    if (!formState.display_name.trim()) {
      setProfileError("Display name cannot be empty.");
      return;
    }

    setSavingProfile(true);
    try {
      await saveAccountProfile(formState);
      setProfileMessage("Account profile saved to cloud storage.");
    } catch (err) {
      setProfileError(err?.message || "Could not save profile changes.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordMessage("");
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }

    setUpdatingPassword(true);
    try {
      await updateAccountPassword(newPassword);
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Password updated successfully.");
    } catch (err) {
      setPasswordError(err?.message || "Could not update password.");
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleSyncGuestChats = async () => {
    setSyncingGuest(true);
    setProfileError("");
    try {
      const res = await syncGuestChatsToAccount();
      setProfileMessage(res?.message || "Guest conversation check complete.");
    } catch (err) {
      setProfileError(err?.message || "Could not sync guest conversations.");
    } finally {
      setSyncingGuest(false);
    }
  };

  const handleResendVerification = async () => {
    if (!authUser.email) return;
    setResendingVerify(true);
    setProfileError("");
    try {
      await resendVerificationEmail(authUser.email);
      setProfileMessage(`Verification email sent to ${authUser.email}.`);
    } catch (err) {
      setProfileError(err?.message || "Could not send verification email.");
    } finally {
      setResendingVerify(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutAccount();
      navigateTo("login");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Account Identity Card */}
      <section className="rounded-3xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white dark:bg-emerald-600">
              <User className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  {profile.name}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    emailVerified
                      ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <MailCheck className="h-3 w-3" />
                  {emailVerified ? "Verified Email" : "Verification Pending"}
                </span>
              </div>
              <p className="truncate text-xs text-emerald-900/70 dark:text-emerald-200/70">
                {authUser.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!emailVerified && (
              <button
                type="button"
                disabled={resendingVerify}
                onClick={handleResendVerification}
                className="min-h-[40px] rounded-xl border border-amber-500/30 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:bg-amber-950/40 dark:text-amber-200 cursor-pointer"
              >
                {resendingVerify ? "Sending..." : "Verify Email"}
              </button>
            )}

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-500/25 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              {loggingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              Sign Out
            </button>
          </div>
        </div>

        {(claimNotice || hasGuestToken) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-900/10 bg-emerald-50/55 p-3.5 text-xs dark:border-emerald-500/15 dark:bg-[#0b1610]">
            <span className="text-emerald-900/85 dark:text-emerald-200/85">
              {claimNotice ||
                "An earlier guest session was found on this device. Sync any unclaimed chats to your account."}
            </span>
            {hasGuestToken && (
              <button
                type="button"
                disabled={syncingGuest}
                onClick={handleSyncGuestChats}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingGuest ? "animate-spin" : ""}`} />
                {syncingGuest ? "Syncing..." : "Sync Guest Chats"}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Editable Account Profile */}
      <section className="rounded-3xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Farmer Account Profile
            </h3>
            <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
              Saved securely to your CropCare account across sessions and devices.
            </p>
          </div>
          {accountProfileLoading && (
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          )}
        </div>

        {profileError && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{profileError}</span>
          </div>
        )}

        {profileMessage && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/45 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{profileMessage}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Display Name</label>
              <input
                type="text"
                required
                value={formState.display_name}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, display_name: e.target.value }))
                }
                className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Role</label>
              <input
                type="text"
                value={formState.role}
                onChange={(e) => setFormState((p) => ({ ...p, role: e.target.value }))}
                className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Farm Region / District</label>
              <input
                type="text"
                value={formState.location}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, location: e.target.value }))
                }
                className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Preferred Language</label>
              <select
                value={formState.preferred_language}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, preferred_language: e.target.value }))
                }
                className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold">Primary Crops Monitored</p>
            <div className="flex flex-wrap gap-2">
              {DEMONSTRATION_CROPS.map((crop) => {
                const selected = formState.primary_crops.includes(crop.name);
                return (
                  <button
                    key={crop.id}
                    type="button"
                    onClick={() => toggleCrop(crop.name)}
                    className={`min-h-[36px] rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      selected
                        ? "bg-emerald-700 text-white dark:bg-emerald-600"
                        : "border border-emerald-900/15 bg-emerald-50/50 text-emerald-900 dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-200"
                    }`}
                  >
                    {crop.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600 cursor-pointer"
            >
              {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {savingProfile ? "Saving Profile..." : "Save Profile"}
            </button>
          </div>
        </form>
      </section>

      {/* Password Update Section */}
      <section className="rounded-3xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-6">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
            Update Password
          </h3>
        </div>
        <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
          Choose a strong password (at least 8 characters) for your account.
        </p>

        {passwordError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{passwordError}</span>
          </div>
        )}

        {passwordMessage && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/45 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{passwordMessage}</span>
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">New Password</label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={updatingPassword}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-900/15 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-500/25 dark:text-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
            >
              {updatingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {updatingPassword ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
