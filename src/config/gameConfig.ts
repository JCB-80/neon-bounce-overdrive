export type TileGimmickType =
  | 'BEAT_PAD'
  | 'SLIDE_RAIL'
  | 'BOOST_SPRING'
  | 'MIRROR_SPLIT'
  | 'SPIKE_GLITCH';

export type GameModeId = 'STAGE_TOUR' | 'GHOST_RACE' | 'OVERDRIVE_ENDLESS';

export interface TrackSpec {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly genre: string;
  readonly bpm: number;
  readonly durationSec: number;
  readonly difficulty: 'EASY' | 'NORMAL' | 'HARD';
  readonly accentHex: number;
  readonly secondaryHex: number;
  readonly bgHex: number;
  readonly seed: number;
}

export interface SkinSpec {
  readonly id: string;
  readonly name: string;
  readonly color: number;
  readonly emissive: number;
  readonly priceGems: number;
  readonly style: 'core' | 'cat' | 'plasma' | 'prism';
}

export const GAME_CONFIG = {
  LOGICAL_WIDTH: 1080,
  LOGICAL_HEIGHT: 1920,
  LANE_HALF_WIDTH: 3.4, // 3D world units (-3.4 ~ +3.4)
  TILE_HALF_WIDTH: 0.92,
  TILE_DEPTH: 1.15,
  BALL_RADIUS: 0.32,
  TOUCH_BALL_Y_OFFSET_PX: 160,
  DEFAULT_SWIPE_SENSITIVITY: 1.35,
  MIN_SWIPE_SENSITIVITY: 0.8,
  MAX_SWIPE_SENSITIVITY: 2.0,
  SYNC_OFFSET_MIN_SEC: -0.2,
  SYNC_OFFSET_MAX_SEC: 0.2,
  PERFECT_RATIO: 0.25,
  GREAT_RATIO: 0.9,
  SPARK_SAVE_RATIO: 1.18,
  WORLD_SPEED_UNITS_PER_SEC: 13.5,
  FEVER_THRESHOLD: 100,
  MIN_BEAT_INTERVAL: {
    EASY: 0.35,
    NORMAL: 0.22,
    HARD: 0.14,
  },
} as const;

export const BUILTIN_TRACKS: readonly TrackSpec[] = [
  {
    id: 'neon_pulse',
    title: 'NEON PULSE',
    artist: 'RADAM SYNTH',
    genre: 'EDM · Synthwave',
    bpm: 124,
    durationSec: 52,
    difficulty: 'EASY',
    accentHex: 0x38bdf8,
    secondaryHex: 0xa855f7,
    bgHex: 0x070a1c,
    seed: 101,
  },
  {
    id: 'seoul_drift',
    title: 'SEOUL PHONK DRIFT',
    artist: 'RADAM BASS',
    genre: 'Phonk · Hyper-Trap',
    bpm: 136,
    durationSec: 56,
    difficulty: 'NORMAL',
    accentHex: 0xf43f5e,
    secondaryHex: 0xf59e0b,
    bgHex: 0x160712,
    seed: 202,
  },
  {
    id: 'starlight_pop',
    title: 'STARLIGHT K-DRIVE',
    artist: 'RADAM POP',
    genre: 'K-Pop · Future Bass',
    bpm: 130,
    durationSec: 54,
    difficulty: 'NORMAL',
    accentHex: 0xec4899,
    secondaryHex: 0x22d3ee,
    bgHex: 0x0f0720,
    seed: 303,
  },
  {
    id: 'overdrive_zero',
    title: 'BEAT OVERDRIVE 150',
    artist: 'RADAM CORE',
    genre: 'Hardstyle · Cyber EDM',
    bpm: 148,
    durationSec: 60,
    difficulty: 'HARD',
    accentHex: 0x10b981,
    secondaryHex: 0xfacc15,
    bgHex: 0x041410,
    seed: 404,
  },
  {
    id: 'midnight_velvet',
    title: 'MIDNIGHT VELVET',
    artist: 'RADAM GROOVE',
    genre: 'Electro House',
    bpm: 128,
    durationSec: 52,
    difficulty: 'EASY',
    accentHex: 0x818cf8,
    secondaryHex: 0x34d399,
    bgHex: 0x08081e,
    seed: 505,
  },
];

export const BALL_SKINS: readonly SkinSpec[] = [
  { id: 'cyber_core', name: '사이버 코어', color: 0x38bdf8, emissive: 0x0284c7, priceGems: 0, style: 'core' },
  { id: 'neon_cat', name: '네온 캣', color: 0xf472b6, emissive: 0xdb2777, priceGems: 80, style: 'cat' },
  { id: 'plasma_sphere', name: '플라즈마 스피어', color: 0xfbbf24, emissive: 0xd97706, priceGems: 150, style: 'plasma' },
  { id: 'prism_nova', name: '프리즘 노바', color: 0x34d399, emissive: 0x059669, priceGems: 220, style: 'prism' },
];
