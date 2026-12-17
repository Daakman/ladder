# Ladder

A planner for Star Citizen CCU chains. It runs in your browser. It does not ask for an RSI password, and it is not affiliated with Roberts Space Industries or Cloud Imperium Games.

## Run

```bash
npm install
npm test
npm run dev
```

Open http://127.0.0.1:5173. Pick the ship you have and the ship you want. Ladder shows the cheapest chain, what each step costs, and the straight CCU (the target's price minus the ship's price).

CCUs you already own count as $0 unless you choose to count the price you paid. Warbond editions from the RSI catalog are included. Add any other sale CCU under "CCUs you can buy."

## Prices

On each visit Ladder asks `/api/live-prices` once. That route runs on the dev server and on the hosted app, reads the public RSI ship-upgrade catalog, and does not run in the browser. The page shows **prices as of** that time. **Refresh prices** asks again, at most every 15 seconds. If RSI does not answer, the page says so and uses the last prices saved in this browser, then the copy in `data/ships.json`.

Update that copy:

```bash
npm run refresh-ships
```

Prices in the file are integer US cents. RSI's `msrp` is already cents.

## Hangar extension

The extension reads My Hangar while you are signed in. It never clicks Apply, melt, gift, or buy, and it never sees your password.

In Ladder, open **Extension help** or the not-installed note and choose **Download extension**. Unzip it, open `chrome://extensions`, turn on Developer mode, and choose **Load unpacked** on the unzipped folder. To update, replace that folder's contents and click reload on the extension card. Stay signed in at https://robertsspaceindustries.com in that browser, then click **Sync hangar**. You do not have to open My Hangar.

If you are working in this repository, `npm run build` packs that same zip. `npm run build:extension` rebuilds the extension files first.

On https://ladder.apps.grok.bot, Sync hangar asks the extension to read My Hangar and the separate buy-back page with the browser session you already have. Ladder does not see your RSI password, and the Ladder server does not sign in. The bridge answers only that origin, listed in `extension/ladder-origins.json`. The local dev server at http://127.0.0.1:5173 is for the web app; the shipped extension does not answer it.

A sync shows three counts: ships in the hangar (the hull the pledge has now), standalone CCUs, and buy-backs. Buy-backs stay out of the plan until you include them. A buy-back CCU then costs the buy-back price shown on that page.

Copy JSON or Download JSON on the RSI page, or paste JSON in Ladder, still works if you prefer a file.

You can paste JSON instead. Amounts in that file are US cents:

```json
{"pledges":[{"ship":"Aurora Mk I MR","name":"Aurora"}],"upgrades":[{"from":"Aurora Mk I MR","to":"300i","paid":2500}]}
```

The apply plan names which pledge to upgrade, which owned CCU to apply, and which CCU you still have to buy. If several pledges could start the chain, Ladder picks the one that needs the least new money.

## Tests

`npm test` covers chain search, apply order, and the hangar parser. The parser reads `fixtures/rsi-pledges-native.html` and `fixtures/rsi-buyback-native.html`, fabricated pages with no personal data. `fixtures/synthetic/hangar.json` is an invented hangar for the planner tests.

A chain uses a ship's current upgrade value, its standard price, not the melt value of the pledge. Only SKUs whose title says Warbond and whose price is below that standard price are treated as warbond CCUs. Add any other discount as a CCU you can buy. Custom CCUs, owned CCUs, and an imported hangar stay in this browser.
