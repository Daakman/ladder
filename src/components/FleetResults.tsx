import { stepOrigin, type FleetChain, type FleetPlan } from "../domain/fleetPlan";
import { formatUsd } from "../domain/money";

function hullLabel(chain: FleetChain): string {
  const text = formatUsd(chain.hullCost);
  return chain.hullEstimated ? `~${text} est.` : text;
}
import { OFF_SALE_NOTE } from "../domain/sale";

export function FleetResults({ result }: { result: FleetPlan }) {
  const percent = result.savingsPercent === null ? "—" : `${result.savingsPercent}%`;
  return (
    <section className="card results" id="fleet-panel" aria-live="polite">
      <h2>Entire fleet</h2>
      {result.chains.length === 0 && result.missed.length === 0 ? <p className="empty">Add a target ship.</p> : null}
      <div className="totals fleet-totals">
        <div>
          <span>Total retail</span>
          <strong className="mono">{formatUsd(result.retail)}</strong>
        </div>
        <div>
          <span>Total cost</span>
          <strong className="mono">{formatUsd(result.totalCost)}</strong>
        </div>
        <div>
          <span>New money</span>
          <strong className="mono">{formatUsd(result.newMoney)}</strong>
        </div>
        <div>
          <span>Buy-back credit</span>
          <strong className="mono">{formatUsd(result.credit)}</strong>
        </div>
        <div>
          <span>Savings</span>
          <strong className="mono">{formatUsd(result.savings)}</strong>
        </div>
        <div>
          <span>Savings %</span>
          <strong className="mono">{percent}</strong>
        </div>
      </div>
      {result.chains.map((chain) => (
        <article key={chain.id} className="joint-chain">
          <h3>
            {chain.startName} → {chain.targetName}
          </h3>
          <p className="meta">
            <span className={`badge ${chain.startSource === "buy-back" ? "buyback" : chain.startSource === "hangar" ? "owned" : "standard"}`}>
              {chain.startSource === "catalog" ? "New purchase" : chain.startSource === "buy-back" ? "Buy-back" : "Hangar"}
            </span>
            <span className="mono">{formatUsd(chain.totalCost)}</span>
            <span className="mono">Start {hullLabel(chain)}</span>
          </p>
          {chain.offSale ? <p className="hint">{OFF_SALE_NOTE}</p> : null}
          <ol className="steps">
            {chain.steps.map((step, index) => (
              <li key={`${chain.id}-${index}`}>
                <span className="index">{index + 1}</span>
                <div>
                  <p className="hop">
                    {step.fromName} → {step.toName}
                  </p>
                  <p className="meta">
                    <span className={`badge ${step.kind}`}>{stepOrigin(step.kind)}</span>
                  </p>
                </div>
                <span className="mono cost">{formatUsd(step.cost)}</span>
              </li>
            ))}
          </ol>
        </article>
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
