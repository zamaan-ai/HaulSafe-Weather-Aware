import { useEffect, useRef, useState } from "react";
import { Calendar, Loader2, MapPin, Navigation, Scale, Sparkles, Truck } from "lucide-react";
import { geocodeSearch } from "../api/client";
import type { AnalyzePayload, GeocodeResult, LocationPoint } from "../types/routing";
import { Magnet } from "./ui/Magnet";

interface TripFormProps {
  onAnalyze: (payload: AnalyzePayload) => void;
  loading: boolean;
  error: string | null;
}

const CORRIDOR_PRESETS: { label: string; origin: LocationPoint; dest: LocationPoint; load: number }[] = [
  {
    label: "Denver → Omaha (US)",
    origin: { lat: 39.7392, lon: -104.9903, label: "Denver, CO", country_code: "US" },
    dest: { lat: 41.2565, lon: -95.9345, label: "Omaha, NE", country_code: "US" },
    load: 42000,
  },
  {
    label: "Berlin → Munich (DE)",
    origin: { lat: 52.52, lon: 13.405, label: "Berlin, Germany", country_code: "DE" },
    dest: { lat: 48.1351, lon: 11.582, label: "Munich, Germany", country_code: "DE" },
    load: 36000,
  },
  {
    label: "Delhi → Mumbai (IN)",
    origin: { lat: 28.6139, lon: 77.209, label: "New Delhi, India", country_code: "IN" },
    dest: { lat: 19.076, lon: 72.8777, label: "Mumbai, India", country_code: "IN" },
    load: 40000,
  },
];

function toLocalDatetimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function defaultDeparture(): string {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return toLocalDatetimeInput(d);
}

interface LocationFieldProps {
  id: string;
  label: string;
  icon: "origin" | "dest";
  value: LocationPoint;
  countryFilter?: string;
  onChange: (point: LocationPoint) => void;
}

function LocationField({ id, label, icon, value, countryFilter, onChange }: LocationFieldProps) {
  const [query, setQuery] = useState(value.label);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const skipSearchRef = useRef(true);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    skipSearchRef.current = true;
    setQuery(value.label);
    setOpen(false);
  }, [value.label]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const items = await geocodeSearch(query, controller.signal, countryFilter);
        setResults(items);
        setOpen(true);
      } catch {
        // Ignore aborted search
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, countryFilter]);

  return (
    <div ref={wrapRef} className="relative">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {icon === "origin" ? (
            <Navigation className="h-3 w-3 text-emerald-400" />
          ) : (
            <MapPin className="h-3 w-3 text-rose-400" />
          )}
          {label}
        </label>
        {value.country_code && (
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
            {countryFilter ? `Domestic · ${value.country_code}` : value.country_code}
          </span>
        )}
      </div>
      <div className="relative">
        <input
          id={id}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder={countryFilter ? `Search city in ${countryFilter}...` : "Search any city worldwide..."}
          className="w-full rounded-lg border border-slate-700/80 bg-slate-950/80 px-3 py-2 pr-8 text-sm text-slate-100 placeholder-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400/50"
          autoComplete="off"
        />
        {searching && (
          <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-sky-400" />
        )}
      </div>
      {open && results.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-52 w-full overflow-auto rounded-lg border border-slate-700 bg-slate-900/95 p-1 shadow-2xl backdrop-blur-md">
          {results.map((item, idx) => (
            <li key={`${item.lat}-${item.lon}-${idx}`}>
              <button
                type="button"
                onClick={() => {
                  skipSearchRef.current = true;
                  const shortLabel = item.label.split(",").slice(0, 2).join(",").trim();
                  setQuery(shortLabel);
                  onChange({
                    lat: item.lat,
                    lon: item.lon,
                    label: shortLabel,
                    country_code: item.country_code,
                    country: item.country,
                  });
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{item.label.split(",")[0]}</div>
                  <div className="truncate text-[10px] text-slate-400">{item.label}</div>
                </div>
                {item.country_code && (
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {item.country_code}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TripForm({ onAnalyze, loading, error }: TripFormProps) {
  const [origin, setOrigin] = useState<LocationPoint>(CORRIDOR_PRESETS[0].origin);
  const [destination, setDestination] = useState<LocationPoint>(CORRIDOR_PRESETS[0].dest);
  const [departureLocal, setDepartureLocal] = useState<string>(defaultDeparture);
  const [loadWeight, setLoadWeight] = useState<string>("42000");
  const [intervalMiles, setIntervalMiles] = useState<10 | 25 | 50>(25);

  const numericLoad = Math.max(0, Number(loadWeight) || 0);
  const crossBorder = Boolean(
    origin.country_code &&
      destination.country_code &&
      origin.country_code !== destination.country_code
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (crossBorder) return;
    const dt = new Date(departureLocal);
    const isoUtc = Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
    onAnalyze({
      origin,
      destination,
      departure_time: isoUtc,
      load_weight_lbs: numericLoad,
      interval_miles: intervalMiles,
    });
  };

  const applyPreset = (preset: (typeof CORRIDOR_PRESETS)[number]) => {
    setOrigin(preset.origin);
    setDestination(preset.dest);
    setLoadWeight(String(preset.load));
    const dt = new Date(departureLocal);
    const isoUtc = Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
    onAnalyze({
      origin: preset.origin,
      destination: preset.dest,
      departure_time: isoUtc,
      load_weight_lbs: preset.load,
      interval_miles: intervalMiles,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          <Sparkles className="h-3 w-3 text-sky-400" />
          Presets
        </span>
        {CORRIDOR_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={loading}
            onClick={() => applyPreset(preset)}
            className="rounded-md border border-slate-700/80 bg-slate-950/60 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition hover:border-sky-500/60 hover:text-sky-300 disabled:opacity-50"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <LocationField
        id="origin-input"
        label="Origin"
        icon="origin"
        value={origin}
        onChange={setOrigin}
      />

      <LocationField
        id="dest-input"
        label="Destination"
        icon="dest"
        value={destination}
        countryFilter={origin.country_code}
        onChange={setDestination}
      />

      {origin.country_code && destination.country_code && origin.country_code !== destination.country_code && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-2 text-xs text-red-200">
          Origin ({origin.country_code}) and Destination ({destination.country_code}) must be in the same country. Please choose a destination in {origin.country_code}.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="departure-input"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400"
          >
            <Calendar className="h-3 w-3 text-sky-400" />
            Departure
          </label>
          <input
            id="departure-input"
            type="datetime-local"
            value={departureLocal}
            onChange={(e) => setDepartureLocal(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400/50"
          />
        </div>

        <div>
          <label
            htmlFor="load-input"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400"
          >
            <Scale className="h-3 w-3 text-amber-400" />
            Load (lbs)
          </label>
          <input
            id="load-input"
            type="number"
            min={0}
            max={120000}
            step={500}
            value={loadWeight}
            onChange={(e) => setLoadWeight(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400/50"
          />
        </div>
      </div>

      {numericLoad > 30000 && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200/90">
          {numericLoad > 40000
            ? "Heavy load (>40k lb): 35–44 mph wind → Severe, 45–54 mph → No Travel."
            : "Heavy load (>30k lb): 45–54 mph wind → No Travel."}
        </div>
      )}

      <div>
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Weather Checkpoint Spacing
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {([10, 25, 50] as const).map((step) => (
            <button
              key={step}
              type="button"
              onClick={() => setIntervalMiles(step)}
              className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                intervalMiles === step
                  ? "border-sky-400/80 bg-sky-500/20 text-sky-200"
                  : "border-slate-700/80 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200"
              }`}
            >
              Every {step} mi
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="break-words rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      <Magnet className="w-full" strength={0.14} disabled={loading || crossBorder}>
        <button
          type="submit"
          disabled={loading || crossBorder}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-sky-400 to-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:from-sky-300 hover:to-cyan-200 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing 3 Routes &amp; Weather…
            </>
          ) : (
            <>
              <Truck className="h-4 w-4" />
              Analyze Routes
            </>
          )}
        </button>
      </Magnet>
    </form>
  );
}
