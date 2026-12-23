import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ShipThumb } from "./ShipThumb";

describe("ShipThumb", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("loads a new image after an earlier src failed", () => {
    const srcA = "https://media.robertsspaceindustries.com/a/product_thumb_medium_and_small.jpg";
    const srcB = "https://media.robertsspaceindustries.com/b/product_thumb_medium_and_small.jpg";
    act(() => {
      root.render(<ShipThumb name="Aurora Mk I MR" image={srcA} />);
    });
    const first = host.querySelector("img");
    expect(first?.getAttribute("src")).toBe(srcA);
    act(() => {
      first?.dispatchEvent(new Event("error"));
    });
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector(".ship-thumb-fallback")).not.toBeNull();

    act(() => {
      root.render(<ShipThumb name="300i" image={srcB} />);
    });
    expect(host.querySelector("img")?.getAttribute("src")).toBe(srcB);
  });
});
