// Minimal unified diff (line based, 3 lines of context) for showing a proposal to the human.
// Display only: the commit always uses the stored full file contents, never this diff.
// Common prefix/suffix are trimmed, then an LCS table is used on the middle when it is small enough;
// otherwise the middle is shown as all removed + all added (still correct, just less compact).

const CONTEXT = 3;
const MAX_CELLS = 4_000_000;

function lines(text) {
  if (text === "") return [];
  const out = text.split("\n");
  if (out[out.length - 1] === "") out.pop();
  return out;
}

function ops(a, b) {
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf);
  const B = b.slice(pre, b.length - suf);
  const out = [];
  for (let i = 0; i < pre; i++) out.push([" ", a[i]]);
  const n = A.length, m = B.length;
  if (n * m > 0 && (n + 1) * (m + 1) <= MAX_CELLS) {
    const w = m + 1;
    const t = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        t[i * w + j] = A[i] === B[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { out.push([" ", A[i]]); i++; j++; }
      else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push(["-", A[i++]]);
      else out.push(["+", B[j++]]);
    }
    while (i < n) out.push(["-", A[i++]]);
    while (j < m) out.push(["+", B[j++]]);
  } else {
    for (const l of A) out.push(["-", l]);
    for (const l of B) out.push(["+", l]);
  }
  for (let i = a.length - suf; i < a.length; i++) out.push([" ", a[i]]);
  return out;
}

/**
 * @returns {{ text: string, additions: number, deletions: number }}
 * text starts with "diff --git a/<path> b/<path>" so the browser can split files.
 */
export function unifiedDiff(path, before, after, { isNew = false } = {}) {
  const list = ops(lines(before), lines(after));
  const additions = list.filter((o) => o[0] === "+").length;
  const deletions = list.filter((o) => o[0] === "-").length;
  const head = [`diff --git a/${path} b/${path}`, isNew ? "--- /dev/null" : `--- a/${path}`, `+++ b/${path}`];
  if (additions + deletions === 0) return { text: head.join("\n") + "\n", additions, deletions };

  // Group changes into hunks with CONTEXT lines around them.
  const changed = list.map((o, i) => (o[0] !== " " ? i : -1)).filter((i) => i >= 0);
  const hunks = [];
  let start = Math.max(0, changed[0] - CONTEXT);
  let end = Math.min(list.length, changed[0] + CONTEXT + 1);
  for (const i of changed.slice(1)) {
    if (i - CONTEXT <= end) end = Math.min(list.length, i + CONTEXT + 1);
    else { hunks.push([start, end]); start = Math.max(0, i - CONTEXT); end = Math.min(list.length, i + CONTEXT + 1); }
  }
  hunks.push([start, end]);

  const body = [];
  for (const [s, e] of hunks) {
    let aLine = 1, bLine = 1;
    for (let k = 0; k < s; k++) { if (list[k][0] !== "+") aLine++; if (list[k][0] !== "-") bLine++; }
    const slice = list.slice(s, e);
    const aCount = slice.filter((o) => o[0] !== "+").length;
    const bCount = slice.filter((o) => o[0] !== "-").length;
    body.push(`@@ -${aCount ? aLine : aLine - 1},${aCount} +${bCount ? bLine : bLine - 1},${bCount} @@`);
    for (const [t, l] of slice) body.push(t + l);
  }
  return { text: [...head, ...body].join("\n") + "\n", additions, deletions };
}
