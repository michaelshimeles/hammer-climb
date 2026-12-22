type Kid = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

function fill<T extends Element>(e: T, props: Props, kids: Kid[]): T {
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  // Strings become text nodes, so player names can never turn into markup.
  for (const c of kids) if (c) e.append(c);
  return e;
}

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Kid[]) => fill(document.createElement(tag), props, kids);
export const s = <K extends keyof SVGElementTagNameMap>(tag: K, props: Props = {}, ...kids: Kid[]) => fill(document.createElementNS('http://www.w3.org/2000/svg', tag), props, kids);

/** Writes text only when it changed. */
export function say(e: Element, text: string) {
  if (e.textContent !== text) e.textContent = text;
}

const read = (): Partial<Prefs> => {
  try { return (JSON.parse(localStorage.getItem('hammer-climb.ui') ?? '{}') ?? {}) as Partial<Prefs>; } catch { return {}; }
};

/** Small choices only the interface cares about. */
export interface Prefs {
  timer: boolean;
  /** The first-play hint has done its job. */
  hinted: boolean;
}
export const prefs: Prefs = { timer: false, hinted: false, ...read() };
export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  prefs[k] = v;
  try { localStorage.setItem('hammer-climb.ui', JSON.stringify(prefs)); } catch { /* private window */ }
}
