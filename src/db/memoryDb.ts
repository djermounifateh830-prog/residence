import {
  SQL,
  getTableColumns,
  getTableName,
  type Table,
} from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema.ts';

type Row = Record<string, unknown>;

const dialect = new PgDialect();

const UNIQUE_KEYS_BY_TABLE: Record<string, string[][]> = {
  apartments: [['id'], ['lotOrder'], ['bloc', 'numero']],
  users: [['id'], ['uid'], ['username']],
  audit_logs: [['id']],
  role_permissions: [['role']],
  source_meters: [['id'], ['slot']],
  residence_settings: [['id']],
  cash_movements: [['id']],
  source_readings: [['id'], ['meterId', 'annee', 'trimestre']],
  billing_quarters: [['id'], ['annee', 'trimestre']],
  apartment_quarter_readings: [['id'], ['quarterId', 'apartmentId']],
};

interface TableStore {
  rows: Row[];
  nextId: number;
}

function getColumnMaps(table: Table) {
  const cols = getTableColumns(table);
  const sqlToProp = new Map<string, string>();
  for (const [prop, col] of Object.entries(cols)) {
    sqlToProp.set(col.name, prop);
  }
  return { cols, sqlToProp };
}

function buildPredicate(
  expr: SQL | undefined,
  sqlToProp: Map<string, string>
): (row: Row) => boolean {
  if (!expr) return () => true;
  const { sql, params } = dialect.sqlToQuery(expr);
  let pos = 0;
  const src = sql.trim();

  const skipWs = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos++;
  };

  const parseIdentifier = (): string => {
    skipWs();
    const parts: string[] = [];
    while (pos < src.length) {
      if (src[pos] === '"') {
        pos++;
        const start = pos;
        while (pos < src.length && src[pos] !== '"') pos++;
        parts.push(src.slice(start, pos));
        if (src[pos] === '"') pos++;
      } else if (/[a-zA-Z0-9_]/.test(src[pos])) {
        const start = pos;
        while (pos < src.length && /[a-zA-Z0-9_]/.test(src[pos])) pos++;
        parts.push(src.slice(start, pos));
      } else {
        break;
      }
      if (src[pos] === '.') {
        pos++;
        continue;
      }
      break;
    }
    return parts[parts.length - 1] ?? '';
  };

  const parseValue = (): unknown => {
    skipWs();
    if (src[pos] === '$') {
      pos++;
      const start = pos;
      while (pos < src.length && /\d/.test(src[pos])) pos++;
      const idx = Number(src.slice(start, pos)) - 1;
      return params[idx];
    }
    if (src.slice(pos, pos + 4).toLowerCase() === 'true') {
      pos += 4;
      return true;
    }
    if (src.slice(pos, pos + 5).toLowerCase() === 'false') {
      pos += 5;
      return false;
    }
    if (src.slice(pos, pos + 4).toLowerCase() === 'null') {
      pos += 4;
      return null;
    }
    if (src[pos] === "'") {
      pos++;
      let out = '';
      while (pos < src.length) {
        if (src[pos] === "'" && src[pos + 1] === "'") {
          out += "'";
          pos += 2;
        } else if (src[pos] === "'") {
          pos++;
          break;
        } else {
          out += src[pos++];
        }
      }
      return out;
    }
    const start = pos;
    while (pos < src.length && /[-0-9.]/.test(src[pos])) pos++;
    return Number(src.slice(start, pos));
  };

  const peekKeyword = (kw: string): boolean => {
    skipWs();
    const slice = src.slice(pos, pos + kw.length);
    if (slice.toLowerCase() !== kw.toLowerCase()) return false;
    const after = src[pos + kw.length];
    return !after || !/[a-zA-Z0-9_]/.test(after);
  };

  const parsePrimary = (): ((row: Row) => boolean) => {
    skipWs();
    if (src[pos] === '(') {
      pos++;
      const inner = parseOr();
      skipWs();
      if (src[pos] === ')') pos++;
      return inner;
    }
    if (peekKeyword('true')) {
      pos += 4;
      return () => true;
    }
    if (peekKeyword('false')) {
      pos += 5;
      return () => false;
    }
    if (peekKeyword('not')) {
      pos += 3;
      const inner = parsePrimary();
      return (row) => !inner(row);
    }

    const colName = parseIdentifier();
    const prop = sqlToProp.get(colName) ?? colName;
    skipWs();

    if (peekKeyword('is')) {
      pos += 2;
      skipWs();
      if (peekKeyword('not')) {
        pos += 3;
        skipWs();
        if (peekKeyword('null')) pos += 4;
        return (row) => row[prop] !== null && row[prop] !== undefined;
      }
      if (peekKeyword('null')) pos += 4;
      return (row) => row[prop] === null || row[prop] === undefined;
    }

    if (peekKeyword('in')) {
      pos += 2;
      skipWs();
      if (src[pos] === '(') pos++;
      const list: unknown[] = [];
      skipWs();
      while (pos < src.length && src[pos] !== ')') {
        list.push(parseValue());
        skipWs();
        if (src[pos] === ',') pos++;
        skipWs();
      }
      if (src[pos] === ')') pos++;
      return (row) => list.includes(row[prop]);
    }

    if (src.slice(pos, pos + 2) === '<>' || src.slice(pos, pos + 2) === '!=') {
      pos += 2;
      const val = parseValue();
      return (row) => row[prop] !== val;
    }
    if (src[pos] === '=') {
      pos += 1;
      const val = parseValue();
      return (row) => row[prop] === val;
    }

    return () => true;
  };

  const parseAnd = (): ((row: Row) => boolean) => {
    const parts = [parsePrimary()];
    while (peekKeyword('and')) {
      pos += 3;
      parts.push(parsePrimary());
    }
    if (parts.length === 1) return parts[0];
    return (row) => parts.every((fn) => fn(row));
  };

  const parseOr = (): ((row: Row) => boolean) => {
    const parts = [parseAnd()];
    while (peekKeyword('or')) {
      pos += 2;
      parts.push(parseAnd());
    }
    if (parts.length === 1) return parts[0];
    return (row) => parts.some((fn) => fn(row));
  };

  return parseOr();
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

function parseOrderBy(
  exprs: SQL[],
  sqlToProp: Map<string, string>
): Array<{ prop: string; dir: 'asc' | 'desc' }> {
  return exprs.map((expr) => {
    const { sql } = dialect.sqlToQuery(expr);
    const trimmed = sql.trim();
    const isDesc = /\s+desc$/i.test(trimmed);
    const colPart = trimmed.replace(/\s+(asc|desc)$/i, '').trim();
    const unquoted = colPart
      .split('.')
      .pop()!
      .replace(/^"|"$/g, '');
    return {
      prop: sqlToProp.get(unquoted) ?? unquoted,
      dir: isDesc ? 'desc' : 'asc',
    };
  });
}

function cloneRow(row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v instanceof Date ? new Date(v.getTime()) : v;
  }
  return out;
}

export function createMemoryDb(): NodePgDatabase<typeof schema> {
  const tables = new Map<string, TableStore>();

  const getStore = (table: Table): TableStore => {
    const name = getTableName(table);
    let store = tables.get(name);
    if (!store) {
      store = { rows: [], nextId: 1 };
      tables.set(name, store);
    }
    return store;
  };

  const findConflictRow = (
    table: Table,
    store: TableStore,
    candidate: Row,
    targetCols?: unknown
  ): Row | undefined => {
    const tableName = getTableName(table);
    if (targetCols) {
      const targetList = Array.isArray(targetCols) ? targetCols : [targetCols];
      const { sqlToProp } = getColumnMaps(table);
      const targetProps = targetList
        .map((c: unknown) => {
          const colObj = c as { name?: string };
          return colObj?.name ? sqlToProp.get(colObj.name) ?? colObj.name : '';
        })
        .filter(Boolean);
      if (targetProps.length > 0) {
        return store.rows.find((existing) =>
          targetProps.every(
            (p) =>
              candidate[p] !== null &&
              candidate[p] !== undefined &&
              existing[p] === candidate[p]
          )
        );
      }
    }

    const uniqueSets = UNIQUE_KEYS_BY_TABLE[tableName] ?? [];
    for (const keySet of uniqueSets) {
      const allNonNull = keySet.every(
        (k) => candidate[k] !== null && candidate[k] !== undefined
      );
      if (!allNonNull) continue;
      const match = store.rows.find((existing) =>
        keySet.every((k) => existing[k] === candidate[k])
      );
      if (match) return match;
    }
    return undefined;
  };

  const materializeInsertRow = (
    table: Table,
    store: TableStore,
    input: Row
  ): Row => {
    const { cols } = getColumnMaps(table);
    const row: Row = {};
    for (const [prop, col] of Object.entries(cols)) {
      const provided = input[prop];
      if (col.columnType === 'PgSerial') {
        if (typeof provided === 'number') {
          row[prop] = provided;
          if (provided >= store.nextId) store.nextId = provided + 1;
        } else {
          row[prop] = store.nextId++;
        }
      } else if (provided !== undefined) {
        row[prop] = provided instanceof Date ? new Date(provided.getTime()) : provided;
      } else if (col.hasDefault) {
        if (col.dataType === 'date') {
          row[prop] = new Date();
        } else if (
          col.default !== undefined &&
          !(col.default instanceof SQL)
        ) {
          row[prop] = col.default;
        } else {
          row[prop] = null;
        }
      } else {
        row[prop] = null;
      }
    }
    return row;
  };

  const makeRunner = () => {
    const select = (projection?: Record<string, unknown>) => {
      let targetTable: Table | null = null;
      let whereExpr: SQL | undefined;
      let orderExprs: SQL[] = [];
      let limitCount: number | undefined;

      const execute = async () => {
        if (!targetTable) return [];
        const store = getStore(targetTable);
        const { sqlToProp } = getColumnMaps(targetTable);
        const pred = buildPredicate(whereExpr, sqlToProp);
        let matched = store.rows.filter(pred);

        if (orderExprs.length > 0) {
          const specs = parseOrderBy(orderExprs, sqlToProp);
          matched = [...matched].sort((a, b) => {
            for (const s of specs) {
              const cmp = compareValues(a[s.prop], b[s.prop]);
              if (cmp !== 0) return s.dir === 'desc' ? -cmp : cmp;
            }
            return 0;
          });
        }

        if (typeof limitCount === 'number') {
          matched = matched.slice(0, limitCount);
        }

        if (!projection) {
          return matched.map(cloneRow);
        }

        const entries = Object.entries(projection);
        const isCountQuery = entries.some(([, expr]) => {
          if (expr && typeof expr === 'object' && 'queryChunks' in expr) {
            return dialect.sqlToQuery(expr as SQL).sql.toLowerCase().includes('count(');
          }
          return false;
        });

        if (isCountQuery) {
          const agg: Row = {};
          for (const [alias, expr] of entries) {
            if (expr && typeof expr === 'object' && 'queryChunks' in expr) {
              const sqlText = dialect.sqlToQuery(expr as SQL).sql.toLowerCase();
              if (sqlText.includes('count(')) {
                agg[alias] = matched.length;
                continue;
              }
            }
            agg[alias] = null;
          }
          return [agg];
        }

        return matched.map((row) => {
          const projected: Row = {};
          for (const [alias, colRef] of entries) {
            const colObj = colRef as { name?: string };
            if (colObj?.name) {
              const prop = sqlToProp.get(colObj.name) ?? colObj.name;
              projected[alias] = row[prop];
            } else {
              projected[alias] = null;
            }
          }
          return projected;
        });
      };

      const builder: Record<string, unknown> = {
        from(table: Table) {
          targetTable = table;
          return builder;
        },
        where(expr: SQL | undefined) {
          whereExpr = expr;
          return builder;
        },
        orderBy(...exprs: SQL[]) {
          orderExprs = exprs;
          return builder;
        },
        limit(n: number) {
          limitCount = n;
          return builder;
        },
        then(
          onFulfilled?: (v: unknown) => unknown,
          onRejected?: (e: unknown) => unknown
        ) {
          return execute().then(onFulfilled, onRejected);
        },
      };

      return builder;
    };

    const insert = (table: Table) => {
      let valuesToInsert: Row[] = [];
      let conflictMode: 'none' | 'ignore' | 'update' = 'none';
      let conflictTarget: unknown;
      let conflictSet: Row | undefined;
      let shouldReturn = false;

      const execute = async () => {
        const store = getStore(table);
        const affected: Row[] = [];

        for (const raw of valuesToInsert) {
          const materialized = materializeInsertRow(table, store, raw);
          const existing = findConflictRow(
            table,
            store,
            materialized,
            conflictTarget
          );
          if (existing) {
            if (conflictMode === 'ignore') {
              continue;
            }
            if (conflictMode === 'update' && conflictSet) {
              for (const [k, v] of Object.entries(conflictSet)) {
                if (v !== undefined) {
                  existing[k] = v instanceof Date ? new Date(v.getTime()) : v;
                }
              }
              affected.push(cloneRow(existing));
              continue;
            }
            throw new Error(
              `Duplicate key violation on table "${getTableName(table)}".`
            );
          }

          store.rows.push(materialized);
          affected.push(cloneRow(materialized));
        }

        return shouldReturn ? affected : [];
      };

      const builder: Record<string, unknown> = {
        values(input: Row | Row[]) {
          valuesToInsert = Array.isArray(input) ? input : [input];
          return builder;
        },
        onConflictDoNothing() {
          conflictMode = 'ignore';
          return builder;
        },
        onConflictDoUpdate(opts: { target: unknown; set: Row }) {
          conflictMode = 'update';
          conflictTarget = opts.target;
          conflictSet = opts.set;
          return builder;
        },
        returning() {
          shouldReturn = true;
          return builder;
        },
        then(
          onFulfilled?: (v: unknown) => unknown,
          onRejected?: (e: unknown) => unknown
        ) {
          return execute().then(onFulfilled, onRejected);
        },
      };

      return builder;
    };

    const update = (table: Table) => {
      let setValues: Row = {};
      let whereExpr: SQL | undefined;
      let shouldReturn = false;

      const execute = async () => {
        const store = getStore(table);
        const { sqlToProp } = getColumnMaps(table);
        const pred = buildPredicate(whereExpr, sqlToProp);
        const updated: Row[] = [];

        for (const row of store.rows) {
          if (pred(row)) {
            for (const [k, v] of Object.entries(setValues)) {
              if (v !== undefined) {
                row[k] = v instanceof Date ? new Date(v.getTime()) : v;
              }
            }
            updated.push(cloneRow(row));
          }
        }

        return shouldReturn ? updated : [];
      };

      const builder: Record<string, unknown> = {
        set(values: Row) {
          setValues = values;
          return builder;
        },
        where(expr: SQL | undefined) {
          whereExpr = expr;
          return builder;
        },
        returning() {
          shouldReturn = true;
          return builder;
        },
        then(
          onFulfilled?: (v: unknown) => unknown,
          onRejected?: (e: unknown) => unknown
        ) {
          return execute().then(onFulfilled, onRejected);
        },
      };

      return builder;
    };

    const del = (table: Table) => {
      let whereExpr: SQL | undefined;
      let shouldReturn = false;

      const execute = async () => {
        const store = getStore(table);
        const { sqlToProp } = getColumnMaps(table);
        const pred = buildPredicate(whereExpr, sqlToProp);
        const kept: Row[] = [];
        const removed: Row[] = [];

        for (const row of store.rows) {
          if (pred(row)) removed.push(cloneRow(row));
          else kept.push(row);
        }
        store.rows = kept;
        return shouldReturn ? removed : [];
      };

      const builder: Record<string, unknown> = {
        where(expr: SQL | undefined) {
          whereExpr = expr;
          return builder;
        },
        returning() {
          shouldReturn = true;
          return builder;
        },
        then(
          onFulfilled?: (v: unknown) => unknown,
          onRejected?: (e: unknown) => unknown
        ) {
          return execute().then(onFulfilled, onRejected);
        },
      };

      return builder;
    };

    return { select, insert, update, delete: del };
  };

  const runner = makeRunner();

  const transaction = async <T>(
    fn: (tx: NodePgDatabase<typeof schema>) => Promise<T>
  ): Promise<T> => {
    const snapshot = new Map<string, TableStore>();
    for (const [name, store] of tables.entries()) {
      snapshot.set(name, {
        nextId: store.nextId,
        rows: store.rows.map(cloneRow),
      });
    }
    try {
      return await fn(api as unknown as NodePgDatabase<typeof schema>);
    } catch (err) {
      tables.clear();
      for (const [name, store] of snapshot.entries()) {
        tables.set(name, store);
      }
      throw err;
    }
  };

  const api = {
    ...runner,
    transaction,
  };

  return api as unknown as NodePgDatabase<typeof schema>;
}
