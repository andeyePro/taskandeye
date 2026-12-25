const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

function rawModules(ver: number): number {
  let n = (16 * ver + 128) * ver + 64;
  if (ver >= 2) { const align = Math.floor(ver / 7) + 2; n -= (25 * align - 10) * align - 55; if (ver >= 7) n -= 36; }
  return n;
}
const dataCodewords = (ver: number) => Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver] * BLOCKS[ver];

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z;
}
function eccFor(data: number[], degree: number): number[] {
  const divisor = new Array<number>(degree).fill(0); divisor[degree - 1] = 1;
  for (let i = 0, root = 1; i < degree; i++, root = gfMul(root, 2)) {
    for (let j = 0; j < degree; j++) { divisor[j] = gfMul(divisor[j], root); if (j + 1 < degree) divisor[j] ^= divisor[j + 1]; }
  }
  const out = new Array<number>(degree).fill(0);
  for (const b of data) { const factor = b ^ out.shift()!; out.push(0); divisor.forEach((d, i) => { out[i] ^= gfMul(d, factor); }); }
  return out;
}

function codewords(bytes: Uint8Array, ver: number): number[] {
  const bits: number[] = [], put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  const capacity = dataCodewords(ver) * 8;
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, capacity - bits.length)); put(0, (8 - bits.length % 8) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => a << 1 | b, 0));
  const blocks = BLOCKS[ver], ecc = ECC_PER_BLOCK[ver], total = Math.floor(rawModules(ver) / 8), short = blocks - total % blocks, shortLength = Math.floor(total / blocks) - ecc;
  const split: number[][] = [], checks: number[][] = [];
  for (let i = 0, at = 0; i < blocks; i++) { const block = data.slice(at, at += shortLength + (i < short ? 0 : 1)); split.push(block); checks.push(eccFor(block, ecc)); }
  const out: number[] = [];
  for (let i = 0; i <= shortLength; i++) split.forEach(b => { if (i < b.length) out.push(b[i]); });
  for (let i = 0; i < ecc; i++) checks.forEach(c => out.push(c[i]));
  return out;
}

function alignment(ver: number, size: number): number[] {
  if (ver === 1) return [];
  const count = Math.floor(ver / 7) + 2, step = Math.floor((ver * 8 + count * 3 + 5) / (count * 4 - 4)) * 2, out = [6];
  for (let pos = size - 7; out.length < count; pos -= step) out.splice(1, 0, pos);
  return out;
}
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0,
];

function penalty(m: boolean[][]): number {
  const size = m.length; let score = 0, dark = 0;
  for (let a = 0; a < size; a++) for (const line of [(i: number) => m[a][i], (i: number) => m[i][a]]) {
    for (let i = 0, run = 0; i <= size; i++) {
      if (i < size && i > 0 && line(i) === line(i - 1)) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (m[y][x]) dark++;
    if (x + 1 < size && y + 1 < size && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
  }
  return score + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
}

export function qrModules(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const ver = ECC_PER_BLOCK.findIndex((_, v) => v > 0 && dataCodewords(v) >= bytes.length + (v < 10 ? 2 : 3));
  if (ver < 0) throw new RangeError('Too long for a pairing QR code.');
  const size = ver * 4 + 17, base = Array.from({ length: size }, () => new Array<boolean>(size).fill(false)), fixed = base.map(r => r.slice());
  const set = (x: number, y: number, dark: boolean) => { base[y][x] = dark; fixed[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
    if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
  }
  const at = alignment(ver, size);
  for (const ax of at) for (const ay of at) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const format = (mask: number) => {
    const data = mask; let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = (data << 10 | rem) ^ 0x5412, bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = ver << 12 | rem;
    for (let i = 0; i < 18; i++) { const dark = ((bits >>> i) & 1) === 1, a = size - 11 + i % 3, b = Math.floor(i / 3); set(a, b, dark); set(b, a, dark); }
  }
  const words = codewords(bytes, ver);
  for (let right = size - 1, i = 0; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (!fixed[y][x] && i < words.length * 8) { base[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const data = base.map(r => r.slice());
  let best: boolean[][] = [], lowest = Infinity;
  MASKS.forEach((mask, n) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) base[y][x] = fixed[y][x] ? base[y][x] : data[y][x] !== mask(x, y);
    format(n);
    const score = penalty(base);
    if (score < lowest) { lowest = score; best = base.map(r => r.slice()); }
  });
  return best;
}
