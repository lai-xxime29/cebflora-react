// Finds the definition of one group (e.g. family "Arecaceae") in the rows of the
// Supabase table `taxonomy_definitions` (columns: rank, name, definition).
const norm = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function pickDefinition(rows, rank, value) {
  const name = norm(value);
  if (!name || !rank || !Array.isArray(rows)) return '';

  const named = rows.filter((r) => r && norm(r.name) === name && String(r.definition ?? '').trim());
  if (named.length === 0) return '';

  // the table's `rank` text may be written like the key, label or column of the rank
  const wanted = new Set(
    [rank.key, rank.label, rank.column, rank.noun, String(rank.column ?? '').replace(/_name$/, '')]
      .map(norm)
      .filter(Boolean),
  );
  const match = named.find((r) => wanted.has(norm(r.rank))) ?? named[0];
  return String(match.definition).trim();
}
