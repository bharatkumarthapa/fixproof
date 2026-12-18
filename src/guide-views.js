import { reportPanel } from './reports.js';
import { categories, recipes } from './guides.js';
import { findGuides } from './search.js';

import { textSlots } from './guide-data.js';
const paths = {
  home: '<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',
  book: '<path d="M12 6v15M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2z"/>',
  report: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  wifi: '<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8 16a6 6 0 0 1 8 0"/><circle cx="12" cy="20" r="1"/>',
  monitor: '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M12 16v5M8 21h8"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 4 3-4 3m6 0h4"/>',
  shield: '<path d="m12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6zM9 12l2 2 4-5"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  cloud: '<path d="M7 18a5 5 0 1 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1-1 8z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v.1"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
};
export const icon = (k) =>
  `<span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24">${paths[k] || paths.info}</svg></span>`;
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function list(items, slot) {
  return items.length
    ? items
        .map(
          (r) =>
            `<button class="recipe" data-recipe="${r.id}"><div><h3>${slot(r.title)}</h3><p>${slot(r.desc)} · ${slot(r.time)} estimated</p></div><span class="arrow" aria-hidden="true">›</span></button>`,
        )
        .join('')
    : '<div class="empty"><h3>No matching demo guide</h3><p>Try searching for website, disk, terminal, log, Git or server.</p></div>';
}
function searchbox(query) {
  return /* HTML */ `<form class="search" id="search">
    <div class="search-field">
      <svg
        viewBox="0 0 24 24"
        width="21"
        height="21"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        aria-hidden="true"
      >
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" stroke-linecap="round" /></svg
      ><input
        id="query"
        aria-label="Describe your problem"
        placeholder="e.g. A website won’t load"
        value="${esc(query)}"
      />
    </div>
    <button class="primary" type="submit">Search guides</button>
  </form>`;
}
function notices() {
  return /* HTML */ `<div class="notice">
    ${icon('shield')}
    <div>
      <p>
        Guides use sample results. Local checks run only when you enter a command in your terminal.
      </p>
    </div>
  </div>`;
}

function localChecks() {
  const choices = [
    ['addresses', 'Network addresses', 'Count IPv4 and IPv6 addresses'],
    ['disk', 'Disk space', 'Measure available storage'],
    ['memory', 'Linux memory', 'Estimate available RAM'],
  ];
  return choices
    .map(
      ([id, title, detail]) => `
    <button class="recipe" data-check="${id}">
      <div><h3>${title}</h3><p>${detail}</p></div>
      <span class="arrow" aria-hidden="true">›</span>
    </button>`,
    )
    .join('');
}

function homeView({ query }, slot) {
  return /* HTML */ `<section class="hero">
      <h1>What needs fixing?</h1>
      <p>Review local diagnostic evidence or explore a sample troubleshooting guide.</p>
      ${searchbox(query)}<button class="quiet" data-nav2="reports">
        Open a diagnostic report →
      </button>
    </section>
    <div class="home-grid">
      <section aria-labelledby="topics-title">
        <div class="sectionhead"><h2 id="topics-title">Sample guides by topic</h2></div>
        <div class="tiles">
          ${categories.map((c, i) => `<button class="tile" data-cat="${i}">${icon(c[2])}<h3>${slot(c[0])}</h3><p>${slot(c[1])}</p></button>`).join('')}
        </div>
      </section>
      <section class="popular" aria-labelledby="common-title">
        <div class="sectionhead"><h2 id="common-title">Local checks</h2></div>
        <div class="panel listpanel">${localChecks()}</div>
      </section>
    </div>
    ${notices()}`;
}
function libraryView({ query, filter }, slot) {
  let items = findGuides(query, filter);
  return /* HTML */ `<h1>Find a fix</h1>
    <p class="space-8">Choose a guide for your problem.</p>
    ${searchbox(query)}
    <div class="sectionhead">
      <h2>${filter === null ? 'Available guides' : slot(categories[filter][0])}</h2>
      ${filter !== null || query ? '<button class="quiet" id="clear">Clear filters</button>' : ''}
    </div>
    <div class="panel listpanel">${list(items, slot)}</div>
    <p class="footnote">Six sample guides. Search uses keywords.</p>`;
}
function guideView({ chosen, stage, ran, outcome, technical }, slot) {
  const steps = ['Understand', 'Check', 'Fix', 'Verify'];
  let body = '';
  if (stage === 0)
    body = /* HTML */ `<div class="panel">
      <h2>About this problem</h2>
      <p class="space-8">${slot(chosen.desc)}</p>
      <div class="notice">
        ${icon('info')}
        <div>
          <strong>What we'll check</strong>
          <p>${slot(chosen.checks.map((c) => c[0]).join(' · '))}</p>
        </div>
      </div>
      <p>Estimated guide time: ${slot(chosen.time)}. You can stop at any point.</p>
    </div>`;
  if (stage === 1)
    body = /* HTML */ `<div class="panel">
      <h2>Check the problem</h2>
      <p>Preview a safe, read-only diagnostic workflow.</p>
      ${chosen.checks.map((c) => `<div class="result"><div><strong>${slot(c[0])}</strong><p>${ran ? slot(c[1]) : 'Ready for sample check'}</p></div><span class="state ${ran ? (c[2] ? 'pass' : 'fail') : 'pending'}">${ran ? (c[2] ? '✓ Passed' : '! Needs attention') : 'Not checked'}</span></div>`).join('')}${ran ? `<div class="notice warning">${icon('info')}<div><strong>What this could mean</strong><p>${slot(chosen.why)}</p></div></div>` : '<div class="space-16"><button class="primary" id="run">Run sample checks</button></div>'}${technical ? '<details><summary>Technical details (sample)</summary><pre>source: simulated fixture\nexecution: none\nnetwork requests: none\nresult: demonstration only</pre></details>' : ''}
    </div>`;
  if (stage === 2)
    body = /* HTML */ `<div class="panel">
      <h2>Try this</h2>
      <p class="space-10">${slot(chosen.fix)}</p>
      <div class="notice warning">
        ${icon('shield')}
        <div>
          <strong>Manual action only</strong>
          <p>
            FixProof will not apply changes. Read the instructions before making any changes
            yourself.
          </p>
        </div>
      </div>
      <label class="check"
        ><input type="checkbox" id="understood" /><span
          >I understand that this is a sample guide, not a diagnosis of my device.</span
        ></label
      >
    </div>`;
  if (stage === 3)
    body = /* HTML */ `<div class="panel">
      <h2>Did it work?</h2>
      <p class="space-8">${slot(chosen.verify)}</p>
      <div class="notice">
        ${icon('info')}
        <p>Choose a sample outcome to preview the report. No real verification is performed.</p>
      </div>
      <div class="actions start-actions">
        <button class="secondary" id="yes">✓ Sample: fixed</button
        ><button class="secondary" id="no">Still not working</button>
      </div>
      ${outcome === null ? '' : `<div class="notice ${outcome ? '' : 'warning'}" role="status"><div><strong>${outcome ? 'Sample verification successful' : 'Problem still unresolved'}</strong><p>${outcome ? 'The report will record a simulated improvement, not a real device result.' : 'Do not repeat risky changes. Review the evidence with a trusted technician.'}</p></div></div>`}
    </div>`;
  return /* HTML */ `<button class="quiet" id="backlib">← All guides</button>
    <h1 class="space-10">${slot(chosen.title)}</h1>
    <p class="space-8">${slot(chosen.time)} · Sample guide</p>
    <div class="steps" aria-label="Guide progress">
      ${steps.map((s, i) => `<div class="step ${stage === i ? 'active' : stage > i ? 'done' : ''}" ${stage === i ? 'aria-current="step"' : ''}><span class="num">${stage > i ? '✓' : i + 1}</span>${s}</div>`).join('')}
    </div>
    ${body}
    <div class="actions">
      <button class="secondary" id="prev">← ${stage === 0 ? 'Exit guide' : 'Back'}</button>
      <div class="right">
        ${stage === 3 ? `<button class="primary" id="save" ${outcome === null ? 'disabled' : ''}>Save sample report</button>` : `<button class="primary" id="next" ${(stage === 1 && !ran) || stage === 2 ? 'disabled' : ''}>${stage === 0 ? 'Start guide' : stage === 1 ? 'See next step' : 'Verify result'} →</button>`}
      </div>
    </div>
    ${notices()}`;
}
function reportsView({ reports }, slot) {
  return /* HTML */ `<h1>Reports</h1>
    <p class="space-8">Inspect measurements and compare changes.</p>
    ${reportPanel()}
    <div class="sectionhead"><h2>Sample guide history</h2></div>
    <div class="panel">
      ${reports.length ? reports.map((r, i) => `<div class="result"><div><strong>${slot(r.title)}</strong><p>Sample report · ${slot(r.time)}</p><span class="state ${r.fixed ? 'pass' : 'fail'}">${r.fixed ? 'Simulated improvement' : 'Unresolved'}</span></div><button class="secondary" data-report="${i}">Export text</button></div>`).join('') : '<div class="empty">' + icon('report') + '<h2>No sample history yet</h2><p>Complete a sample guide to see the evidence here.</p><button class="primary space-16" data-nav2="library">Find a fix</button></div>'}
    </div>
    <p class="footnote">
      Leaving this view clears the imported file. Sample history clears on reload.
    </p>`;
}
function settingsView({ technical }, slot) {
  return /* HTML */ `<h1>Settings</h1>
    <p class="space-8">Adjust appearance, text size and technical details.</p>
    <div class="panel">
      <h2>Appearance & accessibility</h2>
      <label class="setting"
        ><span
          ><strong>Color theme</strong>
          <p>Choose light, dark or match your device.</p></span
        ><select
          id="theme-settings"
          aria-label="Color theme"
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select></label
      ><text-size></text-size
      ><label class="setting"
        ><span
          ><strong>Show technical details</strong>
          <p>Display optional advanced information in sample checks.</p></span
        ><input id="tech" type="checkbox" ${technical ? 'checked' : ''}
      /></label>
    </div>
    <div class="panel">
      <h2>Privacy</h2>
      <div class="notice">
        ${icon('shield')}
        <p>
          Selected reports are read in your browser. This guide viewer does not start diagnostics.
        </p>
      </div>
      <p>
        Theme and text size are stored locally when supported. Other settings apply only during this
        page session.
      </p>
    </div>`;
}
const views = {
  home: homeView,
  library: libraryView,
  guide: guideView,
  reports: reportsView,
  settings: settingsView,
};
export function renderGuideView(root, state) {
  const { slot, fill } = textSlots();
  root.innerHTML = views[state.view](state, slot);
  fill(root);
}
