/** Source totals remain complete; cached reads and reasoning are subsets. */
export const TOKEN_BASIS = 'complete-input-output' as const;
export function nonCachedTotal(total:unknown,cached:unknown):number|bigint|null {
 if(total==null||cached==null)return null;
 const whole=BigInt(total as string|number|bigint),hit=BigInt(cached as string|number|bigint);
 if(hit<0n||whole<hit)return null;const n=whole-hit;
 return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):n;
}
export function usageView<T extends Record<string,any>>(row:T):T & {tokenBasis:typeof TOKEN_BASIS;fullTotal:any;nonCachedTotal:any}{
 if(row.tokenBasis===TOKEN_BASIS)return row as any;
 const total=row.tokenBasis==='vibe-usage'?row.fullTotal:row.total;
 return {...row,tokenBasis:TOKEN_BASIS,total,fullTotal:total,nonCachedTotal:nonCachedTotal(total,row.cached)};
}
export function sourceUsage(row:Record<string,any>):Record<string,any>{
 if(![TOKEN_BASIS,'vibe-usage'].includes(row.tokenBasis))return row;
 const {fullTotal,tokenBasis,nonCachedTotal,...rest}=row;return {...rest,total:fullTotal};
}
