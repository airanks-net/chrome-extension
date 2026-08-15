// Mirrors plans/api.md §2 `GET /api/v1/domains/{hostname}`. Keep in lockstep with the backend contract.

export interface AirAiFiles {
  status: 'checked' | 'pending';
  llms_txt: boolean;
  llms_full_txt: boolean;
  ai_txt: boolean;
  ai_plugin_json: boolean;
  sitemap_xml: boolean;
  robots_txt: boolean;
  robots_ai_agents: Record<string, 'allowed' | 'partial' | 'blocked'> | null;
  json_ld: boolean;
  json_ld_types: string[] | null;
  checked_at: string | null;
}

export interface AirDomainPayload {
  hostname: string;
  tracked: boolean;
  air_score: number;
  percentile: number | null;
  occurrences: number;
  phrases_count: number;
  brands_count: number;
  /** The LLM's own 1-paragraph description of the site (F11); null until generated. */
  summary: string | null;
  summary_generated_at: string | null;
  ai_files: AirAiFiles | { status: 'pending' };
  scores_computed_at: string | null;
}

export type LookupResult =
  | { state: 'ok'; data: AirDomainPayload; datasetVersion: string | null; fromCache: boolean }
  | { state: 'rate_limited'; retryAfterMs: number }
  | { state: 'offline' }
  | { state: 'blocked'; message: string }
  | { state: 'unsupported' }; // chrome://, IPs, localhost…
