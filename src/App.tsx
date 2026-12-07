import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Flame,
  Volume2,
  VolumeX,
  Music2,
  QrCode,
  Sparkles,
  Zap,
  RotateCcw,
  Home,
  Wind,
  Trophy,
  Gamepad2,
} from 'lucide-react';
import {
  CHARACTERS,
  CharacterId,
  FamilyCardSettings,
  loadCardSettingsFromUrl,
  MusicMode,
} from './types';
import { DEFAULT_GAME_TUNING, GameTuningConfig } from './config/gameConfig';
import { musicEngine } from './audio/MusicEngine';
import { GameCanvas, HudSnapshot, VictoryStats } from './components/GameCanvas';
import { CharacterAvatar } from './components/CharacterAvatar';
import { MusicGuideModal } from './components/MusicGuideModal';
import { CardQrModal } from './components/CardQrModal';
import { TouchControls } from './components/TouchControls';

type ScreenState = 'title' | 'playing' | 'victory';

const CHARACTER_ORDER: CharacterId[] = ['angelic', 'laser', 'frenzy'];

function getMusicBadgeInfo(mode: MusicMode): {
  label: string;
  bpm: string;
  style: string;
  intense: boolean;
} {
  switch (mode) {
    case 'angelic':
      return {
        label: 'CATHEDRAL CHOIR & ORGAN',
        bpm: '114 BPM',
        style: 'border-yellow-300/80 bg-yellow-500/25 text-yellow-100 shadow-yellow-400/30',
        intense: true,
      };
    case 'angelic_tier3':
      return {
        label: '★ ULTIMATE MEGA-CHOIR & ORGAN ★',
        bpm: '126 BPM',
        style: 'border-yellow-200 bg-yellow-400/35 text-yellow-50 shadow-yellow-300/40',
        intense: true,
      };
    case 'laser':
      return {
        label: 'DROP-D NU-METAL RIFF',
        bpm: '116 BPM',
        style: 'border-rose-400/80 bg-rose-500/25 text-rose-100 shadow-rose-500/30',
        intense: true,
      };
    case 'laser_tier3':
      return {
        label: '★ ULTIMATE DROP-C NU-METAL ★',
        bpm: '128 BPM',
        style: 'border-rose-200 bg-rose-500/35 text-rose-50 shadow-rose-400/40',
        intense: true,
      };
    case 'frenzy':
      return {
        label: '212 BPM THRASH METAL!',
        bpm: '212 BPM',
        style: 'border-orange-400/80 bg-orange-600/30 text-orange-100 shadow-orange-500/30',
        intense: true,
      };
    case 'frenzy_tier3':
      return {
        label: '★ 236 BPM HYPER-THRASH FINALE ★',
        bpm: '236 BPM',
        style: 'border-red-300 bg-red-600/40 text-red-50 shadow-red-500/40',
        intense: true,
      };
    default:
      return {
        label: 'Sleigh Bell Music Box',
        bpm: '124 BPM',
        style: 'border-amber-200/25 bg-black/50 text-amber-100/90 shadow-black/20',
        intense: false,
      };
  }
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export function App() {
  const [screen, setScreen] = useState<ScreenState>('title');
  const [characterId, setCharacterId] = useState<CharacterId>('angelic');
  const [cardSettings, setCardSettings] = useState<FamilyCardSettings>(() =>
    loadCardSettingsFromUrl()
  );
  const [gameTuning, setGameTuning] = useState<GameTuningConfig>(DEFAULT_GAME_TUNING);
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() => detectTouchDevice());
  const [isMuted, setIsMuted] = useState(false);
  const [showMusicGuide, setShowMusicGuide] = useState(false);
  const [showQrStudio, setShowQrStudio] = useState(false);
  const [runSeed, setRunSeed] = useState(1);
  const [victoryStats, setVictoryStats] = useState<VictoryStats | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    litCount: 1,
    totalCandles: 10,
    spirit: 75,
    specialPhase: 'idle',
    specialRemaining: 0,
    specialDuration: DEFAULT_GAME_TUNING.specialDurationSec,
    windupRemaining: 0,
    windupDuration: DEFAULT_GAME_TUNING.specialWindupSec,
    specialsUsed: 0,
    maxSpecialUses: DEFAULT_GAME_TUNING.maxSpecialUses,
    isCurrentSpecialUltimate: false,
    dashReady: true,
    elapsedSec: 0,
    banishedCount: 0,
    musicMode: 'sleighbells',
  });

  const touchMoveRef = useRef({ x: 0, y: 0 });
  const triggerSpecialRef = useRef(false);
  const triggerDashRef = useRef(false);

  const handleHudUpdate = useCallback((next: HudSnapshot) => {
    setHud(next);
  }, []);

  const handleVictory = useCallback((stats: VictoryStats) => {
    setVictoryStats(stats);
    setScreen('victory');
  }, []);

  const startGame = (selectedChar?: CharacterId) => {
    const hero = selectedChar ?? characterId;
    setCharacterId(hero);
    setVictoryStats(null);
    setRunSeed((s) => s + 1);
    setScreen('playing');
    musicEngine.unlock();
    musicEngine.start('sleighbells', 0.3);
  };

  const returnToTitle = () => {
    setScreen('title');
    musicEngine.stop(0.25);
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    musicEngine.setMuted(next);
  };

  useEffect(() => {
    return () => {
      musicEngine.stop(0.1);
    };
  }, []);

  const activeChar = CHARACTERS[characterId];
  const musicBadge = getMusicBadgeInfo(hud.musicMode);
  const isModalOpen = showMusicGuide || showQrStudio;
  const usesLeft = Math.max(0, hud.maxSpecialUses - hud.specialsUsed);
  const nextIsUltimate = hud.specialsUsed === hud.maxSpecialUses - 1;
  const spiritReady = hud.spirit >= 100 && hud.specialPhase === 'idle' && usesLeft > 0;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#120d17] text-amber-50">
      {/* Full-Viewport Interactive Cozy Parlor Canvas */}
      <GameCanvas
        key={`${characterId}-${runSeed}`}
        characterId={characterId}
        cardSettings={cardSettings}
        gameTuning={gameTuning}
        isPlaying={screen === 'playing'}
        isPaused={isModalOpen}
        onHudUpdate={handleHudUpdate}
        onVictory={handleVictory}
        touchMoveRef={touchMoveRef}
        triggerSpecialRef={triggerSpecialRef}
        triggerDashRef={triggerDashRef}
      />

      {/* ================================================================= */}
      {/* IN-GAME HUD                                                       */}
      {/* ================================================================= */}
      {screen === 'playing' && (
        <>
          {/* Top Bar */}
          <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
            {/* Left: Candle Counter & Home */}
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                onClick={returnToTitle}
                title="Back to Family Card Menu"
                className="flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-200/20 bg-black/55 text-amber-100/80 backdrop-blur-md transition hover:bg-black/75 hover:text-white"
              >
                <Home className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2.5 rounded-2xl border border-amber-200/25 bg-black/60 px-3.5 py-2 backdrop-blur-md">
                <Flame className="h-4 w-4 text-amber-400" />
                <div className="flex flex-col">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono-tech text-sm font-bold text-amber-200">
                      {hud.litCount}/{hud.totalCandles}
                    </span>
                    <span className="text-[11px] font-semibold text-amber-100/70">Candles Lit</span>
                  </div>
                  <div className="mt-1 flex gap-1">
                    {Array.from({ length: hud.totalCandles }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`h-1.5 w-2.5 rounded-full transition-all ${
                          idx < hud.litCount
                            ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]'
                            : 'bg-white/15'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Center: LIVE MUSIC GENRE & BLENDING TICKER */}
            <div
              className={`pointer-events-auto flex items-center gap-2.5 rounded-full border px-4 py-2 shadow-lg backdrop-blur-md transition-all duration-300 ${
                musicBadge.style
              } ${musicBadge.intense ? 'scale-105' : ''}`}
            >
              <div className="flex h-4 items-end gap-[2.5px]">
                <span className="h-full w-[3px] origin-bottom rounded-full bg-current animate-eq-1" />
                <span className="h-full w-[3px] origin-bottom rounded-full bg-current animate-eq-2" />
                <span className="h-full w-[3px] origin-bottom rounded-full bg-current animate-eq-3" />
                <span className="h-full w-[3px] origin-bottom rounded-full bg-current animate-eq-4" />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold tracking-wide">
                  {hud.specialPhase === 'windup'
                    ? `BLENDING → ${musicBadge.label}`
                    : musicBadge.label}
                </span>
                <span className="hidden rounded-full bg-black/30 px-2 py-0.5 font-mono-tech text-[10px] opacity-80 sm:inline">
                  {musicBadge.bpm}
                </span>
              </div>
            </div>

            {/* Right: Touchpad Toggle, MP3 Mixer, Mute */}
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                onClick={() => setShowTouchControls((v) => !v)}
                title="Toggle On-Screen Touch Controls"
                className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-bold backdrop-blur-md transition ${
                  showTouchControls
                    ? 'border-emerald-300/60 bg-emerald-500/25 text-emerald-100'
                    : 'border-amber-200/25 bg-black/55 text-amber-100/80 hover:bg-black/75'
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Touch UI</span>
              </button>
              <button
                onClick={() => setShowMusicGuide(true)}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-200/25 bg-black/55 px-3 py-2 text-xs font-bold text-amber-100 backdrop-blur-md transition hover:border-amber-300/50 hover:bg-black/75"
              >
                <Music2 className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden sm:inline">MP3 Mixer</span>
              </button>
              <button
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-200/25 bg-black/55 text-amber-100 backdrop-blur-md transition hover:bg-black/75"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-amber-300" />
                )}
              </button>
            </div>
          </div>

          {/* Bottom Center Desktop Ability & 3-Use Charge Bar */}
          <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 hidden justify-center px-4 sm:flex">
            <div className="pointer-events-auto flex items-center gap-4 rounded-3xl border border-amber-200/20 bg-black/70 px-5 py-2.5 shadow-2xl backdrop-blur-md">
              {/* Hero Badge + 3-Use Pips */}
              <div className="flex items-center gap-2.5">
                <CharacterAvatar id={characterId} size={44} />
                <div>
                  <div className="text-xs font-extrabold text-amber-50">
                    {cardSettings.characterNames[characterId]}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    {Array.from({ length: hud.maxSpecialUses }).map((_, idx) => {
                      const spent = idx < hud.specialsUsed;
                      const isUltPip = idx === hud.maxSpecialUses - 1;
                      return (
                        <span
                          key={idx}
                          title={isUltPip ? '3rd Use: ULTIMATE (Lights All Candles!)' : `Use ${idx + 1}`}
                          className={`inline-flex h-4 items-center justify-center rounded-full px-1.5 font-mono-tech text-[9px] font-black transition ${
                            spent
                              ? 'bg-white/10 text-white/30 line-through'
                              : isUltPip
                              ? 'bg-gradient-to-r from-yellow-300 to-rose-400 text-stone-950 shadow-[0_0_8px_rgba(253,224,71,0.7)]'
                              : 'bg-amber-300/85 text-stone-950'
                          }`}
                        >
                          {isUltPip ? '3★' : idx + 1}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="h-9 w-px bg-white/15" />

              {/* Spirit Meter / 2s Wind-Up / Special Trigger Button */}
              <button
                onClick={() => {
                  triggerSpecialRef.current = true;
                }}
                disabled={!spiritReady}
                className={`relative flex min-w-[270px] items-center justify-between gap-3 overflow-hidden rounded-2xl border px-4 py-2 text-left transition ${
                  hud.specialPhase === 'windup'
                    ? 'animate-pulse border-yellow-300 bg-yellow-400/25 text-yellow-100'
                    : hud.specialPhase === 'active'
                    ? 'border-amber-300 bg-amber-400/25 text-amber-100'
                    : spiritReady
                    ? nextIsUltimate
                      ? 'animate-pulse cursor-pointer border-yellow-200 bg-gradient-to-r from-yellow-300 via-orange-400 to-rose-500 text-stone-950 shadow-lg shadow-rose-500/35 hover:brightness-110'
                      : 'animate-pulse cursor-pointer border-amber-300 bg-gradient-to-r from-amber-400 to-orange-500 text-stone-950 shadow-lg shadow-amber-500/30 hover:brightness-110'
                    : 'border-white/15 bg-white/5 text-amber-100/80'
                }`}
              >
                {!spiritReady && (
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 transition-all duration-100"
                    style={{
                      width: `${
                        hud.specialPhase === 'windup'
                          ? (1 - hud.windupRemaining / Math.max(0.1, hud.windupDuration)) * 100
                          : hud.specialPhase === 'active'
                          ? (hud.specialRemaining / Math.max(0.1, hud.specialDuration)) * 100
                          : usesLeft === 0
                          ? 0
                          : hud.spirit
                      }%`,
                      backgroundColor:
                        hud.specialPhase === 'windup'
                          ? 'rgba(253, 224, 71, 0.4)'
                          : hud.specialPhase === 'active'
                          ? 'rgba(251, 191, 36, 0.35)'
                          : 'rgba(251, 191, 36, 0.22)',
                    }}
                  />
                )}
                <div className="relative z-10 flex items-center gap-2">
                  {nextIsUltimate && spiritReady ? (
                    <Sparkles className="h-4 w-4" />
                  ) : (
                    <Zap className="h-4 w-4" />
                  )}
                  <span className="text-xs font-extrabold uppercase tracking-wide">
                    {hud.specialPhase === 'windup'
                      ? `BUILDING MOMENTUM (${hud.windupRemaining.toFixed(1)}s)...`
                      : hud.specialPhase === 'active'
                      ? `${hud.isCurrentSpecialUltimate ? '★ ULTIMATE ' : ''}${activeChar.abilityName} (${hud.specialRemaining.toFixed(1)}s)`
                      : usesLeft === 0
                      ? 'All 3 Specials Used!'
                      : spiritReady
                      ? nextIsUltimate
                        ? `SPACE: 3RD ULTIMATE ${activeChar.abilityName}!`
                        : `SPACE / CLICK: ${activeChar.abilityName} (${hud.specialsUsed + 1}/3)`
                      : `Charging ${activeChar.abilityName}...`}
                  </span>
                </div>
                <span className="relative z-10 font-mono-tech text-xs font-bold">
                  {hud.specialPhase === 'windup'
                    ? 'FADE'
                    : hud.specialPhase === 'active'
                    ? 'LIVE'
                    : usesLeft === 0
                    ? '0/3'
                    : `${Math.floor(hud.spirit)}%`}
                </span>
              </button>

              {/* Controls Hint */}
              <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-100/70">
                <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-mono-tech text-[10px] text-amber-100">
                  WASD
                </span>
                <button
                  onClick={() => {
                    triggerDashRef.current = true;
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono-tech text-[10px] transition ${
                    hud.dashReady
                      ? 'border-sky-300/40 bg-sky-400/20 text-sky-100'
                      : 'border-white/10 bg-white/5 text-white/40'
                  }`}
                >
                  <Wind className="h-3 w-3" /> SHIFT Dash
                </button>
              </div>
            </div>
          </div>

          {/* On-Screen Touch Controls (Auto on touch devices + toggleable anytime!) */}
          <TouchControls
            visible={showTouchControls}
            characterId={characterId}
            spirit={hud.spirit}
            specialPhase={hud.specialPhase}
            windupRemaining={hud.windupRemaining}
            specialsUsed={hud.specialsUsed}
            maxSpecialUses={hud.maxSpecialUses}
            dashReady={hud.dashReady}
            touchMoveRef={touchMoveRef}
            triggerSpecialRef={triggerSpecialRef}
            triggerDashRef={triggerDashRef}
          />
        </>
      )}

      {/* ================================================================= */}
      {/* TITLE SCREEN: INTERACTIVE FAMILY CHRISTMAS CARD                   */}
      {/* ================================================================= */}
      {screen === 'title' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#120d17]/65 p-3 sm:p-6 backdrop-blur-[4px]">
          <div className="custom-scroll relative max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-[32px] border border-amber-300/30 bg-gradient-to-b from-[#23182e]/95 via-[#1c1324]/95 to-[#17101f]/95 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.7)] sm:p-8">
            {/* Top Utility Row */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-amber-400/15 px-3.5 py-1 text-xs font-bold text-amber-200">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                Interactive Christmas Card from {cardSettings.familyName}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowMusicGuide(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/10 px-3.5 py-1.5 text-xs font-bold text-amber-100 transition hover:bg-amber-400/20"
                >
                  <Music2 className="h-3.5 w-3.5 text-amber-300" />
                  MP3 Mixer &amp; Timings
                </button>
                <button
                  onClick={() => setShowQrStudio(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/35 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/25"
                >
                  <QrCode className="h-3.5 w-3.5 text-emerald-300" />
                  Card QR Studio
                </button>
              </div>
            </div>

            {/* Hero Title */}
            <div className="mb-6 text-center">
              <h1 className="font-serif-festive text-4xl font-black tracking-tight text-amber-50 drop-shadow sm:text-5xl">
                Candlelight Chaos
              </h1>
              <p className="mx-auto mt-2 max-w-2xl text-sm text-amber-100/80 sm:text-base">
                Light all <strong>10 Christmas candles</strong> ({gameTuning.candleLightTimeSec}s to light) before
                Snuff-Critters blow them out ({gameTuning.candleSnuffTimeSec}s to snuff)! Trigger each hero’s
                musical special up to <strong>3 times</strong> — the{' '}
                <span className="font-bold text-amber-300">3rd trigger unleashes an all-candle Ultimate!</span>
              </p>
            </div>

            {/* Family Character Roster Selection */}
            <div className="mb-6 grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {CHARACTER_ORDER.map((id) => {
                const cfg = CHARACTERS[id];
                const selected = characterId === id;
                const displayName = cardSettings.characterNames[id];
                return (
                  <button
                    key={id}
                    onClick={() => setCharacterId(id)}
                    className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                      selected
                        ? 'scale-[1.01] border-amber-300 bg-gradient-to-b from-amber-400/20 to-white/[0.06] shadow-xl shadow-amber-500/15 ring-2 ring-amber-300/50'
                        : 'border-white/15 bg-white/[0.04] hover:border-amber-200/40 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div>
                      <div className="mb-3 flex items-center gap-3">
                        <CharacterAvatar id={id} size={62} />
                        <div>
                          <div className="font-serif-festive text-xl font-extrabold text-white">
                            {displayName}
                          </div>
                          <div className="text-xs font-semibold text-amber-200/75">{cfg.roleTitle}</div>
                        </div>
                      </div>

                      <div
                        className={`mb-2 inline-flex items-center gap-1.5 rounded-xl border bg-gradient-to-r px-2.5 py-1 text-xs font-extrabold ${cfg.badgeBg}`}
                      >
                        <Zap className="h-3.5 w-3.5" />
                        {cfg.abilityName} (×3)
                      </div>

                      <p className="text-xs leading-relaxed text-amber-50/85">{cfg.abilityShortDesc}</p>

                      <div className="mt-2 rounded-xl border border-amber-300/20 bg-black/30 p-2 text-[11px] leading-snug text-amber-200/90">
                        <strong className="text-amber-300">★ 3rd Use:</strong>{' '}
                        {cfg.ultimateShortDesc.replace(/^3rd Trigger:\s*/i, '')}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
                        <Music2 className="h-3.5 w-3.5" />
                        {cfg.musicLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Primary Play CTA */}
            <div className="flex flex-col items-center gap-2.5">
              <button
                onClick={() => startGame()}
                className="group inline-flex w-full max-w-md items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 px-8 py-4 text-base font-black text-stone-950 shadow-xl shadow-amber-500/25 transition hover:scale-[1.02] hover:brightness-105 active:scale-[0.99]"
              >
                <Flame className="h-5 w-5 fill-stone-950 transition group-hover:scale-110" />
                Play as {cardSettings.characterNames[characterId]} — Turn Sound UP!
              </button>
              <p className="text-center text-xs text-amber-100/60">
                Play with <strong className="text-amber-200">WASD + SPACE</strong> or{' '}
                <strong className="text-amber-200">Touch Screen</strong> •{' '}
                <strong className="text-amber-200">SHIFT</strong> to Dash •{' '}
                <strong className="text-amber-200">{gameTuning.specialWindupSec}s</strong> music blend wind-up!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VICTORY SCREEN: FESTIVE GREETING CARD REVEAL                      */}
      {/* ================================================================= */}
      {screen === 'victory' && victoryStats && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-xl overflow-hidden rounded-[32px] border-4 border-[#d4a359] bg-[#fffaf0] p-6 text-center text-[#2b1810] shadow-2xl sm:p-8">
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-red-800/10 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-red-900">
              <Trophy className="h-3.5 w-3.5 text-amber-600" />{' '}
              {victoryStats.wonWithUltimate ? 'Ultimate Finale Victory!' : 'All 10 Candles Lit!'}
            </div>

            <h2 className="font-serif-festive text-3xl font-black text-[#7f1d1d] sm:text-4xl">
              {cardSettings.greetingHeadline}
            </h2>

            <div className="my-4 flex justify-center">
              <CharacterAvatar id={victoryStats.characterId} size={86} />
            </div>

            <p className="mx-auto max-w-md text-sm leading-relaxed text-[#4a3125] sm:text-base">
              “{cardSettings.greetingMessage}”
            </p>
            <div className="mt-2 font-serif-festive text-lg font-bold text-[#14532d]">
              — {cardSettings.familyName}, {cardSettings.year}
            </div>

            {/* Run Stats */}
            <div className="my-5 grid grid-cols-3 gap-2.5 rounded-2xl border border-[#d4a359]/40 bg-[#f6ebd4]/70 p-3">
              <div>
                <div className="font-mono-tech text-lg font-extrabold text-[#7f1d1d]">
                  {victoryStats.elapsedSec.toFixed(1)}s
                </div>
                <div className="text-[11px] font-bold text-[#5c3d2e]">Time</div>
              </div>
              <div>
                <div className="font-mono-tech text-lg font-extrabold text-[#7f1d1d]">
                  {victoryStats.banishedCount}
                </div>
                <div className="text-[11px] font-bold text-[#5c3d2e]">Critters Zapped</div>
              </div>
              <div>
                <div className="font-mono-tech text-lg font-extrabold text-[#7f1d1d]">
                  {victoryStats.specialsUsed}/{gameTuning.maxSpecialUses}
                </div>
                <div className="text-[11px] font-bold text-[#5c3d2e]">Specials Used</div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                onClick={() => startGame()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#7f1d1d] px-5 py-3 text-sm font-extrabold text-amber-50 transition hover:bg-[#991b1b]"
              >
                <RotateCcw className="h-4 w-4" /> Play Again
              </button>
              <button
                onClick={returnToTitle}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-[#7f1d1d]/30 bg-white px-5 py-3 text-sm font-extrabold text-[#7f1d1d] transition hover:bg-amber-50"
              >
                <Sparkles className="h-4 w-4" /> Pick Another Hero
              </button>
            </div>

            <div className="mt-3 flex flex-wrap justify-center gap-3 text-xs font-bold text-[#5c3d2e]">
              <button
                onClick={() => setShowMusicGuide(true)}
                className="inline-flex items-center gap-1 underline decoration-[#d4a359] underline-offset-4 hover:text-[#7f1d1d]"
              >
                <Music2 className="h-3.5 w-3.5" /> MP3 Mixer &amp; Timings
              </button>
              <span>•</span>
              <button
                onClick={() => setShowQrStudio(true)}
                className="inline-flex items-center gap-1 underline decoration-[#d4a359] underline-offset-4 hover:text-[#7f1d1d]"
              >
                <QrCode className="h-3.5 w-3.5" /> Customize Card &amp; Download QR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS: MP3 MUSIC MIXER / TIMINGS & QR GREETING CARD STUDIO       */}
      {/* ================================================================= */}
      {showMusicGuide && (
        <MusicGuideModal
          gameTuning={gameTuning}
          onTuningChange={setGameTuning}
          onClose={() => setShowMusicGuide(false)}
        />
      )}
      {showQrStudio && (
        <CardQrModal
          settings={cardSettings}
          onChange={setCardSettings}
          onClose={() => setShowQrStudio(false)}
        />
      )}
    </div>
  );
}

export default App;
