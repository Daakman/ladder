import type { ChainGoal, ApplyPlan, PlanResult, PlanStep } from "../domain/applyPlan";
import { stepOrigin } from "../domain/fleetPlan";
import { formatUsd } from "../domain/money";

function hop(step: PlanStep): string {
  return `${step.fromName} → ${step.toName}`;
}

function chainLabel(plan: ApplyPlan): string {
  return [plan.startName, ...plan.steps.map((step) => step.toName)].join(" → ");
}

function routeNote(best: ApplyPlan, alt: ApplyPlan): string {
  const describe = (plan: ApplyPlan) =>
    plan.steps
      .filter((step) => step.kind !== "standard")
      .map((step) => `${stepOrigin(step.kind)} ${step.fromName} → ${step.toName}`)
      .join(", ");
  const bestDeals = describe(best);
  const altDeals = describe(alt);
  if (altDeals && altDeals !== bestDeals) return altDeals;
  if (alt.steps.length !== best.steps.length) return `${alt.steps.length} steps instead of ${best.steps.length}`;
  if (alt.newMoney !== best.newMoney) return `New money ${formatUsd(alt.newMoney)}`;
  return "Same ships, different discounts";
}

function Ladder({ plan }: { plan: ApplyPlan }) {
  return (
    <ol className="ladder">
      <li className="rung start">
        <span className="rung-mark" />
        <div>
          <strong>Start hull</strong>
          <p>
            {plan.startName}
            {plan.pledge ? ` · ${plan.pledge.name}` : ""}
          </p>
        </div>
      </li>
      {plan.steps.map((step, index) => (
        <li key={`${step.fromId}-${step.toId}-${step.kind}-${step.ownedId ?? index}`} className={`rung ${step.kind}`}>
          <span className="rung-mark" />
          <div>
            <strong>
              {stepOrigin(step.kind)}
              {step.kind === "buyback" ? " · Buy-back" : ""}
            </strong>
            <p>
              {hop(step)} · <span className="mono">{formatUsd(step.cost)}</span>
              {step.buy ? " · Buy this" : " · Apply"}
            </p>
          </div>
        </li>
      ))}
      <li className="rung target">
        <span className="rung-mark" />
        <div>
          <strong>Target hull</strong>
          <p>{plan.targetName}</p>
        </div>
      </li>
    </ol>
  );
}

export function PlanResults({ result, goal = "new-money" }: { result: PlanResult; goal?: ChainGoal }) {
  const plan = result.best;
  if (!plan) {
    return (
      <section className="card results" id="chain-panel" aria-live="polite">
        <h2>Chain</h2>
        <p className="empty">{result.note ?? "Pick a start and a target."}</p>
      </section>
    );
  }

  const hero = goal === "total" ? plan.totalCost : plan.newMoney;
  const heroLabel = goal === "total" ? "Total cost" : "New money";
  const hull = plan.hullEstimated ? `~${formatUsd(plan.hullCost)} est.` : formatUsd(plan.hullCost);

  return (
    <section className="card results" id="chain-panel" aria-live="polite">
      <h2>Chain</h2>
      <div className="hero-total-row">
        <div>
          <span>{heroLabel}</span>
          <strong className="mono hero-total" id={goal === "total" ? "total-cost" : "new-money"}>
            {formatUsd(hero)}
          </strong>
        </div>
        <details className="cost-info">
          <summary aria-label="Cost details">i</summary>
          <p id="spend-split">
            New money {formatUsd(plan.newMoney)} is cash still to pay. Total cost {formatUsd(plan.totalCost)} also counts the starting ship ({hull}) and CCUs you already paid for. Buy-back credit {formatUsd(plan.credit)}. Straight CCU {formatUsd(plan.direct)}.
          </p>
          <p className="mono" id={goal === "total" ? "new-money" : "total-cost"}>
            {goal === "total" ? `New money ${formatUsd(plan.newMoney)}` : `Total cost ${formatUsd(plan.totalCost)}`}
          </p>
          <p className="mono" id="buyback-credit">
            Buy-back {formatUsd(plan.credit)}
          </p>
        </details>
      </div>
      {result.offSale || result.note ? <p className="hint">{result.note}</p> : null}
      <Ladder plan={plan} />
      {result.alternatives.length > 0 ? (
        <>
          <h3>Other routes</h3>
          <ul className="alts">
            {result.alternatives.map((alt) => (
              <li key={chainLabel(alt) + alt.total}>
                <span className="mono">{formatUsd(alt.total)}</span>
                <span>
                  {chainLabel(alt)} — {routeNote(plan, alt)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
