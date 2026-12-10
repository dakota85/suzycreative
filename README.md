# suzycreative.com

Site for Suzy Creative (live hand engraving for brand events, weddings and parties). Plain HTML/CSS/JS, no build step, hosted free on Cloudflare Workers static assets.

## Files

- `site/index.html`: the homepage (redesigned December 2026). Self-contained: its styles and script live inside the file, with the design tokens in `:root` at the top
- `site/media/`: the homepage's photos and short clips, web-ready (no location data, no sound)
- `site/holiday-cups/`: the holiday cup engraving page
- `site/styles.css`, `site/main.js`: styles and script for the holiday cups, thank-you and 404 pages (the earlier look)
- `src/worker.js`: serves the site and emails form submissions to Suzy
- `site/thanks.html`, `site/404.html`: small pages for no-JS form posts and bad links
- `site/og.jpg`: link preview image (1200x630) for iMessage, Slack, LinkedIn
- `wrangler.jsonc`: Cloudflare config (custom domains go under `routes`)

## Preview and deploy

```sh
npm run dev      # local preview at http://localhost:8787
npm run deploy   # publish to Cloudflare (needs `npx wrangler login` once)
```

## Inquiry form

The homepage form has two short steps: the kind of event and an optional date, then a name plus a phone or an email. It posts to `/api/inquiry`, handled by `src/worker.js`, which emails each inquiry to suzyacreative@gmail.com through Cloudflare Email Routing (free). The email comes from inquiries@suzycreative.com with Reply-To set to the visitor's email when they gave one, so Suzy just hits reply; when they left only a phone number, the email says to text or call. Each inquiry also records where the visitor came from (UTM tags or the referring site), so ad and outreach links can be tagged like `?utm_source=instagram`.

Requirements on the Cloudflare side: Email Routing enabled on suzycreative.com, and suzyacreative@gmail.com verified as a destination address (Cloudflare emails a one-click link). Spam guards: hidden honeypot field, same-origin check, 5 posts per minute per IP. Locally, `npm run dev` writes the would-be emails to `.wrangler/tmp/email/` instead of sending them.

## Adding photos and video

Put web-ready copies in `site/media/` (gallery tiles are 600x750, cards 1000x750, clips 600 to 720 wide with no sound). iPhone photos and videos carry GPS coordinates in their metadata, so re-encode them before publishing and confirm the coordinates are gone (for example `mdls -name kMDItemLatitude site/media/name.jpg` should print `(null)`). Each clip sits over a still image and plays muted only while it is on screen.
