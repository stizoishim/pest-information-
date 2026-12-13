import { useState } from "react";
import {
  Bell,
  BookOpen,
  BotMessageSquare,
  ChevronLeft,
  ChevronRight,
  History,
  Home,
  Info,
  LayoutDashboard,
  Leaf,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Sprout,
  Sun,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useApp } from "../context/AppContext";
import { StatusBadge } from "./StatusBadge";

export const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "assistant", label: "AI Assistant", icon: BotMessageSquare },
  { id: "pests", label: "Pest Library", icon: BookOpen },
  { id: "crops", label: "Crop Information", icon: Sprout },
  { id: "experts", label: "Expert Assistance", icon: UserCheck },
  { id: "history", label: "Chat History", icon: History },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "about", label: "About", icon: Info },
];

const PAGE_TITLES = {
  dashboard: {
    title: "Dashboard",
    subtitle: "Overview, system status, and quick agricultural shortcuts",
  },
  assistant: {
    title: "AI Pest Assistant",
    subtitle: "Conversational pest guidance and crop image preview",
  },
  pests: {
    title: "Pest Library",
    subtitle: "Searchable educational guide to common crop pests & IPM",
  },
  crops: {
    title: "Crop Information",
    subtitle: "Crop-specific pest profiles and field scouting tips",
  },
  experts: {
    title: "Expert Assistance",
    subtitle: "Agricultural extension directory layout & consultation requests",
  },
  history: {
    title: "Chat History",
    subtitle: "Browse, search, reopen, or manage past inquiries",
  },
  settings: {
    title: "Settings",
    subtitle: "Theme, language, notification, chat, and farmer profile preferences",
  },
  about: {
    title: "About the Platform",
    subtitle: "Project objectives, safety policy, and system diagnostics",
  },
};

export function AppLayout({ children }) {
  const { theme, toggleTheme } = useTheme();
  const {
    activePage,
    navigateTo,
    health,
    healthLoading,
    checkBackendHealth,
    profile,
    notifications,
    markAllNotificationsRead,
  } = useApp();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pageMeta = PAGE_TITLES[activePage] || PAGE_TITLES.dashboard;
  const isChatPage = activePage === "assistant";

  const handleNavClick = (pageId) => {
    navigateTo(pageId);
    setMobileMenuOpen(false);
  };

  return (
    <div
      className={`flex bg-[#f6faf7] text-[#10261b] dark:bg-[#08120d] dark:text-[#e9f5ee] transition-colors duration-200 ${
        isChatPage ? "h-dvh overflow-hidden" : "min-h-screen"
      }`}
    >
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-emerald-900/10 bg-white/95 backdrop-blur-md transition-all duration-200 dark:border-emerald-500/15 dark:bg-[#0c1812]/95 lg:static ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${sidebarCollapsed ? "w-20" : "w-68"}`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-emerald-900/10 px-4 dark:border-emerald-500/15">
          <button
            type="button"
            onClick={() => handleNavClick("landing")}
            className="flex items-center gap-3 text-left group cursor-pointer"
            title="Return to Landing Page"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white shadow-md shadow-emerald-900/20">
              <Leaf className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-emerald-950 dark:text-emerald-50">
                  AI Pest Assistant
                </p>
                <p className="truncate text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Agricultural IPM Guide
                </p>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-emerald-50 dark:text-emerald-300/70 dark:hover:bg-emerald-950 lg:hidden cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary Sidebar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all cursor-pointer ${
                  isActive
                    ? "bg-emerald-700 text-white shadow-sm shadow-emerald-900/20 dark:bg-emerald-600 dark:text-white"
                    : "text-emerald-950/75 hover:bg-emerald-50 hover:text-emerald-900 dark:text-emerald-100/75 dark:hover:bg-emerald-900/35 dark:hover:text-emerald-50"
                } ${sidebarCollapsed ? "justify-center px-2" : ""}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t border-emerald-900/10 p-3 dark:border-emerald-500/15 space-y-2">
          <button
            type="button"
            onClick={() => handleNavClick("landing")}
            title="View Landing Page"
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-emerald-800/80 transition hover:bg-emerald-50 dark:text-emerald-300/80 dark:hover:bg-emerald-900/30 cursor-pointer ${
              sidebarCollapsed ? "justify-center px-2" : ""
            }`}
          >
            <Home className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Landing Page</span>}
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            className={`hidden lg:flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-emerald-900/60 transition hover:bg-emerald-50 dark:text-emerald-200/60 dark:hover:bg-emerald-900/30 cursor-pointer ${
              sidebarCollapsed ? "justify-center px-2" : ""
            }`}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4 shrink-0" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className={`flex min-w-0 flex-1 flex-col ${isChatPage ? "min-h-0 overflow-hidden" : ""}`}>
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-emerald-900/10 bg-white/85 px-4 backdrop-blur-md dark:border-emerald-500/15 dark:bg-[#0b1610]/85 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-emerald-900/10 p-2 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-100 dark:hover:bg-emerald-900/40 lg:hidden cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-emerald-950 dark:text-emerald-50 sm:text-lg">
                {pageMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-emerald-900/60 dark:text-emerald-200/60 sm:block">
                {pageMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Live Phase 1 API Health Indicator */}
            <button
              type="button"
              onClick={checkBackendHealth}
              title="Click to re-check FastAPI backend health"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-emerald-50/70 px-2.5 py-1 text-xs font-medium transition hover:bg-emerald-100/70 dark:border-emerald-500/20 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/50 cursor-pointer"
            >
              <StatusBadge
                label={
                  healthLoading
                    ? "Checking API"
                    : health?.status === "ok"
                    ? "API Connected"
                    : "API Offline"
                }
                variant={healthLoading ? "neutral" : health?.status === "ok" ? "success" : "error"}
              />
              <RefreshCw className={`h-3 w-3 text-emerald-700 dark:text-emerald-300 ${healthLoading ? "animate-spin" : ""}`} />
            </button>

            {/* Direct Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-900/10 bg-white text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-emerald-800" />}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Toggle notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-900/10 bg-white text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-xl dark:border-emerald-500/20 dark:bg-[#101c16] z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-emerald-900/10 dark:border-emerald-500/15">
                    <span className="text-sm font-semibold">Notifications</span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-2.5 text-xs ${
                          n.read
                            ? "border-emerald-900/5 bg-stone-50/60 dark:border-emerald-500/10 dark:bg-emerald-950/20"
                            : "border-emerald-500/25 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-950/50"
                        }`}
                      >
                        <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                          {n.title}
                        </p>
                        <p className="mt-0.5 text-emerald-900/70 dark:text-emerald-200/70">
                          {n.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-xl border border-emerald-900/10 bg-white px-2.5 py-1.5 text-left transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-[#13221a] dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-700 text-white dark:bg-emerald-600">
                  <User className="h-3.5 w-3.5" />
                </div>
                <div className="hidden md:block">
                  <p className="text-xs font-semibold leading-tight text-emerald-950 dark:text-emerald-50">
                    {profile.name}
                  </p>
                  <p className="text-[10px] leading-tight text-emerald-800/65 dark:text-emerald-300/65">
                    {profile.role}
                  </p>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-xl dark:border-emerald-500/20 dark:bg-[#101c16] z-50">
                  <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                    {profile.name}
                  </p>
                  <p className="text-xs text-emerald-800/70 dark:text-emerald-300/70">
                    {profile.role} • {profile.location}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {profile.primaryCrops.map((crop) => (
                      <span
                        key={crop}
                        className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
                      >
                        {crop}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      navigateTo("settings");
                    }}
                    className="mt-3 w-full rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
                  >
                    Edit Profile & Preferences
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main
          className={`flex-1 ${
            isChatPage
              ? "flex min-h-0 flex-col overflow-hidden p-2 sm:p-4 lg:p-5"
              : "p-4 sm:p-6 lg:p-8"
          }`}
        >
          {children}
        </main>

        {/* Persistent Advisory Footer */}
        <footer className="shrink-0 border-t border-emerald-900/10 bg-white/60 px-4 py-2.5 text-xs text-emerald-900/75 dark:border-emerald-500/15 dark:bg-[#0b1610]/70 dark:text-emerald-200/70 sm:px-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span>
              <strong>Educational Advisory:</strong> Always consult a qualified local agricultural
              extension specialist before making crop treatment decisions.
            </span>
            <span className="text-[11px] opacity-75">AI Pest Information Assistant • Phase 2 UI</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
