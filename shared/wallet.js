// Общий кошелёк для всех игр набора (localStorage, синхронизация между вкладками).
const KEY = 'agames.wallet.v1';
export const START_BALANCE = 1000;
const listeners = new Set();

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v && Number.isFinite(v.balance) && v.balance >= 0) return v;
  } catch {}
  return { balance: START_BALANCE };
}
let data = read();
const emit = () => listeners.forEach(f => f(data.balance));
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  emit();
}

export const wallet = {
  get balance() { return data.balance; },
  add(delta) { data.balance = Math.max(0, Math.round(data.balance + delta)); save(); },
  /** Пополнить до стартовой суммы. */
  refill() { data.balance = Math.max(data.balance, START_BALANCE); save(); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

addEventListener('storage', e => { if (e.key === KEY) { data = read(); emit(); } });

export const fmt = n => Math.round(n).toLocaleString('ru-RU');
