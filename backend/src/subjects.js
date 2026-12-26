// Matyè tès la viv nan baz done a (tab `subjects`), jere nan admin → Matyè.
import { pool, query } from './db.js';

const plain = (s) => String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z]/g, '');

/** Tout matyè AKTIF yo, triye alfabetikman. */
export async function activeSubjects(conn = pool) {
  const rows = await query('SELECT name FROM subjects WHERE active=TRUE ORDER BY name', [], conn);
  return rows.map((r) => r.name);
}

/** Jwenn non ofisyèl yon matyè nan yon lis deja chaje (aksepte "enfomatik", "ISTWA AYITI"...), oswa null. */
export const findSubject = (subjects, value) => subjects.find((s) => plain(s) === plain(value)) ?? null;

/** Menm bagay la, men li chaje lis matyè aktif yo poukont li. */
export async function resolveSubject(value, conn = pool) {
  return findSubject(await activeSubjects(conn), value);
}
