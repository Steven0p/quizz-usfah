// Matyè tès la. Ajoute yon matyè isit la: tès, admin, CSV ak Groq ap swiv.
export const SUBJECTS = [
  'Biyoloji', 'Enfòmatik', 'Matematik', 'Jeyoloji', 'Istwa Ayiti', 'Syans sosyal', 'Fizik', 'Chimi',
];

const plain = (s) => String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z]/g, '');
/** Aksepte "enfomatik", "ISTWA AYITI", elatriye. Retounen non ofisyèl la oswa valè a jan li ye. */
export const toSubject = (value) => SUBJECTS.find((s) => plain(s) === plain(value)) ?? value;
