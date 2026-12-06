import type { IapProductSpec } from '../config/gameConfig';

export interface PurchaseResult {
  ok: boolean;
  transactionId?: string;
  message: string;
}

export interface RewardAdResult {
  ok: boolean;
  skippedByVip?: boolean;
  message: string;
}

interface NativeBillingBridge {
  hasLiveProduct?: (sku: string) => boolean;
  launchPlayPurchase?: (sku: string) => boolean;
  purchase?: (sku: string) => Promise<boolean> | boolean;
}

interface NativeAdBridge {
  showRewarded?: (placement: string) => Promise<boolean> | boolean;
  setBannerVisible?: (visible: boolean) => void;
}

declare global {
  interface Window {
    AndroidBilling?: NativeBillingBridge;
    AndroidAds?: NativeAdBridge;
  }
}

/**
 * Hybrid Billing & Rewarded-Ad Adapter:
 * - Uses native Android BillingClient v7 / AdMob bridge when packaged in Android WebView
 * - Falls back to clean interactive checkout / 3-sec rewarded preview on Web
 */
export class BillingAdapter {
  async purchaseProduct(product: IapProductSpec): Promise<PurchaseResult> {
    // 1. Real Google Play BillingClient v7 bridge (when live SKU is loaded from Play Store)
    if (window.AndroidBilling?.hasLiveProduct?.(product.sku) && window.AndroidBilling?.launchPlayPurchase) {
      try {
        const started = window.AndroidBilling.launchPlayPurchase(product.sku);
        if (started) {
          const ok = await new Promise<boolean>((resolve) => {
            const timeout = window.setTimeout(() => {
              window.removeEventListener('pulse-billing-result', onResult as EventListener);
              resolve(false);
            }, 60000);
            const onResult = (ev: CustomEvent<{ sku: string; ok: boolean }>) => {
              if (ev.detail?.sku === product.sku) {
                window.clearTimeout(timeout);
                window.removeEventListener('pulse-billing-result', onResult as EventListener);
                resolve(!!ev.detail.ok);
              }
            };
            window.addEventListener('pulse-billing-result', onResult as EventListener);
          });
          return ok
            ? { ok: true, transactionId: `GP_${Date.now()}`, message: `${product.title} Google Play 결제가 완료되었습니다!` }
            : { ok: false, message: '결제가 취소되었습니다.' };
        }
      } catch {
        return { ok: false, message: 'Google Play 결제 연동 중 오류가 발생했습니다.' };
      }
    }

    if (window.AndroidBilling?.purchase) {
      try {
        const ok = await window.AndroidBilling.purchase(product.sku);
        return ok
          ? { ok: true, transactionId: `GP_${Date.now()}`, message: `${product.title} 결제가 완료되었습니다!` }
          : { ok: false, message: '결제가 취소되었습니다.' };
      } catch {
        return { ok: false, message: 'Google Play 결제 연동 중 오류가 발생했습니다.' };
      }
    }

    // Web preview checkout confirmation
    const confirmed = window.confirm(
      `[스토어 결제 확인]\n\n상품: ${product.title}\n금액: ${product.priceLabel}\n혜택: ${product.desc}\n\n결제를 진행하시겠습니까? (웹 테스트 모드)`
    );
    if (!confirmed) {
      return { ok: false, message: '결제가 취소되었습니다.' };
    }
    return {
      ok: true,
      transactionId: `WEB_${Date.now().toString(36).toUpperCase()}`,
      message: `${product.title} 구매가 완료되었습니다!`,
    };
  }

  async showRewardedAd(placement: 'FREE_GEMS' | 'REVIVE', isVip: boolean): Promise<RewardAdResult> {
    if (isVip) {
      return { ok: true, skippedByVip: true, message: '👑 VIP 패스 혜택으로 광고 없이 즉시 지급되었습니다!' };
    }

    if (window.AndroidAds?.showRewarded) {
      try {
        const ok = await window.AndroidAds.showRewarded(placement);
        return ok
          ? { ok: true, message: '리워드 광고 시청 완료!' }
          : { ok: false, message: '광고 시청이 완료되지 않았습니다.' };
      } catch {
        return { ok: false, message: '광고를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.' };
      }
    }

    // Web preview 2-second simulated rewarded ad countdown
    await new Promise<void>((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText =
        'position:fixed;inset:0;z-index:9999;background:rgba(2,6,23,0.92);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f8fafc;font-family:inherit;gap:12px;';
      overlay.innerHTML = `
        <div style="font-size:13px;font-weight:800;color:#facc15;">🎬 선택형 리워드 광고 (테스트 프리뷰)</div>
        <div id="nb-ad-sec" style="font-size:36px;font-weight:900;color:#38bdf8;">2</div>
        <div style="font-size:11px;color:#94a3b8;">잠시 후 보상이 자동 지급됩니다 · VIP 패스 구매 시 즉시 스킵</div>
      `;
      document.body.appendChild(overlay);
      let left = 2;
      const timer = window.setInterval(() => {
        left--;
        const el = overlay.querySelector('#nb-ad-sec');
        if (el) el.textContent = String(Math.max(0, left));
        if (left <= 0) {
          window.clearInterval(timer);
          overlay.remove();
          resolve();
        }
      }, 900);
    });
    return { ok: true, message: '리워드 보상 지급 완료!' };
  }
}
