# suzycreative.com

One-page site for Suzy Creative (live engraving for brand and corporate events). Plain HTML/CSS/JS, no build step, hosted free on Cloudflare Workers static assets.

## Files

- `site/index.html`: all page content (copy, packages, FAQ, form)
- `site/styles.css`: design tokens at the top (`:root`), then one block per section
- `site/main.js`: hero animation, scroll reveals, inquiry form submit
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

The form posts to `/api/inquiry`, handled by `src/worker.js`, which emails each inquiry to suzyacreative@gmail.com through Cloudflare Email Routing (free). The email comes from inquiries@suzycreative.com with Reply-To set to the visitor, so Suzy just hits reply. Each inquiry also records where the visitor came from (UTM tags or the referring site), so ad and outreach links can be tagged like `?utm_source=instagram`.

Requirements on the Cloudflare side: Email Routing enabled on suzycreative.com, and suzyacreative@gmail.com verified as a destination address (Cloudflare emails a one-click link). Spam guards: hidden honeypot field, same-origin check, 5 posts per minute per IP. Locally, `npm run dev` writes the would-be emails to `.wrangler/tmp/email/` instead of sending them.

## Adding photos and video

Put resized copies in `site/img/` (about 1600px on the long side). iPhone photos carry GPS coordinates in their metadata, so strip it before publishing and confirm the coordinates are gone (for example `mdls -name kMDItemLatitude site/img/name.jpg` should print `(null)`). The hero arch (`.arch` in `index.html`) is sized for a vertical event video (`<video autoplay muted loop playsinline>`).
