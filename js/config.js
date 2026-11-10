// Static settings: met.hu products, timing and limits.

export const BASE_URL = 'https://met.hu';

export const STEP_MS = 5 * 60 * 1000;             // one radar frame every 5 minutes
export const WINDOW_FRAMES = 36;                  // 3 hours of history, like the original met.hu page
export const INITIAL_FRAMES = 12;                 // a load or refresh fetches only the newest hour
export const MIN_FRAME_AGE_MS = 4.5 * 60 * 1000;  // a slot's image never exists before this age
export const PUBLISH_DELAY_MS = 5 * 60 * 1000;    // by this age a slot's image is normally out (~4m50s)
export const GAP_AGE_MS = 15 * 60 * 1000;         // a slot still missing at this age is a real gap
export const NEWEST_PROBE_LIMIT = 12;             // look back at most 1 hour for the newest frame
export const DOWNLOAD_CONCURRENCY = 4;            // parallel image downloads
export const STALE_AFTER_MS = 15 * 60 * 1000;     // the refresh time turns orange after this
export const NEWEST_FRAME_HOLD = 4;               // playback lingers this many ticks on the newest frame
export const MAX_ZOOM = 6;

// Products as on met.hu. `layer` = map-layer set id, `hd` = code of the 1920x1080 variant.
export const REGIONS = [
  { id: 'W', label: 'Országos',    code: 'RccW', hd: 'RccV', layer: '1', name: 'csapadékintenzitás' },
  { id: 'E', label: 'Északnyugat', code: 'RccE', layer: '5', name: 'csapadékintenzitás' },
  { id: 'F', label: 'Délnyugat',   code: 'RccF', layer: '6', name: 'csapadékintenzitás' },
  { id: 'H', label: 'Északkelet',  code: 'RccH', layer: '8', name: 'csapadékintenzitás' },
  { id: 'G', label: 'Délkelet',    code: 'RccG', layer: '7', name: 'csapadékintenzitás' },
  { id: 'c', label: 'CMAX',        code: 'Rccc', hd: 'RccC', layer: '1', name: 'max. reflektivitás' },
];

// Map overlays. `key` = normal-size file prefix, `hd` = HD file name.
export const LAYERS = [
  { key: 'relief',     hd: 'KmHD_varosok',    label: 'Települések' },
  { key: 'boundaries', hd: 'KmHD_jarasok',    label: 'Járások' },
  { key: 'freeways',   hd: 'KmHD_autopalyak', label: 'Autópályák' },
  { key: 'borders',    hd: 'KmHD_megyek',     label: 'Vármegyék' },
];

// Playback speeds, labelled as multiples of the slowest one (1 frame per second).
export const SPEEDS = [
  { label: '1×', ms: 1000 },
  { label: '2×', ms: 500 },
  { label: '4×', ms: 250 },
  { label: '8×', ms: 125 },
];
export const DEFAULT_SPEED_MS = 500;
