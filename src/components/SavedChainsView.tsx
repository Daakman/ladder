import { useMemo, useState } from "react";
import { formatUsd, formatWhen } from "../domain/money";
import { chainRoute, formatApplyLine, type SavedChain } from "../domain/savedChains";

type SortId = "newest" | "cost" | "savings" | "name";

function chainText(chain: SavedChain): string {
  const totalCost = chain.totalCost ?? chain.spend;
  const newMoney = chain.newMoney ?? chain.cash;
  const savings = chain.savings ?? 0;
  const lines = [
    chain.name,
    chainRoute(chain),
    `Total cost ${formatUsd(totalCost)}`,
    `Total savings ${formatUsd(savings)}`,
    `New money ${formatUsd(newMoney)}`,
    `Saved ${formatWhen(chain.savedAt)}`,
  ];
  for (const link of chain.links) {
    lines.push(`${link.startName} → ${link.targetName}`);
    for (const step of link.steps) lines.push(formatApplyLine(step));
  }
  return lines.join("\n");
}

function miniLadder(chain: SavedChain): string {
  const link = chain.links[0];
  if (!link) return chainRoute(chain);
  const rungs = link.steps.map((step) => step.toName);
  return [link.startName, ...rungs].join(" → ");
}

function SavedRow({
  chain,
  onOpen,
  onRename,
  onDelete,
  onDuplicate,
}: {
  chain: SavedChain;
  onOpen: (chain: SavedChain) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  const [name, setName] = useState(chain.name);
  const totalCost = chain.totalCost ?? chain.spend;
  const newMoney = chain.newMoney ?? chain.cash;
  return (
    <article className="saved-chain" id={`saved-${chain.id}`}>
      <header>
        <h3>
          {chain.name} <span className="badge">{chain.mode === "joint" ? "Fleet" : "Chain"}</span>
        </h3>
        <p className="hint">Saved {formatWhen(chain.savedAt)}</p>
      </header>
      <p className="route">{chainRoute(chain)}</p>
      <p className="mini-ladder" id={`mini-ladder-${chain.id}`}>
        {miniLadder(chain)}
      </p>
      <dl className="saved-money">
        <div>
          <dt>Total cost</dt>
          <dd className="mono">{formatUsd(totalCost)}</dd>
        </div>
        <div>
          <dt>Total savings</dt>
          <dd className="mono">{formatUsd(chain.savings ?? 0)}</dd>
        </div>
        <div>
          <dt>New money</dt>
          <dd className="mono">{formatUsd(newMoney)}</dd>
        </div>
      </dl>
      <details>
        <summary>Show steps</summary>
        {chain.links.map((link, index) => (
          <div key={`${chain.id}-${index}`}>
            {chain.mode === "joint" ? (
              <p className="hop">
                {link.startName} → {link.targetName}
              </p>
            ) : null}
            <ol className="apply">
              {link.steps.map((step, stepIndex) => (
                <li key={`${chain.id}-${index}-${stepIndex}`}>{formatApplyLine(step)}</li>
              ))}
            </ol>
          </div>
        ))}
      </details>
      <div className="row-actions">
        <button type="button" id={`open-chain-${chain.id}`} onClick={() => onOpen(chain)}>
          Open
        </button>
        <button type="button" className="ghost" id={`duplicate-chain-${chain.id}`} onClick={() => onDuplicate(chain.id)}>
          Duplicate
        </button>
        <button
          type="button"
          className="ghost"
          id={`copy-chain-${chain.id}`}
          onClick={() => {
            const text = chainText(chain);
            void navigator.clipboard.writeText(text).then(
              () => {
                setCopied(true);
                setFallback(null);
              },
              () => {
                setCopied(false);
                setFallback(text);
              },
            );
          }}
        >
          {copied ? "Copied" : "Copy as text"}
        </button>
        {editing ? (
          <form
            className="save-form"
            onSubmit={(event) => {
              event.preventDefault();
              onRename(chain.id, name);
              setEditing(false);
            }}
          >
            <label htmlFor={`rename-${chain.id}`}>
              Name
              <input id={`rename-${chain.id}`} value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <button type="submit">Save name</button>
          </form>
        ) : (
          <button
            type="button"
            className="ghost"
            id={`rename-chain-${chain.id}`}
            onClick={() => {
              setName(chain.name);
              setEditing(true);
            }}
          >
            Rename
          </button>
        )}
        {confirmDelete ? (
          <>
            <span>Delete this {chain.mode === "joint" ? "fleet" : "chain"}?</span>
            <button type="button" id={`confirm-delete-${chain.id}`} onClick={() => onDelete(chain.id)}>
              Confirm delete
            </button>
            <button type="button" className="ghost" id={`cancel-delete-${chain.id}`} onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className="ghost" id={`delete-chain-${chain.id}`} onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
      </div>
      {fallback ? <textarea id={`copy-fallback-${chain.id}`} readOnly rows={6} value={fallback} /> : null}
    </article>
  );
}

export function SavedChainsView(props: {
  chains: SavedChain[];
  onOpen: (chain: SavedChain) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onBuild: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>("newest");
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = props.chains.filter((chain) => {
      if (!needle) return true;
      return `${chain.name} ${chainRoute(chain)} ${miniLadder(chain)}`.toLowerCase().includes(needle);
    });
    const sorted = [...filtered];
    sorted.sort((left, right) => {
      if (sort === "name") return left.name.localeCompare(right.name);
      if (sort === "cost") return (left.totalCost ?? left.spend) - (right.totalCost ?? right.spend);
      if (sort === "savings") return (right.savings ?? 0) - (left.savings ?? 0);
      return right.savedAt.localeCompare(left.savedAt);
    });
    return sorted;
  }, [props.chains, query, sort]);

  return (
    <section id="view-saved">
      <h2>Saved Chains</h2>
      <p className="lede">Chains you saved in this browser. They stay after a reload.</p>
      {props.chains.length === 0 ? (
        <div className="empty-state" id="saved-empty">
          <strong>No saved chains yet</strong>
          <p className="hint">Build a route, then save it here to compare later.</p>
          <button type="button" id="saved-create" onClick={props.onBuild}>
            Create CCU Chains
          </button>
        </div>
      ) : (
        <>
          <div className="saved-tools">
            <label className="stack" htmlFor="saved-search">
              Search
              <input id="saved-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or route" />
            </label>
            <label className="stack" htmlFor="saved-sort">
              Sort
              <select id="saved-sort" value={sort} onChange={(event) => setSort(event.target.value as SortId)}>
                <option value="newest">Newest</option>
                <option value="cost">Lowest total cost</option>
                <option value="savings">Highest savings</option>
                <option value="name">Name</option>
              </select>
            </label>
          </div>
          <div id="saved-chains">
            {visible.map((chain) => (
              <SavedRow
                key={chain.id}
                chain={chain}
                onOpen={props.onOpen}
                onRename={props.onRename}
                onDelete={props.onDelete}
                onDuplicate={props.onDuplicate}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
