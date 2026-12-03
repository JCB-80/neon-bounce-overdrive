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
  readonly audioUrl?: string;
}

export interface SkinSpec {
  readonly id: string;
  readonly name: string;
  readonly color: number;
  readonly emissive: number;
  readonly priceGems: number;
  readonly style: 'jet' | 'hoverboard' | 'valkyrie' | 'phantom';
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
    artist: 'GOOGLE MUSICFX · SYNTHWAVE',
    genre: 'EDM · Synthwave',
    bpm: 124,
    durationSec: 52,
    difficulty: 'EASY',
    accentHex: 0x38bdf8,
    secondaryHex: 0xa855f7,
    bgHex: 0x070a1c,
    seed: 101,
    audioUrl: './music/neon_pulse.mp3',
  },
  {
    id: 'seoul_drift',
    title: 'SEOUL PHONK DRIFT',
    artist: 'GOOGLE MUSICFX · PHONK',
    genre: 'Phonk · Hyper-Trap',
    bpm: 136,
    durationSec: 56,
    difficulty: 'NORMAL',
    accentHex: 0xf43f5e,
    secondaryHex: 0xf59e0b,
    bgHex: 0x160712,
    seed: 202,
    audioUrl: './music/seoul_drift.mp3',
  },
  {
    id: 'starlight_pop',
    title: 'STARLIGHT K-DRIVE',
    artist: 'GOOGLE MUSICFX · K-POP',
    genre: 'K-Pop · Future Bass',
    bpm: 130,
    durationSec: 54,
    difficulty: 'NORMAL',
    accentHex: 0xec4899,
    secondaryHex: 0x22d3ee,
    bgHex: 0x0f0720,
    seed: 303,
    audioUrl: './music/starlight_pop.mp3',
  },
  {
    id: 'overdrive_zero',
    title: 'BEAT OVERDRIVE 150',
    artist: 'RADAM STUDIO · HARDSTYLE',
    genre: 'Hardstyle · Cyber EDM',
    bpm: 148,
    durationSec: 60,
    difficulty: 'HARD',
    accentHex: 0x10b981,
    secondaryHex: 0xfacc15,
    bgHex: 0x041410,
    seed: 404,
    audioUrl: './music/overdrive_hardstyle.mp3',
  },
  {
    id: 'midnight_velvet',
    title: 'MIDNIGHT VELVET',
    artist: 'RADAM STUDIO · HOUSE',
    genre: 'Electro House',
    bpm: 128,
    durationSec: 52,
    difficulty: 'EASY',
    accentHex: 0x818cf8,
    secondaryHex: 0x34d399,
    bgHex: 0x08081e,
    seed: 505,
    audioUrl: './music/midnight_velvet.mp3',
  },
  {
    id: 'cyber_dnb',
    title: 'CYBER DNB HYPER',
    artist: 'RADAM STUDIO · DRUM & BASS',
    genre: 'Liquid DnB · Hyper',
    bpm: 160,
    durationSec: 58,
    difficulty: 'HARD',
    accentHex: 0x22d3ee,
    secondaryHex: 0xf43f5e,
    bgHex: 0x061024,
    seed: 606,
    audioUrl: './music/cyber_dnb.mp3',
  },
];

export const BALL_SKINS: readonly SkinSpec[] = [
  { id: 'cyber_core', name: '사이버 제트 X-1', color: 0x38bdf8, emissive: 0x0284c7, priceGems: 0, style: 'jet' },
  { id: 'neon_cat', name: '네온 호버보드', color: 0xf472b6, emissive: 0xdb2777, priceGems: 80, style: 'hoverboard' },
  { id: 'plasma_sphere', name: '메카 발키리', color: 0xfbbf24, emissive: 0xd97706, priceGems: 150, style: 'valkyrie' },
  { id: 'prism_nova', name: '프리즘 팬텀', color: 0x34d399, emissive: 0x059669, priceGems: 220, style: 'phantom' },
];
