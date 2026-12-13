// Ensures localStorage is functional under Node 25/26 where the built-in
// globalThis.localStorage getter returns undefined without --localstorage-file.
function makeMemoryStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key) {
      const k = String(key);
      return store.has(k) ? store.get(k) : null;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key) {
      store.delete(String(key));
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
  };
}

let needsPolyfill = false;
try {
  needsPolyfill = !globalThis.localStorage || typeof globalThis.localStorage.clear !== "function";
} catch {
  needsPolyfill = true;
}

if (needsPolyfill) {
  const mem = makeMemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: mem,
    configurable: true,
    writable: true,
  });
  if (typeof window !== "undefined") {
    try {
      Object.defineProperty(window, "localStorage", {
        value: mem,
        configurable: true,
        writable: true,
      });
    } catch {
      /* ignore non-configurable window.localStorage */
    }
  }
}
