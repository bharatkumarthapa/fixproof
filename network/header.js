const icons = {
  report: 'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h6',
  gauge: 'M3 18a10 10 0 1 1 18 0H3zM12 14l5-6M7 10l1 1M12 6v1',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  outside: 'M6 18 18 6M6 6h12v12',
  chevron: 'M9 6l6 6-6 6',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  signal: 'M2 12h5l3-8 4 16 3-8h5',
  route: 'M3 11h18v8H3zM6 15h1m3 0h1m4 0h3M7 11V6m10 5V6M5 4l2-2 2 2m6 0 2-2 2 2',
  screen: 'M3 4h18v13H3z M8 21h8M12 17v4',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
  server: 'M3 3h18v7H3z M3 14h18v7H3z M7 6.5h1M7 17.5h1',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  play: 'M6 3l14 9-14 9z',
  shield: 'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6z M8 12l3 3 5-6',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
  download: 'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v2M12 21v2M1 12h2M21 12h2M4 4l1.5 1.5M18.5 18.5 20 20M4 20l1.5-1.5M18.5 5.5 20 4',
  moon: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
};
const byId = (id) => document.getElementById(id);
function add(parent, tag, text = '', style = '') {
  const child = document.createElement(tag);
  child.className = style;
  child.textContent = text;
  parent.append(child);
  return child;
}

function icon(el, name) {
  // Only the static paths above enter SVG markup.
  el.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[name] + '"/></svg>';
}

document.querySelectorAll('[data-icon]').forEach((el) => icon(el, el.dataset.icon));
const preference = matchMedia('(prefers-color-scheme: dark)');
let chosen = 'system';
try {
  chosen = localStorage.getItem('fixproof-theme') || 'system';
} catch {}
function theme() {
  const dark = chosen === 'dark' || (chosen === 'system' && preference.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const toggle = byId('theme');
  toggle.replaceChildren();
  icon(add(toggle, 'i'), dark ? 'moon' : 'sun');
  toggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
byId('theme').onclick = () => {
  chosen = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('fixproof-theme', chosen);
  } catch {}
  theme();
};
preference.addEventListener('change', theme);
theme();

export { add, icon, byId };
