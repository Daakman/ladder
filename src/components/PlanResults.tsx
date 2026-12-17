import { stepOrigin } from "../domain/fleetPlan";
import { formatUsd } from "../domain/money";
import { formatApplyLine } from "../domain/savedChains";
import type { ApplyPlan, PlanResult, PlanStep } from "../domain/applyPlan";

function hop(step: PlanStep): string {
  return `${step.fromName} → ${step.toName}`;
}

function chainLabel(plan: ApplyPlan): string {
  return [plan.startName, ...plan.steps.map((step) => step.toName)].join(" → ");
}

export function PlanResults({ result }: { result: PlanResult }) {
  const plan = result.best;
  if (!plan) {
    return (
      <section className="card results" id="chain-panel" aria-live="polite">
        <h2>Chain</h2>
        <p className="empty">{result.note ?? "Pick a start and a target."}</p>
      </section>
    );
  }

  const buys = plan.steps.filter((step) => step.buy).length;
  const owned = plan.steps.length - buys;
  const cash = plan.steps.filter((step) => step.kind === "warbond").reduce((sum, step) => sum + step.cost, 0);
  const credit = plan.steps.filter((step) => step.kind === "standard" || step.kind === "buyback" || step.kind === "custom").reduce((sum, step) => sum + step.cost, 0);

  return (
    <section className="card results" id="chain-panel" aria-live="polite">
      <h2>Chain</h2>
      <p className="route">{chainLabel(plan)}</p>
      <div className="totals">
        <div>
          <span>Chain</span>
          <strong className="mono">{formatUsd(plan.total)}</strong>
        </div>
        <div>
          <span>Straight CCU</span>
          <strong className="mono">{formatUsd(plan.direct)}</strong>
        </div>
        <div>
          <span>Saved</span>
          <strong className={`mono ${plan.savings > 0 ? "save" : ""}`}>{formatUsd(plan.savings)}</strong>
        </div>
      </div>
      <p className="summary">
        {buys} to buy · {owned} already owned
        {plan.savings === 0 ? " · same price as a straight CCU" : ""}
      </p>
        <p className="hint" id="spend-split">
        Fresh cash {formatUsd(cash)}. Store credit {formatUsd(credit)}.
      </p>
      {result.offSale || result.note ? <p className="hint">{result.note}</p> : null}
      <ol className="steps">
        {plan.steps.map((step, index) => (
          <li key={`${step.fromId}-${step.toId}-${step.kind}-${step.ownedId ?? index}`}>
            <span className="index">{index + 1}</span>
            <div>
              <p className="hop">{hop(step)}</p>
              <p className="meta">
                <span className={`badge ${step.kind}`}>{stepOrigin(step.kind)}</span>
                {step.buy ? <span className="gap">Buy this</span> : <span>Apply to the pledge</span>}
              </p>
            </div>
            <span className="mono cost">{formatUsd(step.cost)}</span>
          </li>
        ))}
      </ol>

      <h3>Apply order</h3>
      {plan.pledge ? (
        <p className="pledge-line">
          On <strong>{plan.pledge.name}</strong> <span className="mono">#{plan.pledge.id}</span>, currently {plan.startName}.
        </p>
      ) : (
        <p className="pledge-line">
          No hangar pledge is a {plan.startName} yet. Buy the missing CCUs, then apply them in this order.
        </p>
      )}
      <ol className="apply">
        {plan.steps.map((step, index) => (
          <li key={`apply-${step.fromId}-${step.toId}-${index}`}>{formatApplyLine(step)}</li>
        ))}
      </ol>

      {result.alternatives.length > 0 ? (
        <>
          <h3>Other routes</h3>
          <ul className="alts">
            {result.alternatives.map((alt) => (
              <li key={chainLabel(alt) + alt.total}>
                <span className="mono">{formatUsd(alt.total)}</span>
                <span>{chainLabel(alt)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
