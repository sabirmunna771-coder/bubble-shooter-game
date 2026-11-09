import React, { useState } from 'react';
import { Platform, View, StyleSheet } from 'react-native';

export const ADMOB_CONFIG = {
  appId: 'ca-app-pub-8090216489030865~1677851583',
  interstitialId: 'ca-app-pub-8090216489030865/4079730203',
  bannerId: 'ca-app-pub-8090216489030865/5911686624',
  rewardedId: 'ca-app-pub-8090216489030865/5061639387',
};

// Safe native module loader that works seamlessly in native builds (APK/AAB)
// and gracefully handles missing native binary in Web or standard Expo Go
let googleMobileAds: any = null;
export const getGoogleMobileAds = (): any => {
  if (googleMobileAds) return googleMobileAds;
  if (Platform.OS === 'web') return null;
  try {
    googleMobileAds = require('react-native-google-mobile-ads');
    return googleMobileAds;
  } catch (error) {
    return null;
  }
};

export const isAdMobNativeAvailable = (): boolean => {
  return Boolean(getGoogleMobileAds());
};

// Helper to determine active Ad Unit ID (Test ID in DEV, Real ID in Production/Release)
export const getAdUnitId = (type: 'banner' | 'interstitial' | 'rewarded'): string => {
  const gma = getGoogleMobileAds();
  if (__DEV__ && gma?.TestIds) {
    if (type === 'banner') return gma.TestIds.BANNER;
    if (type === 'interstitial') return gma.TestIds.INTERSTITIAL;
    if (type === 'rewarded') return gma.TestIds.REWARDED;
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
      console.log('[AdMob] Native module not present (running in Expo Go or Web)');
      return false;
    }
    try {
      const mobileAds = gma.default || gma;
      await mobileAds().initialize();
      isInitialized = true;
      console.log('[AdMob] Native Google Mobile Ads SDK initialized successfully');
      preloadInterstitial();
      preloadRewarded();
      return true;
    } catch (error) {
      console.warn('[AdMob] Initialization warning:', error);
      return false;
    }
  })();

  return initPromise;
}

// --- Interstitial Ad Manager ---
let interstitialInstance: any = null;
let isInterstitialLoaded = false;
let isInterstitialLoading = false;

export function preloadInterstitial(): void {
  const gma = getGoogleMobileAds();
  if (!gma || isInterstitialLoading || isInterstitialLoaded) return;
  try {
    const { InterstitialAd, AdEventType } = gma;
    const adUnitId = getAdUnitId('interstitial');

    isInterstitialLoading = true;
    interstitialInstance = InterstitialAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });

    interstitialInstance.addAdEventListener(AdEventType.LOADED, () => {
      console.log('[AdMob] Interstitial ad loaded');
      isInterstitialLoaded = true;
      isInterstitialLoading = false;
    });

    interstitialInstance.addAdEventListener(AdEventType.ERROR, (error: any) => {
      console.warn('[AdMob] Interstitial ad failed to load:', error);
      isInterstitialLoaded = false;
      isInterstitialLoading = false;
      // Retry preload after 15s delay
      setTimeout(() => {
        if (!isInterstitialLoaded && !isInterstitialLoading) {
          preloadInterstitial();
        }
      }, 15000);
    });

    interstitialInstance.load();
  } catch (error) {
    console.warn('[AdMob] Error requesting interstitial:', error);
    isInterstitialLoading = false;
  }
}

export function showInterstitialAd(onClosed?: () => void, adContext?: string): boolean {
  const gma = getGoogleMobileAds();

  // If native SDK is missing or ad not ready yet, trigger preload and continue game flow
  if (!gma || !interstitialInstance || !isInterstitialLoaded) {
    preloadInterstitial();
    onClosed?.();
    return false;
  }

  try {
    const { AdEventType } = gma;
    let closedTriggered = false;
    let unsubClosed: (() => void) | null = null;
    let unsubError: (() => void) | null = null;

    const cleanup = () => {
      if (!closedTriggered) {
        closedTriggered = true;
        unsubClosed?.();
        unsubError?.();
        isInterstitialLoaded = false;
        interstitialInstance = null;
        preloadInterstitial();
        onClosed?.();
      }
    };

    unsubClosed = interstitialInstance.addAdEventListener(AdEventType.CLOSED, cleanup);
    unsubError = interstitialInstance.addAdEventListener(AdEventType.ERROR, cleanup);

    interstitialInstance.show().catch((error: any) => {
      console.warn('[AdMob] Failed to show interstitial:', error);
      cleanup();
    });

    return true;
  } catch (error) {
    console.warn('[AdMob] Interstitial show exception:', error);
    isInterstitialLoaded = false;
    interstitialInstance = null;
    preloadInterstitial();
    onClosed?.();
    return false;
  }
}

// --- Rewarded Video Ad Manager ---
let rewardedInstance: any = null;
let isRewardedLoaded = false;
let isRewardedLoading = false;

export function preloadRewarded(): void {
  const gma = getGoogleMobileAds();
  if (!gma || isRewardedLoading || isRewardedLoaded) return;
  try {
    const { RewardedAd, RewardedAdEventType } = gma;
    const adUnitId = getAdUnitId('rewarded');

    isRewardedLoading = true;
    rewardedInstance = RewardedAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });

    rewardedInstance.addAdEventListener(RewardedAdEventType.LOADED, () => {
      console.log('[AdMob] Rewarded video ad loaded');
      isRewardedLoaded = true;
      isRewardedLoading = false;
    });

    rewardedInstance.addAdEventListener(RewardedAdEventType.ERROR, (error: any) => {
      console.warn('[AdMob] Rewarded ad failed to load:', error);
      isRewardedLoaded = false;
      isRewardedLoading = false;
      // Retry preload after 15s delay
      setTimeout(() => {
        if (!isRewardedLoaded && !isRewardedLoading) {
          preloadRewarded();
        }
      }, 15000);
    });

    rewardedInstance.load();
  } catch (error) {
    console.warn('[AdMob] Error requesting rewarded ad:', error);
    isRewardedLoading = false;
  }
}

export function showRewardedAd(
  onRewarded: () => void,
  onDismissed?: () => void,
  adContext?: string
): boolean {
  const gma = getGoogleMobileAds();

  // If native SDK is missing or ad is not ready, start loading and inform caller
  if (!gma || !rewardedInstance || !isRewardedLoaded) {
    preloadRewarded();
    return false;
  }

  try {
    const { RewardedAdEventType } = gma;
    let rewardGranted = false;
    let unsubEarned: (() => void) | null = null;
    let unsubDismissed: (() => void) | null = null;
    let unsubError: (() => void) | null = null;

    const cleanup = () => {
      unsubEarned?.();
      unsubDismissed?.();
      unsubError?.();
      isRewardedLoaded = false;
      rewardedInstance = null;
      preloadRewarded();
    };

    unsubEarned = rewardedInstance.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      () => {
        rewardGranted = true;
        onRewarded();
      }
    );

    unsubDismissed = rewardedInstance.addAdEventListener(
      RewardedAdEventType.DISMISSED,
      () => {
        cleanup();
        if (!rewardGranted && onDismissed) {
          onDismissed();
        }
      }
    );

    unsubError = rewardedInstance.addAdEventListener(
      RewardedAdEventType.ERROR,
      (error: any) => {
        console.warn('[AdMob] Rewarded ad playback error:', error);
        cleanup();
        if (onDismissed) onDismissed();
      }
    );

    rewardedInstance.show().catch((error: any) => {
      console.warn('[AdMob] Failed to display rewarded ad:', error);
      cleanup();
      if (onDismissed) onDismissed();
    });

    return true;
  } catch (error) {
    console.warn('[AdMob] Rewarded show exception:', error);
    isRewardedLoaded = false;
    rewardedInstance = null;
    preloadRewarded();
    return false;
  }
}

// --- Banner Ad Component ---
export function AdMobBannerView({ style }: { style?: any }): React.ReactElement | null {
  const [hasError, setHasError] = useState(false);
  const gma = getGoogleMobileAds();

  if (!gma || hasError) {
    return null;
  }

  try {
    const { BannerAd, BannerAdSize } = gma;
    const adUnitId = getAdUnitId('banner');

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
          console.warn('[AdMob] Banner failed to load:', error);
          setHasError(true);
          // Retry banner after 30 seconds
          setTimeout(() => setHasError(false), 30000);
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
