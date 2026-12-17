import config from "../ladder-origins.json";

/** Pages the hangar bridge may answer. Match patterns are these origins plus a path. */
export const LADDER_ORIGINS: readonly string[] = config.origins;

export function isLadderOrigin(origin: string): boolean {
  return LADDER_ORIGINS.includes(origin);
}

export function ladderContentMatches(): string[] {
  return LADDER_ORIGINS.map((origin) => `${origin}/*`);
}
