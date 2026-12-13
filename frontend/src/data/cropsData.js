export const DEMONSTRATION_CROPS = [
  {
    id: "rice",
    name: "Rice",
    scientificName: "Oryza sativa",
    season: "Kharif / Wet & Dry Season",
    shortSummary:
      "Staple wetland and irrigated cereal crop vulnerable to stem borers, planthoppers, and leaf folders across vegetative and panicle stages.",
    scoutingFocus:
      "Inspect tiller bases near the waterline for planthoppers and check central whorls for deadhearts every 7 days.",
    commonPestIds: ["yellow-stem-borer", "brown-planthopper", "fall-armyworm"],
    ipmChecklist: [
      "Use resistant or locally recommended certified seed varieties",
      "Maintain balanced nitrogen levels to avoid succulent hopper-prone growth",
      "Preserve field spiders and mirid bugs by avoiding unnecessary early sprays",
    ],
    isDemo: true,
  },
  {
    id: "wheat",
    name: "Wheat",
    scientificName: "Triticum aestivum",
    season: "Rabi / Cool Season",
    shortSummary:
      "Cool-season grain crop where sucking pests like wheat aphids and foliar stress typically appear during heading and milk stages.",
    scoutingFocus:
      "Walk field borders during flag-leaf emergence and inspect earheads for aphid clusters and beneficial ladybird beetles.",
    commonPestIds: ["wheat-aphid", "aphids"],
    ipmChecklist: [
      "Timely sowing avoids late-season aphid population surges",
      "Monitor natural predator-to-aphid ratio before considering intervention",
      "Ensure uniform irrigation and crop nutrition for stronger plant tolerance",
    ],
    isDemo: true,
  },
  {
    id: "cotton",
    name: "Cotton",
    scientificName: "Gossypium hirsutum",
    season: "Kharif / Warm Season",
    shortSummary:
      "High-value fiber crop challenged by an early sucking-pest complex (whiteflies, aphids, thrips) followed by bollworms during flowering.",
    scoutingFocus:
      "Examine leaf undersides for whiteflies and aphids early, then inspect squares and bolls for circular entry holes.",
    commonPestIds: ["whitefly", "aphids", "chilli-thrips", "tomato-fruit-borer"],
    ipmChecklist: [
      "Install yellow sticky traps for whitefly monitoring",
      "Avoid tank-mixing unnecessary insecticides that trigger secondary pest outbreaks",
      "Follow crop termination and stalk destruction after final picking",
    ],
    isDemo: true,
  },
  {
    id: "maize",
    name: "Maize",
    scientificName: "Zea mays",
    season: "Kharif & Rabi",
    shortSummary:
      "Versatile cereal crop most susceptible to whorl-feeding caterpillars such as fall armyworm during the first 45 days after emergence.",
    scoutingFocus:
      "Open central leaf whorls gently to spot window-pane feeding and fresh sawdust-like frass in young plants.",
    commonPestIds: ["fall-armyworm", "tomato-fruit-borer", "wheat-aphid"],
    ipmChecklist: [
      "Practice early sowing and intercropping with legumes such as cowpea",
      "Scout 20 consecutive plants across 5 spots in the field weekly",
      "Preserve natural egg parasitoids and earwig predators in whorls",
    ],
    isDemo: true,
  },
  {
    id: "tomato",
    name: "Tomato",
    scientificName: "Solanum lycopersicum",
    season: "Year-round / Mild Climate",
    shortSummary:
      "Popular vegetable crop requiring close scouting for sap-sucking virus vectors (whiteflies, aphids) and fruit-boring larvae.",
    scoutingFocus:
      "Check underside of upper leaves for whiteflies, curled shoots for aphids, and developing green fruits for bore holes.",
    commonPestIds: ["tomato-fruit-borer", "whitefly", "aphids", "chilli-thrips"],
    ipmChecklist: [
      "Raise healthy seedlings inside insect-proof net nurseries",
      "Plant marigold trap rows and install pheromone traps for fruit borers",
      "Remove and dispose of virus-symptomatic or bored fruits away from the field",
    ],
    isDemo: true,
  },
  {
    id: "chilli",
    name: "Chilli",
    scientificName: "Capsicum annuum",
    season: "Kharif & Summer",
    shortSummary:
      "Spice and vegetable crop highly sensitive to leaf-curling sucking pests—especially thrips, aphids, and whiteflies.",
    scoutingFocus:
      "Watch for upward leaf curling caused by thrips vs. downward curling and mosaic mottling associated with mites or viral vectors.",
    commonPestIds: ["chilli-thrips", "aphids", "whitefly", "tomato-fruit-borer"],
    ipmChecklist: [
      "Alternate crop families and avoid planting next to older solanaceous fields",
      "Use blue and yellow sticky traps for early pest detection",
      "Apply balanced nutrition and avoid drought stress, which worsens thrips damage",
    ],
    isDemo: true,
  },
  {
    id: "groundnut",
    name: "Groundnut",
    scientificName: "Arachis hypogaea",
    season: "Kharif & Post-Rainy",
    shortSummary:
      "Oilseed legume affected by foliar leaf miners and sap-sucking aphids, especially during intermittent dry periods.",
    scoutingFocus:
      "Check young leaflets for blistered mines or webbed leaves and inspect growing tips for aphid colonies.",
    commonPestIds: ["groundnut-leaf-miner", "aphids", "chilli-thrips"],
    ipmChecklist: [
      "Rotate groundnut with cereal crops like maize or millet",
      "Sow on time to align peak pod development with lower pest pressure",
      "Keep field bunds free of volunteer hosts between seasons",
    ],
    isDemo: true,
  },
  {
    id: "sugarcane",
    name: "Sugarcane",
    scientificName: "Saccharum officinarum",
    season: "Annual / Perennial",
    shortSummary:
      "Long-duration tropical crop exposed to shoot and stem borers during formative tillering and internode elongation stages.",
    scoutingFocus:
      "Check young shoots 30–60 days after planting for dried central deadhearts and lower stem bore holes.",
    commonPestIds: ["sugarcane-early-shoot-borer", "fall-armyworm"],
    ipmChecklist: [
      "Select pest-free setts from healthy nursery plots",
      "Use trash mulching between rows to suppress early shoot borer incidence",
      "Perform timely light earthing-up and remove deadheart shoots early",
    ],
    isDemo: true,
  },
];
