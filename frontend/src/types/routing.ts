export type RiskLevel = 0 | 1 | 2 | 3 | 4;

export type RiskLabel = "Low" | "Moderate" | "High" | "Severe" | "No Travel";

export type HeatmapMetric = "risk" | "wind" | "rain" | "snow";

export interface LocationPoint {
  lat: number;
  lon: number;
  label: string;
  country_code?: string;
  country?: string;
}

export interface GeocodeResult {
  label: string;
  lat: number;
  lon: number;
  type: string;
  country_code?: string;
  country?: string;
}

export interface Checkpoint {
  index: number;
  mile: number;
  segment_miles: number;
  lat: number;
  lon: number;
  eta: string;
  wind_mph: number;
  wind_gusts_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  temp_f: number;
  risk_level: RiskLevel;
  risk_label: RiskLabel;
  base_risk_level: RiskLevel;
  wind_risk_level: RiskLevel;
  rain_risk_level: RiskLevel;
  snow_risk_level: RiskLevel;
  load_rule_applied: boolean;
  triggered_rules: string[];
}

export interface RouteSummary {
  low_miles: number;
  moderate_miles: number;
  high_miles: number;
  severe_miles: number;
  no_travel_miles: number;
  avg_risk: number;
  max_risk_level: RiskLevel;
  max_risk_label: RiskLabel;
  max_wind_mph: number;
  max_rain_in_hr: number;
  max_snow_in_hr: number;
  load_rule_checkpoints: number;
}

export interface RouteOption {
  id: string;
  name: string;
  rank: number;
  recommended: boolean;
  distance_miles: number;
  duration_minutes: number;
  eta_arrival: string;
  geometry: [number, number][]; // [lon, lat]
  summary: RouteSummary;
  checkpoints: Checkpoint[];
}

export interface HeatmapData {
  timestamps: string[];
  points: [number, number][]; // [lat, lon]
  frames: Record<HeatmapMetric, number[][]>;
  max_values: Record<HeatmapMetric, number>;
}

export interface AnalyzeResponse {
  query: {
    origin: LocationPoint;
    destination: LocationPoint;
    departure_time: string;
    load_weight_lbs: number;
    interval_miles: 10 | 25 | 50;
  };
  recommended_route_id: string;
  recommendation_reason: string;
  routes: RouteOption[];
  heatmap: HeatmapData;
  meta: {
    routing_provider: string;
    weather_provider: string;
    generated_at: string;
    checkpoint_count: number;
    heatmap_point_count: number;
    unique_weather_points: number;
  };
}

export interface AnalyzePayload {
  origin: LocationPoint;
  destination: LocationPoint;
  departure_time: string;
  load_weight_lbs: number;
  interval_miles: 10 | 25 | 50;
}
