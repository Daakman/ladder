import type { ChainGoal, ApplyPlan, PlanResult, PlanStep } from "../domain/applyPlan";
import { rungLabel } from "../domain/fleetPlan";
import { formatUsd } from "../domain/money";

function hop(step: PlanStep): string {
  return `${step.fromName} → ${step.toName}`;
}

function chainLabel(plan: ApplyPlan): string {
  return [plan.startName, ...plan.steps.map((step) => step.toName)].join(" → ");
}

export function routeDifference(best: ApplyPlan, alt: ApplyPlan): string {
  const owned = alt.steps.filter((step) => step.kind === "owned");
  const warbond = alt.steps.filter((step) => step.kind === "warbond");
  const buyback = alt.steps.filter((step) => step.kind === "buyback");
  const bits = [
    ...warbond.map((step) => `Warbond ${step.toName}`),
    ...owned.map((step) => `owned ${step.fromName} → ${step.toName} CCU`),
    ...buyback.map((step) => `buy-back ${step.fromName} → ${step.toName} CCU`),
  ];
  const bestBits = best.steps
    .filter((step) => step.kind !== "standard")
    .map((step) => `${step.kind}:${step.fromId}:${step.toId}`)
    .join("|");
  const altBits = alt.steps
    .filter((step) => step.kind !== "standard")
    .map((step) => `${step.kind}:${step.fromId}:${step.toId}`)
    .join("|");
  if (bits.length && altBits !== bestBits) {
    if (owned.length && warbond.length === 0 && buyback.length === 0) return `Uses owned ${owned.map((step) => `${step.fromName} → ${step.toName} CCU`).join(", ")}`;
    return `Differs: ${bits.join(", ")}`;
  }
  if (alt.steps.length !== best.steps.length) return `Differs: ${alt.steps.length} steps instead of ${best.steps.length}`;
  if (alt.newMoney !== best.newMoney) return `Differs: new money ${formatUsd(alt.newMoney)}`;
  return "Differs: different discounts";
}

function Ladder({ plan }: { plan: ApplyPlan }) {
  return (
    <ol className="ladder">
      <li className="rung start">
        <span className="rung-mark" />
        <div>
          <strong>Start hull</strong>
          {plan.startSource === "buy-back" ? <span className="badge buyback">Buy-back</span> : null}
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
            <strong>{rungLabel(step.kind)}</strong>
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

function visibleAlternatives(result: PlanResult, useBuybacks: boolean): ApplyPlan[] {
  const best = result.best;
  if (!best) return [];
  return result.alternatives.filter((alt) => {
    if (alt.targetId !== best.targetId || alt.startId !== best.startId) return false;
    const first = alt.steps[0];
    const last = alt.steps[alt.steps.length - 1];
    if (!first || first.fromId !== best.startId || !last || last.toId !== best.targetId) return false;
    if (!useBuybacks && (alt.startSource === "buy-back" || alt.steps.some((step) => step.kind === "buyback"))) return false;
    return true;
  });
}

export function PlanResults({ result, goal = "new-money", useBuybacks = true }: { result: PlanResult; goal?: ChainGoal; useBuybacks?: boolean }) {
  const plan = result.best;
  if (!plan) {
    return (
      <section className="card results" id="chain-panel" aria-live="polite">
        <h2>Chain</h2>
        <p className="empty">{result.note ?? "Pick a start and a target."}</p>
      </section>
    );
  }

  const alternatives = visibleAlternatives(result, useBuybacks);
  const hero = goal === "total" ? plan.totalCost : plan.newMoney;
  const heroLabel = goal === "total" ? "Total cost" : "New money";
  const other = goal === "total" ? plan.newMoney : plan.totalCost;
  const otherLabel = goal === "total" ? "New money" : "Total cost";
  const hull = plan.hullEstimated ? `~${formatUsd(plan.hullCost)} est.` : formatUsd(plan.hullCost);

  return (
    <section className="card results" id="chain-panel" aria-live="polite">
      <h2>Chain</h2>
      <div className="hero-total-row cost-metrics">
        <div>
          <span>{heroLabel}</span>
          <strong className="mono hero-total" id={goal === "total" ? "total-cost" : "new-money"}>
            {formatUsd(hero)}
          </strong>
        </div>
        <p className="cost-secondary">
          <span className="mono" id={goal === "total" ? "new-money" : "total-cost"}>
            {otherLabel} {formatUsd(other)}
          </span>
          <span className="mono" id="total-savings">
            Total savings {formatUsd(plan.direct - plan.totalCost)}
          </span>
        </p>
        <details
          className="cost-info"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.preventDefault();
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }}
        >
          <summary aria-label="Cost details">i</summary>
          <p id="spend-split">
            New money {formatUsd(plan.newMoney)} is cash still to pay. Total cost {formatUsd(plan.totalCost)} also counts the starting ship ({hull}) and CCUs you already paid for. Buy-back credit {formatUsd(plan.credit)}. Straight CCU {formatUsd(plan.direct)}.
          </p>
          <p className="mono">
            {goal === "total" ? `New money ${formatUsd(plan.newMoney)}` : `Total cost ${formatUsd(plan.totalCost)}`}
          </p>
          <p className="mono" id="buyback-credit">
            Buy-back {formatUsd(plan.credit)}
          </p>
        </details>
      </div>
      {result.offSale || result.note ? <p className="hint">{result.note}</p> : null}
      <Ladder plan={plan} />
      {alternatives.length > 0 ? (
        <>
          <h3>Other routes</h3>
          <ul className="alts" key={`${plan.targetId}:${plan.startId}:${goal}:${useBuybacks ? 1 : 0}`}>
            {alternatives.map((alt) => (
              <li key={chainLabel(alt) + alt.total}>
                <span className="mono">{formatUsd(alt.newMoney)}</span>
                <span className="route-path">{chainLabel(alt)}</span>
                <span className="badge">{routeDifference(plan, alt)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
