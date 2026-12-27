import { wireReport } from './reports.js';
import { categories, recipes } from './guides.js';
import { checkGuides } from './guide-data.js';
import { icon, renderGuideView } from './guide-views.js';
checkGuides(categories, recipes);
let view = 'home',
  chosen = recipes[0],
  stage = 0,
  ran = false,
  outcome = null,
  reports = [],
  filter = null,
  query = '',
  technical = false;
const el = document.getElementById('content');
function nav() {
  document.getElementById('nav').innerHTML = [
    ['home', 'Home', 'home'],
    ['library', 'Guides', 'book'],
    ['reports', 'Reports', 'report'],
    ['settings', 'Settings', 'settings'],
  ]
    .map(
      ([id, label, k]) =>
        `<button data-nav="${id}" ${view === id || (view === 'guide' && id === 'library') ? 'aria-current="page"' : ''}>${icon(k)}<span>${label}</span></button>`,
    )
    .join('');
  document.getElementById('crumb').textContent = {
    home: 'Home',
    library: 'Guides',
    guide: 'Guided troubleshooting',
    reports: 'Reports',
    settings: 'Settings',
  }[view];
  document.querySelectorAll('[data-nav]').forEach(
    (b) =>
      (b.onclick = () => {
        filter = null;
        query = '';
        go(b.dataset.nav);
      }),
  );
}
function go(v, record = true) {
  const hash = v === 'home' ? '' : v === 'guide' ? '#guide/' + chosen.id : '#' + v;
  if (record && location.hash !== hash) history.pushState(null, '', location.pathname + hash);
  view = v;
  render();
  el.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function render() {
  nav();
  el.classList.toggle('home', view === 'home');
  renderGuideView(el, { view, chosen, stage, ran, outcome, technical, reports, filter, query });
  wire();
  wireReport();
  syncThemeControls();
}
function wire() {
  document.querySelectorAll('[data-check]').forEach((button) => {
    button.onclick = () => {
      go('reports');
      const steps = document.querySelector('.reader details');
      steps.open = true;
      const code = steps.querySelector('code[data-id="' + button.dataset.check + '"]');
      code.classList.add('selected-command');
      code.tabIndex = -1;
      code.focus();
    };
  });
  document.querySelectorAll('[data-nav2]').forEach(
    (b) =>
      (b.onclick = () => {
        query = '';
        filter = null;
        go(b.dataset.nav2);
      }),
  );
  document.querySelectorAll('[data-cat]').forEach(
    (b) =>
      (b.onclick = () => {
        filter = Number(b.dataset.cat);
        query = '';
        go('library');
      }),
  );
  document.querySelectorAll('[data-recipe]').forEach(
    (b) =>
      (b.onclick = () => {
        chosen = recipes.find((r) => r.id === b.dataset.recipe);
        stage = 0;
        ran = false;
        outcome = null;
        go('guide');
      }),
  );
  let f = document.getElementById('search');
  if (f)
    f.onsubmit = (e) => {
      e.preventDefault();
      query = document.getElementById('query').value;
      filter = null;
      go('library');
    };
  let bind = (id, fn) => {
    let b = document.getElementById(id);
    if (b) b.onclick = fn;
  };
  bind('clear', () => {
    filter = null;
    query = '';
    go('library');
  });
  bind('backlib', () => go('library'));
  bind('prev', () => {
    if (stage === 0) go('library');
    else {
      stage--;
      go('guide');
    }
  });
  bind('next', () => {
    stage++;
    go('guide');
  });
  bind('run', () => {
    ran = true;
    render();
    document.getElementById('next').focus();
  });
  let u = document.getElementById('understood');
  if (u) u.onchange = () => (document.getElementById('next').disabled = !u.checked);
  bind('yes', () => {
    outcome = true;
    render();
    document.getElementById('save').focus();
  });
  bind('no', () => {
    outcome = false;
    render();
    document.getElementById('save').focus();
  });
  bind('save', () => {
    reports.push({
      title: chosen.title,
      time: new Date().toLocaleString(),
      fixed: outcome,
      checks: chosen.checks,
      why: chosen.why,
    });
    go('reports');
  });
  document.querySelectorAll('[data-report]').forEach(
    (b) =>
      (b.onclick = () => {
        let r = reports[Number(b.dataset.report)];
        let txt = `FIXPROOF DEMO REPORT — NOT REAL DIAGNOSTICS\n${r.title}\n${r.time}\n\n${r.checks.map((c) => c[0] + ': ' + c[1]).join('\n')}\n\nInterpretation: ${r.why}\nOutcome: ${r.fixed ? 'Simulated improvement' : 'Unresolved'}\nNo device checks were executed.`;
        let url = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
        let a = document.createElement('a');
        a.href = url;
        a.download = 'fixproof-sample-report.txt';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }),
  );
  let t = document.getElementById('tech');
  if (t) t.onchange = () => (technical = t.checked);
}
const media = window.matchMedia('(prefers-color-scheme: dark)');
let theme = 'system';
try {
  const saved = localStorage.getItem('fixproof-theme');
  if (['system', 'light', 'dark'].includes(saved)) theme = saved;
} catch (e) {}
function setTheme(value) {
  theme = value;
  try {
    localStorage.setItem('fixproof-theme', theme);
  } catch (e) {}
  applyTheme();
}
function syncThemeControls() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const button = document.getElementById('theme');
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.onclick = () => setTheme(dark ? 'light' : 'dark');
  const settings = document.getElementById('theme-settings');
  if (settings) {
    settings.value = theme;
    settings.onchange = () => setTheme(settings.value);
  }
}
function applyTheme() {
  document.documentElement.dataset.theme =
    theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
  syncThemeControls();
}
media.addEventListener('change', () => {
  if (theme === 'system') applyTheme();
});
document.getElementById('brand').onclick = () => {
  query = '';
  filter = null;
  go('home');
};
function restoreView() {
  const route = location.hash.slice(1);
  if (route === 'content' && el.childElementCount) return;
  const recipe = recipes.find((item) => route === 'guide/' + item.id);
  if (recipe) {
    chosen = recipe;
    stage = 0;
    ran = false;
    outcome = null;
  }
  go(recipe ? 'guide' : ['library', 'reports', 'settings'].includes(route) ? route : 'home', false);
}

applyTheme();
restoreView();
window.addEventListener('hashchange', restoreView);
