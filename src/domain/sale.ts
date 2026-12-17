/** Flyable ships, and ships with no status recorded, are treated as on sale. Concept and production ships are a future or gap CCU. */
export function shipForSale(ship: { status: string | null }): boolean {
  if (!ship.status) return true;
  return ship.status === "Flyable";
}

export const OFF_SALE_NOTE = "Not currently on sale. The plan still includes the chain, including any gap CCU.";
