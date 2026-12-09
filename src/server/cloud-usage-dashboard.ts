import { Dataset, type FIELDS } from "./usage-summary.ts";
import type { JsonObject } from "./profile.ts";

export interface CloudUsageDay {
  day: string;
  requests: string | number;
  knownTotal: string | null;
  unknownTotal: string | number;
}

export function dashboardRollup(row: CloudUsageDay & JsonObject) {
  const requests = Number(row.requests);
  const unknownFields = Object.fromEntries(
    ["input", "output", "cached", "reasoning", "total", "fullTotal", "nonCachedTotal"]
      .map(field => [field, Number(row.unknownFields?.[field] ?? requests)]),
  ) as Record<(typeof FIELDS)[number], number>;
  unknownFields.total = unknownFields.fullTotal = Number(row.unknownTotal);
  return {
    ...row,
    at: row.at || row.day + "T04:00:00.000Z",
    local_date: row.day,
    total: row.knownTotal,
    fullTotal: row.knownTotal,
    tokenBasis: "complete-input-output",
    _aggregate: {
      observations: requests, unknownFields, unknown: unknownFields.total,
      failures: Number(row.failures ?? 0), pricedRequests: 0, costUnknown: requests,
      pairedInput: row.pairedInput ?? 0, pairedCached: row.pairedCached ?? 0,
      pairedRequests: Number(row.pairedRequests ?? 0),
    },
  };
}

export function dashboardQuery(query: JsonObject): JsonObject {
  return {
    ...query,
    models: query.models == null ? undefined : Array.isArray(query.models) ? query.models : [query.models],
  };
}

export function dailyDashboard(summary: JsonObject, days: CloudUsageDay[], query: JsonObject) {
  const params = dashboardQuery(query);
  const overview = !params.scope || params.scope === "overview";
  const dailyAvailable = overview && params.period !== "24h";
  const snapshot = new Dataset(dailyAvailable ? days.map(dashboardRollup) : []).snapshot(params);
  return {
    ...snapshot,
    groups: [], events: [], agentTotals: [],
    daily: snapshot.daily.map(day => ({ ...day, models: [] })),
    lifetime: overview ? { ...snapshot.lifetime, total: summary.total, requests: Number(summary.requests), longestStreak: null } : snapshot.lifetime,
    dataSource: { kind: "cloud-daily", available: dailyAvailable, message: "当前云端版本仅提供账号总览与每日用量。" },
    dataVersion: overview ? JSON.stringify([summary.requests, summary.knownTotal, days[0]]) : "cloud-daily",
  };
}
