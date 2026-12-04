/* Just enough of a browser for the game logic to load and run in Node.

   Every DOM object is the same forgiving stub: any property is another stub,
   any call returns one, assignments are swallowed. The game code then runs
   unchanged - the tests look at this.g, never at the page. */

export function stub() {
  const fn = function () { return stub(); };
  const store = {};
  return new Proxy(fn, {
    get(_, k) {
      if (k in store) return store[k];
      if (k === Symbol.toPrimitive) return () => "";
      if (k === Symbol.iterator) return function* () {};
      if (k === "then") return undefined;            // not a promise
      if (k === "length") return 0;
      return stub();
    },
    set(_, k, v) { store[k] = v; return true; },
    apply() { return stub(); },
    construct() { return stub(); },
  });
}

function storage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

const doc = stub();
doc.getElementById = () => null;          // "element not there" - the code checks for that
doc.querySelector = () => null;
doc.querySelectorAll = () => [];

globalThis.document = doc;
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.window = globalThis;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.EventSource = class { close() {} };
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
if (!globalThis.navigator) globalThis.navigator = {};
