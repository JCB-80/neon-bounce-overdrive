export type SocialProvider = 'GUEST' | 'KAKAO' | 'NAVER' | 'GOOGLE' | 'APPLE';

export interface UserProfile {
  provider: SocialProvider;
  nickname: string;
  userId: string;
  loggedIn?: boolean;
}

interface NativeAuthBridge {
  signIn?: (provider: string) => boolean;
}

declare global {
  interface Window {
    AndroidAuth?: NativeAuthBridge;
  }
}

const AUTH_KEY = 'neon_bounce_profile_v1';

/**
 * Passwordless 1-Tap Social Auth (Google / Kakao / Apple via Android native account picker) + Guest Play
 */
export class SocialAuthAdapter {
  private profile: UserProfile;

  constructor() {
    this.profile = this.load();
  }

  private load(): UserProfile {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserProfile;
        if (parsed && parsed.userId) {
          return {
            provider: parsed.provider || 'GUEST',
            nickname: parsed.nickname || parsed.userId,
            userId: parsed.userId,
            loggedIn: parsed.loggedIn !== false,
          };
        }
      }
    } catch {
      // ignore
    }
    const guestId = 'GUEST-' + Math.floor(1000 + Math.random() * 9000);
    return { provider: 'GUEST', nickname: guestId, userId: guestId, loggedIn: false };
  }

  private persist(): void {
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(this.profile));
    } catch {
      // ignore
    }
  }

  hasCompletedLogin(): boolean {
    return !!this.profile.loggedIn;
  }

  getProfile(): UserProfile {
    return this.profile;
  }

  continueAsGuest(): UserProfile {
    this.profile = {
      ...this.profile,
      provider: 'GUEST',
      loggedIn: true,
    };
    this.persist();
    return this.profile;
  }

  updateNickname(nickname: string): UserProfile {
    const clean = nickname.trim().slice(0, 16);
    if (!clean) return this.profile;
    this.profile = { ...this.profile, nickname: clean, loggedIn: true };
    this.persist();
    return this.profile;
  }

  async signInWithProvider(provider: Exclude<SocialProvider, 'GUEST'>): Promise<UserProfile | null> {
    if (window.AndroidAuth?.signIn) {
      const started = window.AndroidAuth.signIn(provider);
      if (started) {
        const nativeRes = await new Promise<{
          ok: boolean;
          provider?: string;
          userId?: string;
          nickname?: string;
        } | null>((resolve) => {
          const timeout = window.setTimeout(() => {
            window.removeEventListener('pulse-auth-result', onRes as EventListener);
            resolve(null);
          }, 45000);
          const onRes = (ev: CustomEvent<{ ok: boolean; provider?: string; userId?: string; nickname?: string }>) => {
            window.clearTimeout(timeout);
            window.removeEventListener('pulse-auth-result', onRes as EventListener);
            resolve(ev.detail || null);
          };
          window.addEventListener('pulse-auth-result', onRes as EventListener);
        });
        if (!nativeRes || !nativeRes.ok || !nativeRes.userId) {
          return null;
        }
        this.profile = {
          provider,
          userId: nativeRes.userId,
          nickname: (nativeRes.nickname || provider).trim().slice(0, 16),
          loggedIn: true,
        };
        this.persist();
        return this.profile;
      }
    }
    return this.linkSocial(provider);
  }

  linkSocial(provider: Exclude<SocialProvider, 'GUEST'>): UserProfile {
    const labelMap: Record<Exclude<SocialProvider, 'GUEST'>, string> = {
      KAKAO: '카카오 플레이어',
      NAVER: '네이버 플레이어',
      GOOGLE: 'Google 플레이어',
      APPLE: 'Apple 플레이어',
    };
    const stableSuffix = this.profile.userId.replace(/[^A-Z0-9]/gi, '').slice(-5).toUpperCase() ||
      Date.now().toString(36).slice(-5).toUpperCase();
    this.profile = {
      provider,
      nickname: labelMap[provider],
      userId: `${provider}_${stableSuffix}`,
      loggedIn: true,
    };
    this.persist();
    return this.profile;
  }
}
