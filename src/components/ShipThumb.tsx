import { useState } from "react";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}

export function ShipThumb({ name, image }: { name: string; image?: string | null }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(image) && !failed;
  return (
    <span className="ship-thumb" aria-hidden={showImage ? undefined : true}>
      {showImage ? (
        <img
          src={image ?? ""}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="ship-thumb-fallback">{initials(name)}</span>
      )}
    </span>
  );
}
