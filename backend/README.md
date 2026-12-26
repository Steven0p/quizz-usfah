# USFAH-Kwiz · Backend

Node.js 22+, Express 5, MariaDB. Spesifikasyon: `../SPEC.md`.

## Demare

```bash
npm install
sudo mariadb < sql/create-db.sql     # chanje modpas la anvan
cp .env.example .env                 # mete menm modpas la
npm run migrate
npm run seed-demo                    # kesyon demo (devlopman sèlman)
ADMIN_PASSWORD='yon-modpas-long' npm run create-admin -- "Non ou" ou@domèn.com
npm run dev                          # http://localhost:4000/api/health
```

Kòd verifikasyon yo ale pa imèl ak Resend (`RESEND_API_KEY`, `EMAIL_FROM` nan `.env`). San kle, oswa si voye a echwe an devlopman, kòd la parèt nan konsòl la. Ak `PAYMENT_PROVIDER=mock`, paj peman an
gen yon bouton pou similye peman an. Sit la: `../frontend` (`npm install && npm run dev`).

## Tès

Bezwen yon baz done apa ki fini ak `_test` (tout tab li yo efase chak fwa):

```bash
DB_NAME=usfah_kwiz_test DB_USER=... DB_PASSWORD=... npm test
```

## Anvan pwodiksyon

- Konfime legalite jwèt la (kaye de chaj §10).
- Teste MonCash sandbox; verifye yon domèn kay Resend epi mete `EMAIL_FROM` sou li.
- `NODE_ENV=production`, HTTPS devan API a, `TRUST_PROXY=1` si gen yon reverse proxy.
- Mete `scripts/backup.sh` nan cron epi teste yon restorasyon.
- Tès chaj ak 200 jwè.
