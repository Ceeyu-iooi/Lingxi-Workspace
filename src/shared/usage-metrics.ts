/** Vibe Usage counts non-cached input plus complete output; source evidence stays intact. */
export const TOKEN_BASIS = 'vibe-usage' as const;
export function nonCachedTotal(total: unknown, cached: unknown): number | bigint | null {
  if (total == null || cached == null) return null;
  const whole = BigInt(total as number | bigint | string), hit = BigInt(cached as number | bigint | string);
  if (hit < 0n || whole < hit) return null;
  const result = whole - hit;
  return result <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(result) : result;
}
export function usageView<T extends Record<string, any>>(row: T): T & {tokenBasis: typeof TOKEN_BASIS; fullTotal: any} {
  if (row.tokenBasis === TOKEN_BASIS) return row as T & {tokenBasis: typeof TOKEN_BASIS; fullTotal: any};
  return {...row, tokenBasis: TOKEN_BASIS, fullTotal: row.total, total: nonCachedTotal(row.total, row.cached)};
}
export function sourceUsage(row:Record<string, any>): Record<string, any> {
  if(row.tokenBasis!==TOKEN_BASIS)return row;
  const {fullTotal,tokenBasis,...rest}=row;
  return {...rest,total:fullTotal};
}
