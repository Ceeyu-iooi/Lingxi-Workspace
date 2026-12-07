export interface CloudRecord {
  collection: string;
  key: string;
  payload: Record<string, unknown>;
}
export interface CloudPage {
  records: CloudRecord[];
}
export interface CloudLinkState {
  connected: boolean;
  origin: string;
  deviceId: string;
  accountEmail: string;
  enabled: boolean;
  includeBusiness: boolean;
  lastSync: string | null;
  status: "idle" | "uploading" | "error";
  error: string | null;
}
export const cloudCollections = [
  "events",
  "documents",
  "prompts",
  "prompt_folders",
  "prompt_versions",
  "prompt_events",
  "prompt_evaluations",
  "current_model_prices",
  "value_fx",
  "codex_weekly_daily",
  "radar_values",
  "codex_retired",
  "agent_retired",
  "usage_accounts",
  "cloud_manifest",
] as const;
export const tokenFields = [
  "input",
  "output",
  "cached",
  "reasoning",
  "total",
  "duration_ms",
] as const;
