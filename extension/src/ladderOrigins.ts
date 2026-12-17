import config from "../ladder-origins.json";

declare const __LADDER_DEV_ORIGINS__: readonly string[] | undefined;

/** Extra origins injected only by `npm run build:ext:dev`. Production builds define this as an empty list. */
const devOrigins: readonly string[] =
  typeof __LADDER_DEV_ORIGINS__ === "undefined" || !__LADDER_DEV_ORIGINS__ ? [] : __LADDER_DEV_ORIGINS__;

/** Pages the hangar bridge may answer. Match patterns are these origins plus a path. */
export const LADDER_ORIGINS: readonly string[] = [...config.origins, ...devOrigins];

export function isLadderOrigin(origin: string): boolean {
  return LADDER_ORIGINS.includes(origin);
}

export function ladderContentMatches(): string[] {
  return LADDER_ORIGINS.map((origin) => `${origin}/*`);
}
