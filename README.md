# Vite + DuckDB-WASM + Parquet

Minimal static site that queries `public/data.parquet` in the browser with DuckDB-WASM. The included sample contains 200,000 rows and 20 columns and is approximately 20 MB. Type a region to see matching revenue grouped by category, region, or month. Search is case-insensitive, matches partial region names, and runs after a short pause in typing.

```bash
npm install
npm run dev
```

Build the static site with `npm run build`, then publish the `dist` directory with a static host. No API is required: DuckDB initializes on page load, but the Parquet file is not accessed until a region is entered. The host should support HTTP byte-range requests for efficient reads. DuckDB can fall back to downloading the entire file if range reads fail. Cross-origin hosts must also permit CORS and expose the relevant response headers. The search may still need to read substantial data, especially if the file is not organized by region.
