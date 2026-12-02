// Types for scripts/data-export.mjs, so the app's TypeScript can import it (allowJs is off).
export type Row = Record<string, unknown>;
export interface TableExport { name: string; rows: number; file: string; droppedColumns: string[] }
export interface Manifest {
  source: "coded-quality-system";
  formatVersion: 1;
  exportedAt: string;
  tables: TableExport[];
  files: unknown[];
}
export interface ExportResult { manifest: Manifest; files: Map<string, Row[]> }
export interface ExportApi {
  listTables: () => Promise<string[]>;
  readPage: (table: string, from: number, to: number) => Promise<Row[]>;
}
export const PAGE_SIZE: number;
export function exportTables(api: ExportApi, now: Date): Promise<ExportResult>;
export function dropSecretColumns(rows: Row[]): { rows: Row[]; dropped: string[] };
export function tablesFromOpenApi(document: { definitions?: Record<string, unknown> }): string[];
export function exportFileName(now: Date): string;
export function exportDocument(result: ExportResult): Generator<string>;
