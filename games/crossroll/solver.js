/* Finds a connected crossword that uses every letter once. Every word in such a grid
   is spelled from the roll itself, so the candidate list stays small. */
function solveRoll(letters, words, maxMs, R, C) {
  const N = 32, t0 = performance.now(), n = letters.length;
  const pool = new Int8Array(26);
  for (const l of letters) pool[l.charCodeAt(0) - 97]++;
  const cnt = new Int8Array(26);
  const cand = words.filter(w => {
    if (w.length > n) return false;
    cnt.fill(0);
    for (let i = 0; i < w.length; i++) { const k = w.charCodeAt(i) - 97; if (++cnt[k] > pool[k]) return false; }
    return true;
  });
  if (!cand.length) return null;
  const grid = new Uint8Array(N * N), rem = new Int8Array(26);
  let left, nodes, box;
  const place = (w, p, d) => {
    const put = [];
    for (let i = 0; i < w.length; i++, p += d) if (!grid[p]) { const k = w.charCodeAt(i) - 97; grid[p] = k + 1; rem[k]--; left--; put.push(p); }
    return put;
  };
  const undo = put => { for (const p of put) { rem[grid[p] - 1]++; grid[p] = 0; left++; } };
  const fits = (w, p, d) => {
    const o = d === 1 ? N : 1;
    if (grid[p - d] || grid[p + d * w.length]) return false;
    cnt.fill(0); let fresh = 0;
    for (let i = 0; i < w.length; i++, p += d) {
      const k = w.charCodeAt(i) - 97, g = grid[p];
      if (g) { if (g !== k + 1) return false; }
      else { if (++cnt[k] > rem[k] || grid[p - o] || grid[p + o]) return false; fresh++; }
    }
    return fresh > 0;
  };
  const dfs = list => {
    if (!left) return true;
    if (++nodes > 1500 || performance.now() - t0 > maxMs) return false;
    const cells = [];
    for (let r = box[0]; r <= box[1]; r++) for (let c = box[2]; c <= box[3]; c++) if (grid[r * N + c]) cells.push(r * N + c);
    for (const w of list) for (const cell of cells) {
      const ch = grid[cell] + 96;
      for (let i = 0; i < w.length; i++) {
        if (w.charCodeAt(i) !== ch) continue;
        for (const d of [1, N]) {
          const p = cell - i * d, r = Math.floor(p / N), c = p % N, L = w.length - 1;
          const nb = [Math.min(box[0], r), Math.max(box[1], d === N ? r + L : r), Math.min(box[2], c), Math.max(box[3], d === 1 ? c + L : c)];
          if (nb[1] - nb[0] >= R || nb[3] - nb[2] >= C || nb[0] < 1 || nb[2] < 1 || nb[1] > N - 2 || nb[3] > N - 2) continue;
          if (!fits(w, p, d)) continue;
          const old = box, put = place(w, p, d); box = nb;
          if (dfs(list)) return true;
          undo(put); box = old;
          if (nodes > 1500 || performance.now() - t0 > maxMs) return false;
        }
      }
    }
    return false;
  };
  while (performance.now() - t0 < maxMs) {
    const list = cand.map(w => [w, w.length + Math.random() * 4]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    grid.fill(0); rem.set(pool); left = n; nodes = 0;
    const first = list[Math.floor(Math.random() * Math.min(12, list.length))], c0 = 10;
    box = [15, 15, c0, c0 + first.length - 1];
    place(first, 15 * N + c0, 1);
    if (dfs(list)) {
      const out = [];
      for (let r = box[0]; r <= box[1]; r++) for (let c = box[2]; c <= box[3]; c++) {
        const g = grid[r * N + c];
        if (g) out.push({ r: r - box[0], c: c - box[2], l: String.fromCharCode(96 + g) });
      }
      return { cells: out, h: box[1] - box[0] + 1, w: box[3] - box[2] + 1 };
    }
  }
  return null;
}
