// Only bundled guides are supported. Validate their shape before any view uses them.
export function checkGuides(categories, recipes) {
  const text = (value) =>
    typeof value === 'string' && value.trim().length > 0 && value.length <= 4000;
  const ids = new Set();
  const content = ['title', 'desc', 'time', 'why', 'fix', 'verify'];
  const fields = new Set(['id', 'cat', 'checks', ...content]);
  if (!Array.isArray(categories) || !Array.isArray(recipes)) throw Error('Invalid guide collection');
  if (!categories.length || !recipes.length) throw Error('Empty guide collection');
  for (const group of categories) {
    if (!Array.isArray(group) || group.length !== 3 || ![...group].every(text))
      throw Error('Invalid guide category');
  }
  for (const guide of recipes) {
    if (!guide || typeof guide !== 'object' || Array.isArray(guide)) throw Error('Invalid guide');
    if (Object.keys(guide).some(key => !fields.has(key))) throw Error('Unknown guide field');
    if (!text(guide.id) || !/^[a-z0-9-]+$/.test(guide.id) || ids.has(guide.id))
      throw Error('Invalid guide ID');
    ids.add(guide.id);
    if (!Number.isInteger(guide.cat) || !categories[guide.cat]) throw Error('Unknown category');
    for (const key of content) {
      if (!text(guide[key])) throw Error('Missing guide content');
    }
    if (!Array.isArray(guide.checks) || !guide.checks.length) throw Error('Missing guide checks');
    for (const check of guide.checks) {
      if (
        !Array.isArray(check) ||
        check.length !== 3 ||
        !text(check[0]) ||
        !text(check[1]) ||
        typeof check[2] !== 'boolean'
      ) {
        throw Error('Invalid guide check');
      }
    }
  }
}

// Keep guide text outside the markup parser, even when it contains tags or quotes.
export function textSlots() {
  const values = [];
  return {
    slot(value) {
      const index = values.push(value) - 1;
      return '<span data-guide-text="' + index + '"></span>';
    },
    fill(root) {
      for (const element of root.querySelectorAll('[data-guide-text]')) {
        element.textContent = values[Number(element.dataset.guideText)];
        element.removeAttribute('data-guide-text');
      }
    },
  };
}
