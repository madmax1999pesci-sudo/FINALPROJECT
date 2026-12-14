// JSON cache over Netlify Blobs. Tests may set globalThis.__MM_BLOBS__(storeName)
// returning { get(key, {type:'json'}), setJSON(key, value) }.
export function getCache(storeName) {
  let storePromise;
  const store = async () => {
    if (!storePromise) {
      storePromise = typeof globalThis.__MM_BLOBS__ === "function"
        ? Promise.resolve(globalThis.__MM_BLOBS__(storeName))
        : import("@netlify/blobs").then((m) => m.getStore(storeName));
    }
    return storePromise;
  };
  return {
    async get(key) {
      try { return (await (await store()).get(key, { type: "json" })) ?? null; }
      catch { return null; }
    },
    async set(key, value) {
      try { await (await store()).setJSON(key, value); } catch { /* cache failure must not break a request */ }
    },
  };
}
