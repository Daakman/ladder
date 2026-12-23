/** Public read used by RSI's ship upgrade page. It does not change an account. */
export const RSI_UPGRADE_ENDPOINT =
  "https://robertsspaceindustries.com/pledge-store/api/upgrade/graphql";

export const RSI_SHIP_UPGRADES_PAGE =
  "https://robertsspaceindustries.com/en/pledge/ship-upgrade-ccu";

export const RSI_SHIP_QUERY = `query initShipUpgrade {
  ships {
    id
    name
    manufacturer { name }
    focus
    flyableStatus
    msrp
    medias { productThumbMediumAndSmall slideShow }
    skus { id title price available }
  }
}`;

export function rsiShipQueryBody(): string {
  return JSON.stringify([
    {
      operationName: "initShipUpgrade",
      variables: {},
      query: RSI_SHIP_QUERY,
    },
  ]);
}
