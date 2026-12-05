import { GAMES } from './shared/games.js';
import { wallet, fmt } from './shared/wallet.js';
import { registerSW, setupInstall } from './shared/pwa.js';

const list = document.getElementById('games');
for (const g of GAMES) {
  const li = document.createElement('li');
  li.innerHTML = `
    <a class="card" href="${g.path}">
      <span class="card-art"><img src="${g.icon}" alt="" width="120" height="120"></span>
      <span class="card-body">
        <b>${g.title}</b>
        <small>${g.subtitle}</small>
        <span class="btn red small play">Играть</span>
      </span>
    </a>`;
  list.append(li);
}

// Объём карточки: лёгкий наклон за указателем
for (const card of document.querySelectorAll('.card')) {
  card.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(700px) rotateX(${-y * 8}deg) rotateY(${x * 10}deg) translateY(-4px)`;
    card.style.setProperty('--gx', `${(x + 0.5) * 100}%`);
    card.style.setProperty('--gy', `${(y + 0.5) * 100}%`);
  });
  card.addEventListener('pointerleave', () => { card.style.transform = ''; });
}

const bal = document.getElementById('balance');
const showBal = () => { bal.textContent = fmt(wallet.balance); };
wallet.onChange(showBal); showBal();

setupInstall(document.getElementById('installBtn'), 'agames — весь набор');
registerSW('sw.js');
// Воркеры игр — чтобы установленный набор работал без сети целиком
for (const g of GAMES) registerSW(g.path + 'sw.js', g.path);
