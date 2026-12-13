import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Info,
  MapPin,
  Phone,
  Search,
  Send,
  UserCheck,
  X,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  EXPERT_REGIONS,
  EXPERT_SPECIALIZATIONS,
  SAMPLE_EXPERT_PROFILES,
} from "../data/expertsData";
import { DEMONSTRATION_CROPS } from "../data/cropsData";

export function ExpertAssistancePage() {
  const { consultationRequests, submitConsultationRequest } = useApp();

  const [locationFilter, setLocationFilter] = useState("All Regions");
  const [specializationFilter, setSpecializationFilter] = useState("All Specializations");
  const [keyword, setKeyword] = useState("");

  const [activeExpert, setActiveExpert] = useState(null);
  const [formState, setFormState] = useState({
    crop: "Rice",
    region: "North Agricultural Zone (Sample)",
    issueSummary: "",
    preferredContact: "",
  });
  const [formError, setFormError] = useState("");
  const [submittedNotice, setSubmittedNotice] = useState("");

  const filteredExperts = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return SAMPLE_EXPERT_PROFILES.filter((expert) => {
      const matchesRegion =
        locationFilter === "All Regions" || expert.region === locationFilter;
      const matchesSpec =
        specializationFilter === "All Specializations" ||
        expert.specialization === specializationFilter;
      const matchesKeyword =
        !q ||
        expert.displayLabel.toLowerCase().includes(q) ||
        expert.specialization.toLowerCase().includes(q) ||
        expert.region.toLowerCase().includes(q) ||
        expert.cropsCovered.some((c) => c.toLowerCase().includes(q));
      return matchesRegion && matchesSpec && matchesKeyword;
    });
  }, [locationFilter, specializationFilter, keyword]);

  const openConsultationModal = (expert) => {
    setActiveExpert(expert);
    setFormError("");
    setFormState((prev) => ({
      ...prev,
      region: expert?.region || prev.region,
      crop: expert?.cropsCovered?.[0] || prev.crop,
    }));
  };

  const handleSubmitRequest = (e) => {
    e.preventDefault();
    setFormError("");

    if (formState.issueSummary.trim().length < 10) {
      setFormError("Please describe the crop symptoms or question (at least 10 characters).");
      return;
    }

    submitConsultationRequest({
      targetSlot: activeExpert?.displayLabel || "General Extension Desk (Sample)",
      crop: formState.crop,
      region: formState.region,
      issueSummary: formState.issueSummary.trim(),
      preferredContact: formState.preferredContact.trim() || "Not provided",
    });

    setActiveExpert(null);
    setFormState({
      crop: "Rice",
      region: "North Agricultural Zone (Sample)",
      issueSummary: "",
      preferredContact: "",
    });
    setSubmittedNotice(
      "Consultation request saved locally. Backend routing to verified extension desks will be activated in Phase 6."
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Honest Sample Disclaimer */}
      <div className="rounded-2xl border border-amber-500/25 bg-amber-50/85 p-4 text-xs text-amber-950 dark:border-amber-400/20 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div>
            <p className="font-semibold">
              Sample Directory Layout — Pending Phase 6 Verification
            </p>
            <p className="mt-1 leading-relaxed opacity-90">
              All profile cards below are structural sample placeholders only—no real
              practitioners, credentials, or contact details have been fabricated. Verified local
              agricultural extension services and expert directories will be integrated in Phase 6.
            </p>
          </div>
        </div>
      </div>

      {submittedNotice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{submittedNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmittedNotice("")}
            className="cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Search specialization, crop, or region..."
              className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-4 text-sm text-emerald-950 placeholder:text-emerald-900/45 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filter by location"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3.5 py-2.5 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
            >
              {EXPERT_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filter by specialization"
              value={specializationFilter}
              onChange={(e) => setSpecializationFilter(e.target.value)}
              className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3.5 py-2.5 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
            >
              {EXPERT_SPECIALIZATIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Expert Profile Cards */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {filteredExperts.map((expert) => (
          <article
            key={expert.id}
            className="flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <UserCheck className="h-5 w-5" />
                </div>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  Sample Profile
                </span>
              </div>

              <div>
                <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                  {expert.displayLabel}
                </h3>
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {expert.specialization}
                </p>
              </div>

              <dl className="space-y-2 text-xs text-emerald-900/75 dark:text-emerald-200/75">
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{expert.region}</span>
                </div>
                <div>
                  <dt className="font-semibold text-emerald-950 dark:text-emerald-100">
                    Qualification Field
                  </dt>
                  <dd className="text-[11px] opacity-80">{expert.qualificationField}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-emerald-950 dark:text-emerald-100">
                    Contact Information Field
                  </dt>
                  <dd className="flex items-center gap-1.5 text-[11px] opacity-80">
                    <Phone className="h-3 w-3" />
                    {expert.contactField}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {expert.cropsCovered.map((crop) => (
                  <span
                    key={crop}
                    className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-[#0b1610] dark:text-emerald-200"
                  >
                    {crop}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => openConsultationModal(expert)}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Request Consultation
            </button>
          </article>
        ))}
      </div>

      {/* Local Consultation Requests Log */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Submitted Consultation Requests (Local Session)
            </h3>
          </div>
          <button
            type="button"
            onClick={() =>
              openConsultationModal({
                displayLabel: "General Extension Desk (Sample)",
                region: "North Agricultural Zone (Sample)",
                cropsCovered: ["Rice"],
              })
            }
            className="rounded-xl border border-emerald-900/15 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
          >
            + New Request
          </button>
        </div>

        {consultationRequests.length === 0 ? (
          <p className="mt-3 text-xs text-emerald-900/65 dark:text-emerald-200/65">
            No consultation requests logged yet. Click &ldquo;Request Consultation&rdquo; on any
            sample profile card to test the workflow.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {consultationRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4 text-xs dark:border-emerald-500/15 dark:bg-[#0b1610]"
              >
                <div className="space-y-1">
                  <p className="font-semibold text-emerald-950 dark:text-emerald-50">
                    {req.crop} • {req.targetSlot}
                  </p>
                  <p className="text-emerald-900/75 dark:text-emerald-200/75">{req.issueSummary}</p>
                  <p className="text-[11px] text-emerald-900/55 dark:text-emerald-200/55">
                    Region: {req.region} • Submitted {new Date(req.createdAt).toLocaleString()}
                  </p>
                </div>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  {req.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Consultation Request Modal */}
      {activeExpert !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-2xl dark:border-emerald-500/25 dark:bg-[#101c16]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  Consultation Request
                </h3>
                <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                  Target: {activeExpert?.displayLabel || "General Extension Desk (Sample)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveExpert(null)}
                className="rounded-lg p-1.5 text-emerald-900/60 hover:bg-emerald-50 dark:text-emerald-200/70 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRequest} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Crop</label>
                  <select
                    value={formState.crop}
                    onChange={(e) => setFormState((s) => ({ ...s, crop: e.target.value }))}
                    className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  >
                    {DEMONSTRATION_CROPS.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Region</label>
                  <select
                    value={formState.region}
                    onChange={(e) => setFormState((s) => ({ ...s, region: e.target.value }))}
                    className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  >
                    {EXPERT_REGIONS.filter((r) => r !== "All Regions").map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Observed Symptoms & Question
                </label>
                <textarea
                  rows={4}
                  required
                  value={formState.issueSummary}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, issueSummary: e.target.value }))
                  }
                  placeholder="Describe crop stage, leaf/stem symptoms, and affected area..."
                  className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Preferred Contact Note (Optional)
                </label>
                <input
                  type="text"
                  value={formState.preferredContact}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, preferredContact: e.target.value }))
                  }
                  placeholder="e.g., Morning callback or SMS update"
                  className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveExpert(null)}
                  className="rounded-xl border border-emerald-900/15 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
                >
                  Save Consultation Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
