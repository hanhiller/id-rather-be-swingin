# I'd Rather be Swingin'

Live site: https://hanhiller.github.io/id-rather-be-swingin/

After any change, the site rebuilds itself in about 2 minutes (watch the
**Actions** tab on GitHub). Refresh the page to see it.

## Adding things with the form editor (easiest)

Open **https://hanhiller.github.io/id-rather-be-swingin/admin/**

1. Click **Sign In Using Access Token** and paste a GitHub token (see below).
2. Pick **Fish**, **Fly Patterns**, **River Photos** or **Secret Spots**.
3. Click **Add**, fill in the form, upload the photo, then **Save**.

iPhone photos (HEIC) are fine; they're converted automatically. Every save
is a commit to this repo, so nothing is ever lost.

**Getting a token (one time):** GitHub → Settings → Developer settings →
Personal access tokens → Fine-grained tokens → Generate new token. Under
*Repository access* pick only `id-rather-be-swingin`; under *Permissions* set
**Contents** to *Read and write*. Copy the token and paste it into the editor.
The editor remembers it in that browser.

## Adding things without the editor

On github.com, open the repo and use **Add file → Upload files**.

- **River photos:** upload into `images/photo_strip/`. That's it: the photo
  joins the rotating strip, captioned from its file name
  (`The Three Stooges.jpeg` → "The Three Stooges").
- **Fish / flies:** upload the photo into `images/fish_used/` or
  `images/flies/web/`, then edit `content/fish.json` or `content/flies.json`
  (pencil icon) and copy an existing entry.
- **Secret spots:** export the Google Maps saved list and replace
  `secret_spot_list.csv`, or add entries to `content/spots.json`.

## What's where

| Path | What |
| --- | --- |
| `content/fish.json` | The catches (top of the page) |
| `content/flies.json` | Fly recipes |
| `content/river.json` | Rotating river photos: caption, order, framing |
| `content/spots.json` | Spots added by hand (joined with the CSV) |
| `content/spot_coords.json` | Looked-up locations for saved named places in the CSV |
| `secret_spot_list.csv` | Google Maps saved-list export |
| `images/` | Full-size photos |
| `admin/` | The form editor (`config.yml` defines the forms) |
| `scripts/build.py` | Builds the site: small photo versions, HEIC conversion, spots map |

The Secret Spots password is `LOCATIONS_PASSWORD` in `app.js`.

## Previewing on your computer

```
pip install -r scripts/requirements.txt
python3 scripts/build.py --serve
```

Then open http://localhost:8000. (Opening `index.html` directly won't show
the fish, flies or photos.)
