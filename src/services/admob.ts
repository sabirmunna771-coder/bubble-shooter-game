import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, StyleSheet } from 'react-native';

export const ADMOB_CONFIG = {
  appId: 'ca-app-pub-8090216489030865~1677851583',
  interstitialId: 'ca-app-pub-8090216489030865/4079730203',
  bannerId: 'ca-app-pub-8090216489030865/5911686624',
  rewardedId: 'ca-app-pub-8090216489030865/5061639387',
};

// Safe native module loader that works in native builds (APK/AAB)
// and returns null on Web or Expo Go without native binaries
let googleMobileAds: any = null;
export const getGoogleMobileAds = (): any => {
  if (googleMobileAds) return googleMobileAds;
  if (Platform.OS === 'web') return null;
  try {
    googleMobileAds = require('react-native-google-mobile-ads');
    return googleMobileAds;
  } catch {
    return null;
  }
};

export const isAdMobNativeAvailable = (): boolean => {
  return Boolean(getGoogleMobileAds());
};

// Active Ad Unit ID (Priority: Real Production IDs, with fallback if not filled)
export const getAdUnitId = (
  type: 'banner' | 'interstitial' | 'rewarded',
  useTestFallback = false
): string => {
  const gma = getGoogleMobileAds();
  if (useTestFallback || (__DEV__ && gma?.TestIds)) {
    if (type === 'banner') return gma?.TestIds?.BANNER ?? ADMOB_CONFIG.bannerId;
    if (type === 'interstitial') return gma?.TestIds?.INTERSTITIAL ?? ADMOB_CONFIG.interstitialId;
    if (type === 'rewarded') return gma?.TestIds?.REWARDED ?? ADMOB_CONFIG.rewardedId;
  }
  if (type === 'banner') return ADMOB_CONFIG.bannerId;
  if (type === 'interstitial') return ADMOB_CONFIG.interstitialId;
  return ADMOB_CONFIG.rewardedId;
};

// Global initialization
let isInitialized = false;
let initPromise: Promise<boolean> | null = null;

export async function initializeAdMob(): Promise<boolean> {
  if (isInitialized) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const gma = getGoogleMobileAds();
    if (!gma) {
      console.log('[AdMob] Native module not present (Web or Expo Go)');
      initPromise = null;
      return false;
    }
    try {
      const mobileAds = gma.default || gma.MobileAds || gma;
      await mobileAds().initialize();
      isInitialized = true;
      console.log('[AdMob] Native Google Mobile Ads SDK initialized');
      preloadInterstitial();
      preloadRewarded();
      return true;
    } catch (error) {
      console.warn('[AdMob] Initialization failed, will allow retry:', error);
      initPromise = null;
      return false;
    }
  })();

  return initPromise;
}

function destroyAdInstance(instance: any): void {
  try {
    instance?.removeAllListeners?.();
    instance?.destroy?.();
  } catch {
    // best-effort cleanup
  }
}

// --- Interstitial Ad Manager ---
let interstitialInstance: any = null;
let isInterstitialLoaded = false;
let isInterstitialLoading = false;
let interstitialRetryTimer: ReturnType<typeof setTimeout> | null = null;

function clearInterstitialRetryTimer(): void {
  if (interstitialRetryTimer) {
    clearTimeout(interstitialRetryTimer);
    interstitialRetryTimer = null;
  }
}

function scheduleInterstitialRetry(delayMs: number): void {
  clearInterstitialRetryTimer();
  interstitialRetryTimer = setTimeout(() => {
    interstitialRetryTimer = null;
    if (!isInterstitialLoaded && !isInterstitialLoading) {
      preloadInterstitial();
    }
  }, delayMs);
}

export function preloadInterstitial(useTestFallback = false): void {
  const gma = getGoogleMobileAds();
  if (!gma || isInterstitialLoading || isInterstitialLoaded) return;

  clearInterstitialRetryTimer();

  try {
    const { InterstitialAd, AdEventType } = gma;
    const adUnitId = getAdUnitId('interstitial', useTestFallback);

    destroyAdInstance(interstitialInstance);
    isInterstitialLoading = true;

    const ad = InterstitialAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });
    interstitialInstance = ad;

    let unsubLoaded: (() => void) | null = null;
    let unsubError: (() => void) | null = null;

    const cleanupLoadListeners = () => {
      unsubLoaded?.();
      unsubError?.();
      unsubLoaded = null;
      unsubError = null;
    };

    unsubLoaded = ad.addAdEventListener(AdEventType.LOADED, () => {
      cleanupLoadListeners();
      if (interstitialInstance !== ad) return;
      console.log(`[AdMob] Interstitial ad loaded (fallback=${useTestFallback})`);
      isInterstitialLoaded = true;
      isInterstitialLoading = false;
    });

    unsubError = ad.addAdEventListener(AdEventType.ERROR, (error: any) => {
      cleanupLoadListeners();
      if (interstitialInstance === ad) {
        destroyAdInstance(ad);
        interstitialInstance = null;
        isInterstitialLoaded = false;
        isInterstitialLoading = false;
      }
      console.warn(`[AdMob] Interstitial ad failed to load (fallback=${useTestFallback}):`, error);

      if (!useTestFallback) {
        preloadInterstitial(true);
        return;
      }

      const retryMs = error?.code === 'null-activity' ? 2500 : 15000;
      scheduleInterstitialRetry(retryMs);
    });

    ad.load();
  } catch (error) {
    console.warn('[AdMob] Error requesting interstitial:', error);
    isInterstitialLoading = false;
    if (!useTestFallback) {
      preloadInterstitial(true);
      return;
    }
    scheduleInterstitialRetry(15000);
  }
}

export function showInterstitialAd(onClosed?: () => void, _adContext?: string): boolean {
  const gma = getGoogleMobileAds();

  if (!gma || !interstitialInstance || !isInterstitialLoaded) {
    preloadInterstitial();
    onClosed?.();
    return false;
  }

  const ad = interstitialInstance;

  try {
    const { AdEventType } = gma;
    let closedTriggered = false;
    let unsubClosed: (() => void) | null = null;
    let unsubError: (() => void) | null = null;

    const cleanup = () => {
      if (closedTriggered) return;
      closedTriggered = true;
      unsubClosed?.();
      unsubError?.();
      if (interstitialInstance === ad) {
        interstitialInstance = null;
      }
      isInterstitialLoaded = false;
      isInterstitialLoading = false;
      destroyAdInstance(ad);
      preloadInterstitial();
      onClosed?.();
    };

    unsubClosed = ad.addAdEventListener(AdEventType.CLOSED, cleanup);
    unsubError = ad.addAdEventListener(AdEventType.ERROR, cleanup);

    ad.show().catch((error: any) => {
      console.warn('[AdMob] Failed to show interstitial:', error);
      cleanup();
    });

    return true;
  } catch (error) {
    console.warn('[AdMob] Interstitial show exception:', error);
    if (interstitialInstance === ad) {
      interstitialInstance = null;
    }
    isInterstitialLoaded = false;
    isInterstitialLoading = false;
    destroyAdInstance(ad);
    preloadInterstitial();
    onClosed?.();
    return false;
  }
}

// --- Rewarded Video Ad Manager ---
let rewardedInstance: any = null;
let isRewardedLoaded = false;
let isRewardedLoading = false;
let rewardedRetryTimer: ReturnType<typeof setTimeout> | null = null;
const rewardedLoadWaiters: Array<(loaded: boolean) => void> = [];

function clearRewardedRetryTimer(): void {
  if (rewardedRetryTimer) {
    clearTimeout(rewardedRetryTimer);
    rewardedRetryTimer = null;
  }
}

function flushRewardedWaiters(loaded: boolean): void {
  while (rewardedLoadWaiters.length > 0) {
    const resolve = rewardedLoadWaiters.shift();
    resolve?.(loaded);
  }
}

function scheduleRewardedRetry(delayMs: number): void {
  clearRewardedRetryTimer();
  rewardedRetryTimer = setTimeout(() => {
    rewardedRetryTimer = null;
    if (!isRewardedLoaded && !isRewardedLoading) {
      preloadRewarded();
    }
  }, delayMs);
}

export function isRewardedAdReady(): boolean {
  return Boolean(getGoogleMobileAds() && rewardedInstance && isRewardedLoaded);
}

export function preloadRewarded(useTestFallback = false): void {
  const gma = getGoogleMobileAds();
  if (!gma) {
    flushRewardedWaiters(false);
    return;
  }
  if (isRewardedLoaded && rewardedInstance) {
    flushRewardedWaiters(true);
    return;
  }
  if (isRewardedLoading) return;

  clearRewardedRetryTimer();

  try {
    // Note: In react-native-google-mobile-ads, RewardedAdEventType only has LOADED & EARNED_REWARD.
    // ERROR and CLOSED belong to AdEventType! Passing RewardedAdEventType.ERROR throws synchronously.
    const { RewardedAd, RewardedAdEventType, AdEventType } = gma;
    const adUnitId = getAdUnitId('rewarded', useTestFallback);

    destroyAdInstance(rewardedInstance);
    isRewardedLoading = true;

    const ad = RewardedAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });
    rewardedInstance = ad;

    let unsubLoaded: (() => void) | null = null;
    let unsubError: (() => void) | null = null;

    const cleanupLoadListeners = () => {
      unsubLoaded?.();
      unsubError?.();
      unsubLoaded = null;
      unsubError = null;
    };

    unsubLoaded = ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
      cleanupLoadListeners();
      if (rewardedInstance !== ad) return;
      console.log(`[AdMob] Rewarded video ad loaded (fallback=${useTestFallback})`);
      isRewardedLoaded = true;
      isRewardedLoading = false;
      flushRewardedWaiters(true);
    });

    unsubError = ad.addAdEventListener(AdEventType.ERROR, (error: any) => {
      cleanupLoadListeners();
      if (rewardedInstance === ad) {
        destroyAdInstance(ad);
        rewardedInstance = null;
        isRewardedLoaded = false;
        isRewardedLoading = false;
      }
      console.warn(`[AdMob] Rewarded ad failed to load (fallback=${useTestFallback}):`, error);

      // If production ad unit has no inventory / pending account review, fallback to official test ID immediately
      if (!useTestFallback) {
        console.log('[AdMob] Retrying rewarded ad with test fallback...');
        preloadRewarded(true);
        return;
      }

      flushRewardedWaiters(false);
      const retryMs = error?.code === 'null-activity' ? 2500 : 15000;
      scheduleRewardedRetry(retryMs);
    });

    ad.load();
  } catch (error) {
    console.warn('[AdMob] Error requesting rewarded ad:', error);
    isRewardedLoading = false;
    if (!useTestFallback) {
      preloadRewarded(true);
      return;
    }
    flushRewardedWaiters(false);
    scheduleRewardedRetry(15000);
  }
}

export function showRewardedAd(
  onRewarded: () => void,
  onDismissed?: () => void,
  _adContext?: string
): boolean {
  const gma = getGoogleMobileAds();

  if (!gma || !rewardedInstance || !isRewardedLoaded) {
    preloadRewarded();
    return false;
  }

  const ad = rewardedInstance;

  try {
    // RewardedAd emits RewardedAdEventType.EARNED_REWARD and AdEventType.CLOSED / AdEventType.ERROR
    const { RewardedAdEventType, AdEventType } = gma;
    let rewardGranted = false;
    let rewardDelivered = false;
    let closedTriggered = false;
    let unsubEarned: (() => void) | null = null;
    let unsubClosed: (() => void) | null = null;
    let unsubError: (() => void) | null = null;

    const deliverReward = () => {
      if (rewardGranted && !rewardDelivered) {
        rewardDelivered = true;
        onRewarded();
      }
    };

    const cleanup = (keepEarnedBriefly = false) => {
      if (closedTriggered) return;
      closedTriggered = true;
      unsubClosed?.();
      unsubError?.();
      if (rewardedInstance === ad) {
        rewardedInstance = null;
      }
      isRewardedLoaded = false;
      isRewardedLoading = false;

      if (keepEarnedBriefly && !rewardGranted) {
        // Safety window in case EARNED_REWARD arrives immediately after CLOSED
        setTimeout(() => {
          unsubEarned?.();
          destroyAdInstance(ad);
          if (!rewardGranted) {
            onDismissed?.();
          }
        }, 350);
      } else {
        unsubEarned?.();
        destroyAdInstance(ad);
        if (rewardGranted) {
          deliverReward();
        } else {
          onDismissed?.();
        }
      }

      preloadRewarded();
    };

    unsubEarned = ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
      rewardGranted = true;
      if (closedTriggered) {
        deliverReward();
      }
    });

    unsubClosed = ad.addAdEventListener(AdEventType.CLOSED, () => {
      cleanup(true);
    });

    unsubError = ad.addAdEventListener(AdEventType.ERROR, (error: any) => {
      console.warn('[AdMob] Rewarded ad playback error:', error);
      cleanup(false);
    });

    ad.show().catch((error: any) => {
      console.warn('[AdMob] Failed to display rewarded ad:', error);
      cleanup(false);
    });

    return true;
  } catch (error) {
    console.warn('[AdMob] Rewarded show exception:', error);
    if (rewardedInstance === ad) {
      rewardedInstance = null;
    }
    isRewardedLoaded = false;
    isRewardedLoading = false;
    destroyAdInstance(ad);
    preloadRewarded();
    return false;
  }
}

// Awaits an in-flight rewarded ad load briefly (up to timeoutMs) before showing
export async function requestAndShowRewardedAd(
  onRewarded: () => void,
  onDismissed?: () => void,
  onUnavailable?: () => void,
  timeoutMs: number = 8000
): Promise<boolean> {
  const ready = await initializeAdMob();
  if (!ready) {
    onUnavailable?.();
    return false;
  }

  if (showRewardedAd(onRewarded, onDismissed)) {
    return true;
  }

  const loaded = await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const idx = rewardedLoadWaiters.indexOf(finish);
      if (idx !== -1) rewardedLoadWaiters.splice(idx, 1);
      resolve(result);
    };

    const timer = setTimeout(() => finish(false), timeoutMs);
    rewardedLoadWaiters.push(finish);
    preloadRewarded();
  });

  if (loaded && showRewardedAd(onRewarded, onDismissed)) {
    return true;
  }

  onUnavailable?.();
  return false;
}

// --- Banner Ad Component ---
export function AdMobBannerView({ style }: { style?: any }): React.ReactElement | null {
  const [useTestFallback, setUseTestFallback] = useState(false);
  const [hasError, setHasError] = useState(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gma = getGoogleMobileAds();

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  if (!gma || hasError) {
    return null;
  }

  try {
    const { BannerAd, BannerAdSize } = gma;
    const adUnitId = getAdUnitId('banner', useTestFallback);

    return React.createElement(
      View,
      { style: [bannerStyles.container, style] },
      React.createElement(BannerAd, {
        unitId: adUnitId,
        size: BannerAdSize.ANCHORED_ADAPTIVE_BANNER,
        requestOptions: { requestNonPersonalizedAdsOnly: false },
        onAdLoaded: () => {
          setHasError(false);
        },
        onAdFailedToLoad: (error: any) => {
          console.warn(`[AdMob] Banner failed to load (fallback=${useTestFallback}):`, error);
          if (!useTestFallback) {
            setUseTestFallback(true);
            return;
          }
          setHasError(true);
          if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            setHasError(false);
            setUseTestFallback(false);
          }, 30000);
        },
      })
    );
  } catch (error) {
    console.warn('[AdMob] Error rendering BannerAd:', error);
    return null;
  }
}

const bannerStyles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    backgroundColor: 'transparent',
  },
});
