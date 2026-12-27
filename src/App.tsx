import { useEffect, useMemo, useRef, useState } from 'react'
import { scaleBand, scaleLinear } from 'd3-scale'
import * as duckdb from '@duckdb/duckdb-wasm'
import duckdbWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url'
import duckdbWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url'
import './App.css'

type Row = Record<string, unknown>
type QueryName = 'category' | 'region' | 'month'

const schema = [
  ['id', 'BIGINT'], ['event_date', 'DATE'], ['category', 'VARCHAR'],
  ['region', 'VARCHAR'], ['product', 'VARCHAR'], ['amount', 'DOUBLE'],
  ['quantity', 'INTEGER'], ['score', 'DOUBLE'], ['active', 'BOOLEAN'],
  ['source', 'VARCHAR'], ...Array.from({ length: 10 }, (_, i) => [`attr_0${i + 1}`, 'VARCHAR']),
]

const queries: Record<QueryName, string> = {
  category: `
    SELECT category AS label, ROUND(SUM(amount), 2) AS total, SUM(quantity) AS quantity
    FROM 'data.parquet' WHERE contains(lower(region), lower(?))
    GROUP BY category ORDER BY total DESC`,
  region: `
    SELECT region AS label, ROUND(SUM(amount), 2) AS total, SUM(quantity) AS quantity
    FROM 'data.parquet' WHERE contains(lower(region), lower(?))
    GROUP BY region ORDER BY total DESC`,
  month: `
    SELECT strftime(event_date, '%Y-%m') AS label, ROUND(SUM(amount), 2) AS total, SUM(quantity) AS quantity
    FROM 'data.parquet' WHERE contains(lower(region), lower(?))
    GROUP BY label ORDER BY label`,
}

function App() {
  const connection = useRef<duckdb.AsyncDuckDBConnection | null>(null)
  const db = useRef<duckdb.AsyncDuckDB | null>(null)
  const fileRegistration = useRef<Promise<void> | null>(null)
  const [queryName, setQueryName] = useState<QueryName>('category')
  const [region, setRegion] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let worker: Worker | undefined
    let database: duckdb.AsyncDuckDB | undefined
    let currentConnection: duckdb.AsyncDuckDBConnection | undefined
    let disposed = false

    async function initialize() {
      try {
        const workerInitStartedAt = performance.now()
        worker = new Worker(duckdbWorker)
        database = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker)
        await database.instantiate(duckdbWasm)
        if (disposed) return
        console.log(`DuckDB worker initialized in ${(performance.now() - workerInitStartedAt).toFixed(2)} ms`)
        await database.open({
          filesystem: { reliableHeadRequests: true, allowFullHTTPReads: false, forceFullHTTPReads: false },
        })
        if (disposed) return
        currentConnection = await database.connect()
        if (disposed) {
          await currentConnection.close()
          return
        }
        db.current = database
        connection.current = currentConnection
        setReady(true)
      } catch (caught) {
        if (!disposed) {
          setError(caught instanceof Error ? caught.message : String(caught))
          setLoading(false)
        }
      }
    }

    void initialize()
    return () => {
      disposed = true
      connection.current = null
      db.current = null
      fileRegistration.current = null
      void currentConnection?.close()
      void database?.terminate()
      worker?.terminate()
    }
  }, [])

  useEffect(() => {
    const search = region.trim()
    if (!search || !ready || !connection.current || !db.current) return

    const currentConnection = connection.current
    const database = db.current
    let cancelled = false
    const timer = window.setTimeout(() => {
      async function searchRegion() {
        try {
          if (!fileRegistration.current) {
            const parquetUrl = new URL(`${import.meta.env.BASE_URL}data.parquet`, document.baseURI).href
            fileRegistration.current = database.registerFileURL(
              'data.parquet',
              parquetUrl,
              duckdb.DuckDBDataProtocol.HTTP,
              false,
            ).catch((caught: unknown) => {
              fileRegistration.current = null
              throw caught
            })
          }
          await fileRegistration.current
          if (cancelled) return

          const statement = await currentConnection.prepare(queries[queryName])
          try {
            if (cancelled) return
            const result = await statement.query(search)
            if (!cancelled) {
              setRows(result.toArray() as unknown as Row[])
              setSearched(true)
            }
          } finally {
            await statement.close()
          }
        } catch (caught) {
          if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught))
        } finally {
          if (!cancelled) setLoading(false)
        }
      }

      void searchRegion()
    }, 350)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [queryName, ready, region])

  function resetResults(search: string) {
    setRows([])
    setSearched(false)
    setLoading(Boolean(search.trim()) && (ready || !error))
    if (ready) setError('')
  }

  const chart = useMemo(() => {
    const width = 720
    const height = 320
    const margin = { top: 20, right: 20, bottom: 55, left: 70 }
    const labels = rows.map((row) => String(row.label))
    const max = Math.max(...rows.map((row) => Number(row.total)), 0)
    const x = scaleBand<string>().domain(labels).range([margin.left, width - margin.right]).padding(0.2)
    const y = scaleLinear().domain([0, max]).nice().range([height - margin.bottom, margin.top])
    return { width, height, margin, x, y, max }
  }, [rows])

  return (
    <main>
      <h1>DuckDB + Parquet</h1>
      <p>
        200,000 rows and 20 columns queried locally in your browser.
      </p>

      <section className="controls">
        <label htmlFor="region">Search region</label>
        <input
          id="region"
          type="search"
          value={region}
          onChange={(event) => {
            setRegion(event.target.value)
            resetResults(event.target.value)
          }}
          placeholder="Enter a region"
        />
        <label htmlFor="query">Choose a query</label>
        <select id="query" value={queryName} onChange={(event) => {
          setQueryName(event.target.value as QueryName)
          resetResults(region)
        }}>
          <option value="category">Revenue by category</option>
          <option value="region">Revenue by region</option>
          <option value="month">Revenue by month</option>
        </select>
      </section>

      {error ? <pre className="error">{error}</pre> : null}
      {!region.trim() ? <p>Enter a region to load data.</p> : null}
      {region.trim() && !ready && !error ? <p>Initializing DuckDB…</p> : null}
      {loading ? <p>Loading query…</p> : null}
      {!loading && searched && rows.length === 0 ? <p>No matching regions found.</p> : null}
      {!loading && rows.length > 0 ? (
        <>
          <svg className="chart" viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-label="Revenue bar chart">
            {rows.map((row) => {
              const label = String(row.label)
              const value = Number(row.total)
              const barX = chart.x(label) ?? 0
              const barHeight = chart.y(0) - chart.y(value)
              return (
                <g key={label}>
                  <rect x={barX} y={chart.y(value)} width={chart.x.bandwidth()} height={barHeight} />
                  <text className="bar-label" x={barX + chart.x.bandwidth() / 2} y={chart.y(value) - 6}>{value.toLocaleString()}</text>
                  <text className="axis-label" textAnchor="middle" x={barX + chart.x.bandwidth() / 2} y={chart.height - 25}>{label}</text>
                </g>
              )
            })}
            <text className="axis-title" transform={`translate(16 ${chart.height / 2}) rotate(-90)`}>Revenue</text>
            <text className="axis-title" x={chart.width / 2} y={chart.height - 4}>Group</text>
          </svg>

          <table>
            <thead><tr><th>Group</th><th>Revenue</th><th>Quantity</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={String(row.label)}><td>{String(row.label)}</td><td>{Number(row.total).toLocaleString()}</td><td>{String(row.quantity)}</td></tr>)}</tbody>
          </table>
        </>
      ) : null}

      <details>
        <summary>Data schema</summary>
        <table className="schema"><thead><tr><th>Column</th><th>Type</th></tr></thead><tbody>{schema.map(([name, type]) => <tr key={name}><td><code>{name}</code></td><td>{type}</td></tr>)}</tbody></table>
      </details>
    </main>
  )
}

export default App
