import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BadgeCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileImage,
  Filter,
  Loader2,
  LogIn,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  CONSULTATION_STATUS_META,
  CONSULTATION_URGENCY_OPTIONS,
  VERIFIED_EXTENSION_CHANNELS,
} from "../data/expertsData";
import { DEMONSTRATION_CROPS } from "../data/cropsData";
import { ErrorBanner } from "../components/ErrorBanner";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes) {
  if (!bytes || typeof bytes !== "number") return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
}

function StatusBadgePill({ status }) {
  const meta = CONSULTATION_STATUS_META[status] || CONSULTATION_STATUS_META.submitted;
  const toneClasses = {
    amber:
      "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:text-amber-300",
    blue:
      "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:text-sky-300",
    emerald:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300",
    slate:
      "border-stone-500/30 bg-stone-500/10 text-stone-700 dark:border-stone-400/30 dark:text-stone-300",
    rose:
      "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:text-rose-300",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        toneClasses[meta.tone] || toneClasses.amber
      }`}
    >
      {meta.shortLabel}
    </span>
  );
}

function UrgencyBadge({ urgency }) {
  const map = {
    low: "bg-stone-500/10 text-stone-700 dark:text-stone-300",
    normal: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    high: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    urgent: "bg-rose-500/15 text-rose-800 dark:text-rose-300",
  };
  const label = urgency ? urgency.charAt(0).toUpperCase() + urgency.slice(1) : "Normal";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
        map[urgency] || map.normal
      }`}
    >
      {label}
    </span>
  );
}

export function ExpertAssistancePage({ initialTab = "request" }) {
  const {
    activePage,
    navigateTo,
    authUser,
    authLoading,
    profile,
    conversations,
    consultationRequests,
    consultationsLoading,
    consultationsError,
    selectedConsultation,
    setSelectedConsultation,
    consultationDetailLoading,
    consultationSubmitting,
    cancellingConsultationId,
    expertsDirectory,
    expertsLoading,
    expertsError,
    loadExpertsDirectory,
    loadConsultations,
    loadConsultationDetail,
    submitConsultationRequest,
    cancelConsultation,
  } = useApp();

  const [activeTab, setActiveTab] = useState(
    activePage === "consultations" ? "history" : initialTab
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [detailError, setDetailError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");

  // Request Form State
  const [cropChoice, setCropChoice] = useState("Rice");
  const [customCrop, setCustomCrop] = useState("");
  const [pestOrProblem, setPestOrProblem] = useState("");
  const [location, setLocation] = useState(() =>
    profile?.location && profile.location !== "Not specified" ? profile.location : ""
  );
  const [urgency, setUrgency] = useState("normal");
  const [conversationId, setConversationId] = useState("");
  const [description, setDescription] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [formError, setFormError] = useState("");

  // Cancel confirmation state
  const [cancelTargetId, setCancelTargetId] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");

  const fileInputRef = useRef(null);

  useEffect(() => {
    setActiveTab(activePage === "consultations" ? "history" : initialTab);
  }, [activePage, initialTab]);

  useEffect(() => {
    loadExpertsDirectory();
  }, [loadExpertsDirectory]);

  useEffect(() => {
    if (authUser) {
      loadConsultations();
    }
  }, [authUser, loadConsultations]);

  useEffect(() => {
    if (profile?.location && profile.location !== "Not specified" && !location) {
      setLocation(profile.location);
    }
  }, [profile?.location, location]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(imagePreviewUrl);
        } catch {
          // Ignore URL cleanup errors
        }
      }
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (cancelTargetId) {
          setCancelTargetId(null);
          setCancelError("");
        } else if (selectedConsultation) {
          setSelectedConsultation(null);
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [cancelTargetId, selectedConsultation, setSelectedConsultation]);

  const persistedConversations = useMemo(
    () => (conversations || []).filter((c) => c.isPersisted && !c.isDemo),
    [conversations]
  );

  const filteredConsultations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (consultationRequests || []).filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.crop?.toLowerCase().includes(q) ||
        item.pest_or_problem?.toLowerCase().includes(q) ||
        item.location?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q)
      );
    });
  }, [consultationRequests, statusFilter, searchQuery]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    if (tab === "history" && activePage !== "consultations") {
      navigateTo("consultations");
    } else if (tab !== "history" && activePage === "consultations") {
      navigateTo("experts");
    }
  };

  const clearSelectedImage = () => {
    if (imagePreviewUrl && imagePreviewUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(imagePreviewUrl);
      } catch {
        // Ignore
      }
    }
    setImageFile(null);
    setImagePreviewUrl("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleImageChange = (event) => {
    setFormError("");
    const file = event.target.files?.[0];
    if (!file) return;

    const mime = (file.type || "").toLowerCase();
    const nameLower = (file.name || "").toLowerCase();
    const hasValidExt =
      nameLower.endsWith(".jpg") ||
      nameLower.endsWith(".jpeg") ||
      nameLower.endsWith(".png") ||
      nameLower.endsWith(".webp");

    if ((mime && !ALLOWED_IMAGE_TYPES.has(mime)) || (!mime && !hasValidExt)) {
      setFormError("Unsupported image format. Please choose a JPG, JPEG, PNG, or WEBP photo.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFormError("Image exceeds the 5 MB upload limit. Please select a smaller photo.");
      return;
    }

    if (imagePreviewUrl && imagePreviewUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(imagePreviewUrl);
      } catch {
        // Ignore
      }
    }
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setSuccessNotice("");

    const resolvedCrop = cropChoice === "__other__" ? customCrop.trim() : cropChoice.trim();
    if (resolvedCrop.length < 2) {
      setFormError("Please specify the affected crop name (at least 2 characters).");
      return;
    }
    if (pestOrProblem.trim().length < 3) {
      setFormError("Please enter a concise pest or symptom title (at least 3 characters).");
      return;
    }
    if (location.trim().length < 2) {
      setFormError("Please enter your district, block, or agricultural region.");
      return;
    }
    if (description.trim().length < 10) {
      setFormError(
        "Please describe observed leaf/stem symptoms and crop stage (at least 10 characters)."
      );
      return;
    }

    try {
      const created = await submitConsultationRequest({
        crop: resolvedCrop,
        pestOrProblem: pestOrProblem.trim(),
        description: description.trim(),
        location: location.trim(),
        urgency,
        conversationId: conversationId || null,
        imageFile,
      });

      setPestOrProblem("");
      setDescription("");
      setConversationId("");
      setUrgency("normal");
      clearSelectedImage();
      setSuccessNotice(
        `Consultation request saved under your account (${
          CONSULTATION_STATUS_META[created.status]?.shortLabel || "Submitted"
        }).`
      );
      setSelectedConsultation(created);
      switchTab("history");
    } catch (err) {
      setFormError(
        err?.message || "Unable to submit consultation request. Please check your details and try again."
      );
    }
  };

  const handleOpenDetail = async (item) => {
    setDetailError("");
    setSelectedConsultation(item);
    try {
      await loadConsultationDetail(item.id);
    } catch (err) {
      setDetailError(err?.message || "Unable to refresh latest consultation details.");
    }
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTargetId) return;
    setCancelError("");
    try {
      await cancelConsultation(cancelTargetId, cancelReason.trim() || null);
      setSuccessNotice("Consultation request cancelled.");
      setCancelTargetId(null);
      setCancelReason("");
    } catch (err) {
      setCancelError(err?.message || "Failed to cancel consultation request.");
    }
  };

  const verifiedAvailable = Boolean(expertsDirectory?.verified_available);
  const expertsList = expertsDirectory?.experts || [];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Top Expert Availability Banner */}
      <section
        className={`rounded-2xl border p-4 text-xs sm:p-5 ${
          verifiedAvailable
            ? "border-emerald-500/30 bg-emerald-50/85 text-emerald-950 dark:border-emerald-400/25 dark:bg-emerald-950/35 dark:text-emerald-100"
            : "border-amber-500/25 bg-amber-50/85 text-amber-950 dark:border-amber-400/20 dark:bg-amber-950/30 dark:text-amber-200"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {verifiedAvailable ? (
              <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
            )}
            <div className="space-y-1 min-w-0">
              <h2 className="text-sm font-bold">
                {verifiedAvailable
                  ? "Verified Agricultural Specialists Connected"
                  : "Consultation Queue Active — No Live Specialists Connected Yet"}
              </h2>
              <p className="leading-relaxed opacity-90">
                {expertsDirectory?.notice ||
                  "Submit structured crop consultation requests directly to your account queue while verified specialists are onboarded. For immediate field confirmation before treatment decisions, also consult your nearest official KVK or State Agriculture center."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadExpertsDirectory}
            disabled={expertsLoading}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-current/20 bg-white/50 px-3 py-1.5 text-[11px] font-semibold transition hover:bg-white/80 dark:bg-black/20 dark:hover:bg-black/35 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${expertsLoading ? "animate-spin" : ""}`} />
            Refresh Status
          </button>
        </div>
      </section>

      {successNotice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice("")}
            className="rounded-lg p-1 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-900/10 bg-white p-1.5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
        {[
          {
            id: "request",
            label: "Request Consultation",
            icon: Plus,
          },
          {
            id: "history",
            label: `My Consultations${authUser ? ` (${consultationRequests.length})` : ""}`,
            icon: ClipboardList,
          },
          {
            id: "directory",
            label: "Verified Extension & Experts",
            icon: UserCheck,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchTab(tab.id)}
              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer sm:flex-none ${
                active
                  ? "bg-emerald-700 text-white shadow-sm dark:bg-emerald-600"
                  : "text-emerald-900/75 hover:bg-emerald-50 dark:text-emerald-200/75 dark:hover:bg-emerald-900/30"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CONSULTATION REQUEST FORM */}
      {activeTab === "request" && (
        <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-6">
          {authLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-emerald-900/70 dark:text-emerald-200/70">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              <span>Checking your account session...</span>
            </div>
          ) : !authUser ? (
            <div className="mx-auto max-w-xl py-6 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                <UserCheck className="h-6 w-6" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  Sign In Required for Consultation Requests
                </h3>
                <p className="text-xs leading-relaxed text-emerald-900/70 dark:text-emerald-200/70 sm:text-sm">
                  Real consultation requests are securely saved to your personal account so you can
                  track status updates, attach crop details, and view future expert responses across
                  devices. Guest sessions can still browse verified public extension channels and use
                  the AI Pest Assistant.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => navigateTo("login")}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo("signup")}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-900/15 px-5 py-2.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-100 dark:hover:bg-emerald-900/30 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  Create Free Account
                </button>
                <button
                  type="button"
                  onClick={() => switchTab("directory")}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  View KVK Extension Channels
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-900/10 pb-4 dark:border-emerald-500/15">
                <div>
                  <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50 sm:text-lg">
                    Submit Agricultural Consultation Request
                  </h3>
                  <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                    Provide accurate crop, symptom, and regional details. Requests are saved with
                    status &ldquo;Submitted&rdquo; in your account history.
                  </p>
                </div>
                <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  Signed in: {authUser.email || profile.name}
                </span>
              </div>

              {formError && <ErrorBanner message={formError} />}

              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="consult-crop"
                      className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                    >
                      Affected Crop <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="consult-crop"
                      value={cropChoice}
                      onChange={(e) => setCropChoice(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                    >
                      {DEMONSTRATION_CROPS.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                      <option value="__other__">Other crop (specify)</option>
                    </select>
                  </div>

                  {cropChoice === "__other__" ? (
                    <div>
                      <label
                        htmlFor="consult-custom-crop"
                        className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                      >
                        Specify Crop Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="consult-custom-crop"
                        type="text"
                        required
                        maxLength={80}
                        value={customCrop}
                        onChange={(e) => setCustomCrop(e.target.value)}
                        placeholder="e.g., Brinjal, Paddy, Okra"
                        className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                      />
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="consult-urgency"
                        className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                      >
                        Urgency Level
                      </label>
                      <select
                        id="consult-urgency"
                        value={urgency}
                        onChange={(e) => setUrgency(e.target.value)}
                        className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                      >
                        {CONSULTATION_URGENCY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {cropChoice === "__other__" && (
                  <div>
                    <label
                      htmlFor="consult-urgency-other"
                      className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                    >
                      Urgency Level
                    </label>
                    <select
                      id="consult-urgency-other"
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                    >
                      {CONSULTATION_URGENCY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="consult-problem"
                      className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                    >
                      Suspected Pest or Visible Problem <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="consult-problem"
                      type="text"
                      required
                      maxLength={160}
                      value={pestOrProblem}
                      onChange={(e) => setPestOrProblem(e.target.value)}
                      placeholder="e.g., Curled chilli leaves & tiny insects under leaves"
                      className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="consult-location"
                      className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                    >
                      Location / District / State <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="consult-location"
                      type="text"
                      required
                      maxLength={160}
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g., Dakshina Kannada, Karnataka"
                      className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                    />
                  </div>
                </div>

                {persistedConversations.length > 0 && (
                  <div>
                    <label
                      htmlFor="consult-conversation"
                      className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                    >
                      Link Related AI Chat Session (Optional)
                    </label>
                    <select
                      id="consult-conversation"
                      value={conversationId}
                      onChange={(e) => setConversationId(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                    >
                      <option value="">None — standalone consultation request</option>
                      {persistedConversations.map((conv) => (
                        <option key={conv.id} value={conv.id}>
                          {conv.title} ({new Date(conv.updatedAt).toLocaleDateString()})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="consult-description"
                      className="block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                    >
                      Field Observations &amp; Symptoms <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[11px] text-emerald-900/55 dark:text-emerald-200/55">
                      {description.length}/2500
                    </span>
                  </div>
                  <textarea
                    id="consult-description"
                    rows={4}
                    required
                    maxLength={2500}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Include crop growth stage, part affected (leaf underside, stem, fruit), spread across field, and recent weather or spraying history..."
                    className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2.5 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                  />
                </div>

                {/* Optional Crop Image Upload (validated strictly on backend) */}
                <div className="rounded-xl border border-dashed border-emerald-900/20 bg-emerald-50/35 p-4 dark:border-emerald-500/25 dark:bg-[#0b1610]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <FileImage className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      <div>
                        <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                          Attach Crop Photo Reference (Optional)
                        </p>
                        <p className="text-[11px] text-emerald-900/65 dark:text-emerald-200/65">
                          JPG, JPEG, PNG, or WEBP up to 5 MB. Verified on upload; reference metadata
                          is saved with your request.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        onChange={handleImageChange}
                        className="hidden"
                        id="consult-image-upload"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-[#101c16] dark:text-emerald-100 dark:hover:bg-emerald-900/30 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {imageFile ? "Replace Photo" : "Choose Photo"}
                      </button>
                      {imageFile && (
                        <button
                          type="button"
                          onClick={clearSelectedImage}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-500/25 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  {imageFile && imagePreviewUrl && (
                    <div className="mt-3 flex items-center gap-3 rounded-xl border border-emerald-900/10 bg-white p-2.5 dark:border-emerald-500/15 dark:bg-[#101c16]">
                      <img
                        src={imagePreviewUrl}
                        alt="Selected crop preview"
                        className="h-16 w-16 rounded-lg object-cover border border-emerald-900/10"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="truncate font-semibold text-emerald-950 dark:text-emerald-50">
                          {imageFile.name}
                        </p>
                        <p className="text-[11px] text-emerald-900/65 dark:text-emerald-200/65">
                          {formatBytes(imageFile.size)} &bull; Ready for upload verification
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <p className="text-[11px] text-emerald-900/65 dark:text-emerald-200/65">
                    For urgent treatment decisions while awaiting specialist onboarding, visit your
                    district KVK or use AI Photo Analysis first.
                  </p>
                  <button
                    type="submit"
                    disabled={consultationSubmitting}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
                  >
                    {consultationSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        Submit Consultation Request
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: CONSULTATION HISTORY & DETAIL VIEW */}
      {activeTab === "history" && (
        <section className="space-y-4">
          {!authUser ? (
            <div className="rounded-2xl border border-emerald-900/10 bg-white p-8 text-center shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                <ClipboardList className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                  Sign In to View Your Consultation History
                </h3>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-emerald-900/70 dark:text-emerald-200/70">
                  Your consultation requests and status updates are stored securely under your CropCare
                  account. Sign in to review or cancel active requests.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => navigateTo("login")}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo("signup")}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-emerald-900/15 px-5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-100 cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12">
              {/* List Column */}
              <div
                className={`space-y-4 ${
                  selectedConsultation ? "lg:col-span-7" : "lg:col-span-12"
                }`}
              >
                <div className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                        Submitted Consultation Requests
                      </h3>
                      <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                        Account-scoped requests synced cleanly across your sessions.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={loadConsultations}
                        disabled={consultationsLoading}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-900/15 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-100 dark:hover:bg-emerald-900/30 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${consultationsLoading ? "animate-spin" : ""}`}
                        />
                        Refresh
                      </button>
                      <button
                        type="button"
                        onClick={() => switchTab("request")}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        New Request
                      </button>
                    </div>
                  </div>

                  {/* Search + Filter Bar */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-900/45 dark:text-emerald-200/45" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by crop, symptom, or location..."
                        className="min-h-[40px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 pl-9 pr-3 py-2 text-xs text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                      <Filter className="h-3.5 w-3.5 shrink-0 text-emerald-900/50 dark:text-emerald-200/50" />
                      {["all", "submitted", "under_review", "answered", "cancelled"].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusFilter(st)}
                          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            statusFilter === st
                              ? "bg-emerald-700 text-white dark:bg-emerald-600"
                              : "bg-emerald-500/10 text-emerald-900/75 hover:bg-emerald-500/20 dark:text-emerald-200/75"
                          }`}
                        >
                          {st === "all"
                            ? "All"
                            : CONSULTATION_STATUS_META[st]?.shortLabel || st}
                        </button>
                      ))}
                    </div>
                  </div>

                  {consultationsError && (
                    <ErrorBanner
                      message={consultationsError}
                      onRetry={loadConsultations}
                    />
                  )}

                  {consultationsLoading && consultationRequests.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-emerald-900/70 dark:text-emerald-200/70">
                      <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                      <span>Loading consultation history...</span>
                    </div>
                  ) : filteredConsultations.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-emerald-900/15 p-6 text-center space-y-2.5 dark:border-emerald-500/20">
                      <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                        {consultationRequests.length === 0
                          ? "No consultation requests submitted yet"
                          : "No consultation requests match your filter"}
                      </p>
                      <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                        {consultationRequests.length === 0
                          ? "Submit crop details and symptoms to create your first persistent request."
                          : "Try clearing your search or status filter."}
                      </p>
                      {consultationRequests.length === 0 && (
                        <button
                          type="button"
                          onClick={() => switchTab("request")}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Submit Request
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredConsultations.map((req) => {
                        const isSelected = selectedConsultation?.id === req.id;
                        const canCancel =
                          req.status === "submitted" || req.status === "under_review";
                        return (
                          <article
                            key={req.id}
                            className={`rounded-xl border p-4 transition ${
                              isSelected
                                ? "border-emerald-600 bg-emerald-50/75 shadow-sm dark:border-emerald-400/50 dark:bg-emerald-950/35"
                                : "border-emerald-900/10 bg-emerald-50/30 hover:border-emerald-600/35 dark:border-emerald-500/15 dark:bg-[#0b1610]"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-emerald-950 dark:text-emerald-50">
                                    {req.crop}
                                  </span>
                                  <span className="text-emerald-900/35 dark:text-emerald-200/35">
                                    &bull;
                                  </span>
                                  <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                                    {req.pest_or_problem}
                                  </span>
                                </div>
                                <p className="line-clamp-2 text-xs text-emerald-900/80 dark:text-emerald-200/80">
                                  {req.description}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <UrgencyBadge urgency={req.urgency} />
                                <StatusBadgePill status={req.status} />
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-900/10 pt-2.5 text-[11px] text-emerald-900/65 dark:border-emerald-500/15 dark:text-emerald-200/65">
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3 w-3" />
                                  {req.location}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <CalendarClock className="h-3 w-3" />
                                  {formatDateTime(req.created_at)}
                                </span>
                                {req.image_reference && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                    <FileImage className="h-3 w-3" />
                                    {req.image_reference}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenDetail(req)}
                                  className="rounded-lg bg-emerald-700/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-700/20 dark:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer"
                                >
                                  View Details
                                </button>
                                {canCancel && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCancelTargetId(req.id);
                                      setCancelReason("");
                                      setCancelError("");
                                    }}
                                    className="rounded-lg border border-rose-500/25 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/30 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Detail Column */}
              {selectedConsultation && (
                <aside className="lg:col-span-5">
                  <div className="sticky top-20 rounded-2xl border border-emerald-900/15 bg-white p-5 shadow-md dark:border-emerald-500/20 dark:bg-[#101c16] space-y-4">
                    <div className="flex items-start justify-between gap-2 border-b border-emerald-900/10 pb-3 dark:border-emerald-500/15">
                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          Consultation Detail
                        </p>
                        <h4 className="text-base font-bold text-emerald-950 dark:text-emerald-50 break-words">
                          {selectedConsultation.crop} — {selectedConsultation.pest_or_problem}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedConsultation(null)}
                        aria-label="Close detail view"
                        className="rounded-lg p-1.5 text-emerald-900/60 hover:bg-emerald-50 dark:text-emerald-200/70 dark:hover:bg-emerald-900/30 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {consultationDetailLoading && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Refreshing latest status...</span>
                      </div>
                    )}

                    {detailError && <ErrorBanner message={detailError} />}

                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadgePill status={selectedConsultation.status} />
                      <UrgencyBadge urgency={selectedConsultation.urgency} />
                    </div>

                    <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/45 p-3 text-xs text-emerald-900/85 dark:border-emerald-500/15 dark:bg-[#0b1610] dark:text-emerald-200/85 space-y-1">
                      <p className="font-semibold">
                        {CONSULTATION_STATUS_META[selectedConsultation.status]?.label ||
                          selectedConsultation.status}
                      </p>
                      <p className="text-[11px] opacity-85">
                        {selectedConsultation.status_note ||
                          CONSULTATION_STATUS_META[selectedConsultation.status]?.description}
                      </p>
                    </div>

                    <div className="space-y-2 text-xs">
                      <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                        Observed Symptoms
                      </p>
                      <p className="whitespace-pre-wrap leading-relaxed text-emerald-900/85 dark:text-emerald-200/85">
                        {selectedConsultation.description}
                      </p>
                    </div>

                    <dl className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/30 p-3 text-xs dark:border-emerald-500/15 dark:bg-[#0b1610]">
                      <div>
                        <dt className="text-[10px] uppercase tracking-wide opacity-60">Location</dt>
                        <dd className="font-semibold mt-0.5">{selectedConsultation.location}</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] uppercase tracking-wide opacity-60">Submitted</dt>
                        <dd className="font-semibold mt-0.5">
                          {formatDateTime(selectedConsultation.created_at)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] uppercase tracking-wide opacity-60">Last Updated</dt>
                        <dd className="font-semibold mt-0.5">
                          {formatDateTime(selectedConsultation.updated_at)}
                        </dd>
                      </div>
                      {selectedConsultation.cancelled_at && (
                        <div>
                          <dt className="text-[10px] uppercase tracking-wide opacity-60">
                            Cancelled At
                          </dt>
                          <dd className="font-semibold mt-0.5">
                            {formatDateTime(selectedConsultation.cancelled_at)}
                          </dd>
                        </div>
                      )}
                      {selectedConsultation.image_reference && (
                        <div className="col-span-2">
                          <dt className="text-[10px] uppercase tracking-wide opacity-60">
                            Validated Attachment Reference
                          </dt>
                          <dd className="font-semibold mt-0.5 flex items-center gap-1.5">
                            <FileImage className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>
                              {selectedConsultation.image_reference}
                              {selectedConsultation.image_size_bytes
                                ? ` (${formatBytes(selectedConsultation.image_size_bytes)})`
                                : ""}
                            </span>
                          </dd>
                        </div>
                      )}
                    </dl>

                    {/* Assigned Specialist Section (strictly honest) */}
                    <div className="rounded-xl border border-emerald-900/10 p-3 text-xs dark:border-emerald-500/15 space-y-1">
                      <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                        Assigned Specialist
                      </p>
                      {selectedConsultation.assigned_expert ? (
                        <div className="space-y-0.5 text-emerald-900/85 dark:text-emerald-200/85">
                          <p className="font-semibold">
                            {selectedConsultation.assigned_expert.full_name}
                          </p>
                          <p className="text-[11px] opacity-80">
                            {selectedConsultation.assigned_expert.title} &bull;{" "}
                            {selectedConsultation.assigned_expert.organization}
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px] text-emerald-900/65 dark:text-emerald-200/65">
                          Not yet assigned. No verified specialist has claimed this consultation.
                        </p>
                      )}
                    </div>

                    {/* Responses Section */}
                    <div className="space-y-2">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                        <MessageSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        Responses ({selectedConsultation.responses?.length || 0})
                      </p>
                      {!selectedConsultation.responses ||
                      selectedConsultation.responses.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-emerald-900/15 p-3 text-[11px] text-emerald-900/65 dark:border-emerald-500/20 dark:text-emerald-200/65">
                          No specialist response recorded yet. For timely spraying advice, bring your
                          crop sample and notes to a nearby Krishi Vigyan Kendra (KVK).
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {selectedConsultation.responses.map((resp) => (
                            <div
                              key={resp.id}
                              className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3 text-xs dark:border-emerald-500/15 dark:bg-[#0b1610]"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                                <span>{resp.author_label || resp.responder_role}</span>
                                <span className="opacity-65">
                                  {formatDateTime(resp.created_at)}
                                </span>
                              </div>
                              <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                                {resp.message}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {(selectedConsultation.status === "submitted" ||
                      selectedConsultation.status === "under_review") && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          disabled={cancellingConsultationId === selectedConsultation.id}
                          onClick={() => {
                            setCancelTargetId(selectedConsultation.id);
                            setCancelReason("");
                            setCancelError("");
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-500/30 px-4 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-60"
                        >
                          Cancel Consultation Request
                        </button>
                      </div>
                    )}
                  </div>
                </aside>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: VERIFIED EXPERTS & PUBLIC EXTENSION CHANNELS */}
      {activeTab === "directory" && (
        <div className="space-y-6">
          {/* Verified Onboarded Experts */}
          <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                  Verified Agricultural Specialists
                </h3>
                <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                  Only specialists with verified credentials and active platform onboarding appear
                  here.
                </p>
              </div>
              <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                {expertsList.length} Verified
              </span>
            </div>

            {expertsError && (
              <ErrorBanner message={expertsError} onRetry={loadExpertsDirectory} />
            )}

            {expertsLoading ? (
              <div className="flex items-center gap-2 py-6 text-xs text-emerald-900/70 dark:text-emerald-200/70">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                <span>Checking verified specialist directory...</span>
              </div>
            ) : expertsList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-900/15 bg-emerald-50/35 p-5 text-xs text-emerald-900/75 dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-200/75 space-y-1.5">
                <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                  No verified specialists are currently onboarded.
                </p>
                <p className="leading-relaxed">
                  CropCare AI never displays unverified or placeholder expert profiles. You can
                  still log consultation requests in your account or contact the verified public
                  agricultural extension institutions listed below.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {expertsList.map((expert) => (
                  <article
                    key={expert.id}
                    className="rounded-2xl border border-emerald-900/10 bg-emerald-50/35 p-4 dark:border-emerald-500/15 dark:bg-[#0b1610] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                          {expert.full_name}
                        </h4>
                        <p className="text-xs text-emerald-800 dark:text-emerald-300">
                          {expert.title} &bull; {expert.organization}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                        <BadgeCheck className="h-3 w-3" />
                        Verified
                      </span>
                    </div>
                    <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80">
                      <strong>Specialization:</strong> {expert.specialization}
                    </p>
                    {expert.bio && (
                      <p className="text-xs leading-relaxed text-emerald-900/70 dark:text-emerald-200/70">
                        {expert.bio}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                      {(expert.regions || []).map((reg) => (
                        <span
                          key={reg}
                          className="rounded-full bg-white px-2.5 py-0.5 border border-emerald-900/10 dark:bg-[#101c16] dark:border-emerald-500/15"
                        >
                          {reg}
                        </span>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Verified Public Extension Channels */}
          <section className="space-y-3">
            <div>
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                Official Public Agricultural Extension Channels
              </h3>
              <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                Trusted public institutions for in-person field inspection and locally approved
                treatment advice.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {VERIFIED_EXTENSION_CHANNELS.map((channel) => (
                <article
                  key={channel.id}
                  className="flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                        {channel.category}
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                      {channel.title}
                    </h4>
                    <p className="text-xs leading-relaxed text-emerald-900/75 dark:text-emerald-200/75">
                      {channel.description}
                    </p>
                  </div>

                  <div className="mt-4 rounded-xl border border-emerald-900/10 bg-emerald-50/45 p-3 text-[11px] text-emerald-900/85 dark:border-emerald-500/15 dark:bg-[#0b1610] dark:text-emerald-200/85">
                    <strong>Tip:</strong> {channel.actionHint}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Safety Footer */}
      <section className="rounded-2xl border border-emerald-900/10 bg-emerald-50/60 p-4 text-xs text-emerald-950 dark:border-emerald-500/15 dark:bg-[#0c1812] dark:text-emerald-100">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <p className="leading-relaxed">
            <strong>Always confirm before spraying:</strong> AI insights and pending consultation
            records are educational preparation tools. Obtain qualified agricultural expert
            confirmation and follow locally approved product labels before applying pesticides.
          </p>
        </div>
      </section>

      {/* Cancel Consultation Dialog */}
      {cancelTargetId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-emerald-900/15 bg-white p-5 shadow-2xl dark:border-emerald-500/25 dark:bg-[#101c16] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                  Cancel Consultation Request?
                </h3>
                <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                  The record will remain in your consultation history marked as Cancelled.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTargetId(null)}
                aria-label="Close cancel modal"
                className="rounded-lg p-1 text-emerald-900/60 hover:bg-emerald-50 dark:text-emerald-200/70 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {cancelError && <ErrorBanner message={cancelError} />}

            <form onSubmit={handleConfirmCancel} className="space-y-3">
              <div>
                <label
                  htmlFor="cancel-reason"
                  className="mb-1 block text-xs font-semibold text-emerald-950 dark:text-emerald-100"
                >
                  Reason (Optional)
                </label>
                <input
                  id="cancel-reason"
                  type="text"
                  maxLength={300}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g., Issue resolved with local KVK visit"
                  className="min-h-[40px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-xs dark:border-emerald-500/20 dark:bg-[#0b1610]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCancelTargetId(null)}
                  className="min-h-[38px] rounded-xl border border-emerald-900/15 px-4 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Keep Request
                </button>
                <button
                  type="submit"
                  disabled={cancellingConsultationId === cancelTargetId}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                >
                  {cancellingConsultationId === cancelTargetId ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Cancelling...
                    </>
                  ) : (
                    "Confirm Cancel"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
