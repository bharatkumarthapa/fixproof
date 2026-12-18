const key = 'fixproof-text-size';
const clamp = (value) => Math.min(22, Math.max(14, Math.round(value)));
let value = 16;
try {
  const stored = Number(localStorage.getItem(key));
  if (Number.isInteger(stored) && stored >= 14 && stored <= 22) value = stored;
} catch {}

function apply(next) {
  value = clamp(next);
  document.documentElement.style.fontSize = value + 'px';
  for (const host of document.querySelectorAll('text-size')) {
    const slider = host.querySelector('[type=range]');
    if (!slider) continue;
    slider.value = value;
    slider.setAttribute('aria-valuetext', value + ' pixels');
    slider.style.setProperty('--progress', (value - 14) * 12.5 + '%');
    host.querySelector('[type=number]').value = value;
  }
}
function update(next) {
  apply(next);
  try {
    localStorage.setItem(key, String(value));
  } catch {}
}

let nextId = 0;
class TextSize extends HTMLElement {
  connectedCallback() {
    const sliderId = nextId++ === 0 ? 'size-slider' : 'size-slider-' + nextId;
    this.innerHTML = `
      <div class="size-heading">
        <label for="${sliderId}">Text size</label>
        <button type="button" class="size-reset" aria-label="Reset text size to 16 pixels">Reset</button>
        <label class="size-value"><input type="number" min="14" max="22" step="1"
          aria-label="Text size in pixels" inputmode="numeric"><span>px</span></label>
      </div>
      <input id="${sliderId}" type="range" min="14" max="22" step="1">
      <div class="size-scale" aria-hidden="true"><span>A</span><span>A</span></div>`;
    const number = this.querySelector('[type=number]');
    const slider = this.querySelector('[type=range]');
    slider.oninput = () => update(slider.valueAsNumber);
    number.oninput = () => {
      if (number.value !== '' && number.validity.valid) update(number.valueAsNumber);
    };
    number.onblur = () =>
      update(Number.isFinite(number.valueAsNumber) ? number.valueAsNumber : value);
    number.onkeydown = (event) => {
      if (event.key === 'Enter') number.blur();
    };
    this.querySelector('button').onclick = () => update(16);
    apply(value);
  }
}
customElements.define('text-size', TextSize);
apply(value);
window.addEventListener('storage', (event) => {
  if (event.key === key) apply(Number(event.newValue) || 16);
});

const textMenu = document.querySelector('.text-menu');
document.addEventListener('click', (event) => {
  if (!textMenu.contains(event.target)) textMenu.open = false;
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && textMenu.open) {
    textMenu.open = false;
    textMenu.querySelector('summary').focus();
  }
});
