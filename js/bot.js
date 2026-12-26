// A robot operator. It plays the title screen, and the tests play with it. It doesn't
// look ahead: it puts each field where it lands lowest and leaves the fewest gaps.

export function plan(engine) {
  const s = engine.state, p = s?.piece;
  if (!p) return null;
  const heights = [];
  for (let c = 0; c < s.lrecl; c++) { let h = 0; for (let r = s.cells.length - 1; r >= 0; r--) if (s.cells[r][c]) { h = r + 1; break; } heights.push(h); }
  const widths = new Set();
  for (const f of s.book.fields) for (const u of f.usages) widths.add(engine.widthOf(f, u));
  const smallest = Math.min(...widths);
  let best = null;
  for (let k = 0; k < p.usages.length; k++) for (let col = 0; col < s.lrecl; col++) {
    const t = engine.tryAt(k, col);
    if (!t) continue;
    let gaps = 0;
    for (let c = col; c < col + t.width; c++) gaps += Math.max(0, t.row - heights[c]);
    const row = s.cells[t.row] ?? [];
    const taken = row.map(Boolean);
    let shared = 0;
    for (let c = col; c < col + t.width; c++) { if (taken[c]) shared++; taken[c] = true; }
    const left = taken.filter(x => !x).length;
    // the runs of free bytes this leaves in the record: one too short for any field is slack for good
    let slivers = 0, run = 0;
    for (let c = 0; c <= s.lrecl; c++) { if (c < s.lrecl && !taken[c]) run++; else { if (run > 0 && run < smallest) slivers++; run = 0; } }
    const cost = t.row * t.row * 1.2 + t.row * 2 + gaps * 14 + slivers * 10 + (left === 0 ? -50 : 0) + t.spoiled * 80 - shared * 3;
    if (!best || cost < best.cost) best = { k, col, cost, row: t.row };
  }
  return best;
}

/** Should the robot pad the lowest record now? When a sliver no field fits is all that is left. */
export function shouldPad(engine) {
  const s = engine.state, low = engine.padRow();
  if (!low || low.n < engine.padNeed()) return false;
  const free = s.lrecl - low.n;
  return free <= 3 || s.cells.filter(r => r.some(Boolean)).length > 4;
}

/** One step toward the plan: turn, then move, then drop. Returns false when there is nothing to do. */
export function step(engine, target, { drop = true } = {}) {
  const p = engine.state.piece;
  if (!p || !target) return false;
  if (p.usage !== target.k) return engine.turn() || (target.k = p.usage, true);
  if (p.col < target.col) return engine.move(1);
  if (p.col > target.col) return engine.move(-1);
  if (drop) engine.hardDrop();
  return false;
}
