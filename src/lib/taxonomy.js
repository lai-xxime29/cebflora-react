import { cap } from './plants';

// The six ways plants can be browsed. `key` is used in the URL,
// `column` is the column on the plants table.
export const RANKS = [
  { key: 'phylum', column: 'phylum',          label: 'Phylum',          all: 'All Phyla',     search: 'Search Phyla...',     noun: 'phylum' },
  { key: 'class',  column: 'class_name',      label: 'Class',           all: 'All Classes',   search: 'Search Classes...',   noun: 'class' },
  { key: 'order',  column: 'order_name',      label: 'Order',           all: 'All Orders',    search: 'Search Orders...',    noun: 'order' },
  { key: 'family', column: 'family',          label: 'Family',          all: 'All Families',  search: 'Search Families...',  noun: 'family' },
  { key: 'genus',  column: 'genus',           label: 'Genus',           all: 'All Genera',    search: 'Search Genera...',    noun: 'genus' },
  { key: 'zone',   column: 'ecological_zone', label: 'Ecological zone', all: 'All Eco Zones', search: 'Search Eco Zone...',  noun: 'ecological zone' },
];

export const rankByKey = Object.fromEntries(RANKS.map((r) => [r.key, r]));

// Everything the browse / compare / search pages need for a plant card
export const BROWSE_FIELDS =
  'id, local_name, scientific_name, family, genus, phylum, class_name, order_name, ecological_zone, plant_media(url, media_type, created_at)';

// Zones are stored in lowercase ("mangrove"); show them capitalised
export const valueLabel = (rank, value) => (rank.key === 'zone' ? cap(value) : value);

// Sorted, de-duplicated option list for one rank: [{ value, label }]
export function distinctOptions(plants, rank) {
  const values = [...new Set(plants.map((p) => p[rank.column]).filter(Boolean))];
  values.sort((a, b) => a.localeCompare(b));
  return values.map((value) => ({ value, label: valueLabel(rank, value) }));
}

// Four plants to preview in a row. For "All", pick one plant from each of the
// first few different groups so the row shows variety; fill up if there are fewer.
export function samplePlants(plants, column, n = 4) {
  const seen = new Set();
  const picked = [];
  for (const p of plants) {
    const v = p[column];
    if (v && !seen.has(v)) {
      seen.add(v);
      picked.push(p);
      if (picked.length === n) return picked;
    }
  }
  for (const p of plants) {
    if (picked.length >= n) break;
    if (!picked.includes(p)) picked.push(p);
  }
  return picked;
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
