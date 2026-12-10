# Smiski Tracker

A website for tracking your Smiski blind box collection.

**Live site:** https://mccarthykate.github.io/smiskitracker/

Tick off the figures you own, record the date you got each one, and see your
progress for each collection. Your collection is saved in your own browser, and
you can **Sign in with Google** to keep it in sync across all your devices (see
[FIREBASE_SETUP.md](FIREBASE_SETUP.md)). **Download backup** / **Restore** work
with or without signing in.

The site is a [Shiny](https://shiny.posit.co/) app that runs entirely in the
browser using [shinylive](https://posit-dev.github.io/r-shinylive/). The first
visit takes a little while to load because R is downloaded into the browser.

## Project layout

| Path | What it is |
|---|---|
| `app/app.R` | The Shiny app (interface and logic) |
| `app/smiskis.csv` | Every figure: collection, name, secret or not, and its picture |
| `app/www/` | Styles (`styles.css`), saving and syncing (`tracker.js`), Firebase settings (`firebase-config.js`) |
| `images/` | A picture of each figure, taken from the Google Sheet |
| `R/update_smiskis.R` | Rebuilds `smiskis.csv` and `images/` from the Google Sheet |
| `firestore.rules` | Who can read and change saved collections (each person: only their own) |
| `FIREBASE_SETUP.md` | How to set up sign-in |
| `tests/test_server.R` | Checks the app's logic: `Rscript tests/test_server.R` |
| `.github/workflows/deploy.yml` | Publishes the site to GitHub Pages on every push |

## Common tasks

**Run the app on your computer** (open `smiskitracker.Rproj` in RStudio first):

```r
shiny::runApp("app")
```

**Add new figures:** add them to the
[Google Sheet](https://docs.google.com/spreadsheets/d/1U4l4ugaL8UG7wzEfQqQ1h_oYYX0s0tGpqw9XV_cxnms/),
then run

```r
source("R/update_smiskis.R")
```

then commit and push. The site updates by itself a few minutes later.

**Preview the published version locally:**

```r
shinylive::export("app", "site")
file.copy("images", "site", recursive = TRUE); file.rename("site/images", "site/img")
httpuv::runStaticServer("site")
```

---

A fan-made project, not affiliated with Smiski or Dreams Inc.
