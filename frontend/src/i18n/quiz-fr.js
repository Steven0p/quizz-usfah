// Ekran tès la an franse; menm kle ak t.quiz nan ht.js
export default {
  title: 'Le test', intro: (n, s) => `${n} questions, ${s} secondes chacune. Dès que vous cliquez sur « Commencer », le chronomètre tourne, même si la connexion est coupée.`,
  chooseLang: 'Choisissez la langue du test', start: 'Commencer', keys: 'Vous pouvez appuyer sur A, B, C, D au clavier.', question: (p, n) => `Question ${p} sur ${n}`, seconds: 'secondes', done: 'Test terminé', yourScore: 'Votre note', rank: (r) => `Vous êtes numéro ${r} au classement du mois.`,
};
