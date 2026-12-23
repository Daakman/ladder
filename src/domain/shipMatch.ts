import type { Ship } from "./types";

/**
 * Hangar names RSI still prints, matched after normalizeName. Every target is
 * a current catalog name. Manufacturer prefixes, "Starlifter", and module
 * suffixes are handled in derivedKeys so this table stays the odd cases.
 */
const ALIASES: Record<string, string> = {
  "aurora cl": "Aurora Mk I CL",
  "aurora es": "Aurora Mk I ES",
  "aurora ln": "Aurora Mk I LN",
  "aurora lx": "Aurora Mk I LX",
  "aurora mr": "Aurora Mk I MR",
  "c8x pisces": "C8X Pisces Expedition",
  "c8x pisces expedition bis": "C8X Pisces Expedition",
  "constellation andromeda": "Constellation Mk IV Andromeda",
  "constellation aquila": "Constellation Mk IV Aquila",
  "constellation phoenix": "Constellation Mk IV Phoenix",
  "constellation phoenix emerald": "Constellation Mk IV Phoenix",
  "constellation taurus": "Constellation Mk IV Taurus",
  "f7c hornet": "F7C Hornet Mk I",
  "f7c hornet wildfire": "F7C Hornet Wildfire Mk I",
  "f7c m super hornet": "F7C-M Super Hornet Mk I",
  "f7c m super hornet heartseeker": "F7C-M Super Hornet Heartseeker Mk I",
  "mercury star runner": "Mercury",
  "ursa rover": "Ursa",
  "origin g12": "G12",
  "crusader ares inferno": "Ares Inferno",
  "crusader ares ion": "Ares Ion",
  "banu defender": "Defender",
  "cnou nomad": "Nomad",
  "f7c r hornet tracker": "F7C-R Hornet Tracker Mk I",
  "f7c s hornet ghost": "F7C-S Hornet Ghost Mk I",
  "hercules starlifter m2": "M2 Hercules",
  "hercules starlifter a2": "A2 Hercules",
  "hercules starlifter c2": "C2 Hercules",
  "m2 hercules starlifter": "M2 Hercules",
  "a2 hercules starlifter": "A2 Hercules",
  "c2 hercules starlifter": "C2 Hercules",
  "nova tank": "Nova",
  "600i exploration module": "600i Explorer",
  "600i touring module": "600i Touring",
  "600i exploration": "600i Explorer",
  "600i touring": "600i Touring",
  "x1 velocity": "X1 Velocity",
  "retaliator base": "Retaliator",
  "retaliator bomber": "Retaliator",
  "rsi perseus": "Perseus",
};

/** RSI wording from the live hangar. Keys are stored after normalizeName. */
const RAW_ALIASES: Array<[string, string]> = [
  ["Reliant Mako - News Van", "Reliant Mako"],
  ["F7C-M Hornet Heartseeker Mk I", "F7C-M Super Hornet Heartseeker Mk I"],
  ["Reliant Kore - Mini Hauler", "Reliant Kore"],
  ["325a Fighter", "325a"],
  ["Ursa Rover Fortuna", "Ursa Fortuna"],
  ["Vanduul Glaive", "Glaive"],
  ["315p Explorer", "315p"],
  ["HM6 Spartan", "Spartan"],
  ["HM6 Centurion", "Centurion"],
  ["HM6 Ballista", "Ballista"],
];
for (const [from, to] of RAW_ALIASES) ALIASES[normalizeName(from)] = to;

const MANUFACTURERS = [
  "roberts space industries",
  "musashi industrial and starflight concern",
  "origin jumpworks",
  "anvil aerospace",
  "aegis dynamics",
  "drake interplanetary",
  "crusader industries",
  "consolidated outland",
  "argo astronautics",
  "tumbril land systems",
  "greycat industrial",
  "kruger intergalactic",
  "gatac manufacture",
  "origin",
  "anvil",
  "aegis",
  "drake",
  "misc",
  "crusader",
  "cnou",
  "argo",
  "banu",
  "esperia",
  "kruger",
  "mirai",
  "gatac",
  "tumbril",
  "greycat",
  "rsi",
];

const FACTIONS = ["vanduul", "banu", "tevarin", "xi an", "xian"];
const ROLE_WORDS = ["fighter", "explorer", "rover", "tank", "hauler", "bomber", "interceptor", "racer", "touring", "gunship", "dropship", "starter", "transport", "freight", "miner", "mining"];
const ROMAN = ["", "i", "ii", "iii", "iv", "v"];

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bmk\s*([1-5])\b/g, (_, digit: string) => `mk ${ROMAN[Number(digit)] ?? digit}`)
    .trim()
    .replace(/\s+/g, " ");
}

function stripManufacturer(key: string): string {
  for (const name of MANUFACTURERS) {
    if (key.startsWith(`${name} `)) return key.slice(name.length + 1);
  }
  return key;
}

function stripListing(key: string): string {
  return key.replace(/^(?:standalone ships?|game packages?|packages?|packs?|warbonds?|pledges?|ship upgrades?|upgrades?|add ons?)\s+/, "");
}

/** Extra lookup keys for one normalized hangar name. Each is tried on its own. */
function derivedKeys(key: string): string[] {
  const keys: string[] = [];
  const push = (value: string) => {
    const next = value.replace(/\s+/g, " ").trim();
    if (next && next !== key) keys.push(next);
  };
  push(stripManufacturer(key));
  push(stripListing(key));
  if (key.startsWith("hm6 ")) push(key.slice(4));
  push(key.replace(/ plus .+ paint$/, ""));
  push(key.replace(/ (?:base|bis|upgraded|tank|bomber)$/, ""));
  push(key.replace(/ exploration module$/, " explorer").replace(/ touring module$/, " touring"));
  push(key.replace(/ exploration$/, " explorer"));
  push(key.replace(/\bstarlifter\b/g, ""));
  const model = key.match(/\b([acm])2\b/);
  if (model && /\bhercules\b/.test(key)) push(`${model[1]}2 hercules`);
  return keys;
}

function stripFaction(key: string): string {
  for (const name of FACTIONS) {
    if (key.startsWith(`${name} `)) return key.slice(name.length + 1);
  }
  return key;
}

function withoutRole(key: string): string[] {
  const keys: string[] = [];
  for (const role of ROLE_WORDS) {
    if (key.endsWith(` ${role}`)) keys.push(key.slice(0, -role.length).trim());
    else if (key.includes(` ${role} `)) keys.push(key.replace(` ${role} `, " ").replace(/\s+/g, " ").trim());
  }
  return keys;
}

/** Catalog ships whose name is the key, or starts with it. Used only when the set has one ship. */
function catalogHits(key: string, ships: Ship[]): Ship[] {
  if (key.length < 2) return [];
  const exact = ships.filter((ship) => normalizeName(ship.name) === key);
  if (exact.length > 0) return exact;
  return ships.filter((ship) => normalizeName(ship.name).startsWith(`${key} `));
}

/**
 * One edit at a time: drop a " - descriptor", a role word, or a leading
 * manufacturer or faction. Accept only when every edit that matches agrees
 * on the same single catalog ship.
 */
function conservativeMatch(input: string, ships: Ship[]): Ship | null {
  const keys = new Set<string>();
  const dash = input.split(/\s+[-–—]\s+/);
  if (dash.length > 1 && dash[0]?.trim()) keys.add(normalizeName(dash[0]));
  const key = normalizeName(input);
  keys.add(stripManufacturer(key));
  keys.add(stripFaction(key));
  for (const shorter of withoutRole(key)) keys.add(shorter);
  keys.delete(key);
  keys.delete("");
  const hits = new Map<string, Ship>();
  const consider = (found: Ship[]) => {
    if (found.length !== 1) return;
    hits.set(found[0].id, found[0]);
  };
  consider(catalogHits(key, ships));
  for (const candidate of keys) consider(catalogHits(candidate, ships));
  if (hits.size !== 1) return null;
  return [...hits.values()][0] ?? null;
}

/** Longest catalog ship written as a whole phrase inside text. */
export function longestCatalogShip(text: string, ships: Ship[]): Ship | null {
  const hay = ` ${normalizeName(text)} `;
  let best: Ship | null = null;
  let bestLen = 0;
  for (const ship of ships) {
    const key = normalizeName(ship.name);
    if (key.length < 3 || !hay.includes(` ${key} `)) continue;
    if (key.length > bestLen) {
      best = ship;
      bestLen = key.length;
    }
  }
  return best;
}

/** Use the catalog hull when the short name is only its first word. */
export function preferLongerHull(shortName: string, title: string, ships: Ship[]): Ship | null {
  const named = shortName ? matchShip(shortName, ships) : null;
  const fromTitle = longestCatalogShip(title, ships);
  if (!fromTitle) return named;
  const full = normalizeName(fromTitle.name);
  const short = normalizeName(named?.name ?? shortName);
  if (short && full.startsWith(`${short} `)) return fromTitle;
  return named;
}

export function matchShip(input: string, ships: Ship[]): Ship | null {
  const byName = new Map(ships.map((ship) => [normalizeName(ship.name), ship]));
  const seen = new Set<string>();
  const pending = [normalizeName(input)];
  while (pending.length) {
    const key = pending.shift();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const direct = byName.get(key);
    if (direct) return direct;
    const alias = ALIASES[key];
    if (alias) pending.push(normalizeName(alias));
    pending.push(...derivedKeys(key));
  }
  return conservativeMatch(input, ships);
}

export const shipAliases = ALIASES;
