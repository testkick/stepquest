/**
 * Drop-in replacement for the parts of supabase-js's query builder the app
 * uses (`supabase.from(...)` / `supabase.rpc(...)`), backed by the Railway API.
 *
 * Results keep supabase-js's shape — `{ data, error, count }`, never throws —
 * so existing call sites only swap `supabase` for `db`.
 *
 * Supported: select(cols, { count: 'exact', head }), insert, update,
 * upsert(values, { onConflict, ignoreDuplicates }), delete, eq, neq, gt, gte,
 * lt, lte, in, is, order, limit, single, maybeSingle.
 */

import { apiRequest } from '@/lib/api';

export interface DbError {
  message: string;
  code: string;
  details: string | null;
  hint: string | null;
}

export interface DbResult<T = any> {
  data: T;
  error: DbError | null;
  count: number | null;
}

type Op = 'select' | 'insert' | 'update' | 'upsert' | 'delete';
type FilterOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'is';

function makeError(message: string, code = 'UNKNOWN', details: string | null = null): DbError {
  return { message, code, details, hint: null };
}

class QueryBuilder<T = any[]> implements PromiseLike<DbResult<T>> {
  private op: Op = 'select';
  private columns: string | null = null;
  private filters: { column: string; op: FilterOp; value: unknown }[] = [];
  private orders: { column: string; ascending: boolean }[] = [];
  private limitN: number | null = null;
  private values: unknown = null;
  private onConflict: string | null = null;
  private ignoreDuplicates = false;
  private returning = false;
  private countMode: 'exact' | null = null;
  private head = false;
  private singleMode: 'single' | 'maybe' | null = null;

  constructor(private table: string) {}

  select(columns = '*', options?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }): this {
    if (this.op === 'select') {
      this.columns = columns;
      if (options?.count) this.countMode = 'exact';
      if (options?.head) this.head = true;
    } else {
      // insert/update/upsert/delete(...).select(...) => return affected rows
      this.returning = true;
      this.columns = columns;
    }
    return this;
  }

  insert(values: unknown): this {
    this.op = 'insert';
    this.values = values;
    return this;
  }

  update(values: unknown): this {
    this.op = 'update';
    this.values = values;
    return this;
  }

  upsert(values: unknown, options?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
    this.op = 'upsert';
    this.values = values;
    this.onConflict = options?.onConflict ?? null;
    this.ignoreDuplicates = !!options?.ignoreDuplicates;
    return this;
  }

  delete(): this {
    this.op = 'delete';
    return this;
  }

  private filter(column: string, op: FilterOp, value: unknown): this {
    this.filters.push({ column, op, value });
    return this;
  }

  eq(column: string, value: unknown) { return this.filter(column, 'eq', value); }
  neq(column: string, value: unknown) { return this.filter(column, 'neq', value); }
  gt(column: string, value: unknown) { return this.filter(column, 'gt', value); }
  gte(column: string, value: unknown) { return this.filter(column, 'gte', value); }
  lt(column: string, value: unknown) { return this.filter(column, 'lt', value); }
  lte(column: string, value: unknown) { return this.filter(column, 'lte', value); }
  in(column: string, values: readonly unknown[]) { return this.filter(column, 'in', values); }
  is(column: string, value: null | boolean) { return this.filter(column, 'is', value); }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orders.push({ column, ascending: options?.ascending ?? true });
    return this;
  }

  limit(n: number): this {
    this.limitN = n;
    return this;
  }

  single(): PromiseLike<DbResult<any>> {
    this.singleMode = 'single';
    return this as unknown as PromiseLike<DbResult<any>>;
  }

  maybeSingle(): PromiseLike<DbResult<any>> {
    this.singleMode = 'maybe';
    return this as unknown as PromiseLike<DbResult<any>>;
  }

  private async execute(): Promise<DbResult<any>> {
    const wantsRows = this.op === 'select' || this.returning;
    try {
      const { status, body } = await apiRequest('/v1/db', {
        table: this.table,
        op: this.op,
        columns: this.columns,
        filters: this.filters,
        order: this.orders,
        limit: this.limitN,
        values: this.values,
        onConflict: this.onConflict,
        ignoreDuplicates: this.ignoreDuplicates,
        returning: wantsRows,
        count: this.countMode,
        head: this.head,
      });

      if (status < 200 || status >= 300 || body?.error) {
        const err = body?.error;
        const message = err?.message || body?.detail || `HTTP ${status}`;
        return { data: null, error: makeError(String(message), err?.code || String(status)), count: null };
      }

      const count = typeof body?.count === 'number' ? body.count : null;
      if (this.head) return { data: null, error: null, count };

      let data: any = wantsRows ? body?.data ?? [] : null;
      if (this.singleMode && wantsRows) {
        const rows: any[] = Array.isArray(data) ? data : [];
        if (rows.length === 1) {
          data = rows[0];
        } else if (rows.length === 0 && this.singleMode === 'maybe') {
          data = null;
        } else {
          return {
            data: null,
            error: makeError(
              'JSON object requested, multiple (or no) rows returned',
              'PGRST116',
              `The result contains ${rows.length} rows`
            ),
            count: null,
          };
        }
      }
      return { data, error: null, count };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'network error';
      return { data: null, error: makeError(message, 'NETWORK'), count: null };
    }
  }

  then<TResult1 = DbResult<T>, TResult2 = never>(
    onfulfilled?: ((value: DbResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled as any, onrejected);
  }
}

async function rpc(name: string, params: Record<string, unknown> = {}): Promise<DbResult<any>> {
  try {
    const { status, body } = await apiRequest(`/v1/rpc/${name}`, params);
    if (status < 200 || status >= 300 || body?.error) {
      const err = body?.error;
      return {
        data: null,
        error: makeError(String(err?.message || body?.detail || `HTTP ${status}`), err?.code || String(status)),
        count: null,
      };
    }
    return { data: body?.data ?? null, error: null, count: null };
  } catch (err) {
    return { data: null, error: makeError(err instanceof Error ? err.message : 'network error', 'NETWORK'), count: null };
  }
}

export const db = {
  from: <T = any[]>(table: string) => new QueryBuilder<T>(table),
  rpc,
};
