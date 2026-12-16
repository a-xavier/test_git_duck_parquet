# Vite + DuckDB-WASM + Parquet

Minimal static site that queries `public/data.parquet` in the browser with DuckDB-WASM. The included sample contains 200,000 rows and 20 columns and is approximately 20 MB. The demo renders the first 100 rows.

```bash
npm install
npm run dev
```

Build the static site with `npm run build`, then publish the `dist` directory with GitHub Pages. No server or API is required: `data.parquet` is fetched as a static asset and queried locally in the browser.
