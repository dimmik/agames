import { Wheel, ASPECT, colorOf } from './wheel.js';
import { BetTable, payoutOf, short } from './table.js';
import { wallet, fmt, START_BALANCE } from '../shared/wallet.js';
import * as sfx from '../shared/sfx.js';
import { registerSW, setupInstall } from '../shared/pwa.js';

const STORE = 'agames.roulette.v1';
const DENOMS = [1, 5, 25, 100, 500];
const $ = s => document.querySelector(s);

const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const state = {
  chip: DENOMS.includes(saved.chip) ? saved.chip : 5,
  history: Array.isArray(saved.history) ? saved.history.slice(0, 40) : [],
  lastBets: Array.isArray(saved.lastBets) ? saved.lastBets : [],
  bets: [],
  undo: [],
  phase: 'bet', // bet | spin | result
};
const persist = () => {
  try { localStorage.setItem(STORE, JSON.stringify({ chip: state.chip, history: state.history, lastBets: state.lastBets })); } catch {}
};

// ---------- элементы ----------
const wheelWrap = $('#wheelWrap');
const wheel = new Wheel($('#wheel'));
const table = new BetTable($('#table'), { onPlace: placeBet, onHover: showHint });
const ui = {
  balance: $('#balance'), bet: $('#betTotal'), win: $('#lastWin'), history: $('#history'),
  chips: $('#chips'), spin: $('#spinBtn'), undo: $('#undoBtn'), clear: $('#clearBtn'),
  repeat: $('#repeatBtn'), double: $('#doubleBtn'), hint: $('#hint'), badge: $('#resultBadge'),
  sound: $('#soundBtn'), refill: $('#refillBtn'), toast: $('#toast'),
};

// ---------- фишки-номиналы ----------
for (const d of DENOMS) {
  const b = document.createElement('button');
  b.className = 'chip pick';
  b.dataset.d = d;
  b.innerHTML = `<span>${d}</span>`;
  b.setAttribute('aria-label', `Фишка ${d}`);
  b.addEventListener('click', () => { state.chip = d; persist(); sfx.click({ freq: 3000, dur: 0.03, gain: 0.3 }); renderChipPicker(); });
  ui.chips.append(b);
}
function renderChipPicker() {
  for (const b of ui.chips.children) b.classList.toggle('active', +b.dataset.d === state.chip);
}

// ---------- ставки ----------
const betTotal = () => state.bets.reduce((s, b) => s + b.amount, 0);
const available = () => wallet.balance - (state.phase === 'bet' ? betTotal() : 0);

function snapshot() { return state.bets.map(b => ({ ...b })); }
function pushUndo() { state.undo.push(snapshot()); if (state.undo.length > 200) state.undo.shift(); }

function placeBet(bet, remove = false) {
  if (state.phase === 'spin') return;
  if (state.phase === 'result') finishRound();
  table.clearMarks();
  const cur = state.bets.find(b => b.key === bet.key);
  if (remove) {
    if (!cur) return;
    pushUndo();
    cur.amount -= Math.min(cur.amount, state.chip);
    if (cur.amount <= 0) state.bets = state.bets.filter(b => b !== cur);
    sfx.click({ freq: 1800, dur: 0.04, gain: 0.3 });
  } else {
    if (available() < state.chip) {
      const can = available();
      if (can <= 0) { toast('Не хватает фишек'); shake(ui.balance); return; }
      toast(`Не хватает на ${state.chip} — ставлю ${can}`);
      return addAmount(bet, cur, can);
    }
    addAmount(bet, cur, state.chip);
    return;
  }
  table.setBets(state.bets);
  render();
}
function addAmount(bet, cur, amount) {
  pushUndo();
  if (cur) cur.amount += amount;
  else state.bets.push({ key: bet.key, nums: bet.nums, x: bet.x, y: bet.y, name: bet.name, amount });
  sfx.chip(); sfx.haptic(8);
  table.bets = state.bets;
  table.renderChips({ newKey: bet.key });
  flashHint(`${bet.name} · ${payoutOf(bet.nums)}:1 · ставка ${fmt((cur || state.bets.at(-1)).amount)}`);
  render();
}

function undo() {
  if (state.phase !== 'bet' || !state.undo.length) return;
  state.bets = state.undo.pop();
  table.setBets(state.bets); render();
  sfx.click({ freq: 2000, dur: 0.03, gain: 0.3 });
}
function clearBets() {
  if (state.phase !== 'bet' || !state.bets.length) return;
  pushUndo(); state.bets = []; table.setBets(state.bets); render();
  sfx.click({ freq: 1500, dur: 0.06, gain: 0.3 });
}
function repeatBets() {
  if (state.phase === 'result') finishRound();
  if (state.phase !== 'bet' || !state.lastBets.length) return;
  const total = state.lastBets.reduce((s, b) => s + b.amount, 0);
  if (total > wallet.balance) { toast('Не хватает фишек на повтор'); return; }
  pushUndo(); state.bets = state.lastBets.map(b => ({ ...b }));
  table.setBets(state.bets); sfx.chip(); render();
}
function doubleBets() {
  if (state.phase !== 'bet' || !state.bets.length) return;
  if (betTotal() * 2 > wallet.balance) { toast('Не хватает фишек, чтобы удвоить'); return; }
  pushUndo(); state.bets.forEach(b => (b.amount *= 2));
  table.setBets(state.bets); sfx.chip(); render();
}

// ---------- вращение ----------
function randomNumber() {
  const a = new Uint32Array(1);
  const lim = Math.floor(2 ** 32 / 37) * 37; // без перекоса по модулю
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % 37;
}

let rollNodes = null;
function rollStart() {
  const c = sfx.audio(); if (!c || sfx.sound.muted) return;
  const src = c.createBufferSource(); src.buffer = sfx.noiseBuffer(); src.loop = true;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.4;
  const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 2500;
  const g = c.createGain(); g.gain.value = 0;
  src.connect(f).connect(f2).connect(g).connect(sfx.output()); src.start();
  rollNodes = { src, f, g, c };
}
function rollStop() {
  if (!rollNodes) return;
  const { src, g, c } = rollNodes;
  g.gain.setTargetAtTime(0, c.currentTime, 0.05); src.stop(c.currentTime + 0.3);
  rollNodes = null;
}
wheel.onFrame = ball => {
  if (!rollNodes) return;
  const v = Math.min(1, ball.speed / 14);
  const { g, f, c } = rollNodes;
  g.gain.setTargetAtTime(ball.inBowl ? v * 0.25 : v * 0.5, c.currentTime, 0.05);
  f.frequency.setTargetAtTime(400 + v * 900, c.currentTime, 0.05);
};
wheel.onHop = strength => {
  sfx.click({ freq: 2600 + Math.random() * 1500, q: 8, dur: 0.035, gain: 0.15 + strength * 0.5 });
};

async function spin() {
  if (state.phase === 'spin') return;
  if (state.phase === 'result') finishRound();
  const total = betTotal();
  if (total > wallet.balance) { toast('Не хватает фишек'); return; }
  state.phase = 'spin';
  if (total > 0) { state.lastBets = snapshot(); persist(); }
  wallet.add(-total);
  table.setLocked(true); table.clearMarks();
  ui.badge.classList.remove('show');
  render();
  focusWheel(true);
  rollStart();
  const result = randomNumber();
  await wheel.spin(result);
  rollStop();
  // расчёт
  const won = state.bets.filter(b => b.nums.includes(result));
  const payout = won.reduce((s, b) => s + b.amount * (payoutOf(b.nums) + 1), 0);
  if (payout) wallet.add(payout);
  state.history.unshift(result); state.history.length = Math.min(state.history.length, 40);
  persist();
  state.phase = 'result';
  state.lastPayout = payout; state.lastStake = total;
  showResult(result, payout, total);
  table.markWinner(result);
  table.settle(result);
  render();
  setTimeout(() => focusWheel(false), 1600);
  state.resultTimer = setTimeout(() => { if (state.phase === 'result') finishRound(); }, 4500);
}

function finishRound() {
  clearTimeout(state.resultTimer);
  state.phase = 'bet';
  state.bets = []; state.undo = [];
  table.setLocked(false);
  table.setBets(state.bets);
  focusWheel(false);
  render();
}

function showResult(n, payout, stake) {
  const col = colorOf(n);
  const name = n === 0 ? 'ЗЕРО' : `${col === 'red' ? 'КРАСНОЕ' : 'ЧЁРНОЕ'} · ${n % 2 ? 'НЕЧЕТ' : 'ЧЁТ'}`;
  ui.badge.innerHTML = `<b class="ball-num ${col}">${n}</b><small>${name}</small>` +
    (payout ? `<em class="plus">+${fmt(payout)}</em>` : stake ? `<em class="minus">−${fmt(stake)}</em>` : '');
  ui.badge.classList.add('show');
  if (payout) {
    sfx.win(payout >= stake * 10); sfx.haptic([20, 40, 20]);
    ui.win.textContent = '+' + fmt(payout);
    ui.win.className = 'value plus';
  } else if (stake) {
    sfx.lose(); ui.win.textContent = '−' + fmt(stake); ui.win.className = 'value minus';
  } else { ui.win.textContent = '—'; ui.win.className = 'value'; }
}

// ---------- крупный план колеса на маленьких экранах ----------
function focusWheel(on) {
  const r = wheelWrap.getBoundingClientRect();
  const want = on && r.width < Math.min(innerWidth, innerHeight) * 0.62;
  document.body.classList.toggle('wheel-focus', want);
  if (!want) { wheelWrap.style.transform = ''; return; }
  const target = Math.min(innerWidth * 0.94, (innerHeight * 0.8) / ASPECT);
  const sc = target / r.width;
  const dx = innerWidth / 2 - (r.left + r.width / 2);
  const dy = innerHeight * 0.45 - (r.top + r.height / 2);
  wheelWrap.style.transform = `translate(${dx}px, ${dy}px) scale(${sc})`;
}

// ---------- отрисовка интерфейса ----------
let shownBalance = wallet.balance;
let balAnim = null;
function render() {
  const bal = available();
  animateNumber(bal);
  ui.bet.textContent = fmt(state.phase === 'bet' ? betTotal() : state.lastStake ?? betTotal());
  const betting = state.phase !== 'spin';
  ui.spin.disabled = !betting;
  ui.spin.querySelector('span').textContent = state.phase === 'spin' ? 'Крутится…' : 'Крутить';
  ui.undo.disabled = state.phase !== 'bet' || !state.undo.length;
  ui.clear.disabled = state.phase !== 'bet' || !state.bets.length;
  ui.double.disabled = state.phase !== 'bet' || !state.bets.length;
  ui.repeat.disabled = !betting || !state.lastBets.length;
  ui.refill.hidden = !(wallet.balance < 1 && state.phase !== 'spin' && !state.bets.length);
  ui.history.innerHTML = state.history.slice(0, 14)
    .map((n, i) => `<span class="pill ${colorOf(n)}${i === 0 ? ' last' : ''}">${n}</span>`).join('');
  renderChipPicker();
}
function animateNumber(target) {
  cancelAnimationFrame(balAnim);
  const from = shownBalance, t0 = performance.now(), dur = Math.abs(target - from) > 0 ? 450 : 0;
  const step = now => {
    const k = dur ? Math.min(1, (now - t0) / dur) : 1;
    shownBalance = from + (target - from) * (1 - Math.pow(1 - k, 3));
    ui.balance.textContent = fmt(shownBalance);
    if (k < 1) balAnim = requestAnimationFrame(step);
  };
  step(t0);
}
wallet.onChange(() => render());

let hintTimer = null;
function showHint(bet) {
  if (hintTimer) return;
  ui.hint.textContent = bet ? `${bet.name} · выплата ${payoutOf(bet.nums)}:1` : defaultHint();
}
function flashHint(text) {
  clearTimeout(hintTimer);
  ui.hint.textContent = text;
  hintTimer = setTimeout(() => { hintTimer = null; ui.hint.textContent = defaultHint(); }, 1600);
}
const defaultHint = () => matchMedia('(pointer: coarse)').matches
  ? 'Касание числа — ставка. На линии между числами — сплит, угол, стрит.'
  : 'Клик — ставка, правый клик — снять. Линии и углы между числами — сплиты и углы. Пробел — крутить.';

function toast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => ui.toast.classList.remove('show'), 1800);
}
function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

// ---------- раскладка под экран ----------
function layout() {
  const ww = wheelWrap.clientWidth;
  wheel.resize(ww, isCompact() ? 2.2 : 1);
  const felt = $('.felt');
  const cs = getComputedStyle(felt);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) * 2;
  const width = Math.floor(felt.clientWidth - padX);
  const vertical = width < 540 && innerHeight > innerWidth;
  // верх стола без учёта вертикального центрирования сетки (иначе высота «гуляет» по кругу)
  const game = $('.game');
  const gridTop = game.getBoundingClientRect().top + scrollY + parseFloat(getComputedStyle(game).paddingTop);
  const top = gridTop + felt.getBoundingClientRect().top - $('.wheel-zone').getBoundingClientRect().top;
  // стол на одном экране вместе с панелью управления (под столом ещё строка подсказки)
  const below = isWide() ? $('#controls').offsetHeight : $('#controls').offsetHeight + 4;
  const maxHeight = innerHeight - top - padY - below - 26;
  table.layout({ width, maxHeight: Math.max(maxHeight, vertical ? 360 : 190), vertical });
}
const isWide = () => getComputedStyle($('.game')).gridTemplateAreas.includes('wheel table');
const isCompact = () => wheelWrap.clientWidth < Math.min(innerWidth, innerHeight) * 0.62;
let rz = null;
const relayout = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(layout); };
new ResizeObserver(relayout).observe(document.documentElement);
addEventListener('orientationchange', relayout);

// ---------- кнопки и клавиши ----------
ui.spin.addEventListener('click', spin);
ui.undo.addEventListener('click', undo);
ui.clear.addEventListener('click', clearBets);
ui.repeat.addEventListener('click', repeatBets);
ui.double.addEventListener('click', doubleBets);
ui.refill.addEventListener('click', () => { wallet.refill(); toast(`Баланс пополнен до ${fmt(START_BALANCE)}`); sfx.chip(); });
wheelWrap.addEventListener('click', () => { if (state.phase === 'result') finishRound(); });
ui.sound.addEventListener('click', () => { sfx.sound.toggle(); renderSound(); });
const renderSound = () => {
  ui.sound.textContent = sfx.sound.muted ? '🔇' : '🔊';
  ui.sound.setAttribute('aria-label', sfx.sound.muted ? 'Включить звук' : 'Выключить звук');
};
addEventListener('keydown', e => {
  if (e.target.closest('input,textarea')) return;
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); spin(); }
  else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); }
  else if (e.code === 'KeyR') repeatBets();
  else if (e.code === 'KeyD') doubleBets();
  else if (e.code === 'Escape') clearBets();
  else if (/^Digit[1-5]$/.test(e.code)) { state.chip = DENOMS[+e.code.slice(5) - 1]; persist(); renderChipPicker(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) rollStop(); });

// ---------- старт ----------
renderSound();
ui.hint.textContent = defaultHint();
render();
layout();
setupInstall($('#installBtn'), 'Рулетка');
registerSW('sw.js');

// Для проверки: ?demo — поставить несколько фишек и крутить
if (new URLSearchParams(location.search).has('demo')) {
  setTimeout(() => {
    const at = (x, y) => table.hitTest(x, y);
    [at(5.5, 1.5), at(7, 1), at(9, 2), at(4, 3), at(2, 4.5), at(13.5, 0.5), at(6, 4.5), at(0.5, 1.5)]
      .forEach(b => b && addAmount(b, state.bets.find(x => x.key === b.key), 25));
    if (new URLSearchParams(location.search).has('spin')) spin();
  }, 300);
}
