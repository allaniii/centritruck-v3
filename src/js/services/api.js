import { requireClient } from '../lib/supabase-client.js';
import { searchAny } from '../utils/search.js';
export async function rpc(name, params = {}) {
  const { data, error } = await requireClient().rpc(name, params);
  if (error) throw error;
  return data;
}
export const command = (action, payload, requestId = crypto.randomUUID()) =>
  rpc('command', { p_action: action, p_payload: payload, p_request_id: requestId });
/**
 * @typedef {Object} ListOptions
 * @property {number} [page]
 * @property {number} [pageSize]
 * @property {string} [search]
 * @property {string} [searchColumn]
 * @property {string[]} [searchColumns]
 * @property {Array<[string, string, unknown]>} [filters]
 * @property {string} [order]
 * @property {boolean} [ascending]
 * @property {string} [select]
 */
/** @param {string} table @param {ListOptions} [options] */
export async function list(
  table,
  {
    page = 0,
    pageSize = 20,
    search = '',
    searchColumn,
    searchColumns = [],
    filters = [],
    order = 'created_at',
    ascending = false,
    select = '*',
  } = {},
) {
  let query = requireClient().from(table).select(select, { count: 'exact' });
  for (const [method, column, value] of filters) {
    query = method === 'notNull' ? query.not(column, 'is', null) : query[method](column, value);
  }
  if (search.trim() && searchColumns.length)
    query = query.or(searchAny(searchColumns, search));
  else if (search && searchColumn)
    query = query.ilike(searchColumn, `%${search.replace(/[%_\\]/g, '\\$&')}%`);
  query = query.order(order, { ascending }).range(page * pageSize, page * pageSize + pageSize - 1);
  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: data, count };
}
export async function one(table, column, value) {
  const { data, error } = await requireClient()
    .from(table)
    .select('*')
    .eq(column, value)
    .maybeSingle();
  if (error) throw error;
  return data;
}
export async function invoke(name, body) {
  const client = requireClient();
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) throw new Error('Sign in again to continue.');
  const { data, error } = await client.functions.invoke(name, {
    body,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) {
    let detail;
    try {
      detail = await error.context?.json();
    } catch {
      /* Network errors have no JSON response. */
    }
    throw new Error(detail?.error || error.message || 'Server request failed.');
  }
  return data;
}
export async function exportRows(table, options = {}) {
  const rows = [];
  for (let page = 0; page < 100; page++) {
    const result = await list(table, { ...options, page, pageSize: 500 });
    rows.push(...result.rows);
    if (rows.length >= result.count) return rows;
  }
  throw new Error('Export exceeds 50,000 records. Narrow the date range.');
}
