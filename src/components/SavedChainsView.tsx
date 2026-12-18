import { useState } from "react";
import { formatUsd, formatWhen } from "../domain/money";
import { chainRoute, formatApplyLine, type SavedChain } from "../domain/savedChains";

function SavedRow({
  chain,
  onOpen,
  onRename,
  onDelete,
}: {
  chain: SavedChain;
  onOpen: (chain: SavedChain) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState(chain.name);
  return (
    <article className="saved-chain" id={`saved-${chain.id}`}>
      <header>
        <h3>
          {chain.name} <span className="badge">{chain.mode === "joint" ? "Fleet" : "Chain"}</span>
        </h3>
        <p className="hint">Saved {formatWhen(chain.savedAt)}</p>
      </header>
      <p className="route">{chainRoute(chain)}</p>
      <p className="summary">
        {chain.stepCount} {chain.stepCount === 1 ? "step" : "steps"} · New spend {formatUsd(chain.spend)} · Store credit {formatUsd(chain.credit)} · Owned melt{" "}
        {formatUsd(chain.melt)}
      </p>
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
            <button type="button" className="ghost" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className="ghost" id={`delete-chain-${chain.id}`} onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
      </div>
    </article>
  );
}

export function SavedChainsView(props: {
  chains: SavedChain[];
  onOpen: (chain: SavedChain) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onBuild: () => void;
}) {
  return (
    <section id="view-saved">
      <h2>Saved Chains</h2>
      <p className="lede">Chains you saved in this browser. They stay after a reload.</p>
      {props.chains.length === 0 ? (
        <div className="empty-state" id="saved-empty">
          <strong>No saved chains yet</strong>
          <button type="button" onClick={props.onBuild}>
            Create CCU Chains
          </button>
        </div>
      ) : (
        <div id="saved-chains">
          {props.chains.map((chain) => (
            <SavedRow key={chain.id} chain={chain} onOpen={props.onOpen} onRename={props.onRename} onDelete={props.onDelete} />
          ))}
        </div>
      )}
    </section>
  );
}
