# USFAH-Kwiz · Spesifikasyon teknik v0.1

Sous: `USFAH-Kwiz_Kaye_de_chaj.pdf` v1.0. Kòd F1–F13 yo se menm ak kaye de chaj la.

## 1. Analiz kaye de chaj la

### 1.1 Sa ki pa ko deside (bloke lansman, pa bloke devlopman)

| Desizyon (§12) | Valè tanporè nan kòd la | Kote pou chanje l |
|---|---|---|
| Pri yon tès | 100 goud (egzanp sèlman) | `TEST_PRICE_HTG` |
| Pi bon tès oswa total | Pi bon tès | règ fiks |
| Kesyon ak tan | 20 kesyon, 20 s | `SECONDS_PER_QUESTION`, `MIX_*` |
| Repatisyon fasil/mwayen/difisil | 0 / 0 / 20, tout kesyon difisil (maks 400 pwen) | `MIX_EASY`, `MIX_MEDIUM`, `MIX_HARD` |
| Limit tès pa jou | pa gen limit | `DAILY_ATTEMPT_LIMIT` (0 = san limit) |
| Matyè kesyon yo | Biyoloji, Enfòmatik, Matematik, Jeyoloji, Istwa Ayiti, Syans sosyal, Fizik, Chimi, elatriye; admin ka ajoute/chanje non/dezaktive/efase yo (F10) nan tab "Matyè" | tab `subjects`, `backend/src/subjects.js` |
| Mwayen peman | MonCash (+ founisè `mock` pou devlopman) | `PAYMENT_PROVIDER` |
| Kòd verifikasyon | imèl ak Resend (kaye de chaj F1 te pale de verifikasyon telefòn) | `RESEND_API_KEY`, `EMAIL_FROM` |

### 1.2 Pwen ki pa klè, ak entèpretasyon nou chwazi (pou mèt pwojè a konfime)

1. **Mwa yon tès:** se mwa lè tès la *fini* (lè Pòtoprens). Yon tès ki kòmanse 31 desanm epi fini 1 janvye konte pou janvye.
2. **Koneksyon koupe:** kwonomèt kesyon ki ouvè a kontinye. Pwochen kesyon an kòmanse sèlman lè jwè a mande l. Tan total tès la (pou egalite) kontinye tout tan.
3. **Tès abandone:** li fèmen poukont li apre `ATTEMPT_MAX_MINUTES` (30). Kesyon ki rete yo vo 0.
4. **Repons:** sèvè a pa di si repons lan bon pandan ni apre tès la. Sèlman nòt total la parèt, pou evite moun pataje repons.
5. **Estaf:** nenpòt kont ki te deja gen wòl editè oswa administratè pa ka jwe ankò, menm si yo retire wòl la.
6. **Laj:** jwè a deklare li gen 18 an oswa plis. Verifikasyon idantite fèt sèlman pou gayan an.
7. **Akò gayan:** san akò li, paj piblik la montre sèlman inisyal li.
8. **Tolerans rezo:** 2 segonn anplis sou chak kesyon.

### 1.3 Risk pou mèt pwojè a
- **Legal (§10):** pa pran okenn peman reyèl anvan yon avoka ak otorite yo konfime jwèt la legal.
- **Finans:** pri 10 000 goud la dwe peye menm si pa gen ase jwè.
- **Kalite jwèt:** bezwen omwen 500 kesyon verifye. Ak yon ti bank kesyon, jwè ki peye plis fwa ap aprann yo.
- **MonCash:** bezwen yon kont machann ak kle API. Entegrasyon an poko teste ak sandbox la.

## 2. Achitekti

```
React (Vite)  ──HTTPS/JSON──>  Node.js 24 + Express 5  ──>  MariaDB 11
                                      │
                                      ├── MonCash API (kreye peman, verifye peman)
                                      └── Resend (kòd OTP pa imèl)
```

- Tout tan sove an UTC. Limit mwa yo kalkile ak zòn `America/Port-au-Prince`.
- Sesyon: jeton aleyatwa (`Authorization: Bearer`), sèlman hach li sove.
- Modpas: `scrypt`. Administratè ak editè: konekte ak imèl + modpas, san 2 etap (desizyon mèt pwojè a; kaye de chaj §8 te mande 2 etap).
- Travay otomatik chak minit: fèmen tès ekspire yo, reverifye peman an atant, fèmen mwa ki fini.

## 3. Baz done

Detay: `backend/sql/schema.sql`.

| Tab | Wòl |
|---|---|
| `users`, `sessions`, `otp_codes` | kont, koneksyon, verifikasyon pa imèl |
| `questions` | bank kesyon (4 repons, 1 bon) |
| `payments` | `order_id` ak `provider_txn_id` inik |
| `attempts`, `attempt_questions` | tès; `attempts.payment_id` inik = 1 peman, 1 tès |
| `month_closures`, `rankings`, `winners` | achiv ak gayan |
| `audit_log` | ki moun chanje kisa, ki lè |

## 4. Règ kritik

- Yon tès kreye sèlman apre yon peman `confirmed`.
- Konfimasyon peman toujou soti nan yon apèl sèvè a sèvè. Retou navigatè a pa prèv. Montan an dwe egal.
- Menm konfimasyon de fwa = menm rezilta (idempotan).
- Bon repons yo pa janm kite sèvè a pou jwè yo.
- Jwè a chwazi lang tès la (kreyòl oswa franse). Chak kesyon dwe gen toude vèsyon yo.
- Kesyon yo chwazi o aza. Yon jwè pa janm wè menm kesyon an de fwa; lè pa gen ase kesyon nèf, peman an refize.
- Klasman: pi bon tès chak jwè; lòd: nòt (plis), dire (mwens), lè li fini (pi bonè).
- Lè yon tès fini (jwè a reponn tout kesyon, oswa li abandone l epi li ekspire), jwè a resevwa yon imèl ak nòt li.
- Lè yon peman konfime (webhook, verifikasyon jwè a, oswa travay otomatik la), jwè a resevwa yon imèl yon sèl fwa.
- Yon peman ki rete `pending` plis pase 24è (founisè a pa janm reponn "peye") vin `failed` otomatikman; nou sispann re-verifye l.
- Mwa a fèmen 2 minit apre minwi. Klasman an kopye nan `rankings`; 1e a vin gayan `pending`.
- Si gayan an diskalifye, dezyèm nan pran plas li.
- Chak fwa yon jwè reponn yon kesyon, sèvè a di l si repons li an bon oswa mal (tchèk/kwa), men **pa janm ki repons ki te bon lan** si l te mal.
- Apre tès la fini, jwè a ka wè yon rekapitilasyon: chak kesyon, si li te bon, ak pwòp repons li a — **janm bon repons lan si li te mal**.
- Yon jwè ki fini yon tès ki te koute pri plen (`TEST_PRICE_HTG`) ka repase l **yon sèl fwa**, pou mwatye pri (`RETRY_PRICE_HTG`), ak kesyon diferan. Ofri a disparèt lè peman repase a konfime; yon tès ki soti nan yon repase pa ka li menm ofri yon lòt repase.

## 5. API REST (`/api`)

### San kont: sèlman `/config` ak `/auth/*`
Yon moun dwe kreye kont anvan li wè akèy, klasman oswa gayan (desizyon mèt pwojè a; kaye de chaj §3 ak F10 te prevwa yo piblik).
| Metòd | Chemen | Fonksyon |
|---|---|---|
| GET | `/config` | pri, kantite kesyon, tan, pri a |
| GET | `/leaderboard` , `/leaderboard?month=2026-12` | F5, F6 |
| GET | `/winners` | F10 |

### Kont (F1)
| Metòd | Chemen | Kò |
|---|---|---|
| POST | `/auth/register` | `name, phone, email, password, acceptRules, isAdult` |
| POST | `/auth/verify-phone` | `phone, code` → `token` |
| POST | `/auth/resend-code` | `phone` |
| POST | `/auth/login` | `identifier` (telefòn oswa imèl; estaf: imèl), `password` → `token` |
| POST | `/auth/logout` | |
| POST | `/auth/forgot-password` | `phone` |
| POST | `/auth/reset-password` | `phone, code, password` |
| GET / PATCH / DELETE | `/me` | pwofil, akò piblikasyon, efase kont |
| PATCH | `/me/password` (`currentPassword, newPassword`) | chanje modpas; lòt sesyon yo dekonekte |

### Jwè (F2–F4)
| Metòd | Chemen | Repons |
|---|---|---|
| POST | `/payments` | `orderId, redirectUrl` |
| POST | `/payments/:orderId/verify` | `status` |
| GET | `/payments` | istorik peman, `availableTests` |
| POST | `/webhooks/plopplop` | notifikasyon Plop Plop, siyati HMAC obligatwa |
| POST | `/payments/:orderId/mock-pay` | devlopman sèlman (`PAYMENT_PROVIDER=mock`) |
| POST | `/attempts` | kòmanse, oswa retounen nan tès ki ouvè a |
| GET | `/attempts/current` | kesyon aktyèl la ak `secondsLeft` |
| POST | `/attempts/current/answer` | `position, choice (0–3 oswa null)` → ajoute `wasCorrect` |
| GET | `/attempts` | istorik, nòt, plas nan mwa a |
| GET | `/attempts/:id/review` | detay repons (bon/mal, pwòp repons ou), ofri repase si li disponib |
| POST | `/attempts/:id/retry-payment` | kreye peman pou repase tès la pou mwatye pri a |

### Editè ak administratè (F7–F9)
| Metòd | Chemen | Wòl |
|---|---|---|
| GET / POST / PATCH | `/admin/questions`, `/admin/questions/:id` | editè, admin |
| POST | `/admin/questions/import` (`text/csv`) | editè, admin |
| POST | `/admin/questions/generate` (`topic, difficulty, count`): bouyon AI (Groq), dezaktive | editè, admin |
| GET | `/admin/subjects` (lis matyè yo, aktif oswa pa) | editè, admin |
| POST / PATCH / DELETE | `/admin/subjects`, `/admin/subjects/:name` (kreye, chanje non, aktive/dezaktive, efase) | admin |
| GET | `/admin/users`, `/admin/payments`, `/admin/attempts`, `/admin/winners`, `/admin/audit` | admin |
| GET | `/admin/payments/summary` (total kòb konfime mwa a ak tout tan) | admin |
| PATCH | `/admin/users/:id` (wòl, bloke, sispèk) | admin |
| POST | `/admin/payments/:id/refund` (anrejistre yon ranbousman ki fèt alamen) | admin |
| POST | `/admin/attempts/:id/void` | admin |
| POST | `/admin/winners/:id/pay`, `/disqualify` | admin |
| POST | `/admin/winners/:id/payout` (`method, code`; kòd la soti nan `/admin/payout-code`), `/payout-check` | admin, retrait Plop Plop |
| GET | `/admin/reports/payments.csv`, `/admin/reports/leaderboard.csv?month=` | admin |

Fòma CSV kesyon: `question,a,b,c,d,correct,difficulty,category` kote `correct` se A–D epi `difficulty` se `fasil`, `mwayen` oswa `difisil`.

Erè yo gen fòm `{ "error": { "code": "...", "message": "..." } }`, mesaj yo an kreyòl.

## 6. Frontend React (`frontend/`)

Ekran: akèy, règleman, enskripsyon/OTP, koneksyon, peman, retou peman, tès (yon kesyon, kwonomèt), rezilta, istorik, klasman, gayan, pwofil, tablo admin, bank kesyon. Telefòn anvan tout bagay. Tèks yo nan yon fichye tradiksyon pou ka ajoute fransè.

## 7. Plan travay

1. Backend: F1–F10 (etap sa a).
2. Frontend React.
3. Entegrasyon MonCash sandbox + founisè SMS.
4. Tès chaj (200 jwè), sovgad/restorasyon, HTTPS, deplwaman.

Pita: F11 notifikasyon, F12 kategori/antrènman, F13 Android, NatCash.

## 8. Idantite vizyèl

Logo "Kwonomèt K": `brand/GUIDELINES.md`.
