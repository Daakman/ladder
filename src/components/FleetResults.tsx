import type { ChainGoal } from "../domain/applyPlan";
import { fleetPoolReport, rungLabel, type FleetChain, type FleetPlan } from "../domain/fleetPlan";
import { formatUsd } from "../domain/money";
import { OFF_SALE_NOTE } from "../domain/sale";
import type { HangarPledge } from "../domain/types";

function hullLabel(chain: FleetChain): string {
  const text = formatUsd(chain.hullCost);
  return chain.hullEstimated ? `~${text} est.` : text;
}

export function FleetResults({
  result,
  pledges = [],
  goal = "new-money",
  useBuybacks = true,
}: {
  result: FleetPlan;
  pledges?: HangarPledge[];
  goal?: ChainGoal;
  useBuybacks?: boolean;
}) {
  const percent = result.savingsPercent === null ? "—" : `${result.savingsPercent}%`;
  const pool = fleetPoolReport(result.chains, pledges, useBuybacks);
  const leftover = pool.leftover;
  const hero = goal === "total" ? result.totalCost : result.newMoney;
  const other = goal === "total" ? result.newMoney : result.totalCost;
  const otherLabel = goal === "total" ? "New money" : "Total cost";
  return (
    <section className="card results" id="fleet-panel" aria-live="polite">
      <h2>Entire fleet</h2>
      <div className="hero-total-row cost-metrics">
        <div>
          <span>{goal === "total" ? "Total cost" : "New money"}</span>
          <strong className="mono hero-total" id={goal === "total" ? "fleet-total-cost" : "fleet-new-money"}>
            {formatUsd(hero)}
          </strong>
        </div>
        <p className="cost-secondary">
          <span className="mono">
            {otherLabel} {formatUsd(other)}
          </span>
          <span className="mono" id="fleet-total-savings">
            Total savings {formatUsd(result.savings)} ({percent})
          </span>
          <span className="mono">Retail {formatUsd(result.retail)}</span>
        </p>
      </div>
      <p className="hint">
        Used {pool.used} pledges · {leftover.length} left
        {leftover.length ? `: ${leftover.map((pledge) => `${pledge.shipName} · ${pledge.name}${pledge.inBuyback ? " (Buy-back)" : ""}`).slice(0, 6).join(", ")}` : ""}
      </p>
      {result.chains.length === 0 && result.missed.length === 0 ? <p className="empty">Add a target ship.</p> : null}
      {result.chains.map((chain) => (
        <details key={chain.id} className="joint-chain" open>
          <summary>
            {chain.startName} → {chain.targetName}
            <span className={`badge ${chain.startSource === "buy-back" ? "buyback" : chain.startSource === "hangar" ? "owned" : "standard"}`}>
              {chain.startSource === "catalog" ? "New purchase" : chain.startSource === "buy-back" ? "Buy-back" : "Hangar"}
            </span>
            <span className="mono">{formatUsd(chain.totalCost)}</span>
          </summary>
          <p className="meta">Start {hullLabel(chain)}</p>
          {chain.offSale ? <p className="hint">{OFF_SALE_NOTE}</p> : null}
          <ol className="ladder">
            <li className="rung start">
              <span className="rung-mark" />
              <div>
                <strong>Start hull</strong>
                {chain.startSource === "buy-back" ? <span className="badge buyback">Buy-back</span> : null}
                <p>{chain.startName}</p>
              </div>
            </li>
            {chain.steps.map((step, index) => (
              <li key={`${chain.id}-${index}`} className={`rung ${step.kind}`}>
                <span className="rung-mark" />
                <div>
                  <strong>{rungLabel(step.kind)}</strong>
                  <p>
                    {step.fromName} → {step.toName} · <span className="mono">{formatUsd(step.cost)}</span>
                  </p>
                </div>
              </li>
            ))}
            <li className="rung target">
              <span className="rung-mark" />
              <div>
                <strong>Target hull</strong>
                <p>{chain.targetName}</p>
              </div>
            </li>
          </ol>
        </details>
      ))}
      {result.missed.length > 0 ? (
        <ul className="warnings">
          {result.missed.map((miss) => (
            <li key={miss.id}>{miss.note}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
