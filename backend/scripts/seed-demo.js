// Chaje bank kesyon yo (kesyon/*.csv) sou yon baz devlopman. Ka kouri plizyè fwa: li pa double kesyon yo.
import { readFile, readdir } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';

if (config.env === 'production') throw new Error('Pa fè seed demo an pwodiksyon');
const dir = new URL('../../kesyon/', import.meta.url);
const LEVELS = { fasil: 'easy', mwayen: 'medium', difisil: 'hard' };
const now = new Date();
let added = 0;
// Dosye a pa nan git: san li, pa gen anyen pou chaje
const files = await readdir(dir).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)));
for (const file of files.filter((f) => f.endsWith('.csv')).sort()) {
  for (const r of parse(await readFile(new URL(file, dir), 'utf8'), { columns: true, bom: true })) {
    const [dup] = await query('SELECT id FROM questions WHERE body=?', [r.question]);
    if (dup) continue;
    await query(
      `INSERT INTO questions (body, option_a, option_b, option_c, option_d, correct_index, difficulty, category,
         created_at, updated_at, body_fr, option_a_fr, option_b_fr, option_c_fr, option_d_fr)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [r.question, r.a, r.b, r.c, r.d, 'ABCD'.indexOf(r.correct), LEVELS[r.difficulty], r.category, now, now,
        r.question_fr, r.a_fr, r.b_fr, r.c_fr, r.d_fr],
    );
    added++;
  }
}
console.log(`${added} kesyon ajoute.`);
await pool.end();
