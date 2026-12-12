import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { createMemoryDb } from './memoryDb.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _memoryDb: NodePgDatabase<typeof schema> | undefined;
}

const hasDatabaseConfig = () =>
  Boolean(process.env.DATABASE_URL || process.env.SQL_HOST);

export const createPool = () => {
  if (!global._postgresPool && hasDatabaseConfig()) {
    const connectionString = process.env.DATABASE_URL;
    global._postgresPool = connectionString
      ? new Pool({
          // Neon / Postgres hébergé : une seule URL, connexion chiffrée (SSL).
          connectionString,
          ssl: { rejectUnauthorized: false },
          max: 5,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 20000, // laisse le temps à Neon de se réveiller
          keepAlive: true,
        })
      : new Pool({
          // Ancienne configuration (Cloud SQL / AI Studio)
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 10,
          connectionTimeoutMillis: 15000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

type DbType = NodePgDatabase<typeof schema>;

function createResilientDb(realDb: DbType, pool: Pool, memDb: DbType): DbType {
  let mode: 'pending' | 'real' | 'memory' = 'pending';

  const probePromise = (async () => {
    try {
      await Promise.race([
        pool.query('SELECT 1 FROM users LIMIT 1'),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Database probe timeout')), 3000)
        ),
      ]);
      mode = 'real';
    } catch (err) {
      console.warn(
        '[AI Studio] PostgreSQL unreachable or uninitialized — using in-memory store:',
        err instanceof Error ? err.message : String(err)
      );
      mode = 'memory';
    }
  })();

  const resolveDb = async (): Promise<DbType> => {
    if (mode === 'pending') await probePromise;
    return mode === 'real' ? realDb : memDb;
  };

  const makeChain = (calls: Array<{ prop: string | symbol; args: unknown[] }>): unknown => {
    const execute = async () => {
      const target = (await resolveDb()) as unknown as Record<string, (...a: unknown[]) => unknown>;
      let cur: unknown = target;
      for (const call of calls) {
        const fn = (cur as Record<string | symbol, (...a: unknown[]) => unknown>)[call.prop];
        cur = fn.apply(cur, call.args);
      }
      return await (cur as Promise<unknown>);
    };

    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === 'then') {
            return (onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
              execute().then(onFulfilled, onRejected);
          }
          if (prop === 'catch') {
            return (onRejected?: (e: unknown) => unknown) => execute().catch(onRejected);
          }
          if (prop === 'finally') {
            return (onFinally?: () => void) => execute().finally(onFinally);
          }
          return (...args: unknown[]) => makeChain([...calls, { prop, args }]);
        },
      }
    );
    return proxy;
  };

  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'transaction') {
          return async <T>(fn: (tx: DbType) => Promise<T>): Promise<T> => {
            const target = await resolveDb();
            return target.transaction(fn);
          };
        }
        return (...args: unknown[]) => makeChain([{ prop, args }]);
      },
    }
  ) as DbType;
}

let dbInstance: DbType;
try {
  const pool = createPool();
  if (pool) {
    global._memoryDb ??= createMemoryDb();
    dbInstance = createResilientDb(drizzle(pool, { schema }), pool, global._memoryDb);
  } else {
    console.warn('[AI Studio] Database not connected — using in-memory store');
    global._memoryDb ??= createMemoryDb();
    dbInstance = global._memoryDb;
  }
} catch {
  console.warn('[AI Studio] Database connection failed — using in-memory store');
  global._memoryDb ??= createMemoryDb();
  dbInstance = global._memoryDb;
}

export const db = dbInstance;
