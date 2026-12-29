/* Supplier price files: reading, columns, sizes, matching (see
 * suppliers-unit.ts). The test's Excel file is made here, with the same
 * library the app writes with. */
import { createRequire } from 'node:module';
import { runTs } from './ts-run.mjs';

const XLSX = createRequire(import.meta.url)('../app/node_modules/xlsx');
globalThis.makeXlsx = (sheets) => {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'array', bookType: 'xlsx', compression: true });
};
await runTs('suppliers-unit.ts');
