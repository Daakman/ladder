import type { ViewId } from "./views";

export function NavIcon({ id }: { id: ViewId }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      {id === "dashboard" ? (
        <>
          <rect x="3" y="3" width="8" height="8" rx="1.5" />
          <rect x="13" y="3" width="8" height="8" rx="1.5" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" />
          <rect x="13" y="13" width="8" height="8" rx="1.5" />
        </>
      ) : null}
      {id === "ships" ? <path d="M4 16 L12 5 L20 16 H4 Z M8 16 V19 H16 V16" /> : null}
      {id === "ccus" ? <path d="M4 12 H18 M14 7 L19 12 L14 17" /> : null}
      {id === "builder" ? (
        <>
          <path d="M7 6 H17" />
          <path d="M5 12 H19" />
          <path d="M8 18 H16" />
        </>
      ) : null}
      {id === "saved" ? <path d="M7 4 H17 V20 L12 16 L7 20 Z" /> : null}
    </svg>
  );
}
