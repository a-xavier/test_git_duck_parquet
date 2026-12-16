import { useEffect, useState } from 'react'
import * as duckdb from '@duckdb/duckdb-wasm'
import duckdbWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url'
import duckdbWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url'
import './App.css'

type Row = Record<string, unknown>

function App() {
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let connection: duckdb.AsyncDuckDBConnection | undefined
    let db: duckdb.AsyncDuckDB | undefined

    async function queryParquet() {
      try {
        const worker = new Worker(duckdbWorker)
        db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker)
        await db.instantiate(duckdbWasm)

        const parquet = await fetch(`${import.meta.env.BASE_URL}data.parquet`)
        await db.registerFileBuffer(
          'data.parquet',
          new Uint8Array(await parquet.arrayBuffer()),
        )

        connection = await db.connect()
        const result = await connection.query(
          "SELECT * FROM 'data.parquet' LIMIT 100",
        )
        setRows(result.toArray() as unknown as Row[])
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught))
      }
    }

    void queryParquet()

    return () => {
      void connection?.close()
      void db?.terminate()
    }
  }, [])

  return (
    <main>
      <h1>DuckDB + Parquet</h1>
      <p>
        Querying <code>public/data.parquet</code> in your browser (first 100
        rows).
      </p>
      {error ? <pre className="error">{error}</pre> : null}
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>{Object.keys(rows[0]).map((key) => <th key={key}>{key}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {Object.values(row).map((value, cellIndex) => (
                  <td key={cellIndex}>{String(value)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : error ? null : <p>Loading…</p>}
    </main>
  )
}

export default App
