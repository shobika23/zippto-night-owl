const CITY_ALIASES: Record<string, string> = {
  // Bengaluru
  bengaluru: "Bengaluru",
  bangalore: "Bengaluru",
  bangaluru: "Bengaluru",
  bengalooru: "Bengaluru",
  blr: "Bengaluru",
  blore: "Bengaluru",
  "b'luru": "Bengaluru",
  bengalore: "Bengaluru",
  banglore: "Bengaluru",
  "bengaluru urban": "Bengaluru",
  // Mumbai
  mumbai: "Mumbai",
  bombay: "Mumbai",
  mum: "Mumbai",
  bom: "Mumbai",
  mumbay: "Mumbai",
  "mumbai city": "Mumbai",
  "mumbai suburban": "Mumbai",
  // Navi Mumbai & Thane
  "navi mumbai": "Navi Mumbai",
  navimumbai: "Navi Mumbai",
  thane: "Thane",
  // Delhi / NCR
  delhi: "Delhi",
  "new delhi": "Delhi",
  newdelhi: "Delhi",
  del: "Delhi",
  ncr: "Delhi",
  "delhi ncr": "Delhi",
  "delhi-ncr": "Delhi",
  dilli: "Delhi",
  // Gurgaon / Gurugram
  gurgaon: "Gurugram",
  gurugram: "Gurugram",
  ggn: "Gurugram",
  // Noida
  noida: "Noida",
  "greater noida": "Greater Noida",
  // Hyderabad
  hyderabad: "Hyderabad",
  hyderbad: "Hyderabad",
  hyd: "Hyderabad",
  hydrabad: "Hyderabad",
  secunderabad: "Hyderabad",
  // Chennai
  chennai: "Chennai",
  madras: "Chennai",
  che: "Chennai",
  chn: "Chennai",
  maa: "Chennai",
  // Pune
  pune: "Pune",
  poona: "Pune",
  pnq: "Pune",
  // Kolkata
  kolkata: "Kolkata",
  calcutta: "Kolkata",
  kol: "Kolkata",
  ccu: "Kolkata",
  // Ahmedabad
  ahmedabad: "Ahmedabad",
  ahmd: "Ahmedabad",
  amdavad: "Ahmedabad",
  amd: "Ahmedabad",
  // Jaipur
  jaipur: "Jaipur",
  jpr: "Jaipur",
  // Kochi
  kochi: "Kochi",
  cochin: "Kochi",
  cok: "Kochi",
  // Chandigarh
  chandigarh: "Chandigarh",
  chd: "Chandigarh",
  // Lucknow
  lucknow: "Lucknow",
  lko: "Lucknow",
  // Indore
  indore: "Indore",
  idr: "Indore",
  // Surat
  surat: "Surat",
  // Coimbatore
  coimbatore: "Coimbatore",
  // Nagpur
  nagpur: "Nagpur",
  // Bhopal
  bhopal: "Bhopal",
  // Visakhapatnam
  visakhapatnam: "Visakhapatnam",
  vizag: "Visakhapatnam",
  // Vadodara
  vadodara: "Vadodara",
  baroda: "Vadodara",
};

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function normalizeCityName(raw: string): {
  canonical: string;
  rule: string;
  changed: boolean;
} {
  const original = raw ?? "";
  const cleaned = original
    .trim()
    .replace(/[.,;:'"`]+$/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return { canonical: "Unknown", rule: "empty_fallback", changed: original !== "Unknown" };
  }

  const key = cleaned.toLowerCase();
  const alias = CITY_ALIASES[key];
  if (alias) {
    return {
      canonical: alias,
      rule: alias.toLowerCase() === key ? "whitespace_case" : "alias_dictionary",
      changed: original !== alias,
    };
  }

  // Fuzzy prefix/stripped-vowel check for typos like "Bangalor", "Mumba", "Hyderabd"
  const compact = key.replace(/[^a-z]/g, "");
  const aliasCompact = CITY_ALIASES[compact];
  if (aliasCompact) {
    return {
      canonical: aliasCompact,
      rule: "compact_alias",
      changed: original !== aliasCompact,
    };
  }

  if (compact.length >= 4) {
    if (compact.startsWith("bengal") || compact.startsWith("bangal")) {
      return { canonical: "Bengaluru", rule: "fuzzy_prefix", changed: original !== "Bengaluru" };
    }
    if (compact.startsWith("hyder") || compact.startsWith("hydr")) {
      return { canonical: "Hyderabad", rule: "fuzzy_prefix", changed: original !== "Hyderabad" };
    }
    if (compact.startsWith("mumb") || compact.startsWith("bomb")) {
      return { canonical: "Mumbai", rule: "fuzzy_prefix", changed: original !== "Mumbai" };
    }
    if (compact.startsWith("chenn") || compact.startsWith("madr")) {
      return { canonical: "Chennai", rule: "fuzzy_prefix", changed: original !== "Chennai" };
    }
    if (compact.startsWith("kolk") || compact.startsWith("calc")) {
      return { canonical: "Kolkata", rule: "fuzzy_prefix", changed: original !== "Kolkata" };
    }
    if (compact.startsWith("ahmed") || compact.startsWith("ahmad")) {
      return { canonical: "Ahmedabad", rule: "fuzzy_prefix", changed: original !== "Ahmedabad" };
    }
  }

  const titled = toTitleCase(cleaned);
  return {
    canonical: titled,
    rule: original === titled ? "exact_clean" : "title_case",
    changed: original !== titled,
  };
}
