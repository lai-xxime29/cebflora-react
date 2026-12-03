export const REPORT_TYPES = [
  { value: 'incorrect_info', label: 'Incorrect information' },
  { value: 'inaccurate_species', label: 'Inaccurate species record' },
  { value: 'curator_concern', label: 'Concern about a curator' },
  { value: 'other', label: 'Other' },
];

export const STATUS_LABELS = {
  pending: 'Pending',
  resolved: 'Resolved',
  unresolved: 'Unresolved',
};

export const MIN_DESCRIPTION = 10;
export const MAX_DESCRIPTION = 2000;

export function typeLabel(value) {
  const match = REPORT_TYPES.find((t) => t.value === value);
  return match ? match.label : value;
}

export function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function isImagePath(path) {
  return /\.(png|jpe?g|webp)$/i.test(path || '');
}
