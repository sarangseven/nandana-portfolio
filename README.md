# Nandana Chandran portfolio

Open `index.html` directly, or upload the whole folder to any static host (GitHub Pages, Cloudflare Pages, Netlify). There is nothing to install.

## What to edit
- Text and links: `index.html`
- Page colours: the four palettes at the top of `style.css`
- Colours of the sky, sea, silk and yarn: `src/palettes.js`
- Motion and the 3D scene: `src/main.js`, `src/scene.js`

After changing anything in `src/`, rebuild `app.js` (needs Node.js):

    cd src && npm install && npm run build

When you publish a change, raise the `?v=1` numbers in `index.html` so visitors get the new files.

## Files
- `assets/nandana-hero.*`: caricature with coffee and laptop, landing page
- `assets/nandana-wave.*`: caricature waving, closing section
- `assets/*-inline.js`: used only when the page is opened straight from a folder. A hosted site never downloads them.
