// Quote PostgREST values so punctuation cannot change the OR filter structure.
export function searchAny(columns, term) {
  const text = term.trim();
  if (!text) return '';
  const pattern = '%' + text.replace(/[%_\\*]/g, '\\$&') + '%';
  const quoted = '"' + pattern.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  return columns.map((column) => {
    if (!/^[a-z_][a-z0-9_]*$/.test(column)) throw new Error('Invalid search column');
    return `${column}.ilike.${quoted}`;
  }).join(',');
}
