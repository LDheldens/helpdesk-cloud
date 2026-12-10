/**
 * TypeORM returns different shapes from raw queries:
 * - SELECT (and most reads): an array of rows.
 * - UPDATE / INSERT / DELETE with RETURNING: a tuple `[rows, affectedCount]`.
 * This helper always yields the rows, so callers never mistake the tuple for a row.
 */
export function rowsOf<T>(result: unknown): T[] {
  if (!Array.isArray(result)) {
    return [];
  }
  if (result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') {
    return result[0] as T[];
  }
  return result as T[];
}
