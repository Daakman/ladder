import { normalizeName } from "./shipMatch";

export type OfficialPack = {
  /** Names RSI has used for this pledge, after light cleanup. */
  titles: string[];
  /** Public store ship names. Import matches them to the price catalog. */
  ships: string[];
  /** Official package price in cents, used when RSI omits the buy-back price. */
  retail: number;
};

/**
 * Public RSI store packs whose hangar card lists only "N ships" .
 * Ship lists and prices are the published package contents, not a private hangar.
 */
const PACKS: OfficialPack[] = [
  {
    titles: ["UEE Exploration 2948 Pack", "UEE Exploration 2948"],
    ships: ["Terrapin", "Carrack", "Freelancer DUR", "Dragonfly Black", "Cyclone RN"],
    retail: 69500,
  },
  {
    titles: ["UEE Exploration 2950", "UEE Exploration 2950 Pack"],
    ships: ["Carrack Expedition", "C8X Pisces Expedition", "Cyclone RN", "Terrapin", "Dragonfly Black", "Freelancer DUR"],
    retail: 110000,
  },
  {
    titles: ["Scoundrel Pack"],
    ships: ["Caterpillar", "Mercury Star Runner", "Cutlass Black", "Hawk", "Dragonfly Black", "Ranger CV"],
    retail: 69500,
  },
  {
    titles: ["Entrepreneur Pack"],
    ships: ["Prospector", "Vulcan", "Vulture", "Hull B", "Ursa"],
    retail: 60000,
  },
  {
    titles: ["Industrial Pack"],
    ships: ["Apollo Triage", "MOLE", "Prospector", "Reclaimer", "ROC", "SRV", "Starfarer Gemini", "Vulture"],
    retail: 160000,
  },
  {
    titles: ["Drake Loot and Scoot Deluxe Package", "Drake Loot and Scoot Deluxe"],
    ships: ["Cutlass Black", "Dragonfly Yellowjacket"],
    retail: 15500,
  },
  {
    titles: ["Talon Flyable Twin Pack", "Talon Twin Pack"],
    ships: ["Talon", "Talon Shrike"],
    retail: 23000,
  },
  {
    titles: ["Starlancer Twin Pack"],
    ships: ["Starlancer MAX", "Starlancer TAC"],
    retail: 0,
  },
  {
    titles: ["Pulse with Freelancer MIS"],
    ships: ["Pulse", "Freelancer MIS"],
    retail: 0,
  },
  {
    titles: ["Ursa Adventure Pack"],
    ships: ["Constellation Aquila", "Ursa Medivac"],
    retail: 0,
  },
  {
    titles: ["Fortuna Legends Pack"],
    ships: ["Constellation Phoenix Emerald", "Ursa Rover Fortuna", "P-72 Archimedes Emerald", "Cyclone MT"],
    retail: 0,
  },
  {
    titles: ["Mirai Complete Pack 2953", "Mirai Complete Pack"],
    ships: ["Razor", "Razor EX", "Razor LX", "Fury", "Fury MX", "Fury LX"],
    retail: 0,
  },
  {
    titles: ["Anvil Swarm Pack"],
    ships: ["Legionnaire", "Arrow", "Hawk"],
    retail: 0,
  },
  {
    titles: ["Dual Enforcers Pack"],
    ships: ["Scorpius", "Mantis"],
    retail: 0,
  },
  {
    titles: ["Swords of Fortitude"],
    ships: ["Ares Inferno", "Ares Ion"],
    retail: 0,
  },
  {
    titles: ["Roc & Brawl Pack", "ROC and Brawl Pack"],
    ships: ["Cutlass Black", "ROC"],
    retail: 0,
  },
  {
    titles: ["Frontier Choppers Pack"],
    ships: ["Mercury Star Runner", "Avenger Warlock", "SRV", "Buccaneer", "Vulture"],
    retail: 69500,
  },
  {
    titles: ["Scourge Pack"],
    ships: ["Corsair", "Cutlass Black", "Buccaneer", "Vulture", "Dragonfly Black"],
    retail: 52000,
  },
  {
    titles: ["Aegis Wrecking Crew Pack", "Aegis Wrecking crew Pack LTI"],
    ships: ["Vulcan", "Reclaimer", "Avenger Warlock", "Eclipse", "Avenger Titan"],
    retail: 95000,
  },
  {
    titles: ["Sons of Centauri Pack", "Sons of Centauri Pack Warbond"],
    ships: ["Ranger TR", "Ranger CV", "Ranger RC"],
    retail: 8500,
  },
];

const BY_TITLE = new Map<string, OfficialPack>();
for (const pack of PACKS) {
  for (const title of pack.titles) {
    BY_TITLE.set(normalizeName(title), pack);
    BY_TITLE.set(packTitleKey(title), pack);
  }
}

/** Drop store-listing words so "Packs - Foo - Warbond - IAE 2954" matches "Foo". */
export function packTitleKey(title: string): string {
  let key = normalizeName(title);
  for (let pass = 0; pass < 4; pass += 1) {
    const next = key
      .replace(/^(?:packs|pack|combo pack|combo)\s+/, "")
      .replace(/\s+(?:warbond|ilw|iae|lti|digital|package)$/g, "")
      .replace(/\s+10 year(?:\s+\d{4})?$/g, "")
      .replace(/\s+\d{4}$/g, "")
      .trim();
    if (next === key) break;
    key = next;
  }
  return key;
}

/** Official pack for a pledge title, or null when the name is not in the public list. */
export function findOfficialPack(title: string): OfficialPack | null {
  const key = packTitleKey(title);
  return BY_TITLE.get(key) ?? BY_TITLE.get(normalizeName(title)) ?? null;
}
