export type SocialProvider = 'GUEST' | 'KAKAO' | 'NAVER' | 'GOOGLE' | 'APPLE';

export interface UserProfile {
  provider: SocialProvider;
  nickname: string;
  userId: string;
}

const AUTH_KEY = 'neon_bounce_profile_v1';

/**
 * Passwordless Social Auth + Instant Guest Play (ZERO password forms!)
 */
export class SocialAuthAdapter {
  private profile: UserProfile;

  constructor() {
    this.profile = this.load();
  }

  private load(): UserProfile {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (raw) return JSON.parse(raw) as UserProfile;
    } catch {
      // ignore
    }
    const guestId = 'GUEST-' + Math.floor(1000 + Math.random() * 9000);
    return { provider: 'GUEST', nickname: guestId, userId: guestId };
  }

  getProfile(): UserProfile {
    return this.profile;
  }

  linkSocial(provider: Exclude<SocialProvider, 'GUEST'>): UserProfile {
    const labelMap: Record<Exclude<SocialProvider, 'GUEST'>, string> = {
      KAKAO: '카카오 플레이어',
      NAVER: '네이버 플레이어',
      GOOGLE: 'Google 플레이어',
      APPLE: 'Apple 플레이어',
    };
    this.profile = {
      provider,
      nickname: labelMap[provider],
      userId: `${provider}_${Date.now().toString(36).slice(-5).toUpperCase()}`,
    };
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(this.profile));
    } catch {
      // ignore
    }
    return this.profile;
  }
}
