# Zeeshine — Colour Coated Roofing Sheets

Mobile-first marketing site for Zeeshine by Zeemium Industries, built with **Next.js** and **three.js**
(scroll-driven 3D delivery story, brand loader, bulk estimator, quote form).

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start   # production build
```

Requires Node.js 20.9 or newer.

## Deploy on Vercel

1. In Vercel, **Add New → Project** and import the `zeeshine` GitHub repository.
2. Framework preset: **Next.js** (detected automatically; settings are also in `vercel.json`).
   Leave Root Directory as `./`, no environment variables are needed.
3. Click **Deploy**. Every push to `main` redeploys automatically.

## Editing

| What | Where |
|---|---|
| All page text, phone, email, colours, testimonials | `lib/content.js` |
| 3D scene | `lib/storyScene.js`, `lib/scene/*` |
| Loading screen | `components/Loader.jsx`, loader section of `app/globals.css` |
| Logos | `assets-src/logo/*.png` → run `npm run logo` |
| 3D textures | `assets-src/` → run `npm run textures` |

## Before launch

- The quote form only shows a thank-you message; connect it to an email service/API (`TODO` in `components/QuoteForm.jsx`).
- Testimonials and bulk spec figures are placeholders (marked in `lib/content.js`).

Asset credits and licences: `assets-src/CREDITS.md`.
