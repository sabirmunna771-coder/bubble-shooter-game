import React, { useEffect, useState } from 'react';
import { Platform, View, Text, StyleSheet } from 'react-native';

export const ADMOB_CONFIG = {
  appId: 'ca-app-pub-8090216489030865~1677851583',
  interstitialId: 'ca-app-pub-8090216489030865/4079730203',
  bannerId: 'ca-app-pub-8090216489030865/5911686624',
  rewardedId: 'ca-app-pub-8090216489030865/5061639387',
};

// Safe native module detector that never crashes Expo Go or Web
export const isAdMobNativeAvailable = (): boolean => {
  if (Platform.OS === 'web') return false;
  try {
    const { NativeModules, TurboModuleRegistry } = require('react-native');
    const hasModule = Boolean(
      TurboModuleRegistry?.get?.('RNGoogleMobileAdsModule') ||
      NativeModules?.RNGoogleMobileAdsModule ||
      (globalThis as any)?.__turboModuleProxy?.('RNGoogleMobileAdsModule')
    );
    return hasModule;
  } catch {
    return false;
  }
};

let googleMobileAds: any = null;
export const getGoogleMobileAds = (): any => {
  if (googleMobileAds) return googleMobileAds;
  if (!isAdMobNativeAvailable()) return null;
  try {
    googleMobileAds = require('react-native-google-mobile-ads');
    return googleMobileAds;
  } catch {
    return null;
  }
};

// Global initialization
let isInitialized = false;
export async function initializeAdMob(): Promise<void> {
  const gma = getGoogleMobileAds();
  if (!gma || isInitialized) return;
  try {
    const mobileAds = gma.default || gma;
    await mobileAds().initialize();
    isInitialized = true;
    preloadInterstitial();
    preloadRewarded();
  } catch (error) {
    console.warn('AdMob initialization notice:', error);
  }
}

export type AdSimulatorCallback = (
  type: 'interstitial' | 'rewarded',
  onFinish: () => void,
  adContext?: string
) => void;

let simulatedAdListener: AdSimulatorCallback | null = null;

export function registerSimulatedAdListener(listener: AdSimulatorCallback | null) {
  simulatedAdListener = listener;
}

// --- Interstitial Ad Manager ---
let interstitialInstance: any = null;
let isInterstitialLoaded = false;
let isInterstitialLoading = false;

function preloadInterstitial() {
  const gma = getGoogleMobileAds();
  if (!gma || isInterstitialLoading || isInterstitialLoaded) return;
  try {
    const { InterstitialAd, AdEventType, TestIds } = gma;
    const adUnitId = __DEV__ ? TestIds.INTERSTITIAL : ADMOB_CONFIG.interstitialId;

    isInterstitialLoading = true;
    interstitialInstance = InterstitialAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });

    interstitialInstance.addAdEventListener(AdEventType.LOADED, () => {
      isInterstitialLoaded = true;
      isInterstitialLoading = false;
    });

    interstitialInstance.addAdEventListener(AdEventType.ERROR, () => {
      isInterstitialLoaded = false;
      isInterstitialLoading = false;
    });

    interstitialInstance.load();
  } catch {
    isInterstitialLoading = false;
  }
}

export function showInterstitialAd(onClosed?: () => void, adContext?: string): boolean {
  const gma = getGoogleMobileAds();
  if (!gma || !interstitialInstance || !isInterstitialLoaded) {
    if (!gma && simulatedAdListener) {
      simulatedAdListener('interstitial', onClosed || (() => { }), adContext);
      return true;
    }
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
        preloadInterstitial();
        onClosed?.();
      }
    };

    unsubClosed = interstitialInstance.addAdEventListener(AdEventType.CLOSED, cleanup);
    unsubError = interstitialInstance.addAdEventListener(AdEventType.ERROR, cleanup);

    interstitialInstance.show().catch(() => {
      cleanup();
    });

    return true;
  } catch {
    return false;
  }
}

// --- Rewarded Video Ad Manager ---
let rewardedInstance: any = null;
let isRewardedLoaded = false;
let isRewardedLoading = false;

function preloadRewarded() {
  const gma = getGoogleMobileAds();
  if (!gma || isRewardedLoading || isRewardedLoaded) return;
  try {
    const { RewardedAd, RewardedAdEventType, TestIds } = gma;
    const adUnitId = __DEV__ ? TestIds.REWARDED : ADMOB_CONFIG.rewardedId;

    isRewardedLoading = true;
    rewardedInstance = RewardedAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });

    rewardedInstance.addAdEventListener(RewardedAdEventType.LOADED, () => {
      isRewardedLoaded = true;
      isRewardedLoading = false;
    });

    rewardedInstance.addAdEventListener(RewardedAdEventType.ERROR, () => {
      isRewardedLoaded = false;
      isRewardedLoading = false;
    });

    rewardedInstance.load();
  } catch {
    isRewardedLoading = false;
  }
}

export function showRewardedAd(
  onRewarded: () => void,
  onDismissed?: () => void,
  adContext?: string
): boolean {
  const gma = getGoogleMobileAds();
  if (!gma || !rewardedInstance || !isRewardedLoaded) {
    if (!gma && simulatedAdListener) {
      simulatedAdListener('rewarded', () => {
        onRewarded();
      }, adContext);
      return true;
    }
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
      () => {
        cleanup();
        if (onDismissed) onDismissed();
      }
    );

    rewardedInstance.show().catch(() => {
      cleanup();
      if (onDismissed) onDismissed();
    });

    return true;
  } catch {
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
    const { BannerAd, BannerAdSize, TestIds } = gma;
    const adUnitId = __DEV__ ? TestIds.BANNER : ADMOB_CONFIG.bannerId;

    return React.createElement(
      View,
      { style: [bannerStyles.container, style] },
      React.createElement(BannerAd, {
        unitId: adUnitId,
        size: BannerAdSize.ANCHORED_ADAPTIVE_BANNER,
        requestOptions: { requestNonPersonalizedAdsOnly: false },
        onAdFailedToLoad: () => setHasError(true),
      })
    );
  } catch {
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
