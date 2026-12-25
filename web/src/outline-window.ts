export type OutlineWindowRange = {
  start: number;
  end: number;
  top: number;
  bottom: number;
  total: number;
};

const DEFAULT_HEIGHT = 44;
const DEFAULT_OVERSCAN = 8;

export class OutlineWindow {
  private scope = '';
  private rows: readonly {id: string}[] = [];
  private heights = new Map<string, number>();
  private tree: number[] = [0];
  private positions = new Map<string, number>();

  constructor(private readonly overscan = DEFAULT_OVERSCAN, private readonly defaultHeight = DEFAULT_HEIGHT) {}

  setRows(rows: readonly {id: string}[], scope: string): void {
    if (scope !== this.scope) this.heights.clear();
    this.scope = scope;
    this.rows = rows;
    this.positions = new Map(rows.map((row, index) => [row.id, index]));
    this.tree = new Array(rows.length + 1).fill(0);
    for (let i = 1; i < this.tree.length; i++) {
      this.tree[i] = this.heights.get(rows[i - 1].id) ?? this.defaultHeight;
    }
    for (let i = 1; i < this.tree.length; i++) {
      const parent = i + (i & -i);
      if (parent < this.tree.length) this.tree[parent] += this.tree[i];
    }
  }

  private prefix(end: number): number {
    let sum = 0;
    for (let i = end; i > 0; i -= i & -i) sum += this.tree[i];
    return sum;
  }

  private add(index: number, delta: number): void {
    for (let i = index + 1; i < this.tree.length; i += i & -i) this.tree[i] += delta;
  }

  private lowerBound(offset: number): number {
    let index = 0, sum = 0;
    let bit = 1;
    while ((bit << 1) < this.tree.length) bit <<= 1;
    for (; bit; bit >>= 1) {
      const next = index + bit;
      if (next < this.tree.length && sum + this.tree[next] <= offset) {
        index = next;
        sum += this.tree[next];
      }
    }
    return Math.min(index, this.rows.length);
  }

  window(scrollTop: number, viewportHeight: number): OutlineWindowRange {
    const total = this.prefix(this.rows.length);
    if (!this.rows.length) return {start: 0, end: 0, top: 0, bottom: 0, total: 0};
    const height = Math.max(0, Number.isFinite(viewportHeight) ? viewportHeight : 0);
    const topOffset = Math.min(Math.max(0, total - height), Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0));
    const first = this.lowerBound(topOffset);
    const last = this.lowerBound(topOffset + height);
    const start = Math.max(0, first - this.overscan);
    const end = Math.min(this.rows.length, Math.max(first + 1, last + 1) + this.overscan);
    return {start, end, top: this.prefix(start), bottom: total - this.prefix(end), total};
  }

  measure(updates: readonly {id: string; height: number}[]): boolean {
    let changed = false;
    for (const {id, height} of updates) {
      const index = this.positions.get(id);
      if (index === undefined || !Number.isFinite(height) || height <= 0) continue;
      const old = this.heights.get(id) ?? this.defaultHeight;
      this.heights.set(id, height);
      if (old === height) continue;
      this.add(index, height - old);
      changed = true;
    }
    return changed;
  }

  // Up to `limit` rows not yet measured: those above `index` first, nearest first, then those from it down.
  unmeasured(index: number, limit: number): string[] {
    const found: string[] = [];
    for (let i = Math.min(index, this.rows.length) - 1; i >= 0 && found.length < limit; i--) if (!this.heights.has(this.rows[i].id)) found.push(this.rows[i].id);
    for (let i = Math.max(0, index); i < this.rows.length && found.length < limit; i++) if (!this.heights.has(this.rows[i].id)) found.push(this.rows[i].id);
    return found;
  }

  offset(id: string): number | null {
    const index = this.positions.get(id);
    return index === undefined ? null : this.prefix(index);
  }

  reveal(id: string, viewportHeight: number, anchor = 1 / 3): number | null {
    const offset = this.offset(id);
    if (offset === null) return null;
    const height = this.heights.get(id) ?? this.defaultHeight;
    const viewport = Math.max(0, Number.isFinite(viewportHeight) ? viewportHeight : 0);
    const fraction = Math.min(1, Math.max(0, Number.isFinite(anchor) ? anchor : 1 / 3));
    return Math.max(0, offset + height * fraction - viewport * fraction);
  }

  // Where to scroll so the row shows: where the pane already is if the whole row is in view (a press on a row in view must not
  // move the tree); just far enough for a row cut off or within a pane's height of it (an arrow key to the next row moves the
  // pane by that row, not by a third of it); else the row a third down. Null for a row that is not listed.
  placed(id: string, viewportHeight: number, current: number): number | null {
    const top = this.reveal(id, viewportHeight, 0), bottom = this.reveal(id, viewportHeight, 1);
    if (top === null || bottom === null) return null;
    if (current >= bottom && current <= top) return current;
    const nearest = current > top ? top : bottom;
    return Math.abs(nearest - current) <= viewportHeight ? nearest : this.reveal(id, viewportHeight);
  }
}
