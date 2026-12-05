// Колесо рулетки: «псевдо-3D» на canvas 2D.
// Колесо видно сверху под углом: всё рисуется в круге, а затем сжимается по вертикали (K).
// Ротор вращается, свет и блики — статичные слои поверх, поэтому ротор «блестит».

export const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = n => (n === 0 ? 'green' : REDS.has(n) ? 'red' : 'black');

const TAU = Math.PI * 2;
const SEG = TAU / 37;
const K = 0.6;            // сжатие по вертикали = наклон взгляда
export const ASPECT = 0.68; // высота холста / ширина
const pocketAngle = i => i * SEG - Math.PI / 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (a, m) => ((a % m) + m) % m;

const COLORS = {
  red: ['#d81f30', '#8f0b18'],
  black: ['#2a2a30', '#0c0c0f'],
  green: ['#17a554', '#07592a'],
};

export class Wheel {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.phi = Math.random() * TAU;   // угол ротора
    this.idle = 0.32;                 // рад/с — колесо всегда немного крутится
    this.boost = 0; this.boostTarget = 0;
    this.ball = { rel: pocketAngle(Math.floor(Math.random() * 37)), r: null, elev: 0, speed: 0 };
    this.spinState = null;
    this.glow = null;
    this.onHop = null; this.onFrame = null;
    this.last = performance.now();
    this.resize(300, 1);
    const loop = now => { this.tick(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  resize(cssW, zoom = 1) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const W = Math.max(120, cssW), H = W * ASPECT;
    let s = dpr * zoom;
    if (W * s > 2200) s = 2200 / W;
    this.W = W; this.H = H; this.s = s;
    this.canvas.width = Math.round(W * s);
    this.canvas.height = Math.round(H * s);
    this.canvas.style.width = W + 'px';
    this.canvas.style.height = H + 'px';
    this.cx = W / 2; this.cy = W * 0.32;
    this.R = W * 0.47;
    this.th = this.R * 0.085;          // толщина обода (видимая боковина)
    this.rR = this.R * 0.75;           // радиус ротора
    this.track = this.R * 0.875;       // радиус дорожки шарика
    this.pocketR = this.rR * 0.71;     // радиус лунок
    this.ballR = this.R * 0.03;
    if (this.ball.r == null || !this.spinState) this.ball.r = this.pocketR;
    this.bg = this.layer(g => this.drawBowl(g));
    this.fg = this.layer(g => this.drawGloss(g));
    this.rotor = this.makeRotor();
    this.draw();
  }

  layer(fn) {
    const c = document.createElement('canvas');
    c.width = this.canvas.width; c.height = this.canvas.height;
    const g = c.getContext('2d');
    g.setTransform(this.s, 0, 0, this.s, 0, 0);
    fn(g);
    return c;
  }

  // ---------- статичная чаша ----------
  drawBowl(g) {
    const { cx, cy, R, th } = this;
    // падающая тень
    g.save();
    g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = R * 0.12; g.shadowOffsetY = R * 0.07;
    g.fillStyle = '#000';
    g.beginPath(); g.ellipse(cx, cy + th, R * 0.98, R * K * 0.98, 0, 0, TAU); g.fill();
    g.restore();

    // боковина (толщина колеса)
    const side = g.createLinearGradient(cx - R, 0, cx + R, 0);
    side.addColorStop(0, '#1d0c03'); side.addColorStop(0.25, '#5a2c10');
    side.addColorStop(0.45, '#8a4a1e'); side.addColorStop(0.6, '#5a2c10'); side.addColorStop(1, '#170902');
    g.fillStyle = side;
    g.beginPath(); g.ellipse(cx, cy + th, R, R * K, 0, 0, Math.PI); g.lineTo(cx - R, cy); g.lineTo(cx + R, cy); g.fill();
    g.fillRect(cx - R, cy, 2 * R, th);
    // золотая полоска по низу боковины
    g.strokeStyle = 'rgba(241,209,137,.55)'; g.lineWidth = R * 0.008;
    g.beginPath(); g.ellipse(cx, cy + th * 0.55, R * 0.999, R * K, 0, 0.02, Math.PI - 0.02); g.stroke();

    g.save();
    g.translate(cx, cy); g.scale(1, K);
    // верх обода — дерево
    const rim = g.createLinearGradient(-R, -R, R, R);
    rim.addColorStop(0, '#b56a32'); rim.addColorStop(0.35, '#7a3d17');
    rim.addColorStop(0.7, '#4f230b'); rim.addColorStop(1, '#2c1104');
    g.fillStyle = rim; circle(g, R); g.fill();
    // лак: светлая дуга сверху слева
    g.strokeStyle = 'rgba(255,230,190,.35)'; g.lineWidth = R * 0.012;
    g.beginPath(); g.arc(0, 0, R * 0.985, Math.PI * 1.05, Math.PI * 1.65); g.stroke();
    // золотой кант
    ring(g, R * 0.955, R * 0.012, goldStroke(g, R));

    // дорожка шарика
    const tr = g.createRadialGradient(0, 0, R * 0.8, 0, 0, R * 0.94);
    tr.addColorStop(0, '#1a0d06'); tr.addColorStop(0.55, '#3a2112'); tr.addColorStop(1, '#130802');
    g.fillStyle = tr; circle(g, R * 0.94); g.fill();
    // скос к ротору (тёмный полированный)
    const ap = g.createRadialGradient(0, 0, this.rR, 0, 0, R * 0.83);
    ap.addColorStop(0, '#0c0604'); ap.addColorStop(0.5, '#3b2416'); ap.addColorStop(1, '#5c3a22');
    g.fillStyle = ap; circle(g, R * 0.83); g.fill();
    ring(g, R * 0.83, R * 0.006, 'rgba(255,220,160,.35)');
    // блик на дорожке
    const hl = g.createLinearGradient(-R, -R, R * 0.3, R * 0.3);
    hl.addColorStop(0, 'rgba(255,240,210,.18)'); hl.addColorStop(0.5, 'rgba(255,240,210,0)');
    g.fillStyle = hl; g.beginPath(); g.arc(0, 0, R * 0.94, 0, TAU); g.arc(0, 0, R * 0.83, 0, TAU, true); g.fill();

    // ромбы-отбойники
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8 + TAU / 16;
      const big = i % 2 === 0;
      g.save();
      g.rotate(a); g.translate(R * 0.79, 0);
      const L = R * (big ? 0.05 : 0.035), Wd = R * 0.022;
      const dg = g.createLinearGradient(-L, -Wd, L, Wd);
      dg.addColorStop(0, '#fff8e1'); dg.addColorStop(0.45, '#c9a45a'); dg.addColorStop(1, '#5d4317');
      g.fillStyle = dg;
      g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = R * 0.01; g.shadowOffsetY = R * 0.01;
      g.beginPath();
      if (big) { g.moveTo(-L, 0); g.lineTo(0, -Wd); g.lineTo(L, 0); g.lineTo(0, Wd); }
      else { g.moveTo(0, -L); g.lineTo(Wd, 0); g.lineTo(0, L); g.lineTo(-Wd, 0); }
      g.closePath(); g.fill();
      g.restore();
    }
    // тень от края чаши на ротор
    const sh = g.createRadialGradient(0, 0, this.rR * 0.98, 0, 0, this.rR * 1.06);
    sh.addColorStop(0, 'rgba(0,0,0,.9)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh; circle(g, this.rR * 1.06); g.fill();
    g.restore();
  }

  // ---------- блики поверх ротора ----------
  drawGloss(g) {
    const { cx, cy, rR } = this;
    g.save();
    g.translate(cx, cy); g.scale(1, K);
    g.beginPath(); g.arc(0, 0, rR, 0, TAU); g.clip();
    // затемнение к краю (ротор утоплен в чашу)
    const e = g.createRadialGradient(0, -rR * 0.08, rR * 0.82, 0, 0, rR);
    e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,.55)');
    g.fillStyle = e; g.fillRect(-rR, -rR, 2 * rR, 2 * rR);
    // свет сверху-слева, тень снизу-справа
    const l = g.createLinearGradient(-rR, -rR, rR, rR);
    l.addColorStop(0, 'rgba(255,245,225,.2)'); l.addColorStop(0.45, 'rgba(255,245,225,0)');
    l.addColorStop(0.7, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = l; g.fillRect(-rR, -rR, 2 * rR, 2 * rR);
    // мягкий блик
    const sp = g.createRadialGradient(-rR * 0.42, -rR * 0.5, 0, -rR * 0.42, -rR * 0.5, rR * 0.55);
    sp.addColorStop(0, 'rgba(255,255,255,.22)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sp; g.fillRect(-rR, -rR, 2 * rR, 2 * rR);
    g.restore();
  }

  // ---------- ротор (спрайт, вращается) ----------
  makeRotor() {
    const size = Math.ceil(2 * this.rR * this.s);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const r = size / 2;
    g.translate(r, r);

    // основа — дерево
    const wood = g.createRadialGradient(0, 0, 0, 0, 0, r);
    wood.addColorStop(0, '#8a4d22'); wood.addColorStop(0.55, '#5e2d10'); wood.addColorStop(1, '#2a1205');
    g.fillStyle = wood; circle(g, r); g.fill();

    const rNumIn = r * 0.82, rPocIn = r * 0.6;
    for (let i = 0; i < 37; i++) {
      const n = ORDER[i];
      const [c1, c2] = COLORS[colorOf(n)];
      const a0 = pocketAngle(i) - SEG / 2, a1 = a0 + SEG;
      // кольцо с номерами
      const gn = g.createRadialGradient(0, 0, rNumIn, 0, 0, r);
      gn.addColorStop(0, c2); gn.addColorStop(0.5, c1); gn.addColorStop(1, c2);
      g.fillStyle = gn; sector(g, rNumIn, r, a0, a1); g.fill();
      // лунка: тёмная к центру и к краям
      const gp = g.createRadialGradient(0, 0, rPocIn, 0, 0, rNumIn);
      gp.addColorStop(0, '#000'); gp.addColorStop(0.25, c2); gp.addColorStop(0.7, c1); gp.addColorStop(1, c2);
      g.fillStyle = gp; sector(g, rPocIn, rNumIn, a0, a1); g.fill();
    }
    // внутренняя тень в лунках (стенки)
    const ps = g.createRadialGradient(0, 0, rPocIn, 0, 0, rNumIn);
    ps.addColorStop(0, 'rgba(0,0,0,.65)'); ps.addColorStop(0.35, 'rgba(0,0,0,0)');
    ps.addColorStop(0.85, 'rgba(0,0,0,0)'); ps.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = ps; g.beginPath(); g.arc(0, 0, rNumIn, 0, TAU); g.arc(0, 0, rPocIn, 0, TAU, true); g.fill();

    // перегородки (лады): серебро
    for (let i = 0; i < 37; i++) {
      const a = pocketAngle(i) - SEG / 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = r * 0.016;
      line(g, ca, sa, rPocIn, rNumIn, r * 0.006);
      g.strokeStyle = '#e9e4d6'; g.lineWidth = r * 0.009;
      line(g, ca, sa, rPocIn, rNumIn, 0);
      g.strokeStyle = 'rgba(241,209,137,.55)'; g.lineWidth = r * 0.005;
      line(g, ca, sa, rNumIn, r, 0);
    }
    ring(g, r * 0.995, r * 0.012, goldStroke(g, r));
    ring(g, rNumIn, r * 0.012, '#e9e4d6');
    ring(g, rPocIn, r * 0.016, goldStroke(g, r));

    // номера
    g.fillStyle = '#fff';
    g.font = `700 ${r * 0.095}px Georgia, "Times New Roman", serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = r * 0.01;
    for (let i = 0; i < 37; i++) {
      g.save();
      g.rotate(pocketAngle(i) + Math.PI / 2);
      g.fillText(String(ORDER[i]), 0, -(rNumIn + r) / 2);
      g.restore();
    }
    g.shadowColor = 'transparent';

    // конус в центре: дерево с золотыми вставками
    const cone = g.createRadialGradient(0, 0, r * 0.05, 0, 0, rPocIn);
    cone.addColorStop(0, '#c57a3c'); cone.addColorStop(0.5, '#8a4b20'); cone.addColorStop(1, '#4a200a');
    g.fillStyle = cone; circle(g, rPocIn - r * 0.008); g.fill();
    for (let j = 0; j < 8; j++) {
      g.save(); g.rotate(j * TAU / 8);
      g.strokeStyle = j % 2 ? 'rgba(241,209,137,.35)' : 'rgba(241,209,137,.7)';
      g.lineWidth = r * (j % 2 ? 0.006 : 0.012);
      g.beginPath(); g.moveTo(0, -r * 0.2); g.lineTo(0, -rPocIn * 0.95); g.stroke();
      g.restore();
    }
    ring(g, r * 0.35, r * 0.008, 'rgba(241,209,137,.5)');
    return c;
  }

  // ---------- кадр ----------
  tick(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    // скорость ротора: тихое вращение + разгон при запуске
    this.boost += (this.boostTarget - this.boost) * Math.min(1, dt * 2.5);
    this.boostTarget *= Math.exp(-dt / 3.5);
    this.phi = mod(this.phi + (this.idle + this.boost) * dt, TAU);
    if (this.spinState) this.updateBall(now);
    if (this.onFrame) this.onFrame(this.ball);
    if (!document.hidden) this.draw(now);
  }

  updateBall(now) {
    const S = this.spinState, b = this.ball;
    const s = Math.min(1, (now - S.t0) / 1000 / S.T);
    const prevRel = b.rel;
    let rel = S.relEnd + S.A * Math.pow(1 - s, S.n);
    let r = this.track, elev = 0;
    if (s < 0.06) {
      const u = s / 0.06;
      r = S.r0 + (this.track - S.r0) * smooth(0, 1, u);
      elev = Math.sin(Math.PI * u) * this.R * 0.06;
    } else if (s >= S.sd) {
      const u = (s - S.sd) / (1 - S.sd);
      const drop = smooth(0, 0.35, u);
      const env = Math.pow(1 - u, 2.2);
      const hop = Math.abs(Math.sin(Math.PI * S.nh * u)) * env * Math.min(1, u / 0.05);
      r = this.track + (this.pocketR - this.track) * drop + hop * this.R * 0.035 * (1 - drop * 0.6);
      elev = hop * this.R * 0.05;
      rel += S.J * Math.sin(TAU * 1.4 * u) * u * Math.pow(1 - u, 2) * 4;
      const hi = Math.floor(S.nh * u);
      if (hi !== S.lastHop && u < 0.95) { S.lastHop = hi; if (hi > 0 && this.onHop) this.onHop(env); }
    }
    b.speed = Math.abs(rel - prevRel) * 60;
    b.inBowl = s >= S.sd;
    b.rel = rel; b.r = r; b.elev = elev;
    if (s >= 1) {
      b.rel = mod(S.relEnd, TAU); b.r = this.pocketR; b.elev = 0; b.speed = 0;
      this.spinState = null;
      this.glow = { idx: S.idx, t0: now };
      S.resolve();
    }
  }

  /** Запуск: шарик остановится в лунке target. Возвращает Promise. */
  spin(target) {
    const idx = ORDER.indexOf(target);
    const alpha = pocketAngle(idx);
    const T = 7 + Math.random() * 1.3;
    const minA = (6 + Math.random() * 1.5) * TAU;
    const relStart = this.ball.rel;
    const d = relStart - alpha;
    const m = Math.ceil((minA - d) / TAU);
    const A = d + m * TAU;
    this.glow = null;
    this.boostTarget = 1.6;
    return new Promise(resolve => {
      this.spinState = {
        t0: performance.now(), T, A, idx, n: 2.6,
        relEnd: relStart - A, r0: this.ball.r,
        sd: 0.5 + Math.random() * 0.08, nh: 5 + Math.floor(Math.random() * 3),
        J: (Math.random() * 2 - 1) * 0.4, lastHop: 0, resolve,
      };
    });
  }

  get spinning() { return !!this.spinState; }

  draw(now = performance.now()) {
    const { ctx: g, s, cx, cy, rR } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.bg, 0, 0);
    g.setTransform(s, 0, 0, s, 0, 0);
    g.save();
    g.translate(cx, cy); g.scale(1, K); g.rotate(this.phi);
    g.drawImage(this.rotor, -rR, -rR, 2 * rR, 2 * rR);
    // подсветка выигравшей лунки
    if (this.glow) {
      const t = (now - this.glow.t0) / 1000;
      const a = pocketAngle(this.glow.idx);
      const pulse = 0.55 + 0.45 * Math.sin(t * 6);
      g.save();
      g.shadowColor = '#ffe9a8'; g.shadowBlur = rR * 0.08;
      g.strokeStyle = `rgba(255,236,170,${0.5 + 0.5 * pulse})`; g.lineWidth = rR * 0.025;
      sector(g, rR * 0.6, rR * 0.995, a - SEG / 2, a + SEG / 2); g.stroke();
      g.restore();
    }
    g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.fg, 0, 0);
    g.setTransform(s, 0, 0, s, 0, 0);
    this.drawTurret(g);
    this.drawBall(g);
  }

  drawTurret(g) {
    const { cx, cy, rR, phi } = this;
    const e = rR * 0.16;                 // высота «стойки»
    const L = rR * 0.27;
    // основание
    const base = g.createRadialGradient(cx - rR * 0.04, cy - rR * 0.03, 0, cx, cy, rR * 0.17);
    base.addColorStop(0, '#fff3c4'); base.addColorStop(0.4, '#d9a94d'); base.addColorStop(1, '#5c3d0e');
    g.fillStyle = base;
    g.beginPath(); g.ellipse(cx, cy, rR * 0.17, rR * 0.17 * K, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.beginPath(); g.ellipse(cx + rR * 0.02, cy + rR * 0.02, rR * 0.07, rR * 0.07 * K, 0, 0, TAU); g.fill();

    const arms = [0, 1, 2, 3].map(j => {
      const a = phi + j * Math.PI / 2 + Math.PI / 4;
      return { a, x: cx + Math.cos(a) * L, y: cy + Math.sin(a) * L * K - e * 0.82, depth: Math.sin(a) };
    }).sort((p, q) => p.depth - q.depth);
    const topY = cy - e;
    const drawArm = p => {
      const lg = g.createLinearGradient(cx, topY, p.x, p.y);
      lg.addColorStop(0, '#fbe6a8'); lg.addColorStop(1, '#a8771f');
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = rR * 0.04; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx, topY + rR * 0.02); g.lineTo(p.x, p.y + rR * 0.02); g.stroke();
      g.strokeStyle = lg; g.lineWidth = rR * 0.028;
      g.beginPath(); g.moveTo(cx, topY + rR * 0.01); g.lineTo(p.x, p.y); g.stroke();
      knob(g, p.x, p.y, rR * 0.04);
    };
    arms.filter(p => p.depth < 0).forEach(drawArm);
    // стойка
    const colW = rR * 0.045;
    const cg = g.createLinearGradient(cx - colW, 0, cx + colW, 0);
    cg.addColorStop(0, '#6b4a12'); cg.addColorStop(0.35, '#fff1c2'); cg.addColorStop(1, '#7a5518');
    g.fillStyle = cg;
    g.fillRect(cx - colW, topY, colW * 2, e);
    g.beginPath(); g.ellipse(cx, cy, colW, colW * K, 0, 0, Math.PI); g.fill();
    knob(g, cx, topY, rR * 0.065);
    arms.filter(p => p.depth >= 0).forEach(drawArm);
  }

  drawBall(g) {
    const b = this.ball;
    const a = this.phi + b.rel;
    const x = this.cx + Math.cos(a) * b.r;
    const yb = this.cy + Math.sin(a) * b.r * K;
    const y = yb - b.elev - this.ballR * 0.6;
    const br = this.ballR * (1 + 0.07 * Math.sin(a));
    // тень на поверхности
    g.fillStyle = `rgba(0,0,0,${0.45 - Math.min(0.25, b.elev / this.R)})`;
    g.beginPath();
    g.ellipse(x + br * 0.35, yb + br * 0.15, br * (1.1 + b.elev / this.R), br * 0.55, 0, 0, TAU);
    g.fill();
    const bg = g.createRadialGradient(x - br * 0.35, y - br * 0.4, br * 0.05, x, y, br);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.45, '#eceae4'); bg.addColorStop(1, '#8c8a85');
    g.fillStyle = bg;
    g.beginPath(); g.arc(x, y, br, 0, TAU); g.fill();
  }
}

// ---------- помощники рисования ----------
function circle(g, r) { g.beginPath(); g.arc(0, 0, r, 0, TAU); }
function sector(g, r0, r1, a0, a1) {
  g.beginPath(); g.arc(0, 0, r1, a0, a1); g.arc(0, 0, r0, a1, a0, true); g.closePath();
}
function ring(g, r, w, style) { g.strokeStyle = style; g.lineWidth = w; circle(g, r); g.stroke(); }
function line(g, ca, sa, r0, r1, off) {
  g.beginPath(); g.moveTo(ca * r0 + off, sa * r0 + off); g.lineTo(ca * r1 + off, sa * r1 + off); g.stroke();
}
function goldStroke(g, r) {
  const gr = g.createLinearGradient(-r, -r, r, r);
  gr.addColorStop(0, '#fff1c2'); gr.addColorStop(0.3, '#d6a246'); gr.addColorStop(0.6, '#f7dc95'); gr.addColorStop(1, '#7a5518');
  return gr;
}
function knob(g, x, y, r) {
  const k = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
  k.addColorStop(0, '#fffbe8'); k.addColorStop(0.45, '#e3b75c'); k.addColorStop(1, '#6b4a12');
  g.fillStyle = k; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
