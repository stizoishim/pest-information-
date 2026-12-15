import { useState } from "react";
import {
  Bell,
  CheckCircle2,
  Globe,
  MessageSquare,
  Moon,
  Sun,
  User,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useApp } from "../context/AppContext";
import { DEMONSTRATION_CROPS } from "../data/cropsData";
import { VOICE_LANGUAGES, resolveLanguageOption } from "../config/languages";

const LANGUAGES = VOICE_LANGUAGES.map((l) => l.promptLanguage);

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const {
    authUser,
    profile,
    setProfile,
    preferences,
    setPreferences,
    navigateTo,
  } = useApp();

  const [savedBanner, setSavedBanner] = useState(false);

  const triggerSaved = () => {
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2000);
  };

  const togglePrimaryCrop = (cropName) => {
    setProfile((prev) => {
      const exists = prev.primaryCrops.includes(cropName);
      const nextCrops = exists
        ? prev.primaryCrops.filter((c) => c !== cropName)
        : [...prev.primaryCrops, cropName];
      return { ...prev, primaryCrops: nextCrops };
    });
    triggerSaved();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {savedBanner && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Settings saved automatically to local preferences.
        </div>
      )}

      {/* Theme Preference */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
        <div className="flex items-center gap-2">
          {theme === "dark" ? (
            <Moon className="h-4 w-4 text-emerald-400" />
          ) : (
            <Sun className="h-4 w-4 text-amber-500" />
          )}
          <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
            Theme Preference
          </h2>
        </div>
        <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
          Choose between Deep Forest Dark Mode and Clean Off-White Light Mode. Applied across
          all pages.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setTheme("dark");
              triggerSaved();
            }}
            className={`flex items-center justify-between rounded-2xl border p-4 text-left transition cursor-pointer ${
              theme === "dark"
                ? "border-emerald-500 bg-emerald-950/60 text-emerald-50 shadow-sm"
                : "border-emerald-900/10 bg-emerald-50/40 text-emerald-950 hover:bg-emerald-50"
            }`}
          >
            <div>
              <p className="text-sm font-semibold">Dark Mode (Forest & Charcoal)</p>
              <p className="text-xs opacity-75">Low-glare field scouting & emerald highlights</p>
            </div>
            <Moon className="h-5 w-5 text-emerald-400" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTheme("light");
              triggerSaved();
            }}
            className={`flex items-center justify-between rounded-2xl border p-4 text-left transition cursor-pointer ${
              theme === "light"
                ? "border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm"
                : "border-emerald-500/15 bg-[#0b1610] text-emerald-100 hover:bg-emerald-950/50"
            }`}
          >
            <div>
              <p className="text-sm font-semibold">Light Mode (Soft Green & White)</p>
              <p className="text-xs opacity-75">High daylight outdoor readability</p>
            </div>
            <Sun className="h-5 w-5 text-amber-500" />
          </button>
        </div>
      </section>

      {/* User Profile */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              {authUser ? "Account Profile" : "Guest Profile (This Device)"}
            </h2>
          </div>
          {authUser ? (
            <button
              type="button"
              onClick={() => navigateTo("account")}
              className="rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
            >
              Manage Account &amp; Password
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigateTo("login")}
              className="rounded-xl border border-emerald-700/25 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-400/25 dark:text-emerald-200 cursor-pointer"
            >
              Sign In to Sync Account
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Display Name</label>
            <input
              type="text"
              value={profile.name}
              onChange={(e) => {
                setProfile((p) => ({ ...p, name: e.target.value }));
                triggerSaved();
              }}
              className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Role</label>
            <input
              type="text"
              value={profile.role}
              onChange={(e) => {
                setProfile((p) => ({ ...p, role: e.target.value }));
                triggerSaved();
              }}
              className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Farm Region</label>
            <input
              type="text"
              value={profile.location}
              onChange={(e) => {
                setProfile((p) => ({ ...p, location: e.target.value }));
                triggerSaved();
              }}
              className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
            />
          </div>
        </div>

        <div className="mt-4">
          <p className="text-xs font-semibold mb-2">Primary Crops Monitored</p>
          <div className="flex flex-wrap gap-2">
            {DEMONSTRATION_CROPS.map((crop) => {
              const selected = profile.primaryCrops.includes(crop.name);
              return (
                <button
                  key={crop.id}
                  type="button"
                  onClick={() => togglePrimaryCrop(crop.name)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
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
      </section>

      {/* Language & Chat Preferences */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Language Preference
            </h2>
          </div>
          <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
            Preferred response &amp; voice language for AI Assistant and speech controls.
          </p>
          <select
            aria-label="Select preferred language"
            value={resolveLanguageOption(preferences.language).promptLanguage}
            onChange={(e) => {
              setPreferences((p) => ({ ...p, language: e.target.value }));
              triggerSaved();
            }}
            className="mt-4 w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3.5 py-2.5 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </section>

        <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Chat Preferences
            </h2>
          </div>
          <div className="mt-4 space-y-3 text-xs">
            {[
              { key: "enterToSend", label: "Press Enter to send messages" },
              { key: "showTimestamps", label: "Show message timestamps" },
              { key: "autoScroll", label: "Auto-scroll to latest message" },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between cursor-pointer">
                <span className="font-medium">{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(preferences[item.key])}
                  onChange={(e) => {
                    setPreferences((p) => ({ ...p, [item.key]: e.target.checked }));
                    triggerSaved();
                  }}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* Notification Preferences */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
            Notification Preferences
          </h2>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
          {[
            { key: "notifyHealthAlerts", label: "Backend Connectivity Alerts" },
            { key: "notifyIpmTips", label: "Seasonal IPM Scouting Tips" },
            { key: "notifyExpertUpdates", label: "Expert Consultation Updates" },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-2 rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3.5 dark:border-emerald-500/15 dark:bg-[#0b1610] cursor-pointer"
            >
              <span className="font-medium">{item.label}</span>
              <input
                type="checkbox"
                checked={Boolean(preferences[item.key])}
                onChange={(e) => {
                  setPreferences((p) => ({ ...p, [item.key]: e.target.checked }));
                  triggerSaved();
                }}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
