# Spin or Stay — Linear preferences experiment

A classroom game show testing linear (expected) utility and the Herstein–Milnor (1953) mixture axiom.

- **Game (for classmates):** `https://YOUR-APP.herokuapp.com/`
- **Class results (for you):** `https://YOUR-APP.herokuapp.com/results` (asks for your results key)
- **Rehearsal with fake data:** `https://YOUR-APP.herokuapp.com/results?demo=1`

## What players do
1. Pick which prize they prefer (weekend trip vs fancy dinner). Whichever they pick becomes their "top" prize.
2. 76 rounds: two prize wheels, tap the one you'd rather spin (arrow keys work too).
3. One random round is spun; then they see their personal results.

## Design (hidden from players)
- Plain rounds: middle prize for sure vs. k×10% top prize (rest nothing), k = 1…9.
- Three mixed versions of every plain round: both wheels are mixed 50–50 with the same extra prize (nothing / middle / top).
- 4 contexts × 9 levels = 36 rounds, each shown twice (sides swapped) = 72, plus 4 sanity checks.
- Linear utility predicts the switch point is the same in all four contexts.

## Run it on your computer
```
npm install
npm start
```
Then open http://localhost:3000 (results: http://localhost:3000/results, default key `econ`).

## Deploy for free on Render (recommended, no payment)
1. Upload all files in this folder to a GitHub repository (github.com → New repository → "uploading an existing file").
2. Go to render.com and sign up with your GitHub account.
3. **New → Postgres**: any name, choose the **Free** plan, Create. When it's ready, copy the **Internal Database URL**.
4. **New → Web Service**: pick your repository. Language **Node**, Build command `npm install`, Start command `npm start`, Instance type **Free**.
5. Under **Environment Variables** add `DATABASE_URL` = the URL you copied, and `ADMIN_KEY` = a password you choose.
6. Click **Create Web Service** and wait a few minutes. Your link is shown at the top (…onrender.com).

Notes: the free app goes to sleep after 15 minutes without visitors and takes about a minute to wake up, so open the link yourself a few minutes before class. The free database is deleted after 30 days, so download the CSV after your presentation.

## Deploy to Heroku (paid alternative)
You need the Heroku CLI and git installed.

```
cd spin-or-stay
git init
git add .
git commit -m "Spin or Stay experiment"
heroku login
heroku create spin-or-stay-yourname
heroku config:set ADMIN_KEY=choose-a-secret
heroku addons:create heroku-postgresql:essential-0
git push heroku main          # use "master" if your branch is called master
heroku open
```

### About saving data
- **With Heroku Postgres (the addons line above):** responses are kept safely. Recommended.
- **Without it:** responses are saved to a file on the server, which Heroku **wipes whenever the app restarts** (at least daily, and whenever an Eco dyno goes to sleep). If you skip Postgres, open `/results` and click **Download CSV** straight after the class.

### Before class
- Open `/results?demo=1` to rehearse what the charts look like.
- Play through once yourself, then press **Reset data** on the results page to delete your test run.
- Put the game URL on a slide (a QR code works well).

## Files
- `server.js` — serves pages, saves responses, CSV export (`/api/export.csv?key=...`)
- `public/index.html` — the game
- `public/results.html` — class results dashboard
- `public/analysis.js` — trial design, switch-point fitting, summary statistics (shared by both pages)

To change prize names or icons, edit the `PRIZES` block near the top of the script in `public/index.html`.
