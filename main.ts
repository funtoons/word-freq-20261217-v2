// Fastest top-10 word frequency: single byte scan, packed-key open-addressing
// hash table, zero allocation per word, partial top-10 selection.
// Input bytes are only a-z plus space/tab/LF/CR, so any byte > 96 is a letter.
const fs = require('node:fs');
const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

// Packed table: words up to 12 letters pack 5 bits/letter (values 1..26)
// into k1 (first 6) and k2 (next 6); the pair is unique per word.
// Slots are interleaved [k1, k2, count, 0]; k1 == 0 marks empty.
let cap = 1024;
while (cap < (n >> 3) && cap < 131072) cap <<= 1;
let mask = cap - 1;
let shift = 32 - Math.log2(cap);
let table = new Int32Array(cap << 2);
const distinct = []; // base offsets of occupied packed slots

function hashPacked(k1, k2) {
  // High bits of the product: they depend on every packed letter, unlike
  // the low bits, which only see the word's last letters.
  return Math.imul(k1 ^ k2, 2654435761) >>> shift;
}
function growPacked() {
  const old = table;
  const oldDistinct = distinct.slice();
  cap <<= 1;
  mask = cap - 1;
  shift--;
  table = new Int32Array(cap << 2);
  distinct.length = 0;
  for (let i = 0; i < oldDistinct.length; i++) {
    const ob = oldDistinct[i];
    const k1 = old[ob];
    const k2 = old[ob + 1];
    let idx = hashPacked(k1, k2);
    for (;;) {
      const b = idx << 2;
      if (table[b] === 0) {
        table[b] = k1;
        table[b + 1] = k2;
        table[b + 2] = old[ob + 2];
        distinct.push(b);
        break;
      }
      idx = (idx + 1) & mask;
    }
  }
}

// Long-word table (>12 letters), allocated lazily: [offset+1, len, count, hash].
// Identity is confirmed by comparing the actual bytes, never by hash alone.
let lcap = 0;
let lmask = 0;
let ltable = null;
const ldistinct = [];
function growLong() {
  const old = ltable;
  const oldDistinct = ldistinct.slice();
  lcap = lcap === 0 ? 4096 : lcap << 1;
  lmask = lcap - 1;
  ltable = new Int32Array(lcap << 2);
  ldistinct.length = 0;
  for (let i = 0; i < oldDistinct.length; i++) {
    const ob = oldDistinct[i];
    let idx = old[ob + 3] & lmask;
    for (;;) {
      const b = idx << 2;
      if (ltable[b] === 0) {
        ltable[b] = old[ob];
        ltable[b + 1] = old[ob + 1];
        ltable[b + 2] = old[ob + 2];
        ltable[b + 3] = old[ob + 3];
        ldistinct.push(b);
        break;
      }
      idx = (idx + 1) & lmask;
    }
  }
}

let k1 = 0;
let k2 = 0;
let len = 0;
let start = 0;
let lh = 0; // rolling hash, only maintained past 12 letters

function insertWord(end) {
  if (len <= 12) {
    let idx = hashPacked(k1, k2);
    for (;;) {
      const b = idx << 2;
      const ek = table[b];
      if (ek === 0) {
        table[b] = k1;
        table[b + 1] = k2;
        table[b + 2] = 1;
        distinct.push(b);
        if (distinct.length > cap - (cap >> 2)) growPacked();
        return;
      }
      if (ek === k1 && table[b + 1] === k2) {
        table[b + 2]++;
        return;
      }
      idx = (idx + 1) & mask;
    }
  }
  if (ltable === null) growLong();
  let idx = lh & lmask;
  for (;;) {
    const b = idx << 2;
    const eo = ltable[b];
    if (eo === 0) {
      ltable[b] = start + 1;
      ltable[b + 1] = len;
      ltable[b + 2] = 1;
      ltable[b + 3] = lh;
      ldistinct.push(b);
      if (ldistinct.length > lcap - (lcap >> 2)) growLong();
      return;
    }
    if (ltable[b + 1] === len && ltable[b + 3] === lh) {
      const off = eo - 1;
      let same = true;
      for (let j = 0; j < len; j++) {
        if (buf[off + j] !== buf[start + j]) { same = false; break; }
      }
      if (same) {
        ltable[b + 2]++;
        return;
      }
    }
    idx = (idx + 1) & lmask;
  }
}

for (let i = 0; i < n; i++) {
  const c = buf[i];
  if (c > 96) {
    const v = c - 96;
    if (len === 0) start = i;
    if (len < 6) k1 = (k1 << 5) | v;
    else if (len < 12) k2 = (k2 << 5) | v;
    else {
      if (len === 12) lh = Math.imul(k1, 2654435761) ^ Math.imul(k2, 2246822519);
      lh = (Math.imul(lh, 31) + v) | 0;
    }
    len++;
  } else if (len !== 0) {
    insertWord(i);
    k1 = 0;
    k2 = 0;
    len = 0;
  }
}
if (len !== 0) insertWord(n);

// ---- partial top-10 selection: count desc, then lexicographic asc ----
function digits(x) {
  return x < 32 ? 1 : x < 1024 ? 2 : x < 32768 ? 3 : x < 1048576 ? 4 : x < 33554432 ? 5 : 6;
}
function packedLen(a1, a2) {
  return a2 !== 0 ? 6 + digits(a2) : digits(a1);
}
function packedChar(a1, a2, plen, i) {
  if (i < 6) {
    const l1 = plen < 6 ? plen : 6;
    return (a1 >> (5 * (l1 - 1 - i))) & 31;
  }
  return (a2 >> (5 * (plen - 1 - i))) & 31;
}
function packedLess(a1, a2, b1, b2) {
  const la = packedLen(a1, a2);
  const lb = packedLen(b1, b2);
  const m = la < lb ? la : lb;
  for (let i = 0; i < m; i++) {
    const ca = packedChar(a1, a2, la, i);
    const cb = packedChar(b1, b2, lb, i);
    if (ca !== cb) return ca < cb;
  }
  return la < lb;
}
function decodePacked(a1, a2) {
  const plen = packedLen(a1, a2);
  let s = '';
  for (let i = 0; i < plen; i++) s += String.fromCharCode(96 + packedChar(a1, a2, plen, i));
  return s;
}

const tK1 = new Int32Array(10);
const tK2 = new Int32Array(10);
const tC = new Int32Array(10);
const tS = new Array(10).fill(null); // decoded word when known (long words, or cached)
let tN = 0;

// candidate: packed (s === null) or long (s is its string, k1/k2 unused)
function consider(ck1, ck2, cc, cs) {
  if (tN === 10) {
    if (cc < tC[9]) return;
    if (cc === tC[9]) {
      const candS = cs !== null ? cs : null;
      let less;
      if (candS !== null || tS[9] !== null) {
        const a = candS !== null ? candS : decodePacked(ck1, ck2);
        const b = tS[9] !== null ? tS[9] : decodePacked(tK1[9], tK2[9]);
        less = a < b;
        if (!less) return;
        cs = a;
      } else {
        if (!packedLess(ck1, ck2, tK1[9], tK2[9])) return;
      }
    }
  }
  let pos = tN < 10 ? tN : 9;
  while (pos > 0) {
    const pc = tC[pos - 1];
    if (cc < pc) break;
    if (cc === pc) {
      let less;
      if (cs !== null || tS[pos - 1] !== null) {
        const a = cs !== null ? cs : decodePacked(ck1, ck2);
        const b = tS[pos - 1] !== null ? tS[pos - 1] : decodePacked(tK1[pos - 1], tK2[pos - 1]);
        less = a < b;
        if (less) cs = a;
      } else {
        less = packedLess(ck1, ck2, tK1[pos - 1], tK2[pos - 1]);
      }
      if (!less) break;
    }
    pos--;
  }
  const top = tN < 10 ? tN : 9;
  for (let j = top; j > pos; j--) {
    tK1[j] = tK1[j - 1];
    tK2[j] = tK2[j - 1];
    tC[j] = tC[j - 1];
    tS[j] = tS[j - 1];
  }
  tK1[pos] = ck1;
  tK2[pos] = ck2;
  tC[pos] = cc;
  tS[pos] = cs;
  if (tN < 10) tN++;
}

for (let i = 0; i < distinct.length; i++) {
  const b = distinct[i];
  const cc = table[b + 2];
  if (tN === 10 && cc < tC[9]) continue;
  consider(table[b], table[b + 1], cc, null);
}
for (let i = 0; i < ldistinct.length; i++) {
  const b = ldistinct[i];
  const cc = ltable[b + 2];
  if (tN === 10 && cc < tC[9]) continue;
  const off = ltable[b] - 1;
  const s = buf.toString('latin1', off, off + ltable[b + 1]);
  consider(0, 0, cc, s);
}

let out = '';
for (let i = 0; i < tN; i++) {
  const s = tS[i] !== null ? tS[i] : decodePacked(tK1[i], tK2[i]);
  out += s + ' ' + tC[i] + '\n';
}
fs.writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), out);
