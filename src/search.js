import { categories, recipes } from './guides.js';

export function findGuides(query, filter) {
  const aliases = {web: 'ip internet', disk: 'c: drive pc', linux: 'permission', server: 'ip'};
  const normalize = text => text.toLowerCase().replace(/['’]/g, '').replace(/wi[- ]fi/g, 'wifi');
  const words = normalize(query).match(/c:|[a-z0-9]+/g) || [];
  const terms = words.filter(word => word.length > 2 || ['ip','pc','c:'].includes(word));
  if (query.trim() && !terms.length) return [];
  return recipes.filter(r => {
    if (filter !== null && r.cat !== filter) return false;
    const text = normalize([r.title, r.desc, ...categories[r.cat], r.id, aliases[r.id] || ''].join(' '));
    return !terms.length || terms.some(term => term.length > 2
      ? text.includes(term)
      : text.split(/[^a-z0-9:]+/).includes(term));
  });
}
