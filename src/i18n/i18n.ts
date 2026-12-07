export type AppLang = 'ko' | 'en' | 'ja';

function detectSystemLang(): AppLang {
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'ko' || q === 'en' || q === 'ja') return q;
  } catch {
    // ignore
  }
  const raw = (navigator.language || navigator.languages?.[0] || 'en').toLowerCase();
  if (raw.startsWith('ko')) return 'ko';
  if (raw.startsWith('ja')) return 'ja';
  return 'en';
}

export const LANG: AppLang = detectSystemLang();

export function pick(ko: string, en: string, ja: string): string {
  return LANG === 'ko' ? ko : LANG === 'ja' ? ja : en;
}

export function fmtPrice(krwLabel: string): string {
  if (LANG === 'ko') return krwLabel;
  const map: Record<string, [string, string]> = {
    '₩1,200': ['$0.99', '¥150'],
    '₩2,500': ['$1.89', '¥300'],
    '₩2,900': ['$1.99', '¥320'],
    '₩3,900': ['$2.99', '¥480'],
    '₩5,900': ['$4.99', '¥700'],
    '₩8,900': ['$6.99', '¥1,000'],
    '₩19,000': ['$14.99', '¥2,200'],
  };
  const pair = map[krwLabel];
  if (!pair) return krwLabel;
  return LANG === 'ja' ? pair[1] : pair[0];
}

export function getFunRankLabel(rank: number): { label: string; color: string } {
  if (rank <= 1) return { label: pick('👑 신의손 1위', '👑 GOD HANDS #1', '👑 神の手 1位'), color: '#fde047' };
  if (rank === 2) return { label: pick('⚡ 빛의손가락 2위', '⚡ LIGHT FINGERS #2', '⚡ 光速指 2位'), color: '#67e8f9' };
  if (rank === 3) return { label: pick('🔥 리듬괴물 3위', '🔥 RHYTHM BEAST #3', '🔥 リズム怪物 3位'), color: '#f472b6' };
  if (rank <= 5) return { label: pick(`🎸 스테이지 에이스 #${rank}위`, `🎸 STAGE ACE #${rank}`, `🎸 ステージエース ${rank}位`), color: '#fb923c' };
  if (rank <= 10) return { label: pick(`✨ 네온 챌린저 #${rank}위`, `✨ NEON CHALLENGER #${rank}`, `✨ ネオン挑戦者 ${rank}位`), color: '#a78bfa' };
  if (rank <= 15) return { label: pick(`🎧 리듬 유망주 #${rank}위`, `🎧 RISING STAR #${rank}`, `🎧 期待の星 ${rank}位`), color: '#38bdf8' };
  return { label: pick(`🐣 하찮은손 #${rank}위`, `🐣 TINY HANDS #${rank}`, `🐣 ひよっこ手 ${rank}位`), color: '#cbd5e1' };
}

const DECOR_I18N: Record<string, { en: [string, string]; ja: [string, string] }> = {
  woofer_speaker: { en: ['Dual Bass Woofers', '3D thumping subwoofer towers on both sides'], ja: ['デュアル重低音ウーファー', 'ビートに合わせて振動する3Dスピーカー'] },
  club_spotlights: { en: ['Club Moving Spotlights', 'Overhead truss sweeping volumetric beams'], ja: ['クラブ・ムービングライト', '天井トラスから揺れる立体スポット光'] },
  side_equalizer: { en: ['LED Light Pillars', 'Tall pixel-matrix LED spectrum pillars'], ja: ['LEDライトピラー', '左右に輝くピクセルLEDイコライザー柱'] },
  laser_grid: { en: ['Cyber Laser Scanner', 'Additive white-core stage laser beams'], ja: ['サイバーレーザー', 'ステージを貫く高輝度レーザー光線'] },
  spark_fountains: { en: ['Concert Pyro Sparks', 'Golden spark fountains on PERFECT hits'], ja: ['スパーク噴水', 'PERFECT時に吹き上がる黄金の火花'] },
  crowd_glowsticks: { en: ['Concert Crowd & Glowsticks', 'Cheering fans waving neon penlights'], ja: ['観客ペンライト応援', 'ビートに合わせて揺れる観客とペンライト'] },
  floating_rings: { en: ['3D Holo Orbit Rings', 'Rotating holographic rings behind stage'], ja: ['3Dホログラムリング', '地平線で回転する立体ネオンリング'] },
  star_warp: { en: ['Hyperspace Star Warp', 'Warp starfield streaking from horizon'], ja: ['スターワープ空間', '高速で流れるハイパースペース星屑'] },
};

const NOTE_SKIN_I18N: Record<string, { en: [string, string]; ja: [string, string] }> = {
  classic_neon: { en: ['3D Frosted Acrylic', 'Glowing translucent 3D acrylic pad (Default)'], ja: ['3Dフロストアクリル', '透き通る立体発光アクリルパッド (標準)'] },
  crystal_glass: { en: ['Diamond Prism', 'Octagonal cut crystal gem bar'], ja: ['ダイヤプリズム', '八角カットのクリスタル宝石バー'] },
  neon_capsule: { en: ['Glow Neon Capsule', 'Glossy rounded glass tube capsule'], ja: ['ネオンカプセル', '艶やかなガラス管カプセルバー'] },
  cyber_blade: { en: ['Cyber Plasma Blade', 'Sharp double-edged hex plasma blade'], ja: ['サイバーブレード', '鋭い六角プラズマ剣刃バー'] },
  chevron_wing: { en: ['V-Wing Chevron', 'Forward-swept supersonic V-wing bar'], ja: ['Vウィングシェブロン', '前進翼スタイルのV字ネオンバー'] },
  star_jewel: { en: ['Star Crown Jewel', 'Crown bar with glowing 4-point star'], ja: ['スタークラウン', '中央に4芒星が輝く王冠バー'] },
  holo_rainbow: { en: ['Hologram Prism Ribbon', 'Shifting rainbow sheen + floating wings'], ja: ['ホログラムリボン', '虹色に変化する発光＋浮遊ウィング'] },
};

const BEAM_SHAPE_I18N: Record<string, { en: [string, string]; ja: [string, string] }> = {
  classic_beam: { en: ['Classic Neon Beam', 'Crisp vertical volumetric light pillar (Default)'], ja: ['クラシックネオンビーム', '鮮やかな垂直光の柱 (標準)'] },
  lightning_bolt: { en: ['Thunder Lightning', 'Crackling electric bolt shooting skyward'], ja: ['サンダー雷柱', '空へ突き抜ける電撃ライトニング'] },
  plasma_helix: { en: ['Twin Plasma Helix', 'Spiraling double-helix energy ribbons'], ja: ['プラズマ二重螺旋', '回転上昇するツインエネルギー帯'] },
  cyber_prism: { en: ['Cyber Diamond Prism', 'Ascending geometric diamond energy rings'], ja: ['サイバープリズム', '上昇する幾何学ダイヤエネルギー輪'] },
  aurora_flame: { en: ['Aurora Flame Pillar', 'Shimmering multi-hue aurora flame shaft'], ja: ['オーロラ炎柱', '揺らめく虹色オーロラ火炎柱'] },
};

const HIT_EFFECT_I18N: Record<string, { en: [string, string]; ja: [string, string] }> = {
  neon_ring: { en: ['Classic Neon Ring', 'Clean circular pulse ring (Default)'], ja: ['クラシックリング', 'シンプルな円形パルス (標準)'] },
  diamond_shard: { en: ['Diamond Shards', '8-way crystal shard explosion on hit'], ja: ['ダイヤ破片爆発', 'ヒット時に8方向クリスタル飛散'] },
  gold_fireworks: { en: ['Gold Fireworks', 'Concert pyro sparks + twin gold rings'], ja: ['ゴールド花火', 'コンサート火花＋二重黄金リング'] },
  holo_shockwave: { en: ['Hologram Shockwave', 'Rainbow double-ring + 4-point star flare'], ja: ['ホログラム衝撃波', '虹色二重リング＋十字星光フレア'] },
};

const HIT_SOUND_I18N: Record<string, { en: [string, string]; ja: [string, string] }> = {
  piano_soft: { en: ['Electric Piano', 'Warm pentatonic electric piano keys'], ja: ['エレキピアノ', '心地よいペンタトニック電子ピアノ音'] },
  mech_blue: { en: ['Mechanical Blue Switch', 'Crisp clicky tactile switch sound'], ja: ['青軸メカニカル', '小気味よいクリック感の打鍵音'] },
  arcade_tamb: { en: ['Arcade Tambourine', 'Bright arcade tambourine & hi-hat snap'], ja: ['アーケードタンバリン', '爽快なタンバリン＆ハイハット音'] },
  taiko_drum: { en: ['Taiko Rhythm Drum', 'Deep punchy festival taiko drum hit'], ja: ['和太鼓リズム', '重厚で迫力のある太鼓ヒット音'] },
};

const TITLE_I18N: Record<string, { en: [string, string]; ja: [string, string] }> = {
  none: { en: ['Default Player', 'Standard ranking frame'], ja: ['一般プレイヤー', '標準ランキング枠'] },
  neon_rookie: { en: ['⚡ PULSE ACE', 'Cyan neon glowing rank border'], ja: ['⚡ PULSE ACE', 'シアンネオン発光ランキング枠'] },
  overdrive_master: { en: ['🔥 OVERDRIVE', 'Gold-orange flame rank frame'], ja: ['🔥 OVERDRIVE', 'ゴールド炎フレーム'] },
  stage_king: { en: ['👑 STAGE KING', 'Hologram rainbow frame · Season Pass'], ja: ['👑 STAGE KING', '虹色ホログラム枠・シーズン特典'] },
  vip_legend: { en: ['💎 VIP LEGEND', 'VIP exclusive royal gold-diamond frame'], ja: ['💎 VIP LEGEND', 'VIP専用ロイヤルダイヤ枠'] },
};

const IAP_I18N: Record<string, { en: [string, string, string?]; ja: [string, string, string?] }> = {
  nb_remove_ads_forever: {
    en: ['🚫 Remove Banner Ads (Forever)', 'Permanently remove all banner & reward ads · +100💎', 'STARTER'],
    ja: ['🚫 バナー広告削除 (永久)', 'バナー＆リワード広告を永久非表示・+100💎', 'おすすめ'],
  },
  nb_concert_stage_pack: {
    en: ['🔊 Concert Stage Pack', 'Permanent Woofers + Spotlights + LED Pillars + 200💎', 'POPULAR'],
    ja: ['🔊 コンサート演出パック', 'ウーファー＋照明＋LED柱を永久解放・+200💎', '人気'],
  },
  nb_season_pass_s1: {
    en: ['🎟️ Season 1 Rhythm Pass', 'Unlock all premium rewards (Glowsticks, Taiko, Holo, +500💎)', 'SEASON'],
    ja: ['🎟️ シーズン1 リズムパス', 'プレミアム報酬全解放（ペンライト・太鼓・虹ノート・+500💎）', '期間限定'],
  },
  nb_vip_pass_forever: {
    en: ['👑 VIP Overdrive Pass (Forever)', 'No Ads · 2x Gems · +3 Shields · Woofers+Lights+VIP · +500💎', 'BEST'],
    ja: ['👑 VIPオーバードライブパス', '広告削除・ジェム2倍・シールド+3・VIP限定演出・+500💎', '最強コスパ'],
  },
  nb_gems_200: {
    en: ['💎 Starter Pack (200💎 + 1 Shield)', 'Light starter bundle with bonus shield'],
    ja: ['💎 スターターパック (200💎 + シールド1)', '気軽に始められるお得バンドル'],
  },
  nb_gems_750: {
    en: ['💎 Value Gem Pack (750💎)', '+15% bonus · Popular skins & items pack', '+15%'],
    ja: ['💎 バリュージェム (750💎)', '+15%ボーナス・スキン購入に人気', '+15%'],
  },
  nb_gems_2000: {
    en: ['💎 Overdrive Gems (2,000💎)', '+30% bonus · Instant premium skins unlock', '+30%'],
    ja: ['💎 オーバードライブジェム (2,000💎)', '+30%ボーナス・豪華演出を一気に解放', '+30%'],
  },
  nb_gems_5000: {
    en: ['💎 Mega Boss Gems (5,000💎)', '+50% max value · Unlock full concert setup', '+50%'],
    ja: ['💎 メガボスジェム (5,000💎)', '+50%最大効率・全スキン＆アイテム完備', '+50%'],
  },
};

const SHOP_ITEM_I18N: Record<string, { en: [string, string]; ja: [string, string] }> = {
  shield: { en: ['Neon Shield (+1)', 'Blocks 1 miss completely without losing HP'], ja: ['ネオンシールド (+1)', 'ミス時のライフ減少を1回完全ガード'] },
  revive: { en: ['Instant Revive (+1)', 'Resume immediately at 100% HP without ads'], ja: ['即時復活チケット (+1)', '広告なしでライフ100%即時再開'] },
};

function lookupPair(
  table: Record<string, { en: [string, string]; ja: [string, string] }>,
  id: string,
  koName: string,
  koDesc: string
): { name: string; desc: string } {
  if (LANG === 'ko' || !table[id]) return { name: koName, desc: koDesc };
  const [name, desc] = LANG === 'ja' ? table[id].ja : table[id].en;
  return { name, desc };
}

export const locDecor = (id: string, n: string, d: string) => lookupPair(DECOR_I18N, id, n, d);
export const locNoteSkin = (id: string, n: string, d: string) => lookupPair(NOTE_SKIN_I18N, id, n, d);
export const locBeamShape = (id: string, n: string, d: string) => lookupPair(BEAM_SHAPE_I18N, id, n, d);
export const locHitEffect = (id: string, n: string, d: string) => lookupPair(HIT_EFFECT_I18N, id, n, d);
export const locHitSound = (id: string, n: string, d: string) => lookupPair(HIT_SOUND_I18N, id, n, d);
export const locTitle = (id: string, n: string, d: string) => lookupPair(TITLE_I18N, id, n, d);
export const locShopItem = (id: string, n: string, d: string) => lookupPair(SHOP_ITEM_I18N, id, n, d);

export function locIap(sku: string, koTitle: string, koDesc: string, koBadge?: string): { title: string; desc: string; badge?: string } {
  if (LANG === 'ko' || !IAP_I18N[sku]) return { title: koTitle, desc: koDesc, badge: koBadge };
  const [title, desc, badge] = LANG === 'ja' ? IAP_I18N[sku].ja : IAP_I18N[sku].en;
  return { title, desc, badge: badge ?? koBadge };
}
