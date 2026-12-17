import { formatUsd } from "../domain/money";
import type { JointPlan } from "../domain/jointPlan";
import type { Ship } from "../domain/types";

export function JointResults({ result, ships }: { result: JointPlan; ships: Ship[] }) {
  const nameOf = (id: string | null) => ships.find((ship) => ship.id === id)?.name ?? "That ship";
  return (
    <section className="card results" id="joint-panel" aria-live="polite">
      <h2>Whole hangar</h2>
      <p className="hint" id="joint-method">
        {result.method}
      </p>
      {result.chains.length === 0 && result.missed.length === 0 ? <p className="empty">Add a target ship.</p> : null}
      <div className="totals">
        <div>
          <span>New spend</span>
          <strong className="mono">{formatUsd(result.spend)}</strong>
        </div>
        <div>
          <span>Hops</span>
          <strong className="mono">{result.hops}</strong>
        </div>
        <div>
          <span>Owned melt</span>
          <strong className="mono">{formatUsd(result.melt)}</strong>
        </div>
      </div>
      <p className="hint" id="joint-spend-split">
        Fresh cash {formatUsd(result.cash)}. Store credit {formatUsd(result.credit)}. Owned melt is what the applied CCUs cost, not new money.
      </p>
      {result.chains.map((chain) => (
        <article key={chain.request.id} className="joint-chain">
          <h3>
            {chain.plan.startName} → {chain.plan.targetName}
          </h3>
          <p className="summary">
            {formatUsd(chain.plan.total)} · {chain.plan.steps.length} hops · owned melt {formatUsd(chain.melt)}
          </p>
          <ol className="steps">
            {chain.plan.steps.map((step, index) => (
              <li key={`${chain.request.id}-${index}`}>
                <span className="index">{index + 1}</span>
                <div>
                  <p className="hop">
                    {step.fromName} → {step.toName}
                  </p>
                  <p className="meta">
                    <span className={`badge ${step.kind}`}>{step.buy ? step.label : "Owned"}</span>
                  </p>
                </div>
                <span className="mono cost">{formatUsd(step.cost)}</span>
              </li>
            ))}
          </ol>
        </article>
      ))}
      {result.missed.length > 0 ? (
        <div>
          <h3>Not reached</h3>
          <ul className="warnings">
            {result.missed.map((miss) => (
              <li key={miss.request.id}>
                {nameOf(miss.request.targetId)}: {miss.note}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
