import { Fragment, useEffect, useState } from 'react';
import ViewerContainer from './ViewerContainer';

// Utils
import type { DefaultViewerProps } from '@/components/viewers/FallbackViewer';
import type { SqlValue } from 'sql.js';
import { useFileContent } from '@/hooks/useFileContent';
import { arrayBufferStrategy } from '@/components/viewers/PsdViewer';
import { loadSqlDatabase } from "@/utils/sql";


type TableInfo = {
  columns: string[][],
  values: SqlValue[][]
}

/**
 * SQL Viewer Component
 *
 * An SQL viewer for displaying SQLite database (`.sqlite`, `.db`) files.
 */
export default function SqlViewer({ file }: DefaultViewerProps) {
  const { content, loading, error } = useFileContent(file, arrayBufferStrategy);

  const [parsed, setParsed] = useState<{ [key: string]: TableInfo }>({});

  useEffect(() => {
    async function parseDb() {
      if (!content) return;

      const db = await loadSqlDatabase(new Uint8Array(content));
      const meta = db.exec('SELECT * FROM sqlite_master WHERE type="table"')[0].values;

      // Parse table metadata from `sqlite_master`
      const ret: { [key: string]: TableInfo } = {};

      for (const [, name, , , sql] of meta) {
        if (typeof name !== 'string' || typeof sql !== 'string') continue;

        const fields = sql.match(/\(\s+((?:.|\n)+)\s+\)/)?.[1];
        if (!fields) continue;

        ret[name] = {
          columns: fields.split(/,\s+/).map((r) => r.split(/\s+/)),
          values: db.exec(`SELECT * FROM ${name}`)[0]?.values ?? []
        }
      }

      setParsed(ret);
    }

    void parseDb();
  }, [content]);

  // TODO: optimize performance
  return (
    <ViewerContainer
      title={file.name}
      errorTitle="SQL Viewer Error"
      loading={loading}
      error={error}
    >
      <div className="overflow-y-auto">
        {Object.entries(parsed).map(([name, data]) => {
          return (
            <Fragment key={name}>
              <h3 className="font-semibold text-sm px-8 mt-5 mb-1">
                {name} ({data.values.length} row{data.values.length !== 1 ? 's' : ''})
              </h3>

              <div className="overflow-x-auto">
                <table className="border border-black/20 text-sm w-full [&_td]:border [&_td]:border-black/10">
                  <thead>
                  <tr>
                    {data.columns.map(([column]) => (
                      <th
                        className="p-2 font-semibold bg-black/10 border border-black/10"
                        key={column}
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                  </thead>

                  <tbody>
                  {data.values.map((row, i) => (
                    <tr key={i}>
                      {row.map((v, j) => (
                        <td key={i + ',' + j}>
                          <div className="py-0.5 px-2 overflow-auto max-h-9">{v}</div>
                        </td>
                      ))}
                    </tr>
                  ))}
                  </tbody>
                </table>
              </div>
            </Fragment>
          )
        })}
      </div>
    </ViewerContainer>
  );
}
