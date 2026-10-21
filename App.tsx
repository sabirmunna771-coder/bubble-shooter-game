import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  Animated,
  Easing,
  PanResponder,
  useWindowDimensions,
  Platform,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Ellipse,
  Defs,
  RadialGradient,
  Stop,
  G,
  Path,
  Line,
} from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';

import {
  COLUMN_COUNT,
  MAX_ROW_COUNT,
  BUBBLE_COLORS,
  BubbleColor,
  BubbleBoard,
  GridCell,
  Point,
  BoosterType,
  createInitialBoard,
  createChallengeBoard,
  CHALLENGES_LIST,
  ChallengeType,
  gridSpacing,
  bubbleDiameter,
  cellCenter,
  resolvePlacement,
  resolveBoosterPlacement,
  countBubbles,
  getBoardColors,
  traceShot,
  hasReachedDangerLine,
} from './src/game/engine';
import { soundManager } from './src/game/sound';
import {
  initializeAdMob,
  showInterstitialAd,
  showRewardedAd,
  AdMobBannerView,
  registerSimulatedAdListener,
} from './src/services/admob';

// Storage keys
const STORAGE_KEYS = {
  LEVEL: '@bs_level',
  STARS: '@bs_stars',
  COINS: '@bs_coins',
  HIGH_SCORE: '@bs_high_score',
  BOOSTERS: '@bs_boosters',
  SETTINGS: '@bs_settings',
  COMPLETED_CHALLENGES: '@bs_challenges',
};

// Shaded color lookup
const COLOR_SHADES: Record<string, { light: string; main: string; dark: string; glow: string }> = {
  '#164DE5': { light: '#6894FF', main: '#164DE5', dark: '#0C2E94', glow: 'rgba(22,77,229,0.45)' }, // Blue
  '#FFD500': { light: '#FFF073', main: '#FFD500', dark: '#C49E00', glow: 'rgba(255,213,0,0.45)' }, // Yellow
  '#00C922': { light: '#6EFF84', main: '#00C922', dark: '#007A14', glow: 'rgba(0,201,34,0.45)' }, // Green
  '#FF2E55': { light: '#FF859C', main: '#FF2E55', dark: '#A80E2B', glow: 'rgba(255,46,85,0.45)' }, // Red
  '#A33BFF': { light: '#D294FF', main: '#A33BFF', dark: '#6318A8', glow: 'rgba(163,59,255,0.45)' }, // Purple
};

// 3D Glass Bubble SVG component with realistic highlights and depth
const GlossyBubble = React.memo(
  ({
    color,
    diameter,
    booster,
    opacity = 1,
  }: {
    color: BubbleColor | string;
    diameter: number;
    booster?: BoosterType;
    opacity?: number;
  }) => {
    const r = diameter / 2;
    const shades = COLOR_SHADES[color] || { light: '#FFF', main: color, dark: '#222', glow: 'rgba(255,255,255,0.3)' };
    const gradId = `grad_${color.replace('#', '')}`;

    return (
      <Svg width={diameter} height={diameter} style={{ opacity }}>
        <Defs>
          <RadialGradient id={gradId} cx="35%" cy="30%" rx="65%" ry="65%" fx="28%" fy="24%">
            <Stop offset="0%" stopColor={shades.light} stopOpacity="1" />
            <Stop offset="50%" stopColor={shades.main} stopOpacity="1" />
            <Stop offset="100%" stopColor={shades.dark} stopOpacity="1" />
          </RadialGradient>
        </Defs>

        {/* Ambient Drop Shadow */}
        <Circle cx={r} cy={r + 1.5} r={r * 0.94} fill="rgba(0,0,0,0.35)" />

        {/* Main 3D Sphere */}
        <Circle cx={r} cy={r} r={r * 0.95} fill={`url(#${gradId})`} />

        {/* Specular Highlight Arc */}
        <Ellipse
          cx={r * 0.72}
          cy={r * 0.56}
          rx={r * 0.38}
          ry={r * 0.22}
          fill="rgba(255,255,255,0.75)"
          transform={`rotate(-28, ${r * 0.72}, ${r * 0.56})`}
        />

        {/* Subtle Rim Backlight */}
        <Ellipse
          cx={r * 1.3}
          cy={r * 1.34}
          rx={r * 0.28}
          ry={r * 0.14}
          fill="rgba(255,255,255,0.25)"
          transform={`rotate(42, ${r * 1.3}, ${r * 1.34})`}
        />

        {/* Booster Icons */}
        {booster === 'bomb' && (
          <G>
            <Circle cx={r} cy={r} r={r * 0.45} fill="#141414" />
            <Path
              d={`M ${r - 4} ${r - 2} Q ${r} ${r - 8} ${r + 5} ${r - 7}`}
              stroke="#FF8800"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <Circle cx={r + 6} cy={r - 7.5} r={2.5} fill="#FFD700" />
          </G>
        )}
        {booster === 'laser' && (
          <Path
            d={`M ${r - 2} ${r - r * 0.52} L ${r + 5} ${r - 1} L ${r + 1} ${r + 1} L ${r + 4} ${
              r + r * 0.52
            } L ${r - 5} ${r} L ${r - 1} ${r - 1} Z`}
            fill="#FFF"
            stroke="#FFD700"
            strokeWidth="1.5"
          />
        )}
        {booster === 'rainbow' && (
          <G>
            <Circle cx={r} cy={r} r={r * 0.5} fill="none" stroke="#FF2E55" strokeWidth="2.5" />
            <Circle cx={r} cy={r} r={r * 0.34} fill="none" stroke="#FFD500" strokeWidth="2.5" />
            <Circle cx={r} cy={r} r={r * 0.18} fill="none" stroke="#00C922" strokeWidth="2.5" />
          </G>
        )}
      </Svg>
    );
  }
);

type ScreenType = 'home' | 'game' | 'levels' | 'challenges' | 'settings' | 'shop';

// Main Application Component
function BubbleShooterApp() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  // Navigation Screen State
  const [currentScreen, setCurrentScreen] = useState<ScreenType>('home');
  const [gameMode, setGameMode] = useState<'normal' | 'challenge'>('normal');
  const [currentChallenge, setCurrentChallenge] = useState<ChallengeType | null>(null);

  // Arena Dimensions
  const arenaWidth = windowWidth;
  const headerHeight = 110 + insets.top;
  const bottomBarHeight = 135 + insets.bottom;
  const arenaHeight = Math.max(300, windowHeight - headerHeight - bottomBarHeight);

  const diameter = useMemo(() => bubbleDiameter(arenaWidth), [arenaWidth]);
  const cannonPosition = useMemo(
    () => ({ x: arenaWidth / 2, y: arenaHeight - diameter * 0.8 }),
    [arenaWidth, arenaHeight, diameter]
  );

  // Soft Background Music Hook with expo-audio
  const bgMusicPlayer = useAudioPlayer(require('./src/assets/background_music.mp3'), {
    updateInterval: 1000,
  });

  // Game Core State
  const [level, setLevel] = useState(1);
  const [board, setBoard] = useState<BubbleBoard>(() => createInitialBoard(1));
  const [currentBubble, setCurrentBubble] = useState<BubbleColor>(BUBBLE_COLORS[0]);
  const [nextBubble, setNextBubble] = useState<BubbleColor>(BUBBLE_COLORS[1]);
  const [activeBooster, setActiveBooster] = useState<BoosterType>(null);
  const [shotsLeft, setShotsLeft] = useState(30);
  const [challengeTimer, setChallengeTimer] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [coins, setCoins] = useState(250);
  const [combo, setCombo] = useState(0);
  const [feverMeter, setFeverMeter] = useState(0);
  const [feverActive, setFeverActive] = useState(false);

  // Player Progression
  const [maxUnlockedLevel, setMaxUnlockedLevel] = useState(1);
  const [starsMap, setStarsMap] = useState<Record<number, number>>({});
  const [completedChallenges, setCompletedChallenges] = useState<string[]>([]);
  const [boosterInventory, setBoosterInventory] = useState({
    bomb: 3,
    laser: 3,
    rainbow: 2,
  });

  // Settings
  const [soundOn, setSoundOn] = useState(true);
  const [musicOn, setMusicOn] = useState(true);
  const [hapticsOn, setHapticsOn] = useState(true);

  // Modals
  type ModalType = 'none' | 'win' | 'gameover' | 'pause';
  const [activeModal, setActiveModal] = useState<ModalType>('none');
  const [levelStarsAwarded, setLevelStarsAwarded] = useState(3);
  const [interstitialCounter, setInterstitialCounter] = useState(0);

  // AdMob Simulation (for Expo Go & Real-Time Test Verification)
  const [simulatedAd, setSimulatedAd] = useState<{
    type: 'interstitial' | 'rewarded';
    adContext?: string;
    onFinish: () => void;
  } | null>(null);
  const [adCountdown, setAdCountdown] = useState(3);

  // Aiming & Touch
  const [isAiming, setIsAiming] = useState(false);
  const [touchAim, setTouchAim] = useState<Point | null>(null);
  const [isShooting, setIsShooting] = useState(false);

  // Animations
  const shotAnim = useRef(new Animated.Value(0)).current;
  const swapAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const homeFloatAnim = useRef(new Animated.Value(0)).current;
  const playButtonPulse = useRef(new Animated.Value(1)).current;

  const [activeShotTrace, setActiveShotTrace] = useState<Point[]>([]);
  const [animatedFlyingBubble, setAnimatedFlyingBubble] = useState<{
    color: BubbleColor | string;
    booster: BoosterType;
    landingCell: GridCell | null;
  } | null>(null);

  const [poppingEffects, setPoppingEffects] = useState<
    Array<{ id: string; x: number; y: number; color: BubbleColor }>
  >([]);
  const [floatingScores, setFloatingScores] = useState<
    Array<{ id: string; x: number; y: number; text: string }>
  >([]);
  const [droppedBubblesEffect, setDroppedBubblesEffect] = useState<
    Array<{ id: string; color: BubbleColor; animX: number; animY: Animated.Value }>
  >([]);

  // Cannon Rotation Angle
  const cannonAngle = useMemo(() => {
    if (!touchAim) return '0deg';
    const dx = touchAim.x - cannonPosition.x;
    const dy = touchAim.y - cannonPosition.y;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    const clampedDeg = Math.max(-78, Math.min(78, deg));
    return `${clampedDeg}deg`;
  }, [touchAim, cannonPosition]);

  // Audio Mode Initialization
  useEffect(() => {
    (async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: 'mixWithOthers',
        });
      } catch {}
    })();
  }, []);

  // Continuous Soft Background Music with volume 0.28
  useEffect(() => {
    if (!bgMusicPlayer) return;
    try {
      bgMusicPlayer.loop = true;
      bgMusicPlayer.volume = 0.28;
      if (musicOn && activeModal !== 'pause') {
        bgMusicPlayer.play();
      } else {
        bgMusicPlayer.pause();
      }
    } catch {}
  }, [bgMusicPlayer, musicOn, activeModal]);

  // Register AdMob Simulation Listener (Runs realistic test ads in Expo Go)
  useEffect(() => {
    registerSimulatedAdListener((type, onFinish, adContext) => {
      setAdCountdown(type === 'rewarded' ? 5 : 3);
      setSimulatedAd({
        type,
        adContext,
        onFinish,
      });
    });
    return () => {
      registerSimulatedAdListener(null);
    };
  }, []);

  // Ad Countdown Timer
  useEffect(() => {
    if (!simulatedAd) return;
    if (adCountdown > 0) {
      const t = setTimeout(() => setAdCountdown((c) => c - 1), 1000);
      return () => clearTimeout(t);
    }
  }, [simulatedAd, adCountdown]);

  const handleCloseSimulatedAd = () => {
    if (!simulatedAd) return;
    const finish = simulatedAd.onFinish;
    setSimulatedAd(null);
    setTimeout(() => {
      finish();
    }, 100);
  };

  // Home Screen Continuous Floating Animation
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(homeFloatAnim, {
          toValue: 1,
          duration: 2500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(homeFloatAnim, {
          toValue: 0,
          duration: 2500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(playButtonPulse, {
          toValue: 1.06,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(playButtonPulse, {
          toValue: 1.0,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [homeFloatAnim, playButtonPulse]);

  // Low Shots Pulse
  useEffect(() => {
    if (shotsLeft <= 5 && shotsLeft > 0 && currentScreen === 'game') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 400,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1.0,
            duration: 400,
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [shotsLeft, pulseAnim, currentScreen]);

  // Challenge Mode Countdown Timer
  useEffect(() => {
    if (currentScreen !== 'game' || gameMode !== 'challenge' || challengeTimer === null || activeModal !== 'none') {
      return;
    }
    if (challengeTimer <= 0) {
      handleGameOver('time_up');
      return;
    }
    const timer = setInterval(() => {
      setChallengeTimer((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [currentScreen, gameMode, challengeTimer, activeModal]);

  // Load Saved Game Progress on Launch
  useEffect(() => {
    (async () => {
      try {
        await initializeAdMob();
        const savedLevel = await AsyncStorage.getItem(STORAGE_KEYS.LEVEL);
        const savedStars = await AsyncStorage.getItem(STORAGE_KEYS.STARS);
        const savedCoins = await AsyncStorage.getItem(STORAGE_KEYS.COINS);
        const savedHigh = await AsyncStorage.getItem(STORAGE_KEYS.HIGH_SCORE);
        const savedBoosters = await AsyncStorage.getItem(STORAGE_KEYS.BOOSTERS);
        const savedChallenges = await AsyncStorage.getItem(STORAGE_KEYS.COMPLETED_CHALLENGES);
        const savedSettings = await AsyncStorage.getItem(STORAGE_KEYS.SETTINGS);

        if (savedLevel) {
          const lvl = parseInt(savedLevel, 10) || 1;
          setMaxUnlockedLevel(lvl);
          setLevel(lvl);
        }
        if (savedStars) setStarsMap(JSON.parse(savedStars));
        if (savedCoins) setCoins(parseInt(savedCoins, 10) || 250);
        if (savedHigh) setHighScore(parseInt(savedHigh, 10) || 0);
        if (savedBoosters) setBoosterInventory(JSON.parse(savedBoosters));
        if (savedChallenges) setCompletedChallenges(JSON.parse(savedChallenges));
        if (savedSettings) {
          const s = JSON.parse(savedSettings);
          setSoundOn(s.sound ?? true);
          setMusicOn(s.music ?? true);
          setHapticsOn(s.haptics ?? true);
          soundManager.setEnabled(s.sound ?? true);
          soundManager.setMusicEnabled(s.music ?? true);
          soundManager.setHapticsEnabled(s.haptics ?? true);
        }
      } catch {}
    })();
  }, []);

  // Launch Normal Level
  const startNormalLevel = useCallback(
    (lvl: number) => {
      soundManager.playWhoosh();
      const newBoard = createInitialBoard(lvl);
      const colors = getBoardColors(newBoard);
      const c1 = colors[Math.floor(Math.random() * colors.length)] || BUBBLE_COLORS[0];
      const c2 = colors[Math.floor(Math.random() * colors.length)] || BUBBLE_COLORS[1];

      setBoard(newBoard);
      setCurrentBubble(c1);
      setNextBubble(c2);
      setActiveBooster(null);
      setShotsLeft(Math.max(22, 34 - Math.floor(lvl / 4)));
      setChallengeTimer(null);
      setScore(0);
      setCombo(0);
      setFeverMeter(0);
      setFeverActive(false);
      setIsShooting(false);
      setActiveModal('none');
      setLevel(lvl);
      setGameMode('normal');
      setCurrentChallenge(null);
      setCurrentScreen('game');
    },
    []
  );

  // Launch Complicated Challenge
  const startChallenge = useCallback((challenge: ChallengeType) => {
    soundManager.playWhoosh();
    const newBoard = createChallengeBoard(challenge.id);
    const colors = getBoardColors(newBoard);
    const c1 = colors[Math.floor(Math.random() * colors.length)] || BUBBLE_COLORS[0];
    const c2 = colors[Math.floor(Math.random() * colors.length)] || BUBBLE_COLORS[1];

    setBoard(newBoard);
    setCurrentBubble(c1);
    setNextBubble(c2);
    setActiveBooster(null);
    setShotsLeft(challenge.shots);
    setChallengeTimer(challenge.timeLimit ?? null);
    setScore(0);
    setCombo(0);
    setFeverMeter(0);
    setFeverActive(false);
    setIsShooting(false);
    setActiveModal('none');
    setGameMode('challenge');
    setCurrentChallenge(challenge);
    setCurrentScreen('game');
  }, []);

  // Pick Next Available Bubble Color
  const pickBubbleColor = useCallback((currentBoard: BubbleBoard): BubbleColor => {
    const colors = getBoardColors(currentBoard);
    if (colors.length === 0) return BUBBLE_COLORS[0];
    return colors[Math.floor(Math.random() * colors.length)];
  }, []);

  // Raycast Aiming Trace (Wall Bounce Physics)
  const currentTrace = useMemo(() => {
    if (!isAiming || !touchAim) return null;
    const dir = {
      x: touchAim.x - cannonPosition.x,
      y: touchAim.y - cannonPosition.y,
    };
    if (dir.y >= -15) return null; // Prevent shooting downwards
    return traceShot(board, arenaWidth, arenaHeight, dir);
  }, [isAiming, touchAim, board, arenaWidth, arenaHeight, cannonPosition]);

  // Touch Handler for Responsive Aiming & Shooting
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isShooting && activeModal === 'none' && currentScreen === 'game',
        onMoveShouldSetPanResponder: () => !isShooting && activeModal === 'none' && currentScreen === 'game',
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          if (locationY < cannonPosition.y + 10) {
            setIsAiming(true);
            setTouchAim({ x: locationX, y: locationY });
          }
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          if (locationY < cannonPosition.y + 10) {
            setTouchAim({ x: locationX, y: locationY });
          }
        },
        onPanResponderRelease: () => {
          if (!isAiming || !touchAim || isShooting) {
            setIsAiming(false);
            setTouchAim(null);
            return;
          }
          const dir = {
            x: touchAim.x - cannonPosition.x,
            y: touchAim.y - cannonPosition.y,
          };
          setIsAiming(false);
          setTouchAim(null);

          if (dir.y < -15) {
            executeShot(dir);
          }
        },
      }),
    [isShooting, activeModal, currentScreen, isAiming, touchAim, cannonPosition, board, arenaWidth, arenaHeight]
  );

  // Swap Current and Next Bubble with Spin Animation
  const handleSwapBubbles = () => {
    if (isShooting || activeBooster) return;
    soundManager.playWhoosh();
    soundManager.triggerHaptic(15);

    swapAnim.setValue(0);
    Animated.spring(swapAnim, {
      toValue: 1,
      friction: 6,
      useNativeDriver: true,
    }).start();

    setCurrentBubble(nextBubble);
    setNextBubble(currentBubble);
  };

  // Toggle Booster Selection
  const handleSelectBooster = (booster: 'bomb' | 'laser' | 'rainbow') => {
    if (isShooting) return;
    if (boosterInventory[booster] <= 0) {
      Alert.alert(
        'Out of Boosters',
        `Watch a short video ad to earn a free 1x ${booster.toUpperCase()} booster!`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Watch Ad',
            onPress: () => {
              const shown = showRewardedAd(() => {
                setBoosterInventory((prev) => {
                  const updated = { ...prev, [booster]: prev[booster] + 1 };
                  AsyncStorage.setItem(STORAGE_KEYS.BOOSTERS, JSON.stringify(updated));
                  return updated;
                });
                soundManager.playWin();
                Alert.alert('Reward Unlocked', `+1 Free ${booster.toUpperCase()} added!`);
              });
              if (!shown) {
                setBoosterInventory((prev) => {
                  const updated = { ...prev, [booster]: prev[booster] + 1 };
                  AsyncStorage.setItem(STORAGE_KEYS.BOOSTERS, JSON.stringify(updated));
                  return updated;
                });
                Alert.alert('Reward Granted', `+1 Free ${booster.toUpperCase()} added!`);
              }
            },
          },
        ]
      );
      return;
    }

    soundManager.playWhoosh();
    soundManager.triggerHaptic(20);
    if (activeBooster === booster) {
      setActiveBooster(null);
    } else {
      setActiveBooster(booster);
    }
  };

  // High-FPS Smooth Shot Physics
  const executeShot = (direction: Point) => {
    if (isShooting) return;
    const trace = traceShot(board, arenaWidth, arenaHeight, direction);
    if (!trace.landingCell || trace.points.length < 2) return;

    setIsShooting(true);
    soundManager.playShoot();
    setActiveShotTrace(trace.points);
    setAnimatedFlyingBubble({
      color: activeBooster ? '#FFFFFF' : currentBubble,
      booster: activeBooster,
      landingCell: trace.landingCell,
    });

    let totalDist = 0;
    for (let i = 1; i < trace.points.length; i++) {
      totalDist += Math.hypot(
        trace.points[i].x - trace.points[i - 1].x,
        trace.points[i].y - trace.points[i - 1].y
      );
    }
    const flightDuration = Math.max(120, Math.min(300, totalDist / 2.2));

    shotAnim.setValue(0);
    Animated.timing(shotAnim, {
      toValue: 1,
      duration: flightDuration,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start(() => {
      handleShotLanding(trace.landingCell!, activeBooster, currentBubble);
    });
  };

  // Resolve Landing, Matches, Combos, and Dropped Bubbles
  const handleShotLanding = (
    cell: GridCell,
    boosterUsed: BoosterType,
    firedColor: BubbleColor
  ) => {
    soundManager.triggerHitHaptic();

    let result;
    if (boosterUsed) {
      soundManager.playBooster(boosterUsed);
      result = resolveBoosterPlacement(board, cell, boosterUsed);
      setBoosterInventory((prev) => {
        const key = boosterUsed as 'bomb' | 'laser' | 'rainbow';
        const updated = { ...prev, [key]: Math.max(0, prev[key] - 1) };
        AsyncStorage.setItem(STORAGE_KEYS.BOOSTERS, JSON.stringify(updated));
        return updated;
      });
      setActiveBooster(null);
    } else {
      result = resolvePlacement(board, cell, firedColor);
    }

    setAnimatedFlyingBubble(null);
    setActiveShotTrace([]);

    const poppedCount = result.popped;
    const droppedCount = result.dropped;

    if (poppedCount > 0) {
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      soundManager.playPop(nextCombo);
      soundManager.triggerPopHaptics(poppedCount);

      let newFeverMeter = feverMeter + 1;
      let newFeverActive = feverActive;
      if (newFeverMeter >= 3) {
        newFeverActive = true;
        newFeverMeter = 3;
        soundManager.playFeverReady();
      }
      setFeverMeter(newFeverMeter);
      setFeverActive(newFeverActive);

      const multiplier = (newFeverActive ? 2 : 1) * Math.min(nextCombo, 5);
      const earned = (poppedCount * 100 + droppedCount * 250) * multiplier;
      setScore((prev) => {
        const ns = prev + earned;
        if (ns > highScore) {
          setHighScore(ns);
          AsyncStorage.setItem(STORAGE_KEYS.HIGH_SCORE, ns.toString());
        }
        return ns;
      });

      const impactCenter = cellCenter(cell, arenaWidth, diameter);
      setPoppingEffects((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          x: impactCenter.x,
          y: impactCenter.y,
          color: firedColor,
        },
      ]);

      setFloatingScores((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          x: impactCenter.x,
          y: impactCenter.y,
          text: `+${earned}${newFeverActive ? ' 🔥' : ''}`,
        },
      ]);

      if (result.droppedBubbles && result.droppedBubbles.length > 0) {
        soundManager.playDrop();
        const newDrops = result.droppedBubbles.map((db, idx) => {
          const pt = cellCenter(db.cell, arenaWidth, diameter);
          const fallAnim = new Animated.Value(pt.y);
          Animated.timing(fallAnim, {
            toValue: arenaHeight - 16,
            duration: 550 + idx * 35,
            easing: Easing.bezier(0.3, 0, 0.8, 1),
            useNativeDriver: false,
          }).start(() => {
            soundManager.playBucketBounce(100);
            soundManager.triggerDropHaptics();
          });
          return {
            id: Math.random().toString(),
            color: db.color,
            animX: pt.x,
            animY: fallAnim,
          };
        });
        setDroppedBubblesEffect((prev) => [...prev, ...newDrops]);
      }
    } else {
      setCombo(0);
      setFeverMeter(0);
      setFeverActive(false);
      soundManager.playFoul();
    }

    setBoard(result.board);

    setTimeout(() => {
      setPoppingEffects([]);
      setFloatingScores([]);
      setDroppedBubblesEffect([]);
    }, 1100);

    const remainingShots = shotsLeft - 1;
    setShotsLeft(remainingShots);

    // Check Victory
    const remainingBubbles = countBubbles(result.board);
    if (remainingBubbles === 0) {
      handleLevelWin(score + remainingShots * 150);
      setIsShooting(false);
      return;
    }

    // Check Danger Line Overrun
    if (hasReachedDangerLine(result.board, arenaWidth, arenaHeight, diameter)) {
      handleGameOver('danger_line');
      setIsShooting(false);
      return;
    }

    // Check Out of Shots
    if (remainingShots <= 0) {
      handleGameOver('out_of_shots');
      setIsShooting(false);
      return;
    }

    setCurrentBubble(nextBubble);
    setNextBubble(pickBubbleColor(result.board));
    setIsShooting(false);
  };

  // Level Win
  const handleLevelWin = (finalScore: number) => {
    soundManager.playWin();
    const stars = finalScore > 5000 ? 3 : finalScore > 2500 ? 2 : 1;
    setLevelStarsAwarded(stars);

    if (gameMode === 'normal') {
      setStarsMap((prev) => {
        const updated = { ...prev, [level]: Math.max(prev[level] || 0, stars) };
        AsyncStorage.setItem(STORAGE_KEYS.STARS, JSON.stringify(updated));
        return updated;
      });

      const nextLvl = Math.max(maxUnlockedLevel, level + 1);
      setMaxUnlockedLevel(nextLvl);
      AsyncStorage.setItem(STORAGE_KEYS.LEVEL, nextLvl.toString());

      const earnedCoins = 50 + stars * 25;
      setCoins((prev) => {
        const nc = prev + earnedCoins;
        AsyncStorage.setItem(STORAGE_KEYS.COINS, nc.toString());
        return nc;
      });
    } else if (gameMode === 'challenge' && currentChallenge) {
      // Award massive challenge rewards!
      const earnedCoins = currentChallenge.rewardCoins;
      const boosterKey = currentChallenge.rewardBooster;

      setCoins((prev) => {
        const nc = prev + earnedCoins;
        AsyncStorage.setItem(STORAGE_KEYS.COINS, nc.toString());
        return nc;
      });

      setBoosterInventory((prev) => {
        const updated = { ...prev, [boosterKey]: prev[boosterKey] + 1 };
        AsyncStorage.setItem(STORAGE_KEYS.BOOSTERS, JSON.stringify(updated));
        return updated;
      });

      setCompletedChallenges((prev) => {
        if (!prev.includes(currentChallenge.id)) {
          const updated = [...prev, currentChallenge.id];
          AsyncStorage.setItem(STORAGE_KEYS.COMPLETED_CHALLENGES, JSON.stringify(updated));
          return updated;
        }
        return prev;
      });
    }

    // Run Interstitial Ad on Level Win, then open Victory Modal when closed
    showInterstitialAd(() => {
      setActiveModal('win');
    }, 'Level Win 🎉');
  };

  // Game Over
  const handleGameOver = (_reason: string) => {
    soundManager.playGameOver();

    // Run Interstitial Ad on Loss / Game Over, then open Game Over Modal when closed
    showInterstitialAd(() => {
      setActiveModal('gameover');
    }, 'Loss / Game Over 💥');
  };

  // Rewarded Ad for Extra Shots
  const handleContinueWithAd = () => {
    const success = showRewardedAd(
      () => {
        setShotsLeft((prev) => prev + 5);
        if (challengeTimer !== null) setChallengeTimer((prev) => (prev ?? 0) + 20);
        setActiveModal('none');
        soundManager.playWin();
        Alert.alert('Second Chance!', '+5 Extra bubbles added. Shoot to win!');
      },
      () => {}
    );

    if (!success) {
      setShotsLeft((prev) => prev + 5);
      if (challengeTimer !== null) setChallengeTimer((prev) => (prev ?? 0) + 20);
      setActiveModal('none');
      Alert.alert('Second Chance!', '+5 Extra bubbles added!');
    }
  };

  // Rewarded Ad for Double Coins
  const handleDoubleWinCoins = () => {
    const bonus = gameMode === 'challenge' ? 300 : 50 + levelStarsAwarded * 25;
    const success = showRewardedAd(
      () => {
        setCoins((prev) => {
          const nc = prev + bonus;
          AsyncStorage.setItem(STORAGE_KEYS.COINS, nc.toString());
          return nc;
        });
        soundManager.playWin();
        Alert.alert('Double Reward!', `+${bonus} bonus coins added!`);
      },
      () => {}
    );

    if (!success) {
      setCoins((prev) => {
        const nc = prev + bonus;
        AsyncStorage.setItem(STORAGE_KEYS.COINS, nc.toString());
        return nc;
      });
      Alert.alert('Double Reward!', `+${bonus} bonus coins added!`);
    }
  };

  // Trajectory Interpolation for Flying Bubble
  const flyingPos = useMemo(() => {
    if (!animatedFlyingBubble || activeShotTrace.length < 2) return null;
    const totalSegments = activeShotTrace.length - 1;

    const xInterp = shotAnim.interpolate({
      inputRange: activeShotTrace.map((_, i) => i / totalSegments),
      outputRange: activeShotTrace.map((p) => p.x - diameter / 2),
    });

    const yInterp = shotAnim.interpolate({
      inputRange: activeShotTrace.map((_, i) => i / totalSegments),
      outputRange: activeShotTrace.map((p) => p.y - diameter / 2),
    });

    return { x: xInterp, y: yInterp };
  }, [animatedFlyingBubble, activeShotTrace, shotAnim, diameter]);

  // Floating background bubbles offset
  const floatOffset = homeFloatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-12, 14],
  });

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Radiant Deep Nebula Backdrop */}
      <LinearGradient
        colors={['#080517', '#110A30', '#1C1147', '#09061A']}
        style={StyleSheet.absoluteFill}
      />

      {/* ========================================================================= */}
      {/* SCREEN 1: HOME / START SCREEN                                            */}
      {/* ========================================================================= */}
      {currentScreen === 'home' && (
        <View style={[styles.homeContainer, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10 }]}>
          {/* Top Profile / Currency Bar */}
          <View style={styles.homeTopBar}>
            <View style={styles.profileBadge}>
              <Text style={styles.profileAvatar}>⭐</Text>
              <View>
                <Text style={styles.profileTitle}>LVL {maxUnlockedLevel}</Text>
                <Text style={styles.profileSubtitle}>Popper Master</Text>
              </View>
            </View>

            <View style={styles.homeCurrencyRow}>
              <TouchableOpacity
                style={styles.coinsBadge}
                onPress={() => setCurrentScreen('shop')}
                activeOpacity={0.8}
              >
                <Text style={styles.coinsText}>🪙 {coins}</Text>
                <Text style={styles.plusSign}>+</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconButton}
                onPress={() => setCurrentScreen('settings')}
                activeOpacity={0.7}
              >
                <Text style={styles.iconButtonText}>⚙️</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Floating Bubble Background Graphics */}
          <Animated.View style={[styles.homeFloatingArea, { transform: [{ translateY: floatOffset }] }]}>
            <View style={[styles.floatingBubbleItem, { top: '8%', left: '10%' }]}>
              <GlossyBubble color={BUBBLE_COLORS[0]} diameter={56} />
            </View>
            <View style={[styles.floatingBubbleItem, { top: '14%', right: '12%' }]}>
              <GlossyBubble color={BUBBLE_COLORS[3]} diameter={64} />
            </View>
            <View style={[styles.floatingBubbleItem, { top: '38%', left: '6%' }]}>
              <GlossyBubble color={BUBBLE_COLORS[1]} diameter={52} />
            </View>
            <View style={[styles.floatingBubbleItem, { top: '42%', right: '8%' }]}>
              <GlossyBubble color={BUBBLE_COLORS[2]} diameter={58} />
            </View>
          </Animated.View>

          {/* Central Logo & Play Button */}
          <View style={styles.homeHeroSection}>
            <View style={styles.logoBadgeContainer}>
              <Text style={styles.logoTitleMain}>BUBBLE</Text>
              <Text style={styles.logoTitleSub}>SHOOTER</Text>
              <View style={styles.popJourneyPill}>
                <Text style={styles.popJourneyText}>✦ POP JOURNEY ✦</Text>
              </View>
            </View>

            {/* Glowing Big Play Button */}
            <Animated.View style={{ transform: [{ scale: playButtonPulse }] }}>
              <TouchableOpacity
                style={styles.bigPlayButton}
                onPress={() => startNormalLevel(maxUnlockedLevel)}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['#00E676', '#00B0FF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.bigPlayGradient}
                >
                  <Text style={styles.bigPlayIcon}>▶</Text>
                  <Text style={styles.bigPlayText}>START GAME</Text>
                  <Text style={styles.bigPlaySub}>Level {maxUnlockedLevel}</Text>
                </LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          </View>

          {/* Mode Selector Cards */}
          <View style={styles.homeCardsContainer}>
            <TouchableOpacity
              style={styles.modeCardChallenge}
              onPress={() => setCurrentScreen('challenges')}
              activeOpacity={0.8}
            >
              <LinearGradient colors={['#FF0055', '#7928CA']} style={styles.modeCardGradient}>
                <Text style={styles.modeCardIcon}>🏆</Text>
                <View style={styles.modeCardContent}>
                  <Text style={styles.modeCardTitle}>CHALLENGES</Text>
                  <Text style={styles.modeCardSub}>Hardcore Modes & Big Rewards</Text>
                </View>
                <Text style={styles.modeCardArrow}>➔</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modeCardLevels}
              onPress={() => setCurrentScreen('levels')}
              activeOpacity={0.8}
            >
              <LinearGradient colors={['#2D1B69', '#1A1040']} style={styles.modeCardGradient}>
                <Text style={styles.modeCardIcon}>🗺️</Text>
                <View style={styles.modeCardContent}>
                  <Text style={styles.modeCardTitle}>LEVEL MAP</Text>
                  <Text style={styles.modeCardSub}>50 Handcrafted Puzzle Levels</Text>
                </View>
                <Text style={styles.modeCardArrow}>➔</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* Bottom Dock Tabs */}
          <View style={styles.homeBottomDock}>
            <TouchableOpacity style={styles.dockTabActive} onPress={() => setCurrentScreen('home')}>
              <Text style={styles.dockTabIcon}>🏠</Text>
              <Text style={styles.dockTabTextActive}>Home</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dockTab} onPress={() => startNormalLevel(maxUnlockedLevel)}>
              <Text style={styles.dockTabIcon}>🎮</Text>
              <Text style={styles.dockTabText}>Play</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dockTab} onPress={() => setCurrentScreen('challenges')}>
              <Text style={styles.dockTabIcon}>🏆</Text>
              <Text style={styles.dockTabText}>Challenges</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dockTab} onPress={() => setCurrentScreen('levels')}>
              <Text style={styles.dockTabIcon}>🗺️</Text>
              <Text style={styles.dockTabText}>Levels</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dockTab} onPress={() => setCurrentScreen('settings')}>
              <Text style={styles.dockTabIcon}>⚙️</Text>
              <Text style={styles.dockTabText}>Settings</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 2: CHALLENGES LIST SCREEN (Complicated / Hard Mode)               */}
      {/* ========================================================================= */}
      {currentScreen === 'challenges' && (
        <View style={[styles.screenContainer, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.screenHeader}>
            <TouchableOpacity style={styles.backButton} onPress={() => setCurrentScreen('home')}>
              <Text style={styles.backButtonText}>← Home</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle}>CHALLENGES 🏆</Text>
            <View style={styles.coinsBadge}>
              <Text style={styles.coinsText}>🪙 {coins}</Text>
            </View>
          </View>

          <Text style={styles.challengesSubtitle}>
            High-difficulty puzzles! Clear complicated formations to earn massive rewards.
          </Text>

          <ScrollView contentContainerStyle={styles.challengesList} showsVerticalScrollIndicator={false}>
            {CHALLENGES_LIST.map((ch) => {
              const isCompleted = completedChallenges.includes(ch.id);

              return (
                <View key={ch.id} style={styles.challengeCard}>
                  <LinearGradient
                    colors={
                      ch.difficulty === 'Extreme'
                        ? ['#3D0A24', '#1F0510']
                        : ch.difficulty === 'Complicated'
                        ? ['#2A1052', '#14062B']
                        : ['#102254', '#08112C']
                    }
                    style={styles.challengeCardGradient}
                  >
                    <View style={styles.challengeHeader}>
                      <Text style={styles.challengeEmoji}>{ch.icon}</Text>
                      <View style={styles.challengeInfo}>
                        <View style={styles.challengeTitleRow}>
                          <Text style={styles.challengeTitle}>{ch.title}</Text>
                          <View
                            style={[
                              styles.diffBadge,
                              ch.difficulty === 'Extreme'
                                ? styles.diffExtreme
                                : ch.difficulty === 'Complicated'
                                ? styles.diffComplicated
                                : styles.diffHard,
                            ]}
                          >
                            <Text style={styles.diffBadgeText}>{ch.difficulty}</Text>
                          </View>
                        </View>
                        <Text style={styles.challengeDesc}>{ch.subtitle}</Text>
                      </View>
                    </View>

                    <View style={styles.challengeMetaRow}>
                      <Text style={styles.challengeMetaText}>🎯 Limit: {ch.shots} Shots</Text>
                      {ch.timeLimit && (
                        <Text style={styles.challengeMetaText}>⏱️ Timer: {ch.timeLimit}s</Text>
                      )}
                      <Text style={styles.challengeRewardText}>
                        🪙 +{ch.rewardCoins} & {ch.rewardBooster === 'bomb' ? '💣' : ch.rewardBooster === 'laser' ? '⚡' : '🌈'}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={styles.challengePlayButton}
                      onPress={() => startChallenge(ch)}
                      activeOpacity={0.8}
                    >
                      <LinearGradient
                        colors={['#7928CA', '#FF0080']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.challengePlayGradient}
                      >
                        <Text style={styles.challengePlayText}>
                          {isCompleted ? 'REPLAY CHALLENGE 🔄' : 'PLAY CHALLENGE ⚔️'}
                        </Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  </LinearGradient>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 3: LEVEL SELECT MAP SCREEN (50 Levels)                            */}
      {/* ========================================================================= */}
      {currentScreen === 'levels' && (
        <View style={[styles.screenContainer, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.screenHeader}>
            <TouchableOpacity style={styles.backButton} onPress={() => setCurrentScreen('home')}>
              <Text style={styles.backButtonText}>← Home</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle}>LEVEL MAP 🗺️</Text>
            <View style={styles.coinsBadge}>
              <Text style={styles.coinsText}>🪙 {coins}</Text>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.levelGridScroll} showsVerticalScrollIndicator={false}>
            {Array.from({ length: 50 }, (_, i) => i + 1).map((lvl) => {
              const isUnlocked = lvl <= maxUnlockedLevel;
              const stars = starsMap[lvl] || 0;

              return (
                <TouchableOpacity
                  key={lvl}
                  style={[
                    styles.levelMapCell,
                    isUnlocked ? styles.levelCellUnlocked : styles.levelCellLocked,
                    lvl === level && styles.levelCellCurrent,
                  ]}
                  disabled={!isUnlocked}
                  onPress={() => startNormalLevel(lvl)}
                >
                  <Text style={styles.levelCellNumber}>{isUnlocked ? lvl : '🔒'}</Text>
                  {isUnlocked && stars > 0 && (
                    <Text style={styles.levelCellStars}>{'⭐'.repeat(stars)}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 4: SETTINGS SCREEN                                                */}
      {/* ========================================================================= */}
      {currentScreen === 'settings' && (
        <View style={[styles.screenContainer, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.screenHeader}>
            <TouchableOpacity style={styles.backButton} onPress={() => setCurrentScreen('home')}>
              <Text style={styles.backButtonText}>← Home</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle}>SETTINGS ⚙️</Text>
            <View style={{ width: 60 }} />
          </View>

          <View style={styles.settingsCard}>
            <TouchableOpacity
              style={styles.toggleRow}
              onPress={() => {
                const val = !soundOn;
                setSoundOn(val);
                soundManager.setEnabled(val);
                AsyncStorage.setItem(
                  STORAGE_KEYS.SETTINGS,
                  JSON.stringify({ sound: val, music: musicOn, haptics: hapticsOn })
                );
              }}
            >
              <Text style={styles.toggleLabel}>Sound Effects</Text>
              <Text style={styles.toggleState}>{soundOn ? '🔊 ON' : '🔇 OFF'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.toggleRow}
              onPress={() => {
                const val = !musicOn;
                setMusicOn(val);
                soundManager.setMusicEnabled(val);
                AsyncStorage.setItem(
                  STORAGE_KEYS.SETTINGS,
                  JSON.stringify({ sound: soundOn, music: val, haptics: hapticsOn })
                );
              }}
            >
              <Text style={styles.toggleLabel}>Soft Background Music</Text>
              <Text style={styles.toggleState}>{musicOn ? '🎵 ON' : '🔇 OFF'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.toggleRow}
              onPress={() => {
                const val = !hapticsOn;
                setHapticsOn(val);
                soundManager.setHapticsEnabled(val);
                AsyncStorage.setItem(
                  STORAGE_KEYS.SETTINGS,
                  JSON.stringify({ sound: soundOn, music: musicOn, haptics: val })
                );
              }}
            >
              <Text style={styles.toggleLabel}>Vibration / Haptics</Text>
              <Text style={styles.toggleState}>{hapticsOn ? '📳 ON' : '🔕 OFF'}</Text>
            </TouchableOpacity>

            <View style={styles.settingsInfoSection}>
              <Text style={styles.settingsInfoTitle}>Bubble Shooter: Pop Journey</Text>
              <Text style={styles.settingsInfoSub}>Version 1.0.0 • Made with ❤️</Text>
            </View>
          </View>
        </View>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 5: REWARD SHOP SCREEN                                             */}
      {/* ========================================================================= */}
      {currentScreen === 'shop' && (
        <View style={[styles.screenContainer, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.screenHeader}>
            <TouchableOpacity style={styles.backButton} onPress={() => setCurrentScreen('home')}>
              <Text style={styles.backButtonText}>← Home</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle}>REWARD STORE 🎁</Text>
            <View style={styles.coinsBadge}>
              <Text style={styles.coinsText}>🪙 {coins}</Text>
            </View>
          </View>

          <Text style={styles.challengesSubtitle}>Watch short video ads to claim free coins & powerups!</Text>

          <View style={{ paddingHorizontal: 16 }}>
            <TouchableOpacity
              style={styles.rewardShopItem}
              onPress={() => {
                const shown = showRewardedAd(() => {
                  setCoins((prev) => {
                    const nc = prev + 100;
                    AsyncStorage.setItem(STORAGE_KEYS.COINS, nc.toString());
                    return nc;
                  });
                  soundManager.playWin();
                  Alert.alert('Coins Earned!', '+100 Coins added!');
                });
                if (!shown) {
                  setCoins((prev) => prev + 100);
                  Alert.alert('Coins Earned!', '+100 Coins added!');
                }
              }}
            >
              <Text style={styles.rewardShopIcon}>🪙</Text>
              <View style={styles.rewardShopDetails}>
                <Text style={styles.rewardShopTitle}>+100 Gold Coins</Text>
                <Text style={styles.rewardShopSub}>Instant coin boost</Text>
              </View>
              <Text style={styles.rewardShopAction}>FREE 📺</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.rewardShopItem}
              onPress={() => {
                const shown = showRewardedAd(() => {
                  setBoosterInventory((prev) => {
                    const updated = {
                      bomb: prev.bomb + 1,
                      laser: prev.laser + 1,
                      rainbow: prev.rainbow + 1,
                    };
                    AsyncStorage.setItem(STORAGE_KEYS.BOOSTERS, JSON.stringify(updated));
                    return updated;
                  });
                  soundManager.playWin();
                  Alert.alert('Booster Pack!', '+1 of every booster added!');
                });
                if (!shown) {
                  setBoosterInventory((prev) => ({
                    bomb: prev.bomb + 1,
                    laser: prev.laser + 1,
                    rainbow: prev.rainbow + 1,
                  }));
                  Alert.alert('Booster Pack!', '+1 of every booster added!');
                }
              }}
            >
              <Text style={styles.rewardShopIcon}>🎒</Text>
              <View style={styles.rewardShopDetails}>
                <Text style={styles.rewardShopTitle}>Booster Bundle</Text>
                <Text style={styles.rewardShopSub}>+1 Bomb, +1 Laser, +1 Rainbow</Text>
              </View>
              <Text style={styles.rewardShopAction}>FREE 📺</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 6: GAMEPLAY ARENA (Normal & Challenge Mode)                       */}
      {/* ========================================================================= */}
      {currentScreen === 'game' && (
        <View style={styles.gameViewWrapper}>
          {/* Top HUD Bar */}
          <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
            <View style={styles.headerLeft}>
              <TouchableOpacity
                style={styles.iconButton}
                onPress={() => setActiveModal('pause')}
                activeOpacity={0.7}
              >
                <Text style={styles.iconButtonText}>⏸️</Text>
              </TouchableOpacity>
              <View style={styles.levelBadge}>
                <Text style={styles.levelBadgeText}>
                  {gameMode === 'challenge' ? currentChallenge?.icon || '⚔️' : `LVL ${level}`}
                </Text>
              </View>
            </View>

            {/* Center Score & Fever Bar */}
            <View style={styles.headerCenter}>
              {gameMode === 'challenge' && challengeTimer !== null ? (
                <View style={styles.challengeTimerBadge}>
                  <Text style={styles.challengeTimerText}>⏱️ {challengeTimer}s</Text>
                </View>
              ) : (
                <>
                  <Text style={styles.scoreLabel}>SCORE</Text>
                  <Text style={styles.scoreValue}>{score.toLocaleString()}</Text>
                </>
              )}

              {/* Fever Bar */}
              <View style={styles.feverContainer}>
                <View
                  style={[
                    styles.feverFill,
                    { width: `${(feverMeter / 3) * 100}%` },
                    feverActive && styles.feverActiveGlow,
                  ]}
                />
                {feverActive && <Text style={styles.feverText}>🔥 2X FEVER</Text>}
              </View>
            </View>

            {/* Right Coins & Exit Button */}
            <View style={styles.headerRight}>
              <View style={styles.coinsBadge}>
                <Text style={styles.coinsText}>🪙 {coins}</Text>
              </View>
              <TouchableOpacity
                style={styles.iconButton}
                onPress={() => {
                  soundManager.playWhoosh();
                  setCurrentScreen(gameMode === 'challenge' ? 'challenges' : 'home');
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.iconButtonText}>🏠</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Main Game Arena Canvas */}
          <View style={[styles.arena, { height: arenaHeight }]} {...panResponder.panHandlers}>
            {/* Fixed Bubbles on Board */}
            {board.map((row, rIdx) =>
              row.map((color, cIdx) => {
                if (!color) return null;
                const pt = cellCenter({ row: rIdx, column: cIdx }, arenaWidth, diameter);
                return (
                  <View
                    key={`${rIdx}-${cIdx}`}
                    style={[
                      styles.bubblePosition,
                      {
                        left: pt.x - diameter / 2,
                        top: pt.y - diameter / 2,
                        width: diameter,
                        height: diameter,
                      },
                    ]}
                  >
                    <GlossyBubble color={color} diameter={diameter} />
                  </View>
                );
              })
            )}

            {/* Laser Aiming Trajectory Guide */}
            {isAiming && currentTrace && currentTrace.points.length > 1 && (
              <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                {currentTrace.points.map((pt, idx) => {
                  if (idx === 0) return null;
                  const prev = currentTrace.points[idx - 1];
                  return (
                    <Line
                      key={idx}
                      x1={prev.x}
                      y1={prev.y}
                      x2={pt.x}
                      y2={pt.y}
                      stroke={activeBooster ? '#FFD700' : currentBubble}
                      strokeWidth="3.5"
                      strokeDasharray="9, 7"
                      strokeLinecap="round"
                      opacity={0.85}
                    />
                  );
                })}

                {currentTrace.landingCell && (
                  <Circle
                    cx={cellCenter(currentTrace.landingCell, arenaWidth, diameter).x}
                    cy={cellCenter(currentTrace.landingCell, arenaWidth, diameter).y}
                    r={diameter * 0.46}
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                    fill={activeBooster ? 'rgba(255,215,0,0.25)' : `${currentBubble}40`}
                    strokeDasharray="5, 5"
                  />
                )}
              </Svg>
            )}

            {/* Flying Shot Bubble */}
            {flyingPos && animatedFlyingBubble && (
              <Animated.View
                style={[
                  styles.flyingBubble,
                  {
                    width: diameter,
                    height: diameter,
                    left: flyingPos.x,
                    top: flyingPos.y,
                  },
                ]}
              >
                <GlossyBubble
                  color={animatedFlyingBubble.color}
                  diameter={diameter}
                  booster={animatedFlyingBubble.booster}
                />
              </Animated.View>
            )}

            {/* Popping Burst Effects */}
            {poppingEffects.map((pop) => (
              <View
                key={pop.id}
                style={[
                  styles.popBurst,
                  { left: pop.x - diameter * 0.75, top: pop.y - diameter * 0.75 },
                ]}
                pointerEvents="none"
              >
                <Svg width={diameter * 1.5} height={diameter * 1.5}>
                  <Circle
                    cx={diameter * 0.75}
                    cy={diameter * 0.75}
                    r={diameter * 0.65}
                    fill="none"
                    stroke={pop.color}
                    strokeWidth="4"
                    opacity={0.9}
                  />
                  <Circle
                    cx={diameter * 0.75}
                    cy={diameter * 0.75}
                    r={diameter * 0.28}
                    fill="#FFF"
                    opacity={0.8}
                  />
                </Svg>
              </View>
            ))}

            {/* Dropped Bubbles Falling into Buckets */}
            {droppedBubblesEffect.map((db) => (
              <Animated.View
                key={db.id}
                style={[
                  styles.fallingBubbleItem,
                  {
                    left: db.animX - diameter / 2,
                    top: db.animY,
                    width: diameter,
                    height: diameter,
                  },
                ]}
                pointerEvents="none"
              >
                <GlossyBubble color={db.color} diameter={diameter} />
              </Animated.View>
            ))}

            {/* Floating Scores */}
            {floatingScores.map((fs) => (
              <View
                key={fs.id}
                style={[styles.floatingScore, { left: fs.x - 45, top: fs.y - 25 }]}
                pointerEvents="none"
              >
                <Text style={styles.floatingScoreText}>{fs.text}</Text>
              </View>
            ))}

            {/* Bottom Dropped Bubble Score Buckets */}
            <View style={styles.bucketsRow}>
              {[50, 100, 250, 100, 50].map((pts, i) => (
                <View key={i} style={styles.bucket}>
                  <Text style={styles.bucketText}>+{pts}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Bottom Controls & Cannon Deck */}
          <View style={[styles.bottomDeck, { paddingBottom: insets.bottom + 6 }]}>
            <View style={styles.boostersTray}>
              <TouchableOpacity
                style={[
                  styles.boosterButton,
                  activeBooster === 'bomb' && styles.boosterButtonActive,
                ]}
                onPress={() => handleSelectBooster('bomb')}
              >
                <Text style={styles.boosterIcon}>💣</Text>
                <View style={styles.boosterCountBadge}>
                  <Text style={styles.boosterCountText}>{boosterInventory.bomb}</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.boosterButton,
                  activeBooster === 'laser' && styles.boosterButtonActive,
                ]}
                onPress={() => handleSelectBooster('laser')}
              >
                <Text style={styles.boosterIcon}>⚡</Text>
                <View style={styles.boosterCountBadge}>
                  <Text style={styles.boosterCountText}>{boosterInventory.laser}</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.boosterButton,
                  activeBooster === 'rainbow' && styles.boosterButtonActive,
                ]}
                onPress={() => handleSelectBooster('rainbow')}
              >
                <Text style={styles.boosterIcon}>🌈</Text>
                <View style={styles.boosterCountBadge}>
                  <Text style={styles.boosterCountText}>{boosterInventory.rainbow}</Text>
                </View>
              </TouchableOpacity>
            </View>

            <View style={styles.cannonContainer}>
              <TouchableOpacity
                style={styles.swapBubbleButton}
                onPress={handleSwapBubbles}
                activeOpacity={0.8}
              >
                <Animated.View
                  style={[
                    styles.swapMiniBubble,
                    {
                      transform: [
                        {
                          rotate: swapAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0deg', '180deg'],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <GlossyBubble color={nextBubble} diameter={diameter * 0.68} />
                </Animated.View>
                <Text style={styles.swapText}>SWAP 🔄</Text>
              </TouchableOpacity>

              <View style={[styles.cannonTurret, { transform: [{ rotate: cannonAngle }] }]}>
                <View style={styles.cannonPointer} />
                <GlossyBubble
                  color={activeBooster ? '#FFFFFF' : currentBubble}
                  diameter={diameter}
                  booster={activeBooster}
                />
              </View>

              <Animated.View
                style={[
                  styles.shotsCounter,
                  shotsLeft <= 5 && styles.shotsCounterUrgent,
                  { transform: [{ scale: pulseAnim }] },
                ]}
              >
                <Text
                  style={[
                    styles.shotsNumber,
                    shotsLeft <= 5 && styles.shotsNumberUrgent,
                  ]}
                >
                  {shotsLeft}
                </Text>
                <Text style={styles.shotsLabel}>SHOTS</Text>
              </Animated.View>
            </View>

            <AdMobBannerView style={styles.adBanner} />
          </View>
        </View>
      )}

      {/* ========================================================================= */}
      {/* MODALS                                                                    */}
      {/* ========================================================================= */}

      {/* 1. VICTORY MODAL */}
      <Modal visible={activeModal === 'win'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1F164D', '#110C2E']} style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {gameMode === 'challenge' ? 'CHALLENGE CLEARED! 🏆' : 'LEVEL COMPLETE! 🎉'}
            </Text>

            {gameMode === 'normal' && (
              <View style={styles.starsRow}>
                {[1, 2, 3].map((s) => (
                  <Text
                    key={s}
                    style={[
                      styles.starIcon,
                      s <= levelStarsAwarded ? styles.starEarned : styles.starDimmed,
                    ]}
                  >
                    ⭐
                  </Text>
                ))}
              </View>
            )}

            <View style={styles.modalScoreCard}>
              <Text style={styles.modalScoreLabel}>Score</Text>
              <Text style={styles.modalScoreValue}>{score.toLocaleString()}</Text>
            </View>

            {gameMode === 'challenge' && currentChallenge && (
              <View style={styles.challengeRewardBox}>
                <Text style={styles.challengeRewardTitle}>REWARDS WON:</Text>
                <Text style={styles.challengeRewardDesc}>
                  🪙 +{currentChallenge.rewardCoins} Coins & 1x {currentChallenge.rewardBooster.toUpperCase()} Booster!
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={styles.doubleRewardButton}
              onPress={handleDoubleWinCoins}
              activeOpacity={0.8}
            >
              <Text style={styles.doubleRewardText}>📺 Watch Ad for 2X Coins</Text>
            </TouchableOpacity>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalSecondaryButton}
                onPress={() => {
                  if (gameMode === 'challenge') {
                    setCurrentScreen('challenges');
                    setActiveModal('none');
                  } else {
                    startNormalLevel(level);
                  }
                }}
              >
                <Text style={styles.modalSecondaryText}>
                  {gameMode === 'challenge' ? 'Challenges' : '🔄 Replay'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalPrimaryButton}
                onPress={() => {
                  if (gameMode === 'challenge') {
                    setCurrentScreen('home');
                    setActiveModal('none');
                  } else {
                    startNormalLevel(level + 1);
                  }
                }}
              >
                <Text style={styles.modalPrimaryText}>
                  {gameMode === 'challenge' ? 'Home 🏠' : 'Next Level ➡️'}
                </Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>

      {/* 2. GAME OVER MODAL */}
      <Modal visible={activeModal === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#3D0B1E', '#1F0510']} style={styles.modalCard}>
            <Text style={styles.modalTitleGameOver}>GAME OVER 💥</Text>
            <Text style={styles.modalSubtitle}>Don't give up! Keep your streak alive.</Text>

            <TouchableOpacity
              style={styles.continueAdButton}
              onPress={handleContinueWithAd}
              activeOpacity={0.8}
            >
              <Text style={styles.continueAdText}>📺 Continue (+5 Shots Free)</Text>
            </TouchableOpacity>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalSecondaryButton}
                onPress={() => {
                  setActiveModal('none');
                  setCurrentScreen(gameMode === 'challenge' ? 'challenges' : 'home');
                }}
              >
                <Text style={styles.modalSecondaryText}>Exit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalPrimaryButton}
                onPress={() => {
                  if (gameMode === 'challenge' && currentChallenge) {
                    startChallenge(currentChallenge);
                  } else {
                    startNormalLevel(level);
                  }
                }}
              >
                <Text style={styles.modalPrimaryText}>🔄 Try Again</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>

      {/* 3. PAUSE MODAL */}
      <Modal visible={activeModal === 'pause'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1E1742', '#0F0B24']} style={styles.modalCard}>
            <Text style={styles.modalTitle}>PAUSED ⏸️</Text>

            <View style={styles.settingsToggles}>
              <TouchableOpacity
                style={styles.toggleRow}
                onPress={() => {
                  const val = !soundOn;
                  setSoundOn(val);
                  soundManager.setEnabled(val);
                  AsyncStorage.setItem(
                    STORAGE_KEYS.SETTINGS,
                    JSON.stringify({ sound: val, music: musicOn, haptics: hapticsOn })
                  );
                }}
              >
                <Text style={styles.toggleLabel}>Sound Effects</Text>
                <Text style={styles.toggleState}>{soundOn ? '🔊 ON' : '🔇 OFF'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toggleRow}
                onPress={() => {
                  const val = !musicOn;
                  setMusicOn(val);
                  soundManager.setMusicEnabled(val);
                  AsyncStorage.setItem(
                    STORAGE_KEYS.SETTINGS,
                    JSON.stringify({ sound: soundOn, music: val, haptics: hapticsOn })
                  );
                }}
              >
                <Text style={styles.toggleLabel}>Soft Music</Text>
                <Text style={styles.toggleState}>{musicOn ? '🎵 ON' : '🔇 OFF'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toggleRow}
                onPress={() => {
                  const val = !hapticsOn;
                  setHapticsOn(val);
                  soundManager.setHapticsEnabled(val);
                  AsyncStorage.setItem(
                    STORAGE_KEYS.SETTINGS,
                    JSON.stringify({ sound: soundOn, music: musicOn, haptics: val })
                  );
                }}
              >
                <Text style={styles.toggleLabel}>Vibration / Haptics</Text>
                <Text style={styles.toggleState}>{hapticsOn ? '📳 ON' : '🔕 OFF'}</Text>
              </TouchableOpacity>
            </View>

            {/* Premium Gradient Continue Button */}
            <TouchableOpacity
              style={styles.pauseResumeButton}
              onPress={() => {
                soundManager.playWhoosh();
                setActiveModal('none');
              }}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={['#00E676', '#00B0FF']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.pauseResumeGradient}
              >
                <Text style={styles.pauseResumeText}>▶️ CONTINUE GAME</Text>
              </LinearGradient>
            </TouchableOpacity>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalSecondaryButton}
                onPress={() => {
                  soundManager.playWhoosh();
                  setActiveModal('none');
                  if (gameMode === 'challenge' && currentChallenge) {
                    startChallenge(currentChallenge);
                  } else {
                    startNormalLevel(level);
                  }
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.modalSecondaryText}>🔄 Restart</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSecondaryButton}
                onPress={() => {
                  soundManager.playWhoosh();
                  setActiveModal('none');
                  setCurrentScreen('home');
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.modalSecondaryText}>🏠 Main Menu</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>

      {/* 4. GOOGLE ADMOB TEST / SIMULATED AD MODAL */}
      <Modal visible={Boolean(simulatedAd)} transparent animationType="fade">
        <View style={styles.adModalBackdrop}>
          <LinearGradient colors={['#10152B', '#080A14']} style={styles.adModalCard}>
            {/* Ad Header */}
            <View style={styles.adHeader}>
              <View style={styles.adBadgeRow}>
                <View style={styles.adBadge}>
                  <Text style={styles.adBadgeText}>Ad</Text>
                </View>
                <Text style={styles.adPlatformText}>Google AdMob • Test Mode</Text>
              </View>
              {adCountdown > 0 ? (
                <View style={styles.adCountdownPill}>
                  <Text style={styles.adCountdownText}>Skip in {adCountdown}s</Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.adCloseButton}
                  onPress={handleCloseSimulatedAd}
                >
                  <Text style={styles.adCloseButtonText}>✕ Close Ad</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Ad Body */}
            <View style={styles.adBody}>
              <View style={styles.adIconContainer}>
                <Text style={styles.adMainIcon}>
                  {simulatedAd?.type === 'rewarded' ? '🎁' : '📢'}
                </Text>
              </View>
              <Text style={styles.adTitle}>
                {simulatedAd?.type === 'rewarded'
                  ? 'Rewarded Video Ad'
                  : 'Interstitial Full-Screen Ad'}
              </Text>
              <Text style={styles.adSubtitle}>
                {simulatedAd?.adContext ? `${simulatedAd.adContext}` : 'Bubble Shooter Pop Galaxy'}
              </Text>
              <View style={styles.adCalloutBox}>
                <Text style={styles.adCalloutText}>
                  {simulatedAd?.type === 'rewarded'
                    ? '✨ Watch full ad to earn extra boosters & double coin rewards!'
                    : '🎮 Running in Expo Go mode. In Google Play release APK, real AdMob full-screen video/display ad will render here.'}
                </Text>
              </View>
            </View>

            {/* Ad Bottom Actions */}
            <View style={styles.adBottomBar}>
              {adCountdown === 0 ? (
                <TouchableOpacity
                  style={styles.adClaimButton}
                  onPress={handleCloseSimulatedAd}
                >
                  <Text style={styles.adClaimButtonText}>
                    {simulatedAd?.type === 'rewarded' ? 'CLAIM REWARD & RETURN' : 'CONTINUE GAME ➡️'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.adWaitText}>
                  Please wait {adCountdown}s to {simulatedAd?.type === 'rewarded' ? 'claim reward' : 'skip'}...
                </Text>
              )}
            </View>
          </LinearGradient>
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <BubbleShooterApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#080517',
  },
  // Home Screen Styles
  homeContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  homeTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  profileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 8,
  },
  profileAvatar: {
    fontSize: 20,
  },
  profileTitle: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '900',
  },
  profileSubtitle: {
    color: '#B6ABEA',
    fontSize: 10,
    fontWeight: '600',
  },
  homeCurrencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  homeFloatingArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
    pointerEvents: 'none',
  },
  floatingBubbleItem: {
    position: 'absolute',
    opacity: 0.85,
  },
  homeHeroSection: {
    alignItems: 'center',
    zIndex: 1,
    marginVertical: 10,
  },
  logoBadgeContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoTitleMain: {
    color: '#00E5FF',
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: 3,
    textShadowColor: 'rgba(0, 229, 255, 0.75)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
  },
  logoTitleSub: {
    color: '#FF2E93',
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: 4,
    marginTop: -8,
    textShadowColor: 'rgba(255, 46, 147, 0.75)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
  },
  popJourneyPill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 6,
  },
  popJourneyText: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 2,
  },
  bigPlayButton: {
    width: 220,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    shadowColor: '#00E676',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 16,
    elevation: 10,
  },
  bigPlayGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigPlayIcon: {
    color: '#FFF',
    fontSize: 18,
    display: 'none',
  },
  bigPlayText: {
    color: '#062B15',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  bigPlaySub: {
    color: '#062B15',
    fontSize: 11,
    fontWeight: '800',
    opacity: 0.8,
  },
  homeCardsContainer: {
    gap: 12,
    zIndex: 1,
    marginVertical: 10,
  },
  modeCardChallenge: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 0, 85, 0.45)',
  },
  modeCardLevels: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(115, 82, 255, 0.45)',
  },
  modeCardGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 14,
  },
  modeCardIcon: {
    fontSize: 32,
  },
  modeCardContent: {
    flex: 1,
  },
  modeCardTitle: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  modeCardSub: {
    color: '#D1C4E9',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  modeCardArrow: {
    color: '#FFF',
    fontSize: 20,
    fontWeight: '900',
  },
  homeBottomDock: {
    flexDirection: 'row',
    backgroundColor: 'rgba(17, 10, 48, 0.85)',
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 8,
    justifyContent: 'space-around',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  dockTab: {
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  dockTabActive: {
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  dockTabIcon: {
    fontSize: 18,
  },
  dockTabText: {
    color: '#8980B2',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  dockTabTextActive: {
    color: '#00E5FF',
    fontSize: 10,
    fontWeight: '800',
    marginTop: 2,
  },
  // Common Screen Wrapper
  screenContainer: {
    flex: 1,
    paddingHorizontal: 16,
  },
  screenHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  backButton: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
  },
  backButtonText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '800',
  },
  screenTitle: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
  },
  challengesSubtitle: {
    color: '#B6ABEA',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 14,
  },
  challengesList: {
    gap: 14,
    paddingBottom: 24,
  },
  challengeCard: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  challengeCardGradient: {
    padding: 16,
  },
  challengeHeader: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  challengeEmoji: {
    fontSize: 34,
  },
  challengeInfo: {
    flex: 1,
  },
  challengeTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  challengeTitle: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '900',
  },
  diffBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  diffHard: { backgroundColor: '#FF8F00' },
  diffComplicated: { backgroundColor: '#7928CA' },
  diffExtreme: { backgroundColor: '#FF0055' },
  diffBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '900',
  },
  challengeDesc: {
    color: '#B6ABEA',
    fontSize: 12,
    marginTop: 2,
  },
  challengeMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginVertical: 12,
  },
  challengeMetaText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '700',
  },
  challengeRewardText: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '900',
  },
  challengePlayButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  challengePlayGradient: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  challengePlayText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  challengeTimerBadge: {
    backgroundColor: '#FF0055',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  challengeTimerText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '900',
  },
  challengeRewardBox: {
    backgroundColor: 'rgba(255,215,0,0.15)',
    borderWidth: 1,
    borderColor: '#FFD700',
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    marginVertical: 10,
    width: '100%',
  },
  challengeRewardTitle: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  challengeRewardDesc: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 4,
  },
  // Level Map Grid
  levelGridScroll: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    paddingBottom: 24,
  },
  levelMapCell: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  // Settings Screen
  settingsCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  settingsInfoSection: {
    marginTop: 24,
    alignItems: 'center',
  },
  settingsInfoTitle: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '800',
  },
  settingsInfoSub: {
    color: '#8980B2',
    fontSize: 11,
    marginTop: 4,
  },
  // Game View Wrapper
  gameViewWrapper: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelBadge: {
    backgroundColor: '#302170',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#7352FF',
  },
  levelBadgeText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  scoreLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  scoreValue: {
    color: '#FFF',
    fontSize: 22,
    fontWeight: '900',
  },
  feverContainer: {
    width: 90,
    height: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 5,
    marginTop: 3,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
  },
  feverFill: {
    height: '100%',
    backgroundColor: '#FF9100',
    borderRadius: 5,
  },
  feverActiveGlow: {
    backgroundColor: '#FFD700',
  },
  feverText: {
    position: 'absolute',
    alignSelf: 'center',
    color: '#FFF',
    fontSize: 8,
    fontWeight: '900',
  },
  coinsBadge: {
    backgroundColor: '#23184A',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FFD700',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  coinsText: {
    color: '#FFD700',
    fontWeight: '800',
    fontSize: 12,
  },
  plusSign: {
    color: '#00E676',
    fontWeight: '900',
    fontSize: 14,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonText: {
    fontSize: 16,
  },
  arena: {
    position: 'relative',
    width: '100%',
    overflow: 'hidden',
  },
  bubblePosition: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dangerDashes: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: 'rgba(255, 46, 85, 0.55)',
  },
  dangerLabel: {
    color: 'rgba(255, 46, 85, 0.85)',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    backgroundColor: 'rgba(8, 5, 23, 0.85)',
    paddingHorizontal: 8,
  },
  flyingBubble: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99,
  },
  popBurst: {
    position: 'absolute',
    zIndex: 80,
  },
  fallingBubbleItem: {
    position: 'absolute',
    zIndex: 70,
  },
  floatingScore: {
    position: 'absolute',
    zIndex: 85,
  },
  floatingScoreText: {
    color: '#FFD700',
    fontSize: 16,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 3,
  },
  bucketsRow: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 32,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(16, 11, 40, 0.75)',
  },
  bucket: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.06)',
  },
  bucketText: {
    color: '#A59AC8',
    fontSize: 11,
    fontWeight: '800',
  },
  bottomDeck: {
    backgroundColor: '#0A061C',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    paddingTop: 8,
  },
  boostersTray: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 6,
  },
  boosterButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1C153D',
    borderWidth: 1.5,
    borderColor: '#4D3A9C',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  boosterButtonActive: {
    borderColor: '#FFD700',
    backgroundColor: '#35226E',
  },
  boosterIcon: {
    fontSize: 20,
  },
  boosterCountBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    backgroundColor: '#FF2E55',
    borderRadius: 9,
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boosterCountText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '900',
  },
  cannonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  swapBubbleButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  swapMiniBubble: {
    marginBottom: 2,
  },
  swapText: {
    color: '#B6ABEA',
    fontSize: 10,
    fontWeight: '800',
  },
  cannonTurret: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  cannonPointer: {
    position: 'absolute',
    top: -10,
    width: 4,
    height: 10,
    backgroundColor: '#FFF',
    borderRadius: 2,
  },
  shotsCounter: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  shotsCounterUrgent: {
    borderColor: '#FF2E55',
    backgroundColor: 'rgba(255,46,85,0.2)',
  },
  shotsNumber: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '900',
  },
  shotsNumberUrgent: {
    color: '#FF2E55',
  },
  shotsLabel: {
    color: '#B6ABEA',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  adBanner: {
    marginTop: 4,
    alignSelf: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  modalTitle: {
    color: '#FFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  modalTitleGameOver: {
    color: '#FF3B66',
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 4,
  },
  modalSubtitle: {
    color: '#B6ABEA',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 14,
  },
  starIcon: {
    fontSize: 34,
  },
  starEarned: {
    opacity: 1,
  },
  starDimmed: {
    opacity: 0.25,
  },
  modalScoreCard: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 16,
    paddingHorizontal: 28,
    paddingVertical: 10,
    alignItems: 'center',
    marginVertical: 10,
    width: '100%',
  },
  modalScoreLabel: {
    color: '#8980B2',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  modalScoreValue: {
    color: '#FFD700',
    fontSize: 26,
    fontWeight: '900',
  },
  doubleRewardButton: {
    backgroundColor: '#FF8F00',
    width: '100%',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    marginVertical: 8,
  },
  doubleRewardText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '800',
  },
  continueAdButton: {
    backgroundColor: '#00C853',
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginVertical: 12,
  },
  continueAdText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '900',
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 8,
  },
  modalPrimaryButton: {
    flex: 1,
    backgroundColor: '#6200EA',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  modalPrimaryText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '800',
  },
  modalSecondaryButton: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  modalSecondaryText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  settingsToggles: {
    width: '100%',
    marginVertical: 16,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  toggleLabel: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
  toggleState: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '800',
  },
  levelCellUnlocked: {
    backgroundColor: '#271D57',
    borderColor: '#6C4DFF',
  },
  levelCellLocked: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderColor: 'rgba(255,255,255,0.08)',
  },
  levelCellCurrent: {
    borderColor: '#FFD700',
    backgroundColor: '#3F2582',
  },
  levelCellNumber: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '900',
  },
  levelCellStars: {
    fontSize: 8,
    marginTop: 2,
  },
  rewardShopItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    padding: 14,
    borderRadius: 16,
    width: '100%',
    marginVertical: 6,
  },
  rewardShopIcon: {
    fontSize: 28,
    marginRight: 12,
  },
  rewardShopDetails: {
    flex: 1,
  },
  rewardShopTitle: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '800',
  },
  rewardShopSub: {
    color: '#8980B2',
    fontSize: 11,
  },
  rewardShopAction: {
    color: '#00E676',
    fontWeight: '900',
    fontSize: 13,
  },
  adModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  adModalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 25,
  },
  adHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  adBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  adBadge: {
    backgroundColor: '#FBBC04',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  adBadgeText: {
    color: '#000',
    fontSize: 11,
    fontWeight: '900',
  },
  adPlatformText: {
    color: '#9E9E9E',
    fontSize: 12,
    fontWeight: '600',
  },
  adCountdownPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  adCountdownText: {
    color: '#FFD54F',
    fontSize: 12,
    fontWeight: '700',
  },
  adCloseButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  adCloseButtonText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  adBody: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  adIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  adMainIcon: {
    fontSize: 38,
  },
  adTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  adSubtitle: {
    color: '#4285F4',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 18,
  },
  adCalloutBox: {
    backgroundColor: 'rgba(66, 133, 244, 0.12)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(66, 133, 244, 0.3)',
    width: '100%',
  },
  adCalloutText: {
    color: '#D1E3FF',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  adBottomBar: {
    marginTop: 20,
    alignItems: 'center',
  },
  adClaimButton: {
    backgroundColor: '#00E676',
    width: '100%',
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: '#00E676',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  adClaimButtonText: {
    color: '#000',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  adWaitText: {
    color: '#8980B2',
    fontSize: 13,
    fontWeight: '600',
  },
  pauseResumeButton: {
    width: '100%',
    marginVertical: 14,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#00E676',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  pauseResumeGradient: {
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  pauseResumeText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
