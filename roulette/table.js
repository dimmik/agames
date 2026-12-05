// Стол ставок. Геометрия в логических координатах горизонтального стола:
//   x: 0..1 — зеро, 1..13 — 12 столбцов чисел, 13..14 — «2:1»
//   y: 0..3 — три ряда чисел (верхний: 3,6,9…), 3..4 — дюжины, 4..5 — ставки 1:1
// Вертикальный стол (телефон) — поворот той же геометрии: зеро сверху, 1-2-3 первой строкой.
// Сплиты, углы, стриты и линии ставятся касанием линий между числами.
import { colorOf } from './wheel.js';

const num = (c, r) => 3 * c + (3 - r); // столбец c 0..11, ряд r 0..2 (0 — верхний: 3,6,9…)
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const EVEN_BETS = [
  { label: '1–18', name: 'Малые 1–18', nums: range(1, 18) },
  { label: 'ЧЁТ', name: 'Чёт', nums: range(1, 36).filter(n => n % 2 === 0) },
  { label: '◆', name: 'Красное', nums: range(1, 36).filter(n => colorOf(n) === 'red'), cls: 'diamond red' },
  { label: '◆', name: 'Чёрное', nums: range(1, 36).filter(n => colorOf(n) === 'black'), cls: 'diamond black' },
  { label: 'НЕЧЕТ', name: 'Нечёт', nums: range(1, 36).filter(n => n % 2 === 1) },
  { label: '19–36', name: 'Большие 19–36', nums: range(19, 36) },
];
export const payoutOf = nums => 36 / nums.length - 1;

/** Кусочно-линейная ось: логическая координата → пиксели. */
class Axis {
  constructor(segs) {
    this.L = [0]; this.P = [0];
    for (const [l, p] of segs) { this.L.push(this.L.at(-1) + l); this.P.push(this.P.at(-1) + p); }
    this.len = this.P.at(-1);
  }
  seg(arr, v) { let i = 0; while (i < arr.length - 2 && v > arr[i + 1]) i++; return i; }
  fwd(l) { const i = this.seg(this.L, l); return this.P[i] + (l - this.L[i]) * (this.P[i + 1] - this.P[i]) / (this.L[i + 1] - this.L[i]); }
  inv(p) { const i = this.seg(this.P, p); return this.L[i] + (p - this.P[i]) * (this.L[i + 1] - this.L[i]) / (this.P[i + 1] - this.P[i]); }
  scale(l) { const i = this.seg(this.L, l); return (this.P[i + 1] - this.P[i]) / (this.L[i + 1] - this.L[i]); }
}

export class BetTable {
  constructor(root, { onPlace, onHover }) {
    this.root = root;
    this.onPlace = onPlace; this.onHover = onHover;
    this.locked = false;
    root.classList.add('bet-table');
    root.innerHTML = '<div class="cells"></div><div class="marks"></div><div class="chips"></div>';
    [this.cellsEl, this.marksEl, this.chipsEl] = root.children;
    this.numCells = new Map();
    this.bets = [];
    this.bindPointer();
  }

  // ---------- раскладка ----------
  layout({ width, maxHeight, vertical }) {
    this.vertical = vertical;
    if (!vertical) {
      const cw = width / 14;
      const ch = Math.max(34, Math.min(cw * 1.5, (maxHeight || 1e4) / 4.6, 110));
      const oh = Math.max(30, ch * 0.8);
      this.ax = new Axis([[1, cw], [12, 12 * cw], [1, cw]]);
      this.ay = new Axis([[3, 3 * ch], [1, oh], [1, oh]]);
      this.w = width; this.h = this.ay.len;
    } else {
      const cw = width / 4.6, ow = cw * 0.8;
      const rh = Math.max(25, Math.min(46, (maxHeight || 1e4) / 14.3, cw * 0.62));
      this.ax = new Axis([[1, rh * 1.3], [12, 12 * rh], [1, rh]]);
      this.ay = new Axis([[3, 3 * cw], [1, ow], [1, ow]]);
      this.w = width; this.h = this.ax.len;
    }
    this.root.style.width = this.w + 'px';
    this.root.style.height = this.h + 'px';
    this.root.classList.toggle('vertical', vertical);
    const unit = Math.min(this.ax.scale(5), this.ay.scale(1));
    this.root.style.setProperty('--unit', unit + 'px');
    this.chipSize = Math.round(Math.max(22, Math.min(46, unit * 0.72)));
    this.root.style.setProperty('--chip', this.chipSize + 'px');
    this.renderCells();
    this.renderChips();
  }

  rect(x0, y0, x1, y1) {
    if (!this.vertical) {
      const l = this.ax.fwd(x0), t = this.ay.fwd(y0);
      return { l, t, w: this.ax.fwd(x1) - l, h: this.ay.fwd(y1) - t };
    }
    const S = this.ay.len;
    const l = S - this.ay.fwd(y1), t = this.ax.fwd(x0);
    return { l, t, w: S - this.ay.fwd(y0) - l, h: this.ax.fwd(x1) - t };
  }
  pt(x, y) {
    return this.vertical ? { x: this.ay.len - this.ay.fwd(y), y: this.ax.fwd(x) } : { x: this.ax.fwd(x), y: this.ay.fwd(y) };
  }
  logical(px, py) {
    return this.vertical ? { x: this.ax.inv(py), y: this.ay.inv(this.ay.len - px) } : { x: this.ax.inv(px), y: this.ay.inv(py) };
  }

  renderCells() {
    const C = this.cellsEl;
    C.innerHTML = '';
    this.numCells.clear();
    this.outCells = new Map();
    const add = (x0, y0, x1, y1, cls, html, key) => {
      const r = this.rect(x0, y0, x1, y1);
      const d = document.createElement('div');
      d.className = 'cell ' + cls;
      d.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.w}px;height:${r.h}px`;
      d.innerHTML = html;
      C.append(d);
      if (key != null) this.outCells.set(key, d);
      return d;
    };
    this.numCells.set(0, add(0, 0, 1, 3, 'zero num-cell', '<span class="num green">0</span>'));
    for (let c = 0; c < 12; c++) for (let r = 0; r < 3; r++) {
      const n = num(c, r);
      this.numCells.set(n, add(1 + c, r, 2 + c, r + 1, 'num-cell', `<span class="num ${colorOf(n)}">${n}</span>`));
    }
    for (let r = 0; r < 3; r++) add(13, r, 14, r + 1, 'outside col', '<span>2:1</span>', this.keyOf(this.columnNums(r)));
    for (let k = 0; k < 3; k++) {
      add(1 + 4 * k, 3, 5 + 4 * k, 4, 'outside dozen', `<span>${['1–12', '13–24', '25–36'][k]}</span>`, this.keyOf(range(12 * k + 1, 12 * k + 12)));
    }
    EVEN_BETS.forEach((b, k) => {
      const inner = b.cls ? `<i class="${b.cls}"></i>` : `<span>${b.label}</span>`;
      add(1 + 2 * k, 4, 3 + 2 * k, 5, 'outside even', inner, this.keyOf(b.nums));
    });
  }

  columnNums(r) { return range(0, 11).map(c => num(c, r)); }
  keyOf(nums) { return [...nums].sort((a, b) => a - b).join(','); }

  // ---------- что под пальцем ----------
  hitTest(x, y) {
    const tx = Math.min(0.32, Math.max(0.16, 12 / this.ax.scale(5)));
    const ty = Math.min(0.32, Math.max(0.16, 12 / this.ay.scale(1)));
    const mk = (nums, type, sx, sy) => {
      const ns = [...new Set(nums)].sort((a, b) => a - b);
      return { key: ns.join(','), nums: ns, type, x: sx, y: sy, name: betName(type, ns) };
    };
    if (x < 0 || y < 0 || x > 14 || y > 5) return null;
    // поле чисел (с допуском у зеро и на линии стритов)
    if (x >= 1 - tx && x < 13 && y < 3 + ty * 0.8) {
      const u = x - 1, v = y;
      const k = Math.round(u), j = Math.round(v);
      const onV = Math.abs(u - k) < tx && k <= 11;
      const onH = Math.abs(v - j) < ty && j >= 1;
      const c = Math.max(0, Math.min(11, Math.floor(u))), r = Math.max(0, Math.min(2, Math.floor(v)));
      if (onV && onH) {
        if (j === 3) return k === 0 ? mk([0, 1, 2, 3], 'four', 1, 3)
          : mk([...[0, 1, 2].map(rr => num(k - 1, rr)), ...[0, 1, 2].map(rr => num(k, rr))], 'line', k + 1, 3);
        if (k === 0) return mk([0, num(0, j - 1), num(0, j)], 'trio', 1, j);
        return mk([num(k - 1, j - 1), num(k, j - 1), num(k - 1, j), num(k, j)], 'corner', k + 1, j);
      }
      if (onV) return k === 0 ? mk([0, num(0, r)], 'split', 1, r + 0.5) : mk([num(k - 1, r), num(k, r)], 'split', k + 1, r + 0.5);
      if (onH) return j === 3 ? mk([0, 1, 2].map(rr => num(c, rr)), 'street', c + 1.5, 3)
        : mk([num(c, j - 1), num(c, j)], 'split', c + 1.5, j);
      if (u < 0) return mk([0], 'straight', 0.5, 1.5);
      return mk([num(c, r)], 'straight', c + 1.5, r + 0.5);
    }
    if (x < 1 && y < 3) return mk([0], 'straight', 0.5, 1.5);
    if (x >= 13 && y < 3) { const r = Math.floor(y); return mk(this.columnNums(r), 'column', 13.5, r + 0.5); }
    if (y >= 3 && y < 4 && x >= 1 && x < 13) { const k = Math.floor((x - 1) / 4); return mk(range(12 * k + 1, 12 * k + 12), 'dozen', 3 + 4 * k, 3.5); }
    if (y >= 4 && x >= 1 && x < 13) { const k = Math.floor((x - 1) / 2); return mk(EVEN_BETS[k].nums, 'even:' + k, 2 + 2 * k, 4.5); }
    return null;
  }

  bindPointer() {
    const el = this.root;
    const local = e => { const b = el.getBoundingClientRect(); return this.logical(e.clientX - b.left, e.clientY - b.top); };
    let down = null;
    el.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || this.locked) return;
      const p = local(e); this.hover(this.hitTest(p.x, p.y));
    });
    el.addEventListener('pointerleave', () => this.hover(null));
    el.addEventListener('pointerdown', e => {
      if (this.locked) return;
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      if (e.pointerType !== 'mouse') { const p = local(e); this.hover(this.hitTest(p.x, p.y)); }
    });
    el.addEventListener('pointerup', e => {
      if (!down || this.locked) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (e.pointerType !== 'mouse') setTimeout(() => this.hover(null), 350);
      if (moved > 12) return;
      const p = local(e);
      const bet = this.hitTest(p.x, p.y);
      if (bet) this.onPlace(bet, e.button === 2);
    });
    el.addEventListener('pointercancel', () => { down = null; this.hover(null); });
    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (this.locked) return;
      const p = local(e); const bet = this.hitTest(p.x, p.y);
      if (bet) this.onPlace(bet, true);
    });
  }

  hover(bet) {
    const key = bet ? bet.key : null;
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    this.root.querySelectorAll('.hl').forEach(e => e.classList.remove('hl'));
    this.ghost?.remove(); this.ghost = null;
    if (bet) {
      if (bet.nums.length <= 6 || bet.type === 'column' || bet.type === 'dozen' || bet.type.startsWith('even'))
        bet.nums.forEach(n => this.numCells.get(n)?.classList.add('hl'));
      this.outCells.get(bet.key)?.classList.add('hl');
      if (bet.nums.length <= 6 && !this.bets.some(b => b.key === bet.key)) {
        const p = this.pt(bet.x, bet.y);
        this.ghost = document.createElement('div');
        this.ghost.className = 'ghost';
        this.ghost.style.cssText = `left:${p.x}px;top:${p.y}px`;
        this.marksEl.append(this.ghost);
      }
    }
    this.onHover && this.onHover(bet);
  }

  // ---------- фишки ----------
  setBets(bets) { this.bets = bets; this.renderChips(); }

  renderChips(fx = {}) {
    const C = this.chipsEl;
    const existing = new Map([...C.children].map(e => [e.dataset.key, e]));
    for (const b of this.bets) {
      let e = existing.get(b.key);
      existing.delete(b.key);
      if (!e) {
        e = document.createElement('div');
        e.dataset.key = b.key;
        C.append(e);
        if (fx.newKey === b.key) { e.classList.add('drop'); }
      }
      const p = this.pt(b.x, b.y);
      const d = chipDenom(b.amount);
      const layers = Math.min(5, stackHeight(b.amount));
      e.className = 'chip table-chip' + (e.classList.contains('drop') ? ' drop' : '');
      e.dataset.d = d;
      e.dataset.layers = layers;
      e.style.cssText = `left:${p.x}px;top:${p.y}px`;
      e.innerHTML = `<span>${short(b.amount)}</span>`;
      if (fx.newKey === b.key) { e.classList.remove('drop'); void e.offsetWidth; e.classList.add('drop'); }
    }
    existing.forEach(e => e.remove());
  }

  /** Анимация итога: выигравшие фишки светятся и «приносят» выплату, проигравшие уезжают. */
  settle(result) {
    const out = [];
    for (const e of this.chipsEl.children) {
      const b = this.bets.find(x => x.key === e.dataset.key);
      if (!b) continue;
      if (b.nums.includes(result)) {
        e.classList.add('won');
        const pay = b.amount * (payoutOf(b.nums) + 1);
        const f = document.createElement('div');
        f.className = 'payout';
        f.textContent = '+' + short(pay);
        f.style.cssText = e.style.cssText;
        this.marksEl.append(f);
        out.push(f);
      } else e.classList.add('lost');
    }
    return out;
  }

  markWinner(n) {
    this.clearMarks();
    const cell = this.numCells.get(n);
    cell?.classList.add('winner');
    const r = cell && { l: cell.offsetLeft, t: cell.offsetTop, w: cell.offsetWidth, h: cell.offsetHeight };
    if (r) {
      const d = document.createElement('div');
      d.className = 'dolly';
      d.style.cssText = `left:${r.l + r.w / 2}px;top:${r.t + r.h / 2}px`;
      this.marksEl.append(d);
    }
    this.winner = n;
  }
  clearMarks() {
    this.root.querySelectorAll('.winner').forEach(e => e.classList.remove('winner'));
    this.marksEl.querySelectorAll('.dolly,.payout').forEach(e => e.remove());
    this.winner = null;
  }
  setLocked(v) { this.locked = v; this.root.classList.toggle('locked', v); if (v) this.hover(null); }
}

// ---------- помощники ----------
const DENOMS = [1000, 500, 100, 25, 5, 1];
export function chipDenom(amount) { return DENOMS.find(d => amount >= d) || 1; }
function stackHeight(amount) {
  let n = 0;
  for (const d of DENOMS) { n += Math.floor(amount / d); amount %= d; }
  return n;
}
export function short(n) {
  if (n >= 1e6) return +(n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M';
  if (n >= 1e4) return Math.round(n / 1e3) + 'K';
  if (n >= 1e3) return +(n / 1e3).toFixed(1) + 'K';
  return String(n);
}
function betName(type, ns) {
  const list = ns.join('-');
  switch (type) {
    case 'straight': return `Число ${ns[0]}`;
    case 'split': return `Сплит ${ns.join('/')}`;
    case 'street': return `Стрит ${ns[0]}–${ns[2]}`;
    case 'trio': return `Трио ${list}`;
    case 'four': return 'Первые четыре 0-1-2-3';
    case 'corner': return `Угол ${list}`;
    case 'line': return `Линия ${ns[0]}–${ns[5]}`;
    case 'column': return `Колонна ${[1, 2, 3][ns[0] - 1]}-я`;
    case 'dozen': return `Дюжина ${ns[0]}–${ns[11]}`;
    default: return EVEN_BETS[+type.split(':')[1]].name;
  }
}
