# USFAH-Kwiz · Frontend (React + Vite + Tailwind CSS 4)

Demare backend la anvan (`../backend/README.md`), apre sa:

```bash
npm install
npm run dev        # http://localhost:5173  (/api ale sou http://localhost:4000)
npm run build      # fichye yo nan dist/
```

- Pou teste ak yon telefòn sou menm WiFi: `npm run dev -- --host`.
- Tèks yo nan `src/i18n/ht.js` (pou ka ajoute fransè).
- An pwodiksyon, sèvè wèb la dwe sèvi `dist/`, voye `/api` bay backend la, epi
  retounen `index.html` pou tout lòt chemen. Adrès retou MonCash la: `https://<domèn>/peman/retou`.
- Design: koulè yo ak klas komen yo (`btn-*`, `card`, `field`) nan `src/styles.css`.
- Tèm Nwèl: limen poukont li 1 desanm–6 janvye (`src/season.jsx`). `VITE_SEASON=noel` fòse l, `VITE_SEASON=off` fèmen l.
- Ikòn yo: Font Awesome sèlman.
- Responsive: tablo yo vin kat anba 768 px; telefòn kouche gen yon afichaj kontra pou tès la (`src/styles.css`).
