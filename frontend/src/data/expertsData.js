export const EXPERT_SPECIALIZATIONS = [
  "All Specializations",
  "Agricultural Entomology",
  "Integrated Pest Management (IPM)",
  "Vegetable & Horticultural Crops",
  "Cereal & Grain Pathology",
  "Fiber & Oilseed Agronomy",
];

export const EXPERT_REGIONS = [
  "All Regions",
  "North Agricultural Zone (Sample)",
  "South Agricultural Zone (Sample)",
  "Central Plains Zone (Sample)",
  "Western Dryland Zone (Sample)",
  "Eastern Delta Zone (Sample)",
];

/**
 * Sample directory layout structure ONLY.
 * No real practitioners, real credentials, or real contact details are invented.
 * Live verified agricultural extension directory will be integrated in Phase 6.
 */
export const SAMPLE_EXPERT_PROFILES = [
  {
    id: "sample-expert-1",
    displayLabel: "Regional Entomology Extension Desk (Sample)",
    specialization: "Agricultural Entomology",
    region: "North Agricultural Zone (Sample)",
    qualificationField: "[Qualification Field — Pending Phase 6 Verification]",
    organizationField: "[Local Agricultural Extension Office — Sample Entry]",
    contactField: "[Verified Phone / Email — Pending Phase 6]",
    availabilityNote: "Sample weekday advisory hours",
    cropsCovered: ["Wheat", "Rice", "Maize"],
    isSample: true,
  },
  {
    id: "sample-expert-2",
    displayLabel: "Horticulture IPM Specialist Slot (Sample)",
    specialization: "Vegetable & Horticultural Crops",
    region: "South Agricultural Zone (Sample)",
    qualificationField: "[Qualification Field — Pending Phase 6 Verification]",
    organizationField: "[District Crop Clinic — Sample Entry]",
    contactField: "[Verified Phone / Email — Pending Phase 6]",
    availabilityNote: "Sample morning field clinic",
    cropsCovered: ["Tomato", "Chilli"],
    isSample: true,
  },
  {
    id: "sample-expert-3",
    displayLabel: "Integrated Pest Management Advisor (Sample)",
    specialization: "Integrated Pest Management (IPM)",
    region: "Central Plains Zone (Sample)",
    qualificationField: "[Qualification Field — Pending Phase 6 Verification]",
    organizationField: "[State Agronomy Advisory Center — Sample Entry]",
    contactField: "[Verified Phone / Email — Pending Phase 6]",
    availabilityNote: "Sample remote & field consultation",
    cropsCovered: ["Cotton", "Groundnut", "Sugarcane"],
    isSample: true,
  },
  {
    id: "sample-expert-4",
    displayLabel: "Cereal Crop Diagnostics Desk (Sample)",
    specialization: "Cereal & Grain Pathology",
    region: "Eastern Delta Zone (Sample)",
    qualificationField: "[Qualification Field — Pending Phase 6 Verification]",
    organizationField: "[Regional Rice & Grain Station — Sample Entry]",
    contactField: "[Verified Phone / Email — Pending Phase 6]",
    availabilityNote: "Sample consultation workflow",
    cropsCovered: ["Rice", "Maize", "Wheat"],
    isSample: true,
  },
  {
    id: "sample-expert-5",
    displayLabel: "Fiber & Oilseed Extension Advisor (Sample)",
    specialization: "Fiber & Oilseed Agronomy",
    region: "Western Dryland Zone (Sample)",
    qualificationField: "[Qualification Field — Pending Phase 6 Verification]",
    organizationField: "[Dryland Farming Extension Unit — Sample Entry]",
    contactField: "[Verified Phone / Email — Pending Phase 6]",
    availabilityNote: "Sample seasonal pest scouting support",
    cropsCovered: ["Cotton", "Groundnut"],
    isSample: true,
  },
];
