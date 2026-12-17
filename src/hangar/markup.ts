export type Markup = {
  tag: string;
  attrs: Record<string, string>;
  children: Markup[];
  text: string;
};

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

function decode(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, digits: string) => String.fromCodePoint(Number(digits)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function readTag(source: string, start: number): { name: string; attrs: Record<string, string>; end: number; selfClosing: boolean } | null {
  let i = start + 1;
  if (source[i] === "/" || source[i] === "!" || source[i] === "?") return null;
  const nameStart = i;
  while (i < source.length && /[A-Za-z0-9:-]/.test(source[i] ?? "")) i += 1;
  if (i === nameStart) return null;
  const name = source.slice(nameStart, i).toLowerCase();
  const attrs: Record<string, string> = {};
  let selfClosing = false;
  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i] ?? "")) i += 1;
    if (i >= source.length) break;
    if (source[i] === ">") {
      i += 1;
      break;
    }
    if (source[i] === "/") {
      selfClosing = true;
      i += 1;
      continue;
    }
    const attrStart = i;
    while (i < source.length && !/[\s=/>]/.test(source[i] ?? "")) i += 1;
    const attr = source.slice(attrStart, i).toLowerCase();
    while (i < source.length && /\s/.test(source[i] ?? "")) i += 1;
    if (source[i] !== "=") {
      if (attr) attrs[attr] = "";
      continue;
    }
    i += 1;
    while (i < source.length && /\s/.test(source[i] ?? "")) i += 1;
    let raw = "";
    const quote = source[i];
    if (quote === '"' || quote === "'") {
      i += 1;
      const end = source.indexOf(quote, i);
      raw = end < 0 ? source.slice(i) : source.slice(i, end);
      i = end < 0 ? source.length : end + 1;
    } else {
      const valueStart = i;
      while (i < source.length && !/[\s>]/.test(source[i] ?? "")) i += 1;
      raw = source.slice(valueStart, i);
    }
    if (attr) attrs[attr] = decode(raw);
  }
  return { name, attrs, end: i, selfClosing };
}

/** A small HTML tree for the extension service worker, which has no document parser. */
export function parseMarkup(html: string): Markup {
  const root: Markup = { tag: "#root", attrs: {}, children: [], text: "" };
  const stack: Markup[] = [root];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      stack[stack.length - 1].text += decode(html.slice(i));
      break;
    }
    if (lt > i) stack[stack.length - 1].text += decode(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const end = html.indexOf(">", lt + 2);
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    if (html.startsWith("</", lt)) {
      const end = html.indexOf(">", lt + 2);
      const name = html
        .slice(lt + 2, end < 0 ? html.length : end)
        .trim()
        .toLowerCase()
        .split(/\s+/)[0] ?? "";
      i = end < 0 ? html.length : end + 1;
      for (let depth = stack.length - 1; depth > 0; depth -= 1) {
        if (stack[depth].tag === name) {
          stack.length = depth;
          break;
        }
      }
      continue;
    }
    const tag = readTag(html, lt);
    if (!tag) {
      i = lt + 1;
      continue;
    }
    i = tag.end;
    const element: Markup = { tag: tag.name, attrs: tag.attrs, children: [], text: "" };
    stack[stack.length - 1].children.push(element);
    if ((tag.name === "script" || tag.name === "style" || tag.name === "textarea") && !tag.selfClosing) {
      const close = new RegExp(`</${tag.name}\\s*>`, "i");
      const found = close.exec(html.slice(i));
      if (found) {
        element.text = html.slice(i, i + found.index);
        i += found.index + found[0].length;
      } else {
        element.text = html.slice(i);
        i = html.length;
      }
      continue;
    }
    if (!tag.selfClosing && !VOID.has(tag.name)) stack.push(element);
  }
  return root;
}

export function hasClass(element: Markup, name: string): boolean {
  return (element.attrs.class ?? "").split(/\s+/).includes(name);
}

export function textContent(element: Markup): string {
  if (element.tag === "script" || element.tag === "style") return "";
  let value = element.text;
  for (const child of element.children) value += textContent(child);
  return value;
}

export function walk(element: Markup, visit: (element: Markup) => void): void {
  visit(element);
  for (const child of element.children) walk(child, visit);
}

export function first(element: Markup, pred: (element: Markup) => boolean): Markup | undefined {
  let found: Markup | undefined;
  walk(element, (node) => {
    if (!found && pred(node)) found = node;
  });
  return found;
}
