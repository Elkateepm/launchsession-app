// Rows whose (first name, last name) is not already in the organisation, nor
// earlier in the same file. Exact match, as the old unique constraint was.
export function newChildRows(rows, existing) {
  const seen = new Set((existing || []).map(r => `${r.first_name}\u0000${r.last_name}`))
  const out = []
  for (const row of rows || []) {
    const key = `${row.first_name}\u0000${row.last_name}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(row)
  }
  return out
}
