// Server-stored proposals (decision D16; docs/03 "Proposals and Approve").
// Store "agent-proposals", key = id (crypto.randomUUID()), value:
//   { id, userId, agent, summary, files: [{ path, content }], sha256, createdAt, expiresAt }   (ms epoch)
// sha256 = SHA-256 hex of JSON.stringify(files sorted by path, as [{ path, content }]).
// Blobs has no TTL in our knowledge folder, so expiry is checked on read and expired entries are deleted.
// Store errors THROW (fail closed); callers map them to a response.
import { createHash, randomUUID } from "node:crypto";

export const STORE = "agent-proposals";
export const TTL_MS = 24 * 3600 * 1000;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function openStore() {
  if (typeof globalThis.__MM_BLOBS__ === "function") return globalThis.__MM_BLOBS__(STORE);
  const { getStore } = await import("@netlify/blobs");
  // Strong: Approve must see a proposal stored by Chat a moment ago.
  return getStore({ name: STORE, consistency: "strong" });
}

/** Same definition as docs/03 and tests/functions/agents.contract.test.mjs. */
export function hashFiles(files) {
  const sorted = [...files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(({ path, content }) => ({ path, content }));
  return createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}

export async function saveProposal({ userId, agent, summary, files }, now = Date.now()) {
  const clean = files.map(({ path, content }) => ({ path, content }));
  const record = {
    id: randomUUID(),
    userId,
    agent,
    summary,
    files: clean,
    sha256: hashFiles(clean),
    createdAt: now,
    expiresAt: now + TTL_MS,
  };
  const store = await openStore();
  await store.setJSON(record.id, record);
  return record;
}

/**
 * Loads a proposal for this user. Returns null when missing, expired (and deletes it), malformed,
 * or owned by someone else: the caller answers the same 404 for all of them.
 */
export async function loadProposal(id, userId, now = Date.now()) {
  if (typeof id !== "string" || !UUID_RE.test(id)) return null;
  const store = await openStore();
  const rec = await store.get(id, { type: "json" });
  if (!rec || typeof rec !== "object") return null;
  if (!Number.isFinite(rec.expiresAt) || rec.expiresAt <= now) {
    try { await store.delete(id); } catch { /* expired anyway */ }
    return null;
  }
  if (rec.userId !== userId || rec.id !== id) return null;
  return rec;
}

export async function deleteProposal(id) {
  const store = await openStore();
  await store.delete(id);
}

/** True when the stored files still hash to the stored sha256 (tamper / corruption check). */
export function verifyProposal(rec) {
  if (!Array.isArray(rec?.files) || typeof rec.sha256 !== "string") return false;
  if (!rec.files.every((f) => f && typeof f.path === "string" && typeof f.content === "string")) return false;
  return hashFiles(rec.files) === rec.sha256;
}
