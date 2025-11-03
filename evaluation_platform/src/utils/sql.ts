import initSqlJs from 'sql.js';

// wrapper for instantiating a sql.js Database from a Uint8Array payload.
export async function loadSqlDatabase(data: Uint8Array) {
  // force sql.js to resolve its wasm assets from the public cdn so browsers don't 404 in production
  const SQL = await initSqlJs({
    locateFile: (file) => `https://sql.js.org/dist/${file}`
  });

  return new SQL.Database(data);
}
