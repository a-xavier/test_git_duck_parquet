# Vite + DuckDB-WASM + Parquet

Minimal static site that queries `public/data.parquet` in the browser with DuckDB-WASM.

```bash
npm install
npm run dev
```

Build the static site with `npm run build`, then publish the `dist` directory with GitHub Pages. No server or API is required: `data.parquet` is fetched as a static asset and queried locally in the browser.
