import type { ChainGoal } from "../domain/applyPlan";
import { stepOrigin, type FleetChain, type FleetPlan } from "../domain/fleetPlan";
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
}: {
  result: FleetPlan;
  pledges?: HangarPledge[];
  goal?: ChainGoal;
}) {
  const percent = result.savingsPercent === null ? "—" : `${result.savingsPercent}%`;
  const used = new Set(result.chains.map((chain) => chain.pledgeId).filter((id): id is string => Boolean(id)));
  const eligible = pledges.filter((pledge) => pledge.ccuEligible !== false && pledge.shipId);
  const leftover = eligible.filter((pledge) => !used.has(pledge.id));
  const hero = goal === "total" ? result.totalCost : result.newMoney;
  return (
    <section className="card results" id="fleet-panel" aria-live="polite">
      <h2>Entire fleet</h2>
      <div className="hero-total-row">
        <div>
          <span>{goal === "total" ? "Total cost" : "New money"}</span>
          <strong className="mono hero-total">{formatUsd(hero)}</strong>
        </div>
        <p className="hint">
          Retail {formatUsd(result.retail)} · Savings {formatUsd(result.savings)} ({percent}) · Buy-back {formatUsd(result.credit)}
        </p>
      </div>
      <p className="hint">
        Used {used.size} pledges · {leftover.length} left
        {leftover.length ? `: ${leftover.map((pledge) => `${pledge.shipName}${pledge.inBuyback ? " (Buy-back)" : ""}`).slice(0, 6).join(", ")}` : ""}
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
                <p>{chain.startName}</p>
              </div>
            </li>
            {chain.steps.map((step, index) => (
              <li key={`${chain.id}-${index}`} className={`rung ${step.kind}`}>
                <span className="rung-mark" />
                <div>
                  <strong>
                    {stepOrigin(step.kind)}
                    {step.kind === "buyback" ? " · Buy-back" : ""}
                  </strong>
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
