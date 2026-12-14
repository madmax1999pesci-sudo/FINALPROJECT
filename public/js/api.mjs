// Fetch helper for /api/stock, /api/search, /api/market (never used for /api/agents*; those use authFetch).
// The service worker marks answers served from its cache with x-mm-from-cache: 1 and x-mm-cached-at.

export async function getJson(url, { signal } = {}) {
  let res;
  try {
    res = await fetch(url, { headers: { Accept: "application/json" }, signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return { ok: false, status: 0, network: true, data: null, error: "network" };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (data?.error === "offline") return { ok: false, status: 0, network: true, data: null, error: "network" };
  const cachedAt = Number(res.headers.get("x-mm-cached-at")) || null;
  return {
    ok: res.ok,
    status: res.status,
    data,
    error: data?.error ?? null,
    fromCache: res.headers.get("x-mm-from-cache") === "1",
    cachedAt,
    retryAfter: res.headers.get("retry-after"),
  };
}

/** Time (ms) the data was produced: the API's own asOf, else when the service worker cached it. */
export const dataTime = (r) => (r?.data?.asOf ? r.data.asOf * 1000 : r?.cachedAt ?? null);
