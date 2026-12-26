// Anpeche Excel egzekite yon selil ki kòmanse ak = + - @
const cell = (v) => {
  let s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
};
export const toCsv = (headers, rows) =>
  [headers, ...rows.map((r) => headers.map((h) => r[h]))].map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
