export type TileGimmickType =
  | 'BEAT_PAD'
  | 'SLIDE_RAIL'
  | 'BOOST_SPRING'
  | 'MIRROR_SPLIT'
  | 'SPIKE_GLITCH';

export type GameModeId = 'STAGE_TOUR' | 'GHOST_RACE' | 'OVERDRIVE_ENDLESS';

export type DifficultyTier = 'EASY' | 'NORMAL' | 'HARD' | 'INSANE';

export interface TrackSpec {
  readonly id: string;
  readonly stageNo: number;
  readonly title: string;
  readonly artist: string;
  readonly genre: string;
  readonly bpm: number;
  readonly speedMult: number;
  readonly durationSec: number;
  readonly difficulty: DifficultyTier;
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
  readonly vipExclusive?: boolean;
}

export interface IapProductSpec {
  readonly sku: string;
  readonly title: string;
  readonly desc: string;
  readonly priceLabel: string;
  readonly kind: 'REMOVE_ADS' | 'VIP_PASS' | 'GEM_PACK';
  readonly gems: number;
  readonly bonusShields?: number;
  readonly badge?: string;
}

export interface ShopItemSpec {
  readonly id: 'shield' | 'revive';
  readonly title: string;
  readonly desc: string;
  readonly icon: string;
  readonly priceGems: number;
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
  MAX_LIFE: 100,
  MISS_LIFE_DAMAGE: 25,
  GLITCH_LIFE_DAMAGE: 12,
  PERFECT_LIFE_HEAL: 2,
  DODGE_BONUS_SCORE: 150,
  REVIVE_GEM_COST: 45,
  MAX_REVIVES_PER_RUN: 2,
  FREE_GEM_REWARD_AMOUNT: 30,
  FREE_GEM_COOLDOWN_SEC: 180,
  FREE_GEM_DAILY_LIMIT: 5,
  DIFFICULTY_SPEED_MULT: {
    EASY: 1.12,
    NORMAL: 1.24,
    HARD: 1.36,
    INSANE: 1.48,
  },
  MIN_BEAT_INTERVAL: {
    EASY: 0.34,
    NORMAL: 0.25,
    HARD: 0.19,
    INSANE: 0.15,
  },
} as const;

export const BUILTIN_TRACKS: readonly TrackSpec[] = [
  // === TIER 1: EASY (Fast Arcade Groove · 1.12x ~ 1.18x) ===
  {
    id: 'neon_pulse',
    stageNo: 1,
    title: 'JERSEY CLUB RUSH',
    artist: 'FAST ARCADE · JERSEY CLUB',
    genre: 'Fast Club Beat · 142',
    bpm: 142,
    speedMult: 1.12,
    durationSec: 60,
    difficulty: 'EASY',
    accentHex: 0x38bdf8,
    secondaryHex: 0xa855f7,
    bgHex: 0x070a1c,
    seed: 101,
    audioUrl: './music/04_jersey_club_rush.ogg',
  },
  {
    id: 'midnight_velvet',
    stageNo: 2,
    title: 'FESTIVAL BIGROOM DROP',
    artist: 'FAST ARCADE · BIGROOM EDM',
    genre: 'Festival EDM · 146',
    bpm: 146,
    speedMult: 1.15,
    durationSec: 60,
    difficulty: 'EASY',
    accentHex: 0x818cf8,
    secondaryHex: 0x34d399,
    bgHex: 0x08081e,
    seed: 205,
    audioUrl: './music/08_festival_bigroom_drop.ogg',
  },
  {
    id: 'aurora_glide',
    stageNo: 3,
    title: 'HYPERPOP OVERDRIVE',
    artist: 'FAST ARCADE · HYPERPOP',
    genre: 'Speed Hyperpop · 150',
    bpm: 150,
    speedMult: 1.18,
    durationSec: 60,
    difficulty: 'EASY',
    accentHex: 0x2dd4bf,
    secondaryHex: 0x60a5fa,
    bgHex: 0x05141c,
    seed: 309,
    audioUrl: './music/02_hyperpop_overdrive.ogg',
  },
  // === TIER 2: NORMAL (High-Energy Beat · 1.22x ~ 1.28x) ===
  {
    id: 'starlight_pop',
    stageNo: 4,
    title: 'CYBER PHONK DRIFT',
    artist: 'FAST ARCADE · DRIFT PHONK',
    genre: 'Turbo Phonk · 154',
    bpm: 154,
    speedMult: 1.22,
    durationSec: 60,
    difficulty: 'NORMAL',
    accentHex: 0xec4899,
    secondaryHex: 0x22d3ee,
    bgHex: 0x0f0720,
    seed: 403,
    audioUrl: './music/05_cyber_phonk_drift.ogg',
  },
  {
    id: 'seoul_drift',
    stageNo: 5,
    title: 'GANGNAM MIDNIGHT RUSH',
    artist: 'FAST ARCADE · CLUB EDM',
    genre: 'High-Speed Club · 158',
    bpm: 158,
    speedMult: 1.25,
    durationSec: 60,
    difficulty: 'NORMAL',
    accentHex: 0xf43f5e,
    secondaryHex: 0xf59e0b,
    bgHex: 0x160712,
    seed: 502,
    audioUrl: './music/03_gangnam_midnight.ogg',
  },
  {
    id: 'velvet_rush',
    stageNo: 6,
    title: 'STARLIGHT SPEED BASS',
    artist: 'FAST ARCADE · FUTURE BASS',
    genre: 'Speed Future Bass · 162',
    bpm: 162,
    speedMult: 1.28,
    durationSec: 60,
    difficulty: 'NORMAL',
    accentHex: 0xa78bfa,
    secondaryHex: 0xf472b6,
    bgHex: 0x110722,
    seed: 611,
    audioUrl: './music/06_starlight_future_bass.ogg',
  },
  // === TIER 3: HARD (Speed DnB & Hardstyle · 1.32x ~ 1.38x) ===
  {
    id: 'overdrive_zero',
    stageNo: 7,
    title: 'VELOCITY DNB 174',
    artist: 'SPEED CORE · DRUM & BASS',
    genre: 'Liquid Speed DnB · 174',
    bpm: 174,
    speedMult: 1.32,
    durationSec: 60,
    difficulty: 'HARD',
    accentHex: 0x10b981,
    secondaryHex: 0xfacc15,
    bgHex: 0x041410,
    seed: 704,
    audioUrl: './music/09_velocity_dnb.ogg',
  },
  {
    id: 'cyber_dnb',
    stageNo: 8,
    title: 'HARDSTYLE INFERNO 180',
    artist: 'SPEED CORE · HARDSTYLE',
    genre: 'Raw Hardstyle · 180',
    bpm: 180,
    speedMult: 1.35,
    durationSec: 60,
    difficulty: 'HARD',
    accentHex: 0x22d3ee,
    secondaryHex: 0xf43f5e,
    bgHex: 0x061024,
    seed: 806,
    audioUrl: './music/11_hardstyle_inferno.ogg',
  },
  {
    id: 'phonk_turismo',
    stageNo: 9,
    title: 'BUMBLEBEE OVERDRIVE',
    artist: 'SPEED CORE · CLASSICAL EDM',
    genre: 'Turbo Presto · 184',
    bpm: 184,
    speedMult: 1.38,
    durationSec: 60,
    difficulty: 'HARD',
    accentHex: 0xf97316,
    secondaryHex: 0xef4444,
    bgHex: 0x1a0806,
    seed: 912,
    audioUrl: './music/00_bumblebee_overdrive.ogg',
  },
  // === TIER 4: INSANE (Boss Presto Speed · 1.42x ~ 1.50x) ===
  {
    id: 'starlight_hyper',
    stageNo: 10,
    title: 'MOONLIGHT 3RD PRESTO',
    artist: 'BOSS REMIX · BEETHOVEN EDM',
    genre: 'Boss Presto · 188',
    bpm: 188,
    speedMult: 1.42,
    durationSec: 60,
    difficulty: 'INSANE',
    accentHex: 0xf472b6,
    secondaryHex: 0xfde047,
    bgHex: 0x1b0618,
    seed: 1015,
    audioUrl: './music/00_moonlight_3rd_presto.ogg',
  },
  {
    id: 'hardstyle_omega',
    stageNo: 11,
    title: 'VIVALDI WINTER STORM',
    artist: 'BOSS REMIX · SYMPHONIC DNB',
    genre: 'Boss Winter Storm · 192',
    bpm: 192,
    speedMult: 1.46,
    durationSec: 62,
    difficulty: 'INSANE',
    accentHex: 0xfacc15,
    secondaryHex: 0xf43f5e,
    bgHex: 0x191004,
    seed: 1121,
    audioUrl: './music/00_vivaldi_winter_storm.ogg',
  },
  {
    id: 'final_overdrive',
    stageNo: 12,
    title: 'VIVALDI STORM PRESTO',
    artist: 'FINAL BOSS · EXTREME SPEED',
    genre: 'Final Boss Presto · 198',
    bpm: 198,
    speedMult: 1.50,
    durationSec: 62,
    difficulty: 'INSANE',
    accentHex: 0xf43f5e,
    secondaryHex: 0x38bdf8,
    bgHex: 0x18040e,
    seed: 1234,
    audioUrl: './music/00_vivaldi_storm_presto.ogg',
  },
];

export const BALL_SKINS: readonly SkinSpec[] = [
  { id: 'cyber_core', name: '사이버 제트 X-1', color: 0x38bdf8, emissive: 0x0284c7, priceGems: 0, style: 'jet' },
  { id: 'neon_cat', name: '네온 호버보드', color: 0xf472b6, emissive: 0xdb2777, priceGems: 180, style: 'hoverboard' },
  { id: 'plasma_sphere', name: '메카 발키리', color: 0xfbbf24, emissive: 0xd97706, priceGems: 350, style: 'valkyrie' },
  { id: 'prism_nova', name: '프리즘 팬텀', color: 0x34d399, emissive: 0x059669, priceGems: 550, style: 'phantom' },
  { id: 'crimson_boss', name: '크림슨 보스 코어', color: 0xf43f5e, emissive: 0xbe123c, priceGems: 900, style: 'phantom' },
  { id: 'vip_solaris', name: '👑 VIP 솔라리스', color: 0xfde047, emissive: 0xd97706, priceGems: 1500, style: 'valkyrie', vipExclusive: true },
];

// Google Play Store Korea (KRW) benchmark-aligned IAP pricing (Tiles Hop / Rolling Sky / Dancing Road tier)
export const IAP_PRODUCTS: readonly IapProductSpec[] = [
  {
    sku: 'nb_remove_ads_forever',
    title: '🚫 광고 제거 패스 (영구)',
    desc: '모든 리워드 광고 즉시 스킵 · +100💎 즉시 지급',
    priceLabel: '₩2,900',
    kind: 'REMOVE_ADS',
    gems: 100,
    badge: '입문 추천',
  },
  {
    sku: 'nb_vip_pass_forever',
    title: '👑 VIP 오버드라이브 패스 (영구)',
    desc: '광고 스킵 · 젬 2배 · 매 판 실드 +1 · VIP 스킨 · +500💎',
    priceLabel: '₩8,900',
    kind: 'VIP_PASS',
    gems: 500,
    bonusShields: 3,
    badge: 'BEST',
  },
  {
    sku: 'nb_gems_200',
    title: '💎 스타터 팩 (200💎 + 실드 1)',
    desc: '가볍게 시작하는 ₩1,200 스타터 번들',
    priceLabel: '₩1,200',
    kind: 'GEM_PACK',
    gems: 200,
    bonusShields: 1,
  },
  {
    sku: 'nb_gems_750',
    title: '💎 밸류 젬 팩 (750💎)',
    desc: '+15% 보너스 · 스킨·아이템 인기 팩',
    priceLabel: '₩3,900',
    kind: 'GEM_PACK',
    gems: 750,
    badge: '+15%',
  },
  {
    sku: 'nb_gems_2000',
    title: '💎 오버드라이브 젬 (2,000💎)',
    desc: '+30% 보너스 · 고급 스킨 즉시 해금',
    priceLabel: '₩8,900',
    kind: 'GEM_PACK',
    gems: 2000,
    badge: '+30%',
  },
  {
    sku: 'nb_gems_5000',
    title: '💎 메가 보스 젬 (5,000💎)',
    desc: '+50% 최대 효율 · 전 스킨·아이템 풀세팅',
    priceLabel: '₩19,000',
    kind: 'GEM_PACK',
    gems: 5000,
    badge: '+50%',
  },
];

export const SHOP_ITEMS: readonly ShopItemSpec[] = [
  {
    id: 'shield',
    title: '네온 실드 (+1)',
    desc: '미스·레이저 피격 시 라이프 감소 1회 완전 방어',
    icon: '🛡️',
    priceGems: 40,
  },
  {
    id: 'revive',
    title: '즉시 부활권 (+1)',
    desc: '라이프 0% 시 광고 없이 100% 충전 즉시 재개',
    icon: '⚡',
    priceGems: 50,
  },
];
