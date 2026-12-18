import { NavIcon } from "./icons";
import { VIEWS, type ViewId } from "./views";

function Brand({ className = "" }: { className?: string }) {
  return (
    <div className={`brand ${className}`}>
      <span className="rungs" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <div>
        <strong>LADDER</strong>
        <small>CCU chain planner</small>
      </div>
    </div>
  );
}

export function AppNav({ view, onView }: { view: ViewId; onView: (view: ViewId) => void }) {
  return (
    <>
    <Brand className="mobile-brand" />
    <nav className="sidebar" id="app-nav" aria-label="Ladder">
      <Brand className="desktop-brand" />
      <div className="nav-row">
      {VIEWS.map((item) => (
        <button
          key={item.id}
          type="button"
          id={`nav-${item.id}`}
          className={view === item.id ? "nav-button active" : "nav-button"}
          aria-current={view === item.id ? "page" : undefined}
          aria-label={item.label}
          onClick={() => onView(item.id)}
        >
          <NavIcon id={item.id} />
          <span className="nav-label-full">{item.label}</span>
          <span className="nav-label-short">{item.short}</span>
        </button>
      ))}
      </div>
    </nav>
    </>
  );
}
