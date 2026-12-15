import { useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  EXPERT_REGIONS,
  VERIFIED_EXTENSION_CHANNELS,
} from "../data/expertsData";
import { DEMONSTRATION_CROPS } from "../data/cropsData";

export function ExpertAssistancePage() {
  const { consultationRequests, submitConsultationRequest } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [formState, setFormState] = useState({
    crop: "Rice",
    region: EXPERT_REGIONS[0],
    issueSummary: "",
    preferredContact: "",
  });
  const [formError, setFormError] = useState("");
  const [submittedNotice, setSubmittedNotice] = useState("");

  const handleSubmitRequest = (e) => {
    e.preventDefault();
    setFormError("");

    if (formState.issueSummary.trim().length < 10) {
      setFormError(
        "Please describe the crop symptoms or question (at least 10 characters)."
      );
      return;
    }

    submitConsultationRequest({
      targetSlot: "Local Field Scouting Note",
      crop: formState.crop,
      region: formState.region,
      issueSummary: formState.issueSummary.trim(),
      preferredContact: formState.preferredContact.trim() || "Not provided",
    });

    setModalOpen(false);
    setFormState({
      crop: "Rice",
      region: EXPERT_REGIONS[0],
      issueSummary: "",
      preferredContact: "",
    });
    setSubmittedNotice(
      "Field note saved on this device so you can share accurate details with your local agricultural extension office."
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Honest Service Availability Notice */}
      <section className="rounded-2xl border border-amber-500/25 bg-amber-50/85 p-4 text-xs text-amber-950 dark:border-amber-400/20 dark:bg-amber-950/30 dark:text-amber-200 sm:p-5">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="space-y-1">
            <h2 className="text-sm font-bold">
              Direct Expert Booking Is Not Yet Connected
            </h2>
            <p className="leading-relaxed opacity-90">
              Live regional agronomist listings and direct consultation routing are currently
              unavailable. To protect growers from unverified advice, CropCare AI never
              fabricates specialist names, credentials, or contact details. Use the verified
              extension channels below for treatment confirmation.
            </p>
          </div>
        </div>
      </section>

      {submittedNotice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{submittedNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmittedNotice("")}
            className="rounded-lg p-1 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Verified Extension Channels */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
            Where to Get Verified Expert Confirmation
          </h3>
          <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
            Official public agricultural institutions recommended for field inspection and
            locally approved treatment guidance.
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

      {/* Local Scouting & Consultation Preparation Log */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                Field Scouting Notes for Your Extension Visit
              </h3>
              <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                Record symptoms locally on this device before visiting or calling an agricultural
                expert.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setFormError("");
              setModalOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Scouting Note
          </button>
        </div>

        {consultationRequests.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-emerald-900/15 p-4 text-xs text-emerald-900/65 dark:border-emerald-500/20 dark:text-emerald-200/65">
            No scouting notes saved yet. Tap &ldquo;Add Scouting Note&rdquo; to document your
            affected crop, field region, and visible symptoms.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {consultationRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4 text-xs dark:border-emerald-500/15 dark:bg-[#0b1610]"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="font-semibold text-emerald-950 dark:text-emerald-50">
                    {req.crop} • {req.region}
                  </p>
                  <p className="text-emerald-900/80 dark:text-emerald-200/80 break-words">
                    {req.issueSummary}
                  </p>
                  <p className="text-[11px] text-emerald-900/55 dark:text-emerald-200/55">
                    Saved {new Date(req.createdAt).toLocaleString()}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                  Saved on Device
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Advisory Reminder */}
      <section className="rounded-2xl border border-emerald-900/10 bg-emerald-50/60 p-4 text-xs text-emerald-950 dark:border-emerald-500/15 dark:bg-[#0c1812] dark:text-emerald-100">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <p className="leading-relaxed">
            <strong>Always confirm before spraying:</strong> Keep sample photos and affected crop
            details ready when speaking with a qualified agronomist, and follow locally approved
            product labels and regulations.
          </p>
        </div>
      </section>

      {/* Scouting Note Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-3xl border border-emerald-900/15 bg-white p-5 shadow-2xl dark:border-emerald-500/25 dark:bg-[#101c16] sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  New Field Scouting Note
                </h3>
                <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
                  Saved locally on this device to help prepare for an extension visit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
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
                    className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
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
                    className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
                  >
                    {EXPERT_REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Observed Symptoms &amp; Field Notes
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
                  Local Extension / Reference Note (Optional)
                </label>
                <input
                  type="text"
                  value={formState.preferredContact}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, preferredContact: e.target.value }))
                  }
                  placeholder="e.g., Nearest KVK or field plot number"
                  className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3 py-2 text-sm dark:border-emerald-500/20 dark:bg-[#0b1610]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] rounded-xl border border-emerald-900/15 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
                >
                  Save Note Locally
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
