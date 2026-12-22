import React, { useEffect, useRef } from 'react';
import {
  CandleFlameStyle,
  CHARACTERS,
  CharacterId,
  FamilyCardSettings,
  MusicMode,
  MusicTrackId,
  SpecialPhase,
} from '../types';
import { GameTuningConfig } from '../config/gameConfig';
import { musicEngine } from '../audio/MusicEngine';

export interface HudSnapshot {
  litCount: number;
  totalCandles: number;
  spirit: number; // 0..100
  specialPhase: SpecialPhase;
  specialRemaining: number;
  specialDuration: number;
  windupRemaining: number;
  windupDuration: number;
  specialsUsed: number;
  maxSpecialUses: number;
  isCurrentSpecialUltimate: boolean;
  dashReady: boolean;
  elapsedSec: number;
  banishedCount: number;
  musicMode: MusicMode;
}

export interface VictoryStats {
  elapsedSec: number;
  banishedCount: number;
  specialsUsed: number;
  characterId: CharacterId;
  wonWithUltimate: boolean;
}

interface GameCanvasProps {
  characterId: CharacterId;
  cardSettings: FamilyCardSettings;
  gameTuning: GameTuningConfig;
  isPlaying: boolean;
  isPaused: boolean;
  onHudUpdate: (hud: HudSnapshot) => void;
  onVictory: (stats: VictoryStats) => void;
  touchMoveRef: React.MutableRefObject<{ x: number; y: number }>;
  triggerSpecialRef: React.MutableRefObject<boolean>;
  triggerDashRef: React.MutableRefObject<boolean>;
}

const WORLD_W = 1120;
const WORLD_H = 680;
const PLAY_MIN_X = 76;
const PLAY_MAX_X = WORLD_W - 76;
const PLAY_MIN_Y = 148;
const PLAY_MAX_Y = WORLD_H - 64;

interface Candle {
  id: number;
  x: number;
  y: number;
  lit: boolean;
  flameStyle: CandleFlameStyle;
  height: number;
  flickerOffset: number;
  justLitTimer: number;
  lightProgress: number; // 0..1 over candleLightTimeSec (default 0.5s)
  snuffProgress: number; // 0..1 over candleSnuffTimeSec (default 0.25s)
  snuffCooldown: number;
  immuneToSnuff: boolean;
}

interface Critter {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'soot' | 'frost';
  hp: number;
  maxHp: number;
  stunTimer: number;
  knockSpin: number;
  wobble: number;
  targetCandleId: number | null;
  snuffingCandleId: number | null;
  flashTimer: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'circle' | 'star' | 'feather' | 'slash' | 'smoke' | 'confetti';
  rot: number;
  vrot: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface SnowFlake {
  x: number;
  y: number;
  speed: number;
  size: number;
  drift: number;
}

// --- Full-Screen Special Effect Entities ---

interface ScreenRipple {
  originX: number; // normalized 0..1 of viewport
  originY: number;
  radius: number; // normalized 0..1.6
  speed: number;
  life: number;
  maxLife: number;
  thickness: number;
}

interface EdgeFireNode {
  edge: 'top' | 'right' | 'bottom' | 'left';
  pos: number; // 0..1 along edge
  intensity: number; // 0..1
  ignited: boolean;
  igniteOrder: number; // 0..1 progressive ignition threshold!
  seed: number;
}

interface BloodPoint {
  x: number;
  y: number;
}

interface BloodSpike {
  angle: number;
  startDist: number;
  length: number;
  baseWidth: number;
  curve: number;
  hasTipDrop: boolean;
  tipDropR: number;
}

interface BloodDroplet {
  x: number;
  y: number;
  angle: number;
  rx: number;
  ry: number;
  taper: number;
}

interface BloodDrip {
  anchorX: number;
  anchorY: number;
  len: number;
  maxLen: number;
  speed: number;
  width: number;
  wobblePhase: number;
  wobbleFreq: number;
  wobbleAmp: number;
  bulgePos: number;
}

interface BloodSplatter {
  x: number; // normalized 0..1 of viewport
  y: number;
  radius: number;
  impactAngle: number;
  alpha: number;
  life: number;
  maxLife: number;
  bodyPts: BloodPoint[];
  poolPts: BloodPoint[][];
  spikes: BloodSpike[];
  droplets: BloodDroplet[];
  drips: BloodDrip[];
}

interface LaserBurst {
  side: -1 | 1; // -1 = left eye, 1 = right eye
  originX: number;
  originY: number;
  angle: number;
  maxDist: number;
  headDist: number;
  speed: number;
  boltLen: number;
  hitCritterIds: number[];
}

interface FloorFire {
  x: number;
  y: number;
  size: number;
  seed: number;
  life: number;
  maxLife: number;
}

const CANDLE_LAYOUT: { x: number; y: number; height: number }[] = [
  { x: 255, y: 215, height: 24 },
  { x: 560, y: 182, height: 28 }, // Center hearth candle (starts lit)
  { x: 865, y: 215, height: 24 },
  { x: 162, y: 365, height: 26 },
  { x: 400, y: 328, height: 22 },
  { x: 720, y: 328, height: 22 },
  { x: 958, y: 365, height: 26 },
  { x: 255, y: 530, height: 25 },
  { x: 560, y: 568, height: 27 },
  { x: 865, y: 530, height: 25 },
];

function createEdgeFirePerimeter(): EdgeFireNode[] {
  const nodes: EdgeFireNode[] = [];
  const edges: ('top' | 'right' | 'bottom' | 'left')[] = ['top', 'right', 'bottom', 'left'];
  edges.forEach((edge) => {
    const count = edge === 'top' || edge === 'bottom' ? 28 : 18;
    for (let i = 0; i < count; i++) {
      nodes.push({
        edge,
        pos: (i + 0.5) / count,
        intensity: 0,
        ignited: false,
        igniteOrder: Math.random(),
        seed: Math.random() * 100,
      });
    }
  });
  return nodes;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  characterId,
  cardSettings,
  gameTuning,
  isPlaying,
  isPaused,
  onHudUpdate,
  onVictory,
  touchMoveRef,
  triggerSpecialRef,
  triggerDashRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    characterId,
    cardSettings,
    gameTuning,
    isPlaying,
    isPaused,
    onHudUpdate,
    onVictory,
  });

  useEffect(() => {
    propsRef.current = {
      characterId,
      cardSettings,
      gameTuning,
      isPlaying,
      isPaused,
      onHudUpdate,
      onVictory,
    };
  }, [characterId, cardSettings, gameTuning, isPlaying, isPaused, onHudUpdate, onVictory]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const keys = new Set<string>();
    const mouse = { x: WORLD_W * 0.6, y: WORLD_H * 0.5, movedRecently: 0 };

    const outdoorSnow: SnowFlake[] = Array.from({ length: 45 }, () => ({
      x: Math.random() * 200,
      y: Math.random() * 90,
      speed: 14 + Math.random() * 20,
      size: 1.5 + Math.random() * 2.2,
      drift: Math.random() * Math.PI * 2,
    }));

    const motes = Array.from({ length: 24 }, () => ({
      x: PLAY_MIN_X + Math.random() * (PLAY_MAX_X - PLAY_MIN_X),
      y: PLAY_MIN_Y + Math.random() * (PLAY_MAX_Y - PLAY_MIN_Y),
      phase: Math.random() * Math.PI * 2,
      speed: 8 + Math.random() * 10,
      size: 1.5 + Math.random() * 2,
    }));

    let state = createInitialState();

    function createInitialState() {
      const candles: Candle[] = CANDLE_LAYOUT.map((c, idx) => ({
        id: idx,
        x: c.x,
        y: c.y,
        lit: idx === 1,
        flameStyle: 'normal',
        height: c.height,
        flickerOffset: Math.random() * 10,
        justLitTimer: 0,
        lightProgress: 0,
        snuffProgress: 0,
        snuffCooldown: 0,
        immuneToSnuff: false,
      }));

      return {
        time: 0,
        elapsedSec: 0,
        won: false,
        victoryCallbackFired: false,
        victoryDelayTimer: 0,
        wonWithUltimate: false,
        player: {
          x: WORLD_W * 0.5,
          y: WORLD_H * 0.62,
          vx: 0,
          vy: 0,
          facing: 1,
          aimAngle: 0,
          walkCycle: 0,
          dashTimer: 0,
          dashCooldown: 0,
          dashDirX: 1,
          dashDirY: 0,
        },
        spirit: 75, // Starts high so players can test the 2s windup & music blend quickly!
        specialPhase: 'idle' as SpecialPhase,
        windupTimer: 0,
        specialTimer: 0,
        specialPulseCooldown: 0,
        specialsUsed: 0,
        isCurrentSpecialUltimate: false,
        banishedCount: 0,
        screenShake: 0,
        candles,
        critters: [] as Critter[],
        nextCritterId: 1,
        spawnTimer: 1.0,
        particles: [] as Particle[],
        shockwaves: [] as Shockwave[],
        floatingTexts: [] as FloatingText[],
        // Full-screen special FX states with smooth multi-second tail-offs!
        screenRipples: [] as ScreenRipple[],
        angelicTailAlpha: 0,
        edgeFireNodes: createEdgeFirePerimeter(),
        edgeFireCoverage: 0, // 0..1 grows bit-by-bit during Laser Eyes!
        edgeFireTailTimer: 0,
        laserBursts: [] as LaserBurst[],
        laserBurstCooldown: 0,
        nextLaserEye: -1 as -1 | 1,
        lastLaserEye: -1 as -1 | 1,
        laserEyeFlashTimer: 0,
        bloodSplatters: [] as BloodSplatter[],
        floorFires: [] as FloorFire[],
        lastHudPush: 0,
      };
    }

    function resetRun() {
      state = createInitialState();
      for (let i = 0; i < 3; i++) {
        spawnCritter(i % 2 === 0 ? 'soot' : 'frost');
      }
      if (propsRef.current.isPlaying) {
        musicEngine.start('sleighbells', 0.25);
      }
    }

    function spawnCritter(kind?: 'soot' | 'frost') {
      const side = Math.floor(Math.random() * 4);
      let x = WORLD_W / 2;
      let y = PLAY_MIN_Y;
      if (side === 0) {
        x = PLAY_MIN_X - 18;
        y = PLAY_MIN_Y + 30 + Math.random() * (PLAY_MAX_Y - PLAY_MIN_Y - 60);
      } else if (side === 1) {
        x = PLAY_MAX_X + 18;
        y = PLAY_MIN_Y + 30 + Math.random() * (PLAY_MAX_Y - PLAY_MIN_Y - 60);
      } else if (side === 2) {
        x = PLAY_MIN_X + 40 + Math.random() * (PLAY_MAX_X - PLAY_MIN_X - 80);
        y = PLAY_MAX_Y + 18;
      } else {
        x = PLAY_MIN_X + 120 + Math.random() * (PLAY_MAX_X - PLAY_MIN_X - 240);
        y = PLAY_MIN_Y - 12;
      }

      const chosenKind = kind ?? (Math.random() < 0.68 ? 'soot' : 'frost');
      state.critters.push({
        id: state.nextCritterId++,
        x,
        y,
        vx: 0,
        vy: 0,
        kind: chosenKind,
        hp: chosenKind === 'frost' ? 2 : 1,
        maxHp: chosenKind === 'frost' ? 2 : 1,
        stunTimer: 0,
        knockSpin: 0,
        wobble: Math.random() * Math.PI * 2,
        targetCandleId: null,
        snuffingCandleId: null,
        flashTimer: 0,
      });
    }

    function addParticles(
      x: number,
      y: number,
      count: number,
      color: string,
      shape: Particle['shape'] = 'circle',
      speedMin = 40,
      speedMax = 160,
      sizeMin = 3,
      sizeMax = 7,
      life = 0.65
    ) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        state.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: life * (0.65 + Math.random() * 0.55),
          maxLife: life,
          size: sizeMin + Math.random() * (sizeMax - sizeMin),
          color,
          shape,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
        });
      }
    }

    function addFloatingText(x: number, y: number, text: string, color: string, scale = 1) {
      state.floatingTexts.push({
        x,
        y,
        vy: -46,
        text,
        color,
        life: 1.05,
        maxLife: 1.05,
        scale,
      });
    }

    function spawnScreenRipple(normX: number, normY: number, strong = false) {
      state.screenRipples.push({
        originX: normX,
        originY: normY,
        radius: 0.02,
        speed: strong ? 0.52 : 0.44,
        life: strong ? 3.8 : 3.1,
        maxLife: strong ? 3.8 : 3.1,
        thickness: strong ? 22 : 14,
      });
      state.angelicTailAlpha = Math.max(state.angelicTailAlpha, strong ? 1.0 : 0.78);
    }

    function worldToViewportNorm(wx: number, wy: number) {
      const scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
      const offsetX = (viewW - WORLD_W * scale) / 2;
      const offsetY = (viewH - WORLD_H * scale) / 2;
      return {
        nx: (offsetX + wx * scale) / Math.max(1, viewW),
        ny: (offsetY + wy * scale) / Math.max(1, viewH),
      };
    }

    function createBloodSplatter(
      normX: number,
      normY: number,
      impactAngle: number,
      isPrimary: boolean
    ): BloodSplatter {
      const baseR = isPrimary ? 24 + Math.random() * 19 : 11 + Math.random() * 13;
      const cosImp = Math.cos(impactAngle);
      const sinImp = Math.sin(impactAngle);

      // Build irregular multi-lobed organic body perimeter (no circles!)
      const segCount = isPrimary ? 22 : 16;
      const p1 = Math.random() * Math.PI * 2;
      const p2 = Math.random() * Math.PI * 2;
      const p3 = Math.random() * Math.PI * 2;
      const stretch = 1.18 + Math.random() * 0.28;
      const squash = 0.72 + Math.random() * 0.2;
      const bodyPts: BloodPoint[] = [];

      for (let i = 0; i < segCount; i++) {
        const a = (i / segCount) * Math.PI * 2;
        const lobe =
          1 +
          0.24 * Math.sin(a * 2 + p1) +
          0.2 * Math.sin(a * 3 + p2) +
          0.14 * Math.cos(a * 5 + p3);
        const jagged = 0.64 + Math.random() * 0.56;
        // Favor forward burst elongation along the impact vector
        const align = Math.cos(a - impactAngle);
        const dirBias = align > 0 ? 1 + align * 0.36 : 1 + align * 0.14;
        const r = baseR * Math.max(0.42, lobe * jagged * dirBias);

        // Apply slight elliptical shear aligned to impactAngle
        const ux = Math.cos(a) * r;
        const uy = Math.sin(a) * r;
        const proj = ux * cosImp + uy * sinImp;
        const perp = -ux * sinImp + uy * cosImp;
        const sx = proj * stretch * cosImp - perp * squash * sinImp;
        const sy = proj * stretch * sinImp + perp * squash * cosImp;
        bodyPts.push({ x: sx, y: sy });
      }

      // Organic darker pooling pockets inside the lower/central body
      const poolCount = isPrimary ? 2 : 1;
      const poolPts: BloodPoint[][] = [];
      for (let p = 0; p < poolCount; p++) {
        const ox = (Math.random() - 0.5) * baseR * 0.45;
        const oy = baseR * (0.04 + Math.random() * 0.22);
        const pr = baseR * (0.32 + Math.random() * 0.22);
        const pp1 = Math.random() * Math.PI * 2;
        const pts: BloodPoint[] = [];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const rad = pr * (0.68 + 0.32 * Math.sin(a * 3 + pp1)) * (0.8 + Math.random() * 0.35);
          pts.push({ x: ox + Math.cos(a) * rad, y: oy + Math.sin(a) * rad * 0.82 });
        }
        poolPts.push(pts);
      }

      // Radiating tapered cast-off spikes shooting out along impact & secondary angles
      const spikeCount = isPrimary ? 5 + Math.floor(Math.random() * 4) : 3 + Math.floor(Math.random() * 3);
      const spikes: BloodSpike[] = Array.from({ length: spikeCount }, (_, idx) => {
        const biased = idx < Math.ceil(spikeCount * 0.65);
        const angle = biased
          ? impactAngle + (Math.random() - 0.5) * 1.95
          : Math.random() * Math.PI * 2;
        return {
          angle,
          startDist: baseR * (0.35 + Math.random() * 0.25),
          length: baseR * (biased ? 0.9 + Math.random() * 1.45 : 0.55 + Math.random() * 0.85),
          baseWidth: (isPrimary ? 5.5 : 3.5) + Math.random() * (baseR * 0.22),
          curve: (Math.random() - 0.5) * baseR * 0.38,
          hasTipDrop: Math.random() < 0.62,
          tipDropR: (isPrimary ? 2.2 : 1.5) + Math.random() * 2.8,
        };
      });

      // Elongated teardrop satellite droplets & fine directional mist specks
      const dropCount = isPrimary ? 10 + Math.floor(Math.random() * 7) : 6 + Math.floor(Math.random() * 5);
      const mistCount = isPrimary ? 12 + Math.floor(Math.random() * 9) : 8 + Math.floor(Math.random() * 7);
      const droplets: BloodDroplet[] = [];

      for (let i = 0; i < dropCount; i++) {
        const biased = i < dropCount * 0.68;
        const a = biased
          ? impactAngle + (Math.random() - 0.5) * 1.85
          : Math.random() * Math.PI * 2;
        const dist = baseR * (biased ? 0.95 + Math.random() * 2.35 : 0.78 + Math.random() * 1.25);
        const size = (isPrimary ? 2.6 : 1.8) + Math.random() * (baseR * 0.19);
        const elong = 1.35 + Math.random() * 1.35;
        droplets.push({
          x: Math.cos(a) * dist,
          y: Math.sin(a) * dist,
          angle: a,
          rx: size * elong,
          ry: size * (0.62 + Math.random() * 0.28),
          taper: 0.45 + Math.random() * 0.35,
        });
      }

      for (let i = 0; i < mistCount; i++) {
        const a = impactAngle + (Math.random() - 0.5) * 2.5;
        const dist = baseR * (0.9 + Math.random() * 3.1);
        const size = 1.0 + Math.random() * (isPrimary ? 2.2 : 1.6);
        droplets.push({
          x: Math.cos(a) * dist,
          y: Math.sin(a) * dist,
          angle: a,
          rx: size * (1.1 + Math.random() * 1.2),
          ry: size * (0.7 + Math.random() * 0.3),
          taper: 0.25 + Math.random() * 0.3,
        });
      }

      // Attach gravity drips directly to lower perimeter lobes of the actual body shape
      const lowerCandidates = bodyPts.filter((pt) => pt.y > baseR * 0.12);
      const dripCount = isPrimary ? 2 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
      const drips: BloodDrip[] = [];
      for (let i = 0; i < dripCount; i++) {
        const anchor =
          lowerCandidates.length > 0
            ? lowerCandidates[Math.floor(Math.random() * lowerCandidates.length)]
            : { x: (Math.random() - 0.5) * baseR * 0.9, y: baseR * 0.45 };
        const width = (isPrimary ? 2.8 : 2.0) + Math.random() * (isPrimary ? 3.8 : 2.2);
        drips.push({
          anchorX: anchor.x * (0.78 + Math.random() * 0.16),
          anchorY: anchor.y * 0.88,
          len: 0,
          maxLen: isPrimary ? 65 + Math.random() * 185 : 28 + Math.random() * 95,
          speed: 14 + width * 6.5 + Math.random() * 16,
          width,
          wobblePhase: Math.random() * Math.PI * 2,
          wobbleFreq: 0.045 + Math.random() * 0.045,
          wobbleAmp: 2.2 + Math.random() * 4.2,
          bulgePos: 0.28 + Math.random() * 0.45,
        });
      }

      const life = isPrimary ? 4.8 + Math.random() * 2.0 : 3.8 + Math.random() * 1.8;
      return {
        x: Math.max(0.05, Math.min(0.95, normX)),
        y: Math.max(0.05, Math.min(0.78, normY)),
        radius: baseR,
        impactAngle,
        alpha: isPrimary ? 0.92 : 0.82,
        life,
        maxLife: life,
        bodyPts,
        poolPts,
        spikes,
        droplets,
        drips,
      };
    }

    function spawnBloodSplatterFromWorld(
      wx: number,
      wy: number,
      dirX: number,
      dirY: number,
      count = 2
    ) {
      const { nx, ny } = worldToViewportNorm(wx, wy);
      const baseAngle = Math.atan2(dirY, dirX);

      for (let k = 0; k < count; k++) {
        const isPrimary = k === 0;
        const spreadAngle = baseAngle + (Math.random() - 0.5) * (isPrimary ? 0.45 : 1.05);
        const travel = isPrimary ? 0.02 + Math.random() * 0.04 : 0.06 + Math.random() * 0.11;
        const sx = nx + Math.cos(spreadAngle) * travel;
        const sy = ny + Math.sin(spreadAngle) * travel;
        state.bloodSplatters.push(createBloodSplatter(sx, sy, spreadAngle, isPrimary));
      }

      // Cap splatters to keep frame rate silky smooth
      if (state.bloodSplatters.length > 24) {
        state.bloodSplatters.splice(0, state.bloodSplatters.length - 24);
      }
    }

    function fireLaserBurst() {
      const side = state.nextLaserEye;
      state.nextLaserEye = side === -1 ? 1 : -1;
      state.lastLaserEye = side;
      state.laserEyeFlashTimer = 0.11;

      const bob = Math.abs(Math.sin(state.player.walkCycle)) * 4.5;
      const eyeX = state.player.x + side * 4.2;
      const eyeY = state.player.y - bob - 22;
      const angle = state.player.aimAngle;
      const boltLen = 205;

      state.laserBursts.push({
        side,
        originX: eyeX,
        originY: eyeY,
        angle,
        maxDist: 1080,
        headDist: 34,
        speed: 2550,
        boltLen,
        hitCritterIds: [],
      });

      // Tiny muzzle spark right on the firing eye!
      addParticles(eyeX, eyeY, 2, '#fff1f2', 'star', 35, 110, 2, 4, 0.14);
      addParticles(eyeX, eyeY, 1, '#f43f5e', 'circle', 25, 85, 2, 3.5, 0.16);
      state.screenShake = Math.max(state.screenShake, 1.8);
    }

    function lightCandle(candle: Candle, flameStyle: CandleFlameStyle = 'normal', silent = false) {
      if (candle.lit && flameStyle === 'normal') return;
      const wasLit = candle.lit;
      candle.lit = true;
      candle.flameStyle = flameStyle;
      candle.justLitTimer = 0.65;
      candle.lightProgress = 0;
      candle.snuffProgress = 0;
      candle.snuffCooldown = 1.4;
      if (flameStyle !== 'normal') {
        candle.immuneToSnuff = true;
      }

      const litCount = state.candles.filter((c) => c.lit).length;
      if (!wasLit && state.specialPhase === 'idle') {
        state.spirit = Math.min(100, state.spirit + 16);
      }

      if (!silent) {
        musicEngine.playCandleLight(litCount, state.candles.length);
      }
      const sparkColor =
        flameStyle === 'afterburner'
          ? '#ef4444'
          : flameStyle === 'divine'
          ? '#fef9c3'
          : '#fde047';
      addParticles(candle.x, candle.y - candle.height - 6, 14, sparkColor, 'star', 35, 140, 3, 6, 0.55);
      if (!wasLit && !silent) {
        addFloatingText(
          candle.x,
          candle.y - candle.height - 20,
          `${litCount}/${state.candles.length} LIT!`,
          '#fef08a',
          1
        );
      }

      if (litCount >= state.candles.length && !state.won) {
        state.won = true;
        state.wonWithUltimate = flameStyle !== 'normal';
        state.screenShake = 11;
        const charId = propsRef.current.characterId;
        const tier3Track = `${charId}_tier3` as MusicTrackId;
        if (flameStyle !== 'normal') {
          // 3rd-trigger Ultimate already started the character's 3rd blast track — let it keep playing!
          state.victoryDelayTimer = propsRef.current.gameTuning.ultimateVictoryDelaySec;
        } else {
          // Regular gameplay ending: fade right into the character's 3rd blast track for the ending card!
          musicEngine.transitionTo(
            tier3Track,
            Math.min(1.5, propsRef.current.gameTuning.musicCrossfadeSec),
            false
          );
          state.victoryDelayTimer = 0.85;
        }
        state.candles.forEach((c) => {
          addParticles(c.x, c.y - c.height, 18, sparkColor, 'star', 60, 220, 4, 8, 1.3);
        });
      }
    }

    // Step 1: Begin the 2-second Special Wind-Up & Music Crossfade!
    function beginSpecialWindup() {
      const tuning = propsRef.current.gameTuning;
      if (
        state.specialPhase !== 'idle' ||
        state.spirit < 100 ||
        state.won ||
        state.specialsUsed >= tuning.maxSpecialUses
      ) {
        return;
      }

      const charId = propsRef.current.characterId;
      const cfg = CHARACTERS[charId];
      state.specialsUsed += 1;
      const isUltimate = state.specialsUsed >= tuning.maxSpecialUses;
      state.isCurrentSpecialUltimate = isUltimate;
      state.specialPhase = 'windup';
      state.windupTimer = Math.max(0.2, tuning.specialWindupSec);
      state.spirit = 0;

      // Choose standard or Tier-3 Ultimate track and start smooth crossfade with momentum swell!
      const targetTrack: MusicTrackId = isUltimate
        ? (`${charId}_tier3` as MusicTrackId)
        : charId;
      musicEngine.transitionTo(targetTrack, tuning.musicCrossfadeSec, true);
      musicEngine.playWindupRise(charId, tuning.specialWindupSec, isUltimate);

      addFloatingText(
        state.player.x,
        state.player.y - 62,
        isUltimate
          ? `★ ULTIMATE ${cfg.abilityName.toUpperCase()} (3/3)! ★`
          : `CHARGING ${cfg.abilityName.toUpperCase()} (${state.specialsUsed}/${tuning.maxSpecialUses})...`,
        cfg.accentColor,
        isUltimate ? 1.35 : 1.15
      );
    }

    // Step 2: Launch the Full Special Attack after the 2-second windup completes!
    function launchSpecialAttack() {
      const tuning = propsRef.current.gameTuning;
      const charId = propsRef.current.characterId;
      const isUltimate = state.isCurrentSpecialUltimate;

      state.specialPhase = 'active';
      state.specialTimer = tuning.specialDurationSec;
      state.specialPulseCooldown = 0;
      state.screenShake = isUltimate ? 19 : 14;

      musicEngine.playAbilityTrigger(charId, isUltimate);

      const normPx = state.player.x / WORLD_W;
      const normPy = state.player.y / WORLD_H;

      if (charId === 'angelic') {
        addFloatingText(
          state.player.x,
          state.player.y - 60,
          isUltimate ? '✦ DIVINE ILLUMINATION! ✦' : '✦ ANGELIC BLAST! ✦',
          '#fef08a',
          isUltimate ? 1.5 : 1.35
        );
        spawnScreenRipple(normPx, normPy, true);
        fireAngelicWave(isUltimate);

        if (isUltimate) {
          // 3RD USE: Light ALL candles with Divine Fire + Halo!
          state.candles.forEach((c) => lightCandle(c, 'divine', true));
          musicEngine.playCandleLight(state.candles.length, state.candles.length);
        }
      } else if (charId === 'laser') {
        addFloatingText(
          state.player.x,
          state.player.y - 60,
          isUltimate ? '🔥 WILDFIRE LASER EYES! 🔥' : '⚡ LASER EYES! ⚡',
          '#fb7185',
          isUltimate ? 1.5 : 1.35
        );
        // Reset perimeter edge ignition order so screen catches fire bit-by-bit!
        state.edgeFireNodes.forEach((n) => {
          n.igniteOrder = Math.random();
        });
        state.edgeFireCoverage = Math.max(state.edgeFireCoverage, 0.12);
        state.edgeFireTailTimer = 3.2;
        state.laserBurstCooldown = 0;
        state.nextLaserEye = -1;
        addParticles(state.player.x, state.player.y - 10, 26, '#f43f5e', 'star', 80, 260, 4, 7, 0.65);

        if (isUltimate) {
          // 3RD USE: Start little fires all over the map, lighting all candles!
          for (let f = 0; f < 24; f++) {
            state.floorFires.push({
              x: PLAY_MIN_X + 20 + Math.random() * (PLAY_MAX_X - PLAY_MIN_X - 40),
              y: PLAY_MIN_Y + 20 + Math.random() * (PLAY_MAX_Y - PLAY_MIN_Y - 40),
              size: 14 + Math.random() * 14,
              seed: Math.random() * 50,
              life: 6.5,
              maxLife: 6.5,
            });
          }
          // Also place little fires near every candle & ignite them all!
          state.candles.forEach((c) => {
            state.floorFires.push({
              x: c.x + (Math.random() - 0.5) * 28,
              y: c.y + 8,
              size: 16,
              seed: Math.random() * 50,
              life: 6.5,
              maxLife: 6.5,
            });
            lightCandle(c, 'laserfire', true);
          });
          // Blast critters too!
          state.critters.forEach((cr) => {
            cr.hp -= 3;
            cr.stunTimer = 2.0;
          });
          musicEngine.playCandleLight(state.candles.length, state.candles.length);
        }
      } else {
        addFloatingText(
          state.player.x,
          state.player.y - 60,
          isUltimate ? '🔥 BURNING BLOODBATH! 🔥' : '🔥 FRENZY WHIRLWIND! 🔥',
          '#fb923c',
          isUltimate ? 1.5 : 1.35
        );
        state.shockwaves.push({
          x: state.player.x,
          y: state.player.y,
          radius: 18,
          maxRadius: isUltimate ? 320 : 165,
          color: '#dc2626',
          alpha: 0.92,
          lineWidth: 12,
        });

        if (isUltimate) {
          // 3RD USE: All candles erupt into soaring deep-red jet afterburner flames!
          state.candles.forEach((c) => lightCandle(c, 'afterburner', true));
          state.critters.forEach((cr) => {
            if (cr.hp <= 0) return;
            const dx = cr.x - state.player.x;
            const dy = cr.y - state.player.y;
            const dist = Math.hypot(dx, dy) || 1;
            cr.hp -= 10;
            spawnBloodSplatterFromWorld(cr.x, cr.y, dx / dist, dy / dist, 2);
          });
          musicEngine.playCandleLight(state.candles.length, state.candles.length);
        }
      }
    }

    function fireAngelicWave(isUltimate: boolean) {
      const px = state.player.x;
      const py = state.player.y;
      state.shockwaves.push({
        x: px,
        y: py,
        radius: 20,
        maxRadius: isUltimate ? 720 : 560,
        color: '#fde047',
        alpha: 0.95,
        lineWidth: isUltimate ? 16 : 12,
      });
      state.shockwaves.push({
        x: px,
        y: py,
        radius: 10,
        maxRadius: isUltimate ? 580 : 420,
        color: '#ffffff',
        alpha: 0.85,
        lineWidth: 6,
      });
      addParticles(px, py, isUltimate ? 34 : 22, '#fef08a', 'feather', 90, 290, 6, 11, 1.15);
      state.screenShake = Math.max(state.screenShake, isUltimate ? 15 : 11);

      state.critters.forEach((cr) => {
        const dx = cr.x - px;
        const dy = cr.y - py;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = dx / dist;
        const ny = dy / dist;
        cr.vx = nx * (isUltimate ? 920 : 740);
        cr.vy = ny * (isUltimate ? 920 : 740);
        cr.stunTimer = Math.max(cr.stunTimer, isUltimate ? 3.2 : 2.3);
        cr.snuffingCandleId = null;
        cr.flashTimer = 0.25;
        cr.hp -= isUltimate ? 3 : 1;
        addParticles(cr.x, cr.y, 10, '#fde047', 'star', 50, 180, 3, 6, 0.55);
      });
    }

    function activateDash() {
      if (state.player.dashCooldown > 0 || state.won) return;
      state.player.dashTimer = 0.19;
      state.player.dashCooldown = 0.7;
      const len = Math.hypot(state.player.vx, state.player.vy);
      if (len > 10) {
        state.player.dashDirX = state.player.vx / len;
        state.player.dashDirY = state.player.vy / len;
      } else {
        state.player.dashDirX = state.player.facing;
        state.player.dashDirY = 0;
      }
      musicEngine.playDash();
      addParticles(state.player.x, state.player.y + 8, 12, '#fde68a', 'star', 40, 120, 3, 5, 0.35);
    }

    resetRun();

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
      if (!propsRef.current.isPlaying || propsRef.current.isPaused) return;
      if (e.code === 'Space' || e.code === 'KeyE') {
        beginSpecialWindup();
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') {
        activateDash();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const clientToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / WORLD_W, rect.height / WORLD_H);
      const offsetX = (rect.width - WORLD_W * scale) / 2;
      const offsetY = (rect.height - WORLD_H * scale) / 2;
      return {
        x: (clientX - rect.left - offsetX) / scale,
        y: (clientY - rect.top - offsetY) / scale,
      };
    };

    const onMouseMove = (e: MouseEvent) => {
      const pos = clientToWorld(e.clientX, e.clientY);
      mouse.x = pos.x;
      mouse.y = pos.y;
      mouse.movedRecently = 2.5;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!propsRef.current.isPlaying || propsRef.current.isPaused) return;
      const pos = clientToWorld(e.clientX, e.clientY);
      mouse.x = pos.x;
      mouse.y = pos.y;
      mouse.movedRecently = 2.5;
      if (e.button === 0) {
        beginSpecialWindup();
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);

    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let lastTime = performance.now();
    let animId = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.045, (now - lastTime) / 1000);
      lastTime = now;

      update(dt);
      render();

      animId = requestAnimationFrame(loop);
    };

    function update(dt: number) {
      state.time += dt;
      mouse.movedRecently = Math.max(0, mouse.movedRecently - dt);

      outdoorSnow.forEach((s) => {
        s.y += s.speed * dt;
        s.x += Math.sin(state.time * 1.4 + s.drift) * 9 * dt;
        if (s.y > 92) {
          s.y = -4;
          s.x = Math.random() * 200;
        }
      });

      motes.forEach((m) => {
        m.y -= m.speed * 0.25 * dt;
        m.x += Math.sin(state.time + m.phase) * 7 * dt;
        if (m.y < PLAY_MIN_Y) m.y = PLAY_MAX_Y;
      });

      if (!propsRef.current.isPlaying || propsRef.current.isPaused) {
        return;
      }

      const tuning = propsRef.current.gameTuning;
      const charId = propsRef.current.characterId;
      const charCfg = CHARACTERS[charId];

      // Check touch / HUD buttons
      if (triggerSpecialRef.current) {
        triggerSpecialRef.current = false;
        beginSpecialWindup();
      }
      if (triggerDashRef.current) {
        triggerDashRef.current = false;
        activateDash();
      }

      // Handle delayed Victory Card reveal — keep the character's 3rd blast track playing through the ending!
      if (state.won && !state.victoryCallbackFired) {
        state.victoryDelayTimer -= dt;
        if (state.victoryDelayTimer <= 0) {
          state.victoryCallbackFired = true;
          propsRef.current.onVictory({
            elapsedSec: state.elapsedSec,
            banishedCount: state.banishedCount,
            specialsUsed: state.specialsUsed,
            characterId: charId,
            wonWithUltimate: state.wonWithUltimate,
          });
        }
      }

      if (!state.won) {
        state.elapsedSec += dt;
      }

      state.screenShake = Math.max(0, state.screenShake - dt * 26);

      // --- PLAYER MOVEMENT ---
      let mx = 0;
      let my = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;

      if (Math.hypot(touchMoveRef.current.x, touchMoveRef.current.y) > 0.08) {
        mx = touchMoveRef.current.x;
        my = touchMoveRef.current.y;
      }

      const mLen = Math.hypot(mx, my);
      if (mLen > 1) {
        mx /= mLen;
        my /= mLen;
      }

      state.player.dashCooldown = Math.max(0, state.player.dashCooldown - dt);
      let baseSpeed = 295 * charCfg.speedBonus;
      if (state.specialPhase === 'active' && charId === 'frenzy') {
        baseSpeed *= 1.65;
      } else if (state.specialPhase === 'active' && charId === 'angelic') {
        baseSpeed *= 1.18;
      }

      if (state.player.dashTimer > 0) {
        state.player.dashTimer -= dt;
        state.player.vx = state.player.dashDirX * 720;
        state.player.vy = state.player.dashDirY * 720;
        if (Math.random() < 0.7) {
          addParticles(state.player.x, state.player.y + 8, 1, charCfg.accentColor, 'star', 10, 40, 3, 5, 0.25);
        }
      } else {
        const targetVx = mx * baseSpeed;
        const targetVy = my * baseSpeed;
        const accel = 16;
        state.player.vx += (targetVx - state.player.vx) * Math.min(1, accel * dt);
        state.player.vy += (targetVy - state.player.vy) * Math.min(1, accel * dt);
      }

      state.player.x = Math.max(PLAY_MIN_X, Math.min(PLAY_MAX_X, state.player.x + state.player.vx * dt));
      state.player.y = Math.max(PLAY_MIN_Y, Math.min(PLAY_MAX_Y, state.player.y + state.player.vy * dt));

      const spd = Math.hypot(state.player.vx, state.player.vy);
      if (spd > 20) {
        state.player.walkCycle += dt * (spd * 0.048);
        if (Math.abs(state.player.vx) > 12) {
          state.player.facing = state.player.vx > 0 ? 1 : -1;
        }
      }

      // Laser Eyes aim angle
      if (mouse.movedRecently > 0) {
        state.player.aimAngle = Math.atan2(mouse.y - (state.player.y - 16), mouse.x - state.player.x);
      } else if (state.critters.length > 0) {
        let nearest = state.critters[0];
        let bestDist = Infinity;
        for (const cr of state.critters) {
          const d = Math.hypot(cr.x - state.player.x, cr.y - state.player.y);
          if (d < bestDist) {
            bestDist = d;
            nearest = cr;
          }
        }
        const desired = Math.atan2(nearest.y - (state.player.y - 16), nearest.x - state.player.x);
        let diff = desired - state.player.aimAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        state.player.aimAngle += diff * Math.min(1, dt * 8.5);
      } else if (spd > 20) {
        state.player.aimAngle = Math.atan2(state.player.vy, state.player.vx);
      }

      // --- SPECIAL PHASES: IDLE -> 2s WINDUP -> ACTIVE ---
      if (state.specialPhase === 'windup') {
        state.windupTimer -= dt;
        // Swirling gathering charge particles!
        if (Math.random() < 0.85) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 55 + Math.random() * 55;
          const sx = state.player.x + Math.cos(ang) * dist;
          const sy = state.player.y - 10 + Math.sin(ang) * dist;
          state.particles.push({
            x: sx,
            y: sy,
            vx: -Math.cos(ang) * 150,
            vy: -Math.sin(ang) * 150,
            life: 0.35,
            maxLife: 0.35,
            size: state.isCurrentSpecialUltimate ? 5.5 : 4,
            color: charCfg.accentColor,
            shape: 'star',
            rot: 0,
            vrot: 8,
          });
        }
        state.screenShake = Math.max(state.screenShake, 2.2);

        if (state.windupTimer <= 0) {
          launchSpecialAttack();
        }
      } else if (state.specialPhase === 'active') {
        state.specialTimer -= dt;
        state.specialPulseCooldown -= dt;

        if (charId === 'angelic') {
          if (state.specialPulseCooldown <= 0) {
            state.specialPulseCooldown = 1.45;
            spawnScreenRipple(state.player.x / WORLD_W, state.player.y / WORLD_H, state.isCurrentSpecialUltimate);
            fireAngelicWave(state.isCurrentSpecialUltimate);
          }
          if (Math.random() < 0.5) {
            addParticles(
              state.player.x + (Math.random() - 0.5) * 60,
              state.player.y - 15 + (Math.random() - 0.5) * 40,
              1,
              '#fef08a',
              'feather',
              15,
              55,
              5,
              9,
              0.8
            );
          }
        } else if (charId === 'laser') {
          // Creep fire bit-by-bit along the screen edges during Laser Eyes!
          state.edgeFireCoverage = Math.min(1, state.edgeFireCoverage + dt * 0.24);
          state.edgeFireTailTimer = 3.2;

          // Fire short alternating laser bursts from left/right eye!
          state.laserBurstCooldown -= dt;
          if (state.laserBurstCooldown <= 0) {
            state.laserBurstCooldown = 0.145;
            fireLaserBurst();
          }
        } else if (charId === 'frenzy') {
          const whirlRadius = 120;
          if (Math.random() < 0.85) {
            const ang = state.time * 18 + Math.random() * 2;
            const rx = state.player.x + Math.cos(ang) * (50 + Math.random() * 58);
            const ry = state.player.y + Math.sin(ang) * (50 + Math.random() * 58);
            addParticles(
              rx,
              ry,
              1,
              Math.random() < 0.6 ? '#dc2626' : '#f97316',
              'slash',
              40,
              140,
              5,
              9,
              0.28
            );
          }

          state.critters.forEach((cr) => {
            if (cr.hp <= 0) return;
            const dx = cr.x - state.player.x;
            const dy = cr.y - state.player.y;
            const dist = Math.hypot(dx, dy) || 1;
            if (dist < whirlRadius + 18) {
              const nx = dx / dist;
              const ny = dy / dist;
              cr.vx = nx * 700;
              cr.vy = ny * 700;
              cr.stunTimer = 1.4;
              cr.snuffingCandleId = null;
              cr.flashTimer = 0.2;
              cr.hp -= 10;
              state.screenShake = Math.max(state.screenShake, 8.5);
              spawnBloodSplatterFromWorld(cr.x, cr.y, nx, ny, 2);
            }
          });
        }

        if (state.specialTimer <= 0) {
          state.specialPhase = 'idle';
          if (!state.won) {
            musicEngine.transitionTo('sleighbells', Math.min(1.6, tuning.musicCrossfadeSec), false);
          }
        }
      } else if (!state.won && state.specialsUsed < tuning.maxSpecialUses) {
        // Passive spirit recharge while idle (if uses remain!)
        state.spirit = Math.min(100, state.spirit + dt * 9.5);
      }

      // --- UPDATE FULL-SCREEN SPECIAL EFFECTS & MULTI-SECOND TAIL-OFFS ---

      // 1. Angelic Screen Ripples & Luminous Tail-Off
      for (let i = state.screenRipples.length - 1; i >= 0; i--) {
        const rip = state.screenRipples[i];
        rip.life -= dt;
        rip.radius += rip.speed * dt;
        if (rip.life <= 0) {
          state.screenRipples.splice(i, 1);
        }
      }
      if (state.specialPhase !== 'active' || charId !== 'angelic') {
        state.angelicTailAlpha = Math.max(0, state.angelicTailAlpha - dt * 0.28); // ~3.5s tail off!
      }

      // 2. Laser Eyes Edge-of-Screen Fire (Bit by Bit Ignition + Tail-Off)
      if (state.specialPhase !== 'active' || charId !== 'laser') {
        if (state.edgeFireTailTimer > 0) {
          state.edgeFireTailTimer = Math.max(0, state.edgeFireTailTimer - dt);
        } else {
          state.edgeFireCoverage = Math.max(0, state.edgeFireCoverage - dt * 0.45);
        }
      }
      state.edgeFireNodes.forEach((node) => {
        const shouldBurn = state.edgeFireCoverage > 0.02 && node.igniteOrder <= state.edgeFireCoverage;
        if (shouldBurn) {
          node.ignited = true;
          const tailScale =
            state.specialPhase === 'active' && charId === 'laser'
              ? 1
              : Math.min(1, state.edgeFireTailTimer / 2.2);
          node.intensity += (tailScale - node.intensity) * Math.min(1, dt * 6);
        } else {
          node.intensity = Math.max(0, node.intensity - dt * 1.4);
          if (node.intensity <= 0.01) node.ignited = false;
        }
      });

      // 2.5 Alternating Laser Eye Bursts (keep flying cleanly even after special ends!)
      state.laserEyeFlashTimer = Math.max(0, state.laserEyeFlashTimer - dt);
      for (let i = state.laserBursts.length - 1; i >= 0; i--) {
        const b = state.laserBursts[i];
        const prevHead = b.headDist;
        b.headDist += b.speed * dt;
        const tailDist = Math.max(0, b.headDist - b.boltLen);
        const sweepTail = Math.max(0, prevHead - b.boltLen);
        const endDist = Math.min(b.maxDist, b.headDist);

        if (tailDist >= b.maxDist) {
          state.laserBursts.splice(i, 1);
          continue;
        }

        const cosA = Math.cos(b.angle);
        const sinA = Math.sin(b.angle);
        const sx = b.originX + cosA * sweepTail;
        const sy = b.originY + sinA * sweepTail;
        const ex = b.originX + cosA * endDist;
        const ey = b.originY + sinA * endDist;

        // Check critter hits along the moving bolt segment (once per critter per burst)
        state.critters.forEach((cr) => {
          if (cr.hp <= 0 || b.hitCritterIds.includes(cr.id)) return;
          const d = distPointToSegment(cr.x, cr.y, sx, sy, ex, ey);
          if (d < 36) {
            b.hitCritterIds.push(cr.id);
            cr.vx = cosA * 520;
            cr.vy = sinA * 520;
            cr.stunTimer = Math.max(cr.stunTimer, 1.15);
            cr.snuffingCandleId = null;
            cr.flashTimer = 0.16;
            cr.hp -= 1;
            state.screenShake = Math.max(state.screenShake, 3.6);
            addParticles(cr.x, cr.y, 6, '#f43f5e', 'star', 70, 210, 3, 6, 0.32);
            addParticles(cr.x, cr.y, 4, '#fb923c', 'circle', 60, 180, 2, 5, 0.28);
            addParticles(cr.x, cr.y, 2, '#fff1f2', 'star', 45, 130, 2.5, 4.5, 0.2);
          }
        });

        // Trailing plasma spark occasionally shed from the bolt head
        if (Math.random() < 0.35) {
          addParticles(
            b.originX + cosA * endDist,
            b.originY + sinA * endDist,
            1,
            Math.random() < 0.5 ? '#fb7185' : '#fb923c',
            'circle',
            18,
            85,
            1.8,
            3.6,
            0.22
          );
        }
      }

      // 3. Frenzy Blood Splatters Running Down Screen!
      for (let i = state.bloodSplatters.length - 1; i >= 0; i--) {
        const sp = state.bloodSplatters[i];
        sp.life -= dt;
        sp.drips.forEach((d) => {
          if (d.len < d.maxLen) {
            d.len += d.speed * dt;
          }
        });
        if (sp.life <= 0) {
          state.bloodSplatters.splice(i, 1);
        }
      }

      // 4. Floor Fires (from Laser Eyes 3rd Trigger)
      for (let i = state.floorFires.length - 1; i >= 0; i--) {
        const ff = state.floorFires[i];
        if (!state.won) {
          ff.life -= dt;
          if (ff.life <= 0) {
            state.floorFires.splice(i, 1);
          }
        }
      }

      // --- CANDLES (0.5s lighting, 0.25s snuffing!) ---
      const lightDuration = Math.max(0.05, tuning.candleLightTimeSec);
      const snuffDuration = Math.max(0.05, tuning.candleSnuffTimeSec);

      state.candles.forEach((c) => {
        c.justLitTimer = Math.max(0, c.justLitTimer - dt);
        c.snuffCooldown = Math.max(0, c.snuffCooldown - dt);

        if (!c.lit) {
          const distToPlayer = Math.hypot(c.x - state.player.x, c.y - state.player.y);
          if (distToPlayer < 62) {
            c.lightProgress = Math.min(1, c.lightProgress + dt / lightDuration);
            // Sparking match feedback while lighting!
            if (Math.random() < dt * 18) {
              addParticles(c.x, c.y - c.height - 4, 1, '#fde047', 'star', 15, 65, 2, 4, 0.25);
            }
            if (c.lightProgress >= 1) {
              lightCandle(c, 'normal', false);
            }
          } else {
            c.lightProgress = Math.max(0, c.lightProgress - dt * 1.6);
          }
        } else {
          // Ambient flame embers (extra intense for afterburner!)
          const emberRate = c.flameStyle === 'afterburner' ? 18 : 2.6;
          if (Math.random() < dt * emberRate) {
            state.particles.push({
              x: c.x + (Math.random() - 0.5) * 8,
              y: c.y - c.height - (c.flameStyle === 'afterburner' ? 32 : 10),
              vx: (Math.random() - 0.5) * 16,
              vy: c.flameStyle === 'afterburner' ? -150 - Math.random() * 110 : -26 - Math.random() * 22,
              life: 0.6,
              maxLife: 0.6,
              size: c.flameStyle === 'afterburner' ? 3.2 : 2.2,
              color: c.flameStyle === 'afterburner' ? '#ef4444' : '#fbbf24',
              shape: 'circle',
              rot: 0,
              vrot: 0,
            });
          }
        }
      });

      // --- CRITTER SPAWNING & AI ---
      const litCount = state.candles.filter((c) => c.lit).length;
      const desiredCritters = state.won ? 0 : Math.min(7, 3 + Math.floor(litCount / 2.2));
      state.spawnTimer -= dt;
      if (!state.won && state.critters.length < desiredCritters && state.spawnTimer <= 0) {
        spawnCritter();
        state.spawnTimer = state.specialPhase === 'active' ? 2.5 : 1.75;
      }

      const activeSnuffers = new Set<number>();

      for (let i = state.critters.length - 1; i >= 0; i--) {
        const cr = state.critters[i];
        cr.wobble += dt * 7.5;
        cr.flashTimer = Math.max(0, cr.flashTimer - dt);

        if (cr.hp <= 0) {
          state.banishedCount++;
          musicEngine.playCritterBonk(charId);
          if (charId === 'frenzy') {
            addParticles(cr.x, cr.y, 18, '#7a0a10', 'circle', 80, 260, 3.5, 7, 0.75);
            addParticles(cr.x, cr.y, 8, '#4e0509', 'confetti', 60, 200, 3.5, 6.5, 0.7);
          } else if (charId === 'laser') {
            addParticles(cr.x, cr.y, 16, '#f43f5e', 'star', 70, 240, 3, 7, 0.6);
            addParticles(cr.x, cr.y, 10, '#fb923c', 'circle', 60, 190, 3, 6, 0.55);
          } else {
            addParticles(cr.x, cr.y, 16, '#fde047', 'feather', 60, 210, 5, 9, 0.85);
            addParticles(cr.x, cr.y, 10, '#ffffff', 'star', 50, 170, 3, 6, 0.65);
          }
          addFloatingText(
            cr.x,
            cr.y - 14,
            charId === 'frenzy' ? 'SHREDDED!' : charId === 'laser' ? 'ZAPPED!' : 'BLESSED!',
            charCfg.accentColor,
            0.9
          );
          state.critters.splice(i, 1);
          continue;
        }

        if (cr.stunTimer > 0) {
          cr.stunTimer -= dt;
          cr.knockSpin += dt * 15;
          cr.x += cr.vx * dt;
          cr.y += cr.vy * dt;
          cr.vx *= Math.pow(0.08, dt);
          cr.vy *= Math.pow(0.08, dt);
          if (cr.x < PLAY_MIN_X) {
            cr.x = PLAY_MIN_X;
            cr.vx = Math.abs(cr.vx) * 0.6;
          }
          if (cr.x > PLAY_MAX_X) {
            cr.x = PLAY_MAX_X;
            cr.vx = -Math.abs(cr.vx) * 0.6;
          }
          if (cr.y < PLAY_MIN_Y) {
            cr.y = PLAY_MIN_Y;
            cr.vy = Math.abs(cr.vy) * 0.6;
          }
          if (cr.y > PLAY_MAX_Y) {
            cr.y = PLAY_MAX_Y;
            cr.vy = -Math.abs(cr.vy) * 0.6;
          }
          continue;
        }

        // Player body bump / dash knockback!
        const pdx = cr.x - state.player.x;
        const pdy = cr.y - state.player.y;
        const pDist = Math.hypot(pdx, pdy) || 1;
        const bumpRadius = state.player.dashTimer > 0 ? 54 : 36;
        if (pDist < bumpRadius) {
          const force = state.player.dashTimer > 0 ? 520 : 290;
          cr.vx = (pdx / pDist) * force;
          cr.vy = (pdy / pDist) * force;
          cr.stunTimer = state.player.dashTimer > 0 ? 1.15 : 0.45;
          cr.snuffingCandleId = null;
          cr.flashTimer = 0.16;
          if (state.player.dashTimer > 0) {
            cr.hp -= 1;
            musicEngine.playCritterBonk(charId);
            addParticles(cr.x, cr.y, 10, '#fde68a', 'star', 40, 160, 3, 5, 0.4);
          }
          continue;
        }

        // Choose nearest lit snuffable candle
        let targetCandle: Candle | null = null;
        let bestDist = Infinity;
        for (const c of state.candles) {
          if (c.lit && !c.immuneToSnuff && c.snuffCooldown <= 0) {
            const d = Math.hypot(c.x - cr.x, c.y - cr.y);
            if (d < bestDist) {
              bestDist = d;
              targetCandle = c;
            }
          }
        }

        const speed = cr.kind === 'soot' ? 112 : 90;
        if (targetCandle) {
          cr.targetCandleId = targetCandle.id;
          const dx = targetCandle.x - cr.x;
          const dy = targetCandle.y + 8 - cr.y;
          const d = Math.hypot(dx, dy) || 1;

          if (d < 32) {
            cr.snuffingCandleId = targetCandle.id;
            activeSnuffers.add(targetCandle.id);
            cr.vx *= 0.8;
            cr.vy *= 0.8;
            // Takes candleSnuffTimeSec (default 0.25s)!
            targetCandle.snuffProgress += dt / snuffDuration;
            if (targetCandle.snuffProgress >= 1) {
              targetCandle.lit = false;
              targetCandle.flameStyle = 'normal';
              targetCandle.snuffProgress = 0;
              targetCandle.lightProgress = 0;
              cr.snuffingCandleId = null;
              musicEngine.playCandleSnuff();
              addParticles(
                targetCandle.x,
                targetCandle.y - targetCandle.height - 6,
                14,
                '#94a3b8',
                'smoke',
                20,
                80,
                5,
                11,
                0.75
              );
              addFloatingText(targetCandle.x, targetCandle.y - 36, 'SNUFFED!', '#93c5fd', 0.95);
            }
          } else {
            cr.snuffingCandleId = null;
            cr.vx = (dx / d) * speed;
            cr.vy = (dy / d) * speed;
          }
        } else {
          cr.snuffingCandleId = null;
          const patrolAng = state.time * 0.7 + cr.id * 2.1;
          const tx = WORLD_W * 0.5 + Math.cos(patrolAng) * 260;
          const ty = WORLD_H * 0.54 + Math.sin(patrolAng) * 140;
          const dx = tx - cr.x;
          const dy = ty - cr.y;
          const d = Math.hypot(dx, dy) || 1;
          cr.vx = (dx / d) * (speed * 0.65);
          cr.vy = (dy / d) * (speed * 0.65);
        }

        cr.x = Math.max(PLAY_MIN_X - 10, Math.min(PLAY_MAX_X + 10, cr.x + cr.vx * dt));
        cr.y = Math.max(PLAY_MIN_Y - 10, Math.min(PLAY_MAX_Y + 10, cr.y + cr.vy * dt));
      }

      state.candles.forEach((c) => {
        if (!activeSnuffers.has(c.id)) {
          c.snuffProgress = Math.max(0, c.snuffProgress - dt * 2.2);
        }
      });

      // --- UPDATE PARTICLES, SHOCKWAVES, FLOATING TEXT ---
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        if (p.shape === 'feather') {
          p.vx *= 0.96;
          p.vy = p.vy * 0.96 + 18 * dt;
        } else if (p.shape === 'smoke') {
          p.vy -= 26 * dt;
          p.size += 8 * dt;
        } else {
          p.vx *= 0.95;
          p.vy *= 0.95;
        }
      }

      for (let i = state.shockwaves.length - 1; i >= 0; i--) {
        const sw = state.shockwaves[i];
        sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 6.5) + 180 * dt;
        sw.alpha -= dt * 1.45;
        if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) {
          state.shockwaves.splice(i, 1);
        }
      }

      for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
        const ft = state.floatingTexts[i];
        ft.life -= dt;
        ft.y += ft.vy * dt;
        ft.vy *= 0.95;
        if (ft.life <= 0) {
          state.floatingTexts.splice(i, 1);
        }
      }

      // --- PUSH HUD SNAPSHOT ---
      if (state.time - state.lastHudPush > 0.05) {
        state.lastHudPush = state.time;
        propsRef.current.onHudUpdate({
          litCount,
          totalCandles: state.candles.length,
          spirit: state.spirit,
          specialPhase: state.specialPhase,
          specialRemaining: Math.max(0, state.specialTimer),
          specialDuration: tuning.specialDurationSec,
          windupRemaining: Math.max(0, state.windupTimer),
          windupDuration: tuning.specialWindupSec,
          specialsUsed: state.specialsUsed,
          maxSpecialUses: tuning.maxSpecialUses,
          isCurrentSpecialUltimate: state.isCurrentSpecialUltimate,
          dashReady: state.player.dashCooldown <= 0,
          elapsedSec: state.elapsedSec,
          banishedCount: state.banishedCount,
          musicMode: musicEngine.getMode(),
        });
      }
    }

    function render() {
      ctx!.fillStyle = '#120d17';
      ctx!.fillRect(0, 0, viewW, viewH);

      const scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
      const offsetX = (viewW - WORLD_W * scale) / 2;
      const offsetY = (viewH - WORLD_H * scale) / 2;

      ctx!.save();
      const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake : 0;
      const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake : 0;
      ctx!.translate(offsetX + shakeX, offsetY + shakeY);
      ctx!.scale(scale, scale);

      ctx!.beginPath();
      ctx!.roundRect(0, 0, WORLD_W, WORLD_H, 16);
      ctx!.clip();

      drawParlorRoom(ctx!, state.time, outdoorSnow);
      drawNordicRug(ctx!);
      drawChristmasTree(ctx!, state.time);
      drawGiftBoxes(ctx!);

      // Little floor fires all over the map (from Teen's 3rd-trigger Laser Eyes!)
      state.floorFires.forEach((ff) => drawFloorFire(ctx!, ff, state.time));

      // Floor shockwaves
      state.shockwaves.forEach((sw) => {
        ctx!.save();
        ctx!.globalAlpha = Math.max(0, sw.alpha);
        ctx!.strokeStyle = sw.color;
        ctx!.lineWidth = sw.lineWidth;
        ctx!.beginPath();
        ctx!.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx!.stroke();
        ctx!.restore();
      });

      // Depth-sorted entities
      const renderables: { y: number; draw: () => void }[] = [];

      state.candles.forEach((c) => {
        renderables.push({
          y: c.y,
          draw: () => drawCandle(ctx!, c, state.time),
        });
      });

      state.critters.forEach((cr) => {
        renderables.push({
          y: cr.y,
          draw: () => drawCritter(ctx!, cr, state.time),
        });
      });

      renderables.push({
        y: state.player.y,
        draw: () =>
          drawPlayer(
            ctx!,
            state.player,
            propsRef.current.characterId,
            propsRef.current.cardSettings.characterNames[propsRef.current.characterId],
            state.specialPhase,
            state.windupTimer,
            propsRef.current.gameTuning.specialWindupSec,
            state.isCurrentSpecialUltimate,
            state.lastLaserEye,
            state.laserEyeFlashTimer,
            state.time
          ),
      });

      renderables.sort((a, b) => a.y - b.y);
      renderables.forEach((r) => r.draw());

      if (state.specialPhase === 'active') {
        drawSpecialEffects(ctx!, state.player, propsRef.current.characterId, state.time);
      }

      if (state.laserBursts.length > 0) {
        drawLaserBursts(ctx!, state.laserBursts);
      }

      drawParticles(ctx!, state.particles);

      drawLightingAtmosphere(
        ctx!,
        state.candles,
        state.player,
        state.specialPhase,
        propsRef.current.characterId,
        state.time
      );

      motes.forEach((m) => {
        ctx!.fillStyle = 'rgba(254, 240, 180, 0.25)';
        ctx!.beginPath();
        ctx!.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx!.fill();
      });

      state.floatingTexts.forEach((ft) => {
        ctx!.save();
        ctx!.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
        ctx!.font = `800 ${Math.round(16 * ft.scale)}px "Plus Jakarta Sans", sans-serif`;
        ctx!.textAlign = 'center';
        ctx!.lineWidth = 4;
        ctx!.strokeStyle = 'rgba(18, 12, 24, 0.85)';
        ctx!.strokeText(ft.text, ft.x, ft.y);
        ctx!.fillStyle = ft.color;
        ctx!.fillText(ft.text, ft.x, ft.y);
        ctx!.restore();
      });

      ctx!.restore();

      // =====================================================================
      // FULL-SCREEN VIEWPORT EFFECTS (Rendered over the entire window!)
      // =====================================================================
      drawFullScreenAngelicRipples(ctx!, viewW, viewH, state.screenRipples, state.angelicTailAlpha, state.time);
      drawFullScreenEdgeFire(ctx!, viewW, viewH, state.edgeFireNodes, state.time);
      drawFullScreenBloodSplatters(ctx!, viewW, viewH, state.bloodSplatters);
    }

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
    };
  }, [characterId, isPlaying]);

  return <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />;
};

// ============================================================================
// FULL-SCREEN SPECIAL OVERLAYS
// ============================================================================

function drawFullScreenAngelicRipples(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ripples: ScreenRipple[],
  tailAlpha: number,
  time: number
) {
  if (ripples.length === 0 && tailAlpha <= 0.01) return;
  const maxDim = Math.hypot(w, h);

  ctx.save();
  // Soft lingering celestial shimmer bloom across entire screen during tail-off
  if (tailAlpha > 0.01) {
    const pulse = 0.85 + 0.15 * Math.sin(time * 5.5);
    const bloom = ctx.createRadialGradient(w * 0.5, h * 0.5, maxDim * 0.15, w * 0.5, h * 0.5, maxDim * 0.65);
    bloom.addColorStop(0, `rgba(254, 249, 195, ${tailAlpha * 0.08 * pulse})`);
    bloom.addColorStop(0.7, `rgba(250, 204, 21, ${tailAlpha * 0.14 * pulse})`);
    bloom.addColorStop(1, `rgba(254, 240, 138, ${tailAlpha * 0.34 * pulse})`);
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, w, h);
  }

  // Concentric refractive screen ripple waves!
  ctx.globalCompositeOperation = 'lighter';
  ripples.forEach((rip) => {
    const progress = 1 - rip.life / rip.maxLife;
    const fade = Math.pow(Math.max(0, rip.life / rip.maxLife), 1.35);
    const cx = rip.originX * w;
    const cy = rip.originY * h;
    const rad = rip.radius * maxDim;

    // Triple chromatic/golden harmonic wave bands for liquid screen-ripple feel
    [-16, 0, 14].forEach((offset, idx) => {
      const r = Math.max(4, rad + offset);
      ctx.beginPath();
      // Subtle wavy ripple distortion along circumference
      const steps = 64;
      for (let s = 0; s <= steps; s++) {
        const a = (s / steps) * Math.PI * 2;
        const wobble = Math.sin(a * 12 + time * 14 + idx * 2) * (6 * fade);
        const px = cx + Math.cos(a) * (r + wobble);
        const py = cy + Math.sin(a) * (r + wobble);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.lineWidth = Math.max(2, rip.thickness * (1 - progress * 0.4) * (idx === 1 ? 1 : 0.45));
      ctx.strokeStyle =
        idx === 1
          ? `rgba(255, 251, 214, ${fade * 0.68})`
          : idx === 0
          ? `rgba(250, 204, 21, ${fade * 0.42})`
          : `rgba(186, 230, 253, ${fade * 0.32})`;
      ctx.stroke();
    });
  });
  ctx.restore();
}

function drawFullScreenEdgeFire(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nodes: EdgeFireNode[],
  time: number
) {
  let maxI = 0;
  for (const n of nodes) {
    if (n.intensity > maxI) maxI = n.intensity;
  }
  if (maxI <= 0.01) return;

  ctx.save();
  // Warm scorching orange-red heat glow around the viewport frame
  const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.65);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(0.72, `rgba(234, 88, 12, ${maxI * 0.14})`);
  vignette.addColorStop(1, `rgba(220, 38, 38, ${maxI * 0.44})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'lighter';
  nodes.forEach((n) => {
    if (n.intensity <= 0.02) return;
    let x = 0;
    let y = 0;
    let nx = 0; // inward normal direction
    let ny = 0;
    if (n.edge === 'top') {
      x = n.pos * w;
      y = 0;
      nx = 0;
      ny = 1;
    } else if (n.edge === 'bottom') {
      x = n.pos * w;
      y = h;
      nx = 0;
      ny = -1;
    } else if (n.edge === 'left') {
      x = 0;
      y = n.pos * h;
      nx = 1;
      ny = 0;
    } else {
      x = w;
      y = n.pos * h;
      nx = -1;
      ny = 0;
    }

    const flicker = 0.78 + 0.32 * Math.sin(time * 15 + n.seed);
    const sway = Math.sin(time * 11 + n.seed * 1.7) * 14;
    const flameLen = (48 + (n.seed % 34)) * n.intensity * flicker;
    const flameW = (24 + (n.seed % 14)) * n.intensity;

    // Perpendicular vector along the screen edge
    const tx = -ny;
    const ty = nx;

    const tipX = x + nx * flameLen + tx * sway;
    const tipY = y + ny * flameLen + ty * sway;

    // Outer crimson-orange flame tongue
    const fGrad = ctx.createLinearGradient(x, y, tipX, tipY);
    fGrad.addColorStop(0, `rgba(220, 38, 38, ${0.85 * n.intensity})`);
    fGrad.addColorStop(0.45, `rgba(249, 115, 22, ${0.72 * n.intensity})`);
    fGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.moveTo(x - tx * flameW, y - ty * flameW);
    ctx.quadraticCurveTo(x + nx * flameLen * 0.55 - tx * flameW * 0.5, y + ny * flameLen * 0.55 - ty * flameW * 0.5, tipX, tipY);
    ctx.quadraticCurveTo(x + nx * flameLen * 0.55 + tx * flameW * 0.5, y + ny * flameLen * 0.55 + ty * flameW * 0.5, x + tx * flameW, y + ty * flameW);
    ctx.closePath();
    ctx.fill();

    // Hot yellow-white core tongue
    ctx.fillStyle = `rgba(254, 240, 138, ${0.65 * n.intensity})`;
    ctx.beginPath();
    ctx.moveTo(x - tx * flameW * 0.45, y - ty * flameW * 0.45);
    ctx.lineTo(x + nx * flameLen * 0.55 + tx * sway * 0.4, y + ny * flameLen * 0.55 + ty * sway * 0.4);
    ctx.lineTo(x + tx * flameW * 0.45, y + ty * flameW * 0.45);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}

function traceSmoothClosedPath(ctx: CanvasRenderingContext2D, pts: BloodPoint[], scale = 1) {
  const n = pts.length;
  if (n < 3) return;
  const startMx = (pts[n - 1].x + pts[0].x) * 0.5 * scale;
  const startMy = (pts[n - 1].y + pts[0].y) * 0.5 * scale;
  ctx.beginPath();
  ctx.moveTo(startMx, startMy);
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const mx = (cur.x + next.x) * 0.5 * scale;
    const my = (cur.y + next.y) * 0.5 * scale;
    ctx.quadraticCurveTo(cur.x * scale, cur.y * scale, mx, my);
  }
  ctx.closePath();
}

function traceBloodSpike(ctx: CanvasRenderingContext2D, sp: BloodSpike, scale: number) {
  const dx = Math.cos(sp.angle);
  const dy = Math.sin(sp.angle);
  const px = -dy;
  const py = dx;
  const start = sp.startDist * scale;
  const len = sp.length * scale;
  const baseHalfW = sp.baseWidth * 0.5 * scale;
  const curve = sp.curve * scale;
  const tipHalfW = sp.hasTipDrop ? Math.max(0.8, sp.tipDropR * 0.45 * scale) : 0.45;

  const sx = dx * start;
  const sy = dy * start;
  const mx = dx * (start + len * 0.48) + px * curve * 0.45;
  const my = dy * (start + len * 0.48) + py * curve * 0.45;
  const tx = dx * (start + len) + px * curve;
  const ty = dy * (start + len) + py * curve;

  ctx.beginPath();
  ctx.moveTo(sx - px * baseHalfW, sy - py * baseHalfW);
  ctx.quadraticCurveTo(mx - px * baseHalfW * 0.32, my - py * baseHalfW * 0.32, tx - px * tipHalfW, ty - py * tipHalfW);
  ctx.quadraticCurveTo(
    tx + dx * (sp.hasTipDrop ? sp.tipDropR * scale : 2 * scale),
    ty + dy * (sp.hasTipDrop ? sp.tipDropR * scale : 2 * scale),
    tx + px * tipHalfW,
    ty + py * tipHalfW
  );
  ctx.quadraticCurveTo(mx + px * baseHalfW * 0.32, my + py * baseHalfW * 0.32, sx + px * baseHalfW, sy + py * baseHalfW);
  ctx.closePath();
}

function traceBloodDroplet(ctx: CanvasRenderingContext2D, d: BloodDroplet, scale: number) {
  const rx = d.rx * scale;
  const ry = d.ry * scale;
  const tailLen = rx * (1 + d.taper * 0.38);

  ctx.save();
  ctx.translate(d.x * scale, d.y * scale);
  ctx.rotate(d.angle);
  ctx.beginPath();
  ctx.moveTo(-tailLen, 0);
  ctx.bezierCurveTo(-rx * 0.35, -ry * 0.55, rx * 0.25, -ry * 1.12, rx, 0);
  ctx.bezierCurveTo(rx * 0.25, ry * 1.12, -rx * 0.35, ry * 0.55, -tailLen, 0);
  ctx.closePath();
  ctx.restore();
}

function drawFullScreenBloodSplatters(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  splatters: BloodSplatter[]
) {
  if (splatters.length === 0) return;
  const sizeScale = Math.max(0.75, Math.min(1.25, Math.min(w, h) / 720));

  ctx.save();
  splatters.forEach((sp) => {
    // Smooth fade out during the last 1.6s of life
    const fade = Math.min(1, sp.life / 1.6) * sp.alpha;
    if (fade <= 0.01) return;

    const cx = sp.x * w;
    const cy = sp.y * h;
    const r = sp.radius * sizeScale;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = fade;

    // 1. Subtle liquid refraction shadow under splash so it reads on top of the dark rug & wood
    ctx.save();
    ctx.translate(0, 2.2 * sizeScale);
    ctx.fillStyle = 'rgba(20, 0, 2, 0.42)';
    traceSmoothClosedPath(ctx, sp.bodyPts, sizeScale);
    ctx.fill();
    sp.spikes.forEach((spike) => {
      traceBloodSpike(ctx, spike, sizeScale);
      ctx.fill();
    });
    ctx.restore();

    // Rich deep oxblood-crimson radial gradient (darker pooled meniscus rim, translucent ruby-crimson lit core)
    const bodyGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.08, r * 0.05, r * 0.08, r * 1.85);
    bodyGrad.addColorStop(0, 'rgba(148, 12, 18, 0.91)');
    bodyGrad.addColorStop(0.5, 'rgba(98, 6, 11, 0.95)');
    bodyGrad.addColorStop(1, 'rgba(46, 2, 6, 0.98)');

    // 2. Meandering gravity drips attached to actual lower body lobes (drawn under body fill so they join seamlessly!)
    sp.drips.forEach((d) => {
      if (d.len < 2) return;
      const len = d.len * sizeScale;
      const baseW = d.width * sizeScale;
      const ax = d.anchorX * sizeScale;
      const ay = d.anchorY * sizeScale;
      const steps = Math.max(6, Math.min(20, Math.ceil(len / 12)));
      const leftEdge: BloodPoint[] = [];
      const rightEdge: BloodPoint[] = [];
      let endX = ax;
      let endY = ay + len;

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const y = ay + t * len;
        const sway =
          Math.sin(t * d.len * d.wobbleFreq + d.wobblePhase) *
          d.wobbleAmp *
          sizeScale *
          Math.min(1, t * 2.2);
        const x = ax + sway;
        // Surface-tension bulge along the trail + tapered neck + swollen drip tip
        const bulge = Math.exp(-Math.pow((t - d.bulgePos) / 0.1, 2)) * baseW * 0.16;
        const neckFactor =
          t < 0.18
            ? 0.68 - (t / 0.18) * 0.34
            : 0.34 + Math.max(0, (t - 0.82) / 0.18) * 0.24;
        const hw = Math.max(0.75, baseW * neckFactor + bulge);
        leftEdge.push({ x: x - hw, y });
        rightEdge.push({ x: x + hw, y });
        if (s === steps) {
          endX = x;
          endY = y;
        }
      }

      const tipR = Math.max(1.8, baseW * 0.68);
      const dripGrad = ctx.createLinearGradient(ax - baseW, ay, ax + baseW, endY);
      dripGrad.addColorStop(0, '#5a0408');
      dripGrad.addColorStop(0.55, '#82080f');
      dripGrad.addColorStop(1, '#410205');

      ctx.fillStyle = dripGrad;
      ctx.beginPath();
      ctx.moveTo(leftEdge[0].x, leftEdge[0].y);
      for (let s = 1; s < leftEdge.length; s++) {
        ctx.lineTo(leftEdge[s].x, leftEdge[s].y);
      }
      ctx.arc(endX, endY + tipR * 0.35, tipR, Math.PI, 0, true);
      for (let s = rightEdge.length - 1; s >= 0; s--) {
        ctx.lineTo(rightEdge[s].x, rightEdge[s].y);
      }
      ctx.closePath();
      ctx.fill();

      // Subtle dark meniscus outline for wet thickness
      ctx.strokeStyle = 'rgba(34, 1, 4, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Crisp thin specular wet highlight along the drip trail & bottom bead
      if (len > 14) {
        ctx.strokeStyle = 'rgba(255, 240, 236, 0.38)';
        ctx.lineWidth = Math.max(0.8, baseW * 0.2);
        ctx.lineCap = 'round';
        ctx.beginPath();
        const startIdx = Math.min(leftEdge.length - 1, 1);
        const endIdx = Math.max(startIdx, leftEdge.length - 2);
        ctx.moveTo(leftEdge[startIdx].x + baseW * 0.26, leftEdge[startIdx].y + 2);
        for (let s = startIdx + 1; s <= endIdx; s++) {
          ctx.lineTo(leftEdge[s].x + baseW * 0.24, leftEdge[s].y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 244, 240, 0.52)';
      ctx.lineWidth = Math.max(0.9, baseW * 0.22);
      ctx.beginPath();
      ctx.arc(endX, endY + tipR * 0.35, tipR * 0.62, Math.PI * 0.58, Math.PI * 0.98);
      ctx.stroke();
    });

    // 3. Outer dark meniscus rim behind spikes + body so the entire silhouette unifies with zero seam lines!
    ctx.strokeStyle = 'rgba(36, 1, 4, 0.62)';
    ctx.lineWidth = 2.4 * sizeScale;
    ctx.lineJoin = 'round';
    sp.spikes.forEach((spike) => {
      traceBloodSpike(ctx, spike, sizeScale);
      ctx.stroke();
      if (spike.hasTipDrop) {
        const dx = Math.cos(spike.angle);
        const dy = Math.sin(spike.angle);
        const px = -dy;
        const py = dx;
        const dist = (spike.startDist + spike.length + spike.tipDropR * 0.55) * sizeScale;
        const beadR = spike.tipDropR * sizeScale;
        const bx = dx * dist + px * spike.curve * sizeScale;
        const by = dy * dist + py * spike.curve * sizeScale;
        ctx.beginPath();
        ctx.ellipse(bx, by, beadR * 1.18, beadR * 0.85, spike.angle, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    traceSmoothClosedPath(ctx, sp.bodyPts, sizeScale);
    ctx.stroke();

    // 4. Radiating tapered impact spikes & cast-off fingers
    ctx.fillStyle = bodyGrad;
    sp.spikes.forEach((spike) => {
      traceBloodSpike(ctx, spike, sizeScale);
      ctx.fill();
      if (spike.hasTipDrop) {
        const dx = Math.cos(spike.angle);
        const dy = Math.sin(spike.angle);
        const px = -dy;
        const py = dx;
        const dist = (spike.startDist + spike.length + spike.tipDropR * 0.55) * sizeScale;
        const beadR = spike.tipDropR * sizeScale;
        const bx = dx * dist + px * spike.curve * sizeScale;
        const by = dy * dist + py * spike.curve * sizeScale;
        ctx.beginPath();
        ctx.ellipse(bx, by, beadR * 1.18, beadR * 0.85, spike.angle, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 5. Irregular multi-lobed main splash body (continuous over spike bases & drip anchors!)
    traceSmoothClosedPath(ctx, sp.bodyPts, sizeScale);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // 6. Darker thicker pooled interior pockets (organic shapes, no circles!)
    ctx.fillStyle = 'rgba(42, 2, 5, 0.48)';
    sp.poolPts.forEach((pool) => {
      traceSmoothClosedPath(ctx, pool, sizeScale);
      ctx.fill();
    });

    // 7. Elongated teardrop satellite droplets & fine directional mist
    sp.droplets.forEach((d) => {
      const distRatio = Math.min(1, Math.hypot(d.x, d.y) / (sp.radius * 3.0));
      // Finer outer mist reads slightly brighter translucent ruby-crimson
      ctx.fillStyle =
        distRatio > 0.58
          ? 'rgba(138, 12, 18, 0.84)'
          : distRatio > 0.28
          ? 'rgba(104, 7, 12, 0.92)'
          : 'rgba(68, 4, 8, 0.95)';
      traceBloodDroplet(ctx, d, sizeScale);
      ctx.fill();

      // Tiny crisp wet glint aligned to the droplet's local frame
      if (d.rx > 4.2) {
        ctx.save();
        ctx.translate(d.x * sizeScale, d.y * sizeScale);
        ctx.rotate(d.angle);
        ctx.fillStyle = 'rgba(255, 244, 240, 0.38)';
        ctx.beginPath();
        ctx.ellipse(
          d.rx * 0.14 * sizeScale,
          -d.ry * 0.34 * sizeScale,
          d.rx * 0.28 * sizeScale,
          d.ry * 0.16 * sizeScale,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
      }
    });

    // 8. Crisp curved glass-meniscus specular glints along upper-left lobes of main body
    if (sp.bodyPts.length >= 6) {
      ctx.strokeStyle = 'rgba(255, 244, 240, 0.44)';
      ctx.lineWidth = Math.max(1.1, 1.7 * sizeScale);
      ctx.lineCap = 'round';
      for (let i = 0; i < sp.bodyPts.length; i++) {
        const cur = sp.bodyPts[i];
        const next = sp.bodyPts[(i + 1) % sp.bodyPts.length];
        // Pick segments facing upper-left (classic overhead glass reflection)
        if (cur.y < -sp.radius * 0.18 && cur.x < sp.radius * 0.15 && i % 2 === 0) {
          ctx.beginPath();
          ctx.moveTo(cur.x * 0.76 * sizeScale, cur.y * 0.76 * sizeScale);
          ctx.quadraticCurveTo(
            ((cur.x + next.x) * 0.5) * 0.8 * sizeScale,
            ((cur.y + next.y) * 0.5) * 0.8 * sizeScale,
            next.x * 0.72 * sizeScale,
            next.y * 0.72 * sizeScale
          );
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  });
  ctx.restore();
}

// ============================================================================
// HELPER GEOMETRY & STORYBOOK 2D ART RENDERERS
// ============================================================================

function distPointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - x1, py - y1);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - x2, py - y2);
  const b = c1 / c2;
  return Math.hypot(px - (x1 + b * vx), py - (y1 + b * vy));
}

function drawFloorFire(ctx: CanvasRenderingContext2D, ff: FloorFire, time: number) {
  const fade = Math.min(1, ff.life / 1.0);
  const flicker = 0.8 + 0.25 * Math.sin(time * 16 + ff.seed);
  const sway = Math.sin(time * 11 + ff.seed) * 4;
  ctx.save();
  ctx.globalAlpha = fade;

  // Ground scorch glow
  const g = ctx.createRadialGradient(ff.x, ff.y, 2, ff.x, ff.y, ff.size * 1.9);
  g.addColorStop(0, 'rgba(251, 146, 60, 0.55)');
  g.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(ff.x, ff.y, ff.size * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Outer orange flame
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.moveTo(ff.x - ff.size * 0.55, ff.y + 4);
  ctx.quadraticCurveTo(ff.x - ff.size * 0.65, ff.y - ff.size * 0.7 * flicker, ff.x + sway, ff.y - ff.size * 1.65 * flicker);
  ctx.quadraticCurveTo(ff.x + ff.size * 0.65, ff.y - ff.size * 0.7 * flicker, ff.x + ff.size * 0.55, ff.y + 4);
  ctx.closePath();
  ctx.fill();

  // Inner golden core
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(ff.x - ff.size * 0.28, ff.y + 2);
  ctx.quadraticCurveTo(ff.x, ff.y - ff.size * 1.05 * flicker, ff.x + ff.size * 0.28, ff.y + 2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawParlorRoom(ctx: CanvasRenderingContext2D, time: number, snow: SnowFlake[]) {
  const floorGrad = ctx.createLinearGradient(0, 128, 0, WORLD_H);
  floorGrad.addColorStop(0, '#5a3622');
  floorGrad.addColorStop(0.5, '#6a4028');
  floorGrad.addColorStop(1, '#4b2c1b');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 125, WORLD_W, WORLD_H - 125);

  ctx.strokeStyle = 'rgba(26, 12, 6, 0.25)';
  ctx.lineWidth = 1.5;
  for (let y = 148; y < WORLD_H; y += 34) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_W, y);
    ctx.stroke();
    const offset = ((y / 34) % 2) * 90;
    for (let x = offset; x < WORLD_W; x += 180) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 34);
      ctx.stroke();
    }
  }

  const wallGrad = ctx.createLinearGradient(0, 0, 0, 126);
  wallGrad.addColorStop(0, '#182b27');
  wallGrad.addColorStop(1, '#203b34');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, WORLD_W, 126);

  ctx.fillStyle = 'rgba(255, 240, 200, 0.03)';
  for (let x = 0; x < WORLD_W; x += 36) {
    ctx.fillRect(x, 0, 14, 126);
  }

  ctx.fillStyle = '#3b2114';
  ctx.fillRect(0, 114, WORLD_W, 15);
  ctx.fillStyle = '#7c4d31';
  ctx.fillRect(0, 114, WORLD_W, 3);

  drawWinterWindow(ctx, 215, 18, 170, 82, snow);
  drawWinterWindow(ctx, 735, 18, 170, 82, snow);

  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  for (let gx = 0; gx < WORLD_W; gx += 160) {
    ctx.beginPath();
    ctx.moveTo(gx, 8);
    ctx.quadraticCurveTo(gx + 80, 32, gx + 160, 8);
    ctx.stroke();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(gx, 10, 6, 0, Math.PI * 2);
    ctx.fill();
    const blink = Math.sin(time * 3 + gx) > 0;
    ctx.fillStyle = blink ? '#fde047' : '#fb923c';
    ctx.beginPath();
    ctx.arc(gx + 80, 20, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFireplace(ctx, WORLD_W / 2, 124, time);
}

function drawWinterWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  snow: SnowFlake[]
) {
  ctx.save();
  const skyGrad = ctx.createLinearGradient(x, y, x, y + h);
  skyGrad.addColorStop(0, '#0f172a');
  skyGrad.addColorStop(1, '#1e3a5f');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(x, y, w, h);

  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.beginPath();
  ctx.arc(x + w - 34, y + 22, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
  snow.forEach((s) => {
    const sx = x + (s.x % w);
    const sy = y + (s.y % h);
    ctx.beginPath();
    ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.5, y + h, w * 0.52, 10, 0, Math.PI, 0);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#5c341f';
  ctx.lineWidth = 6;
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.moveTo(x, y + h / 2);
  ctx.lineTo(x + w, y + h / 2);
  ctx.stroke();
}

function drawFireplace(ctx: CanvasRenderingContext2D, cx: number, bottomY: number, time: number) {
  const w = 210;
  const h = 104;
  const left = cx - w / 2;
  const top = bottomY - h;

  ctx.fillStyle = '#57362b';
  ctx.fillRect(left, top, w, h);
  ctx.strokeStyle = '#3d221a';
  ctx.lineWidth = 2;
  ctx.strokeRect(left, top, w, h);

  ctx.fillStyle = '#4a2614';
  ctx.fillRect(left - 14, top - 6, w + 28, 16);
  ctx.fillStyle = '#7c4427';
  ctx.fillRect(left - 14, top - 6, w + 28, 4);

  ctx.fillStyle = '#1a0d0b';
  ctx.beginPath();
  ctx.roundRect(cx - 56, bottomY - 62, 112, 62, [24, 24, 0, 0]);
  ctx.fill();

  ctx.fillStyle = '#451a03';
  ctx.fillRect(cx - 34, bottomY - 16, 68, 10);

  const flicker = Math.sin(time * 12) * 4;
  const fireGrad = ctx.createRadialGradient(cx, bottomY - 22, 4, cx, bottomY - 22, 48);
  fireGrad.addColorStop(0, '#fef08a');
  fireGrad.addColorStop(0.45, '#f97316');
  fireGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = fireGrad;
  ctx.beginPath();
  ctx.arc(cx, bottomY - 24, 42 + flicker * 0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.moveTo(cx - 24, bottomY - 12);
  ctx.quadraticCurveTo(cx - 10, bottomY - 46 - flicker, cx, bottomY - 38 + flicker);
  ctx.quadraticCurveTo(cx + 14, bottomY - 50 + flicker, cx + 24, bottomY - 12);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(cx - 12, bottomY - 12);
  ctx.quadraticCurveTo(cx, bottomY - 36 + flicker, cx + 12, bottomY - 12);
  ctx.fill();

  const stockingColors = ['#dc2626', '#16a34a', '#b91c1c'];
  [-72, 0, 72].forEach((ox, idx) => {
    const sx = cx + ox;
    const sy = top + 10;
    ctx.fillStyle = stockingColors[idx];
    ctx.beginPath();
    ctx.roundRect(sx - 7, sy, 14, 22, 4);
    ctx.roundRect(sx - 7, sy + 14, 20, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(sx - 8, sy - 1, 16, 6);
  });
}

function drawNordicRug(ctx: CanvasRenderingContext2D) {
  const rx = 250;
  const ry = 235;
  const rw = 620;
  const rh = 315;

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.roundRect(rx + 4, ry + 6, rw, rh, 12);
  ctx.fill();

  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.roundRect(rx, ry, rw, rh, 10);
  ctx.fill();

  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 14;
  ctx.strokeRect(rx + 16, ry + 16, rw - 32, rh - 32);

  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(rx + 28, ry + 28, rw - 56, rh - 56);
  ctx.setLineDash([]);

  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(254, 243, 199, 0.22)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 74);
    ctx.moveTo(0, 48);
    ctx.lineTo(14, 60);
    ctx.moveTo(0, 48);
    ctx.lineTo(-14, 60);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChristmasTree(ctx: CanvasRenderingContext2D, time: number) {
  const tx = 86;
  const ty = 198;

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(tx, ty + 24, 58, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#451a03';
  ctx.fillRect(tx - 10, ty + 2, 20, 22);

  const tiers = [
    { y: ty + 8, w: 66, h: 48, col: '#14532d' },
    { y: ty - 24, w: 54, h: 46, col: '#166534' },
    { y: ty - 54, w: 40, h: 42, col: '#15803d' },
    { y: ty - 80, w: 26, h: 34, col: '#16a34a' },
  ];
  tiers.forEach((t) => {
    ctx.fillStyle = t.col;
    ctx.beginPath();
    ctx.moveTo(tx, t.y - t.h);
    ctx.lineTo(tx - t.w, t.y);
    ctx.lineTo(tx + t.w, t.y);
    ctx.closePath();
    ctx.fill();
  });

  const bulbs = [
    { dx: -26, dy: -4, c: '#ef4444' },
    { dx: 22, dy: -6, c: '#fde047' },
    { dx: 0, dy: -22, c: '#38bdf8' },
    { dx: -18, dy: -36, c: '#fde047' },
    { dx: 16, dy: -42, c: '#ef4444' },
    { dx: -8, dy: -66, c: '#f472b6' },
    { dx: 10, dy: -72, c: '#fde047' },
  ];
  bulbs.forEach((b, idx) => {
    const pulse = 0.65 + 0.35 * Math.sin(time * 4 + idx * 1.4);
    ctx.fillStyle = b.c;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.arc(tx + b.dx, ty + b.dy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  const starY = ty - 116;
  ctx.fillStyle = '#fde047';
  drawStar(ctx, tx, starY, 5, 13, 6);
  ctx.fill();
}

function drawGiftBoxes(ctx: CanvasRenderingContext2D) {
  const gifts = [
    { x: 42, y: 215, w: 28, h: 22, c: '#dc2626', r: '#fde047' },
    { x: 112, y: 212, w: 32, h: 24, c: '#2563eb', r: '#f8fafc' },
    { x: 1020, y: 158, w: 34, h: 26, c: '#16a34a', r: '#ef4444' },
    { x: 1054, y: 182, w: 24, h: 20, c: '#9333ea', r: '#fde047' },
  ];
  gifts.forEach((g) => {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(g.x + 3, g.y + 4, g.w, g.h);
    ctx.fillStyle = g.c;
    ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.fillStyle = g.r;
    ctx.fillRect(g.x + g.w / 2 - 2.5, g.y, 5, g.h);
    ctx.fillRect(g.x, g.y + g.h / 2 - 2.5, g.w, 5);
  });
}

function drawCandle(ctx: CanvasRenderingContext2D, c: Candle, time: number) {
  const x = c.x;
  const y = c.y;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 20, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!c.lit) {
    const pulse = 0.4 + 0.3 * Math.sin(time * 4 + c.flickerOffset);
    ctx.strokeStyle = `rgba(253, 224, 71, ${pulse * 0.6})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 26, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Brass saucer
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 17, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(x, y, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const topY = y - c.height;
  ctx.fillStyle = c.lit ? '#fffbeb' : '#cbd5e1';
  ctx.beginPath();
  ctx.roundRect(x - 7, topY, 14, c.height + 1, [4, 4, 2, 2]);
  ctx.fill();

  ctx.fillStyle = c.lit ? '#fef3c7' : '#94a3b8';
  ctx.beginPath();
  ctx.roundRect(x + 2, topY + 2, 4, 9, 2);
  ctx.fill();

  // Wick
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, topY);
  ctx.lineTo(x, topY - 5);
  ctx.stroke();

  // 0.5s Lighting Progress Ring!
  if (!c.lit && c.lightProgress > 0.02) {
    ctx.save();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, topY - 10, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c.lightProgress);
    ctx.stroke();
    // Little spark at wick while lighting
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(x, topY - 6, 4 + c.lightProgress * 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (c.lit) {
    const sway = Math.sin(time * 11 + c.flickerOffset) * 2.2;
    const bounce = c.justLitTimer > 0 ? 1 + c.justLitTimer * 0.85 : 1;

    if (c.flameStyle === 'afterburner') {
      // =====================================================================
      // BERSERKER FRENZY 3RD TRIGGER: DEEP-RED JET AFTERBURNER / BUNSEN FLAME!
      // =====================================================================
      const jetFlicker = 0.88 + 0.18 * Math.sin(time * 36 + c.flickerOffset);
      const jetHeight = 112 * jetFlicker * bounce;

      // Intense deep crimson halo
      const halo = ctx.createRadialGradient(x, topY - 35, 4, x, topY - 35, 62);
      halo.addColorStop(0, 'rgba(239, 68, 68, 0.85)');
      halo.addColorStop(0.5, 'rgba(153, 27, 27, 0.42)');
      halo.addColorStop(1, 'rgba(127, 29, 29, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, topY - 35, 62, 0, Math.PI * 2);
      ctx.fill();

      // Soaring deep-red jet plume (narrow pressurized Bunsen/afterburner cone!)
      const jetGrad = ctx.createLinearGradient(x, topY - 4, x, topY - jetHeight);
      jetGrad.addColorStop(0, '#991b1b');
      jetGrad.addColorStop(0.28, '#dc2626');
      jetGrad.addColorStop(0.7, '#ef4444');
      jetGrad.addColorStop(1, 'rgba(185, 28, 28, 0)');
      ctx.fillStyle = jetGrad;
      ctx.beginPath();
      ctx.moveTo(x - 10, topY - 4);
      ctx.quadraticCurveTo(x - 14, topY - jetHeight * 0.45, x + sway * 0.3, topY - jetHeight);
      ctx.quadraticCurveTo(x + 14, topY - jetHeight * 0.45, x + 10, topY - 4);
      ctx.closePath();
      ctx.fill();

      // Inner pressurized bright crimson-white Bunsen cone
      ctx.fillStyle = '#fecaca';
      ctx.beginPath();
      ctx.moveTo(x - 4.5, topY - 5);
      ctx.lineTo(x, topY - jetHeight * 0.62);
      ctx.lineTo(x + 4.5, topY - 5);
      ctx.closePath();
      ctx.fill();

      // Supersonic Mach shock-diamond rings pulsing up the red jet!
      for (let m = 0; m < 4; m++) {
        const dy = 18 + m * 20 + ((time * 90) % 16);
        if (dy < jetHeight * 0.82) {
          const wDiamond = Math.max(2, 6.5 - m * 1.1);
          ctx.fillStyle = 'rgba(254, 226, 226, 0.88)';
          ctx.beginPath();
          ctx.moveTo(x, topY - dy - 6);
          ctx.lineTo(x + wDiamond, topY - dy);
          ctx.lineTo(x, topY - dy + 6);
          ctx.lineTo(x - wDiamond, topY - dy);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (c.flameStyle === 'divine') {
      // =====================================================================
      // ANGELIC BLAST 3RD TRIGGER: DIVINE FIRE + FLOATING LITTLE HALO!
      // =====================================================================
      const halo = ctx.createRadialGradient(x, topY - 16, 2, x, topY - 16, 48 * bounce);
      halo.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      halo.addColorStop(0.45, 'rgba(253, 224, 71, 0.48)');
      halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, topY - 16, 48 * bounce, 0, Math.PI * 2);
      ctx.fill();

      // Tall radiant golden-white divine flame
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(x, topY - 4);
      ctx.quadraticCurveTo(x - 11 * bounce, topY - 18 * bounce, x + sway * 0.5, topY - 36 * bounce);
      ctx.quadraticCurveTo(x + 11 * bounce, topY - 18 * bounce, x, topY - 4);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x, topY - 6);
      ctx.quadraticCurveTo(x - 5.5 * bounce, topY - 15 * bounce, x + sway * 0.25, topY - 26 * bounce);
      ctx.quadraticCurveTo(x + 5.5 * bounce, topY - 15 * bounce, x, topY - 6);
      ctx.fill();

      // Little glowing hovering HALO above every candle!
      const haloFloat = Math.sin(time * 5 + c.flickerOffset) * 2.5;
      ctx.save();
      ctx.strokeStyle = '#fef08a';
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, topY - 45 + haloFloat, 13, 4.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      // Standard warm candlelight (or extra vibrant laser-wildfire!)
      const isLaserFire = c.flameStyle === 'laserfire';
      const scaleF = (isLaserFire ? 1.35 : 1.0) * bounce;
      const halo = ctx.createRadialGradient(x, topY - 12, 2, x, topY - 12, 36 * scaleF);
      halo.addColorStop(0, isLaserFire ? 'rgba(254, 215, 170, 0.9)' : 'rgba(254, 240, 138, 0.8)');
      halo.addColorStop(0.5, isLaserFire ? 'rgba(244, 63, 94, 0.35)' : 'rgba(251, 146, 60, 0.3)');
      halo.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, topY - 12, 36 * scaleF, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isLaserFire ? '#f43f5e' : '#f97316';
      ctx.beginPath();
      ctx.moveTo(x, topY - 4);
      ctx.quadraticCurveTo(x - 8 * scaleF, topY - 13 * scaleF, x + sway, topY - 25 * scaleF);
      ctx.quadraticCurveTo(x + 8 * scaleF, topY - 13 * scaleF, x, topY - 4);
      ctx.fill();

      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.moveTo(x, topY - 6);
      ctx.quadraticCurveTo(x - 4 * scaleF, topY - 11 * scaleF, x + sway * 0.5, topY - 18 * scaleF);
      ctx.quadraticCurveTo(x + 4 * scaleF, topY - 11 * scaleF, x, topY - 6);
      ctx.fill();
    }
  }

  // 0.25s Snuff Danger Ring when a critter is blowing on this candle!
  if (c.snuffProgress > 0.04) {
    ctx.save();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(x, topY - 10, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c.snuffProgress);
    ctx.stroke();
    ctx.restore();
  }
}

function drawCritter(ctx: CanvasRenderingContext2D, cr: Critter, time: number) {
  ctx.save();
  ctx.translate(cr.x, cr.y);

  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 14, 15, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  const hop = cr.stunTimer > 0 ? 0 : Math.abs(Math.sin(cr.wobble)) * 5;
  ctx.translate(0, -hop);
  if (cr.stunTimer > 0) {
    ctx.rotate(cr.knockSpin);
  }

  const isSoot = cr.kind === 'soot';
  const bodyColor = cr.flashTimer > 0 ? '#ffffff' : isSoot ? '#2e223d' : '#38bdf8';
  const rimColor = isSoot ? '#4c1d95' : '#0284c7';

  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.moveTo(-12, -4);
  ctx.lineTo(-20, -18);
  ctx.lineTo(-4, -12);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(12, -4);
  ctx.lineTo(20, -18);
  ctx.lineTo(4, -12);
  ctx.fill();

  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, isSoot ? 15 : 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isSoot ? '#d97706' : '#e0f2fe';
  ctx.beginPath();
  ctx.moveTo(-8, -12);
  ctx.lineTo(0, -25);
  ctx.lineTo(8, -12);
  ctx.closePath();
  ctx.fill();

  const eyeColor = isSoot ? '#fde047' : '#fef08a';
  ctx.fillStyle = cr.stunTimer > 0 ? '#fb7185' : eyeColor;
  ctx.beginPath();
  ctx.arc(-5, -2, 3.2, 0, Math.PI * 2);
  ctx.arc(5, -2, 3.2, 0, Math.PI * 2);
  ctx.fill();

  if (cr.snuffingCandleId !== null) {
    ctx.fillStyle = isSoot ? '#6d28d9' : '#bae6fd';
    ctx.beginPath();
    ctx.arc(-8, 4, 4.5, 0, Math.PI * 2);
    ctx.arc(8, 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (cr.stunTimer > 0) {
    ctx.rotate(-cr.knockSpin);
    for (let s = 0; s < 3; s++) {
      const a = time * 8 + (s * Math.PI * 2) / 3;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 16, -24 + Math.sin(a) * 5, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: number;
    walkCycle: number;
    dashTimer: number;
  },
  charId: CharacterId,
  displayName: string,
  specialPhase: SpecialPhase,
  windupTimer: number,
  windupDuration: number,
  isUltimate: boolean,
  lastLaserEye: -1 | 1,
  laserEyeFlashTimer: number,
  time: number
) {
  const cfg = CHARACTERS[charId];
  const specialActive = specialPhase === 'active';
  const isWindup = specialPhase === 'windup';

  ctx.save();
  ctx.translate(player.x, player.y);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 20, charId === 'angelic' ? 23 : 19, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2-Second Wind-Up Charge Ring!
  if (isWindup) {
    const prog = 1 - Math.max(0, windupTimer) / Math.max(0.1, windupDuration);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = cfg.accentColor;
    ctx.lineWidth = isUltimate ? 6.5 : 5;
    ctx.beginPath();
    ctx.arc(0, 0, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.stroke();

    // Pulsing rising aura
    const aura = ctx.createRadialGradient(0, -6, 6, 0, -6, 48 + prog * 26);
    aura.addColorStop(0, cfg.accentGlow);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -6, 48 + prog * 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Active Special magic circle
  if (specialActive) {
    ctx.save();
    ctx.strokeStyle = cfg.accentColor;
    ctx.lineWidth = 3.5;
    ctx.globalAlpha = 0.72 + 0.25 * Math.sin(time * 16);
    ctx.beginPath();
    ctx.ellipse(0, 18, 36, 16, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const bob = Math.abs(Math.sin(player.walkCycle)) * 4.5;
  ctx.translate(0, -bob);

  // FRENZY WHIRLWIND SPINNING CANDY AXES!
  if (specialActive && charId === 'frenzy') {
    ctx.save();
    ctx.rotate(time * 24);
    [-1, 1].forEach((dir) => {
      ctx.save();
      ctx.scale(dir, 1);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(66, 0);
      ctx.stroke();
      ctx.strokeStyle = '#dc2626';
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(46, -24);
      ctx.quadraticCurveTo(78, 0, 46, 24);
      ctx.lineTo(42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }

  // ANGELIC WINGS during Angelic Blast!
  if ((specialActive || isWindup) && charId === 'angelic') {
    const flap = Math.sin(time * 10) * 0.22;
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.scale(side, 1);
      ctx.rotate(-0.25 + flap);
      ctx.fillStyle = 'rgba(254, 249, 195, 0.92)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, -8);
      ctx.quadraticCurveTo(48, -36, 60, -10);
      ctx.quadraticCurveTo(46, 4, 50, 12);
      ctx.quadraticCurveTo(28, 12, 10, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
  }

  const footSwing = Math.sin(player.walkCycle) * 5;

  // =========================================================================
  // CHARACTER 1: Nora: Gemütlich, weihnachtlich gelaunt und mit festlichem Pullover
  // =========================================================================
  if (charId === 'angelic') {
    // Boots
    ctx.fillStyle = '#3b2114';
    ctx.beginPath();
    ctx.ellipse(-7, 17 + footSwing * 0.35, 6, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(7, 17 - footSwing * 0.35, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark leggings/pants
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-10, 7, 8, 10);
    ctx.fillRect(2, 7, 8, 10);

    // Medium-length dark blonde hair (back layer falling to shoulders)
    ctx.fillStyle = '#9b7b3e';
    ctx.beginPath();
    ctx.roundRect(-16, -32, 32, 26, [14, 14, 8, 8]);
    ctx.fill();

    // Slightly rounder cozy Christmas sweater torso!
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.ellipse(0, 1, 19, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Festive green & gold Nordic knit band across sweater
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.roundRect(-18, -2, 36, 7, 3);
    ctx.fill();
    [-10, 0, 10].forEach((sx) => {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sx, 1.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    });
    // White ribbed collar
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(0, -10, 8, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = '#fde2c8';
    ctx.beginPath();
    ctx.arc(0, -21, 13.5, 0, Math.PI * 2);
    ctx.fill();

    // Medium-length dark blonde hair framing sides & bangs
    ctx.fillStyle = '#a68443';
    ctx.beginPath();
    ctx.arc(0, -23, 13.5, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
    ctx.fillStyle = '#8d6e35';
    ctx.beginPath();
    ctx.roundRect(-15, -24, 5, 19, 3);
    ctx.roundRect(10, -24, 5, 19, 3);
    ctx.fill();

    // Floating Golden Halo
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = specialActive ? 4 : 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -40, 13, 4.2, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Rosy cheeks & warm eyes
    ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.beginPath();
    ctx.arc(-7.5, -18, 2.6, 0, Math.PI * 2);
    ctx.arc(7.5, -18, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(-4.5, -21, 2.1, 0, Math.PI * 2);
    ctx.arc(4.5, -21, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // =========================================================================
  // CHARACTER 2: Enna: Lang und dünn in Hoodie & weiten Hosen
  // =========================================================================
  else if (charId === 'laser') {
    // Sneakers peeking beneath baggy pants
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(-6.5, 18 + footSwing * 0.4, 5.5, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(6.5, 18 - footSwing * 0.4, 5.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Distinct BAGGY WIDE-LEG PANTS!
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    // Left baggy pant leg
    ctx.moveTo(-9, 3);
    ctx.lineTo(-14, 17 + footSwing * 0.35);
    ctx.lineTo(-1, 17 + footSwing * 0.35);
    ctx.lineTo(-1, 5);
    // Right baggy pant leg
    ctx.lineTo(1, 5);
    ctx.lineTo(1, 17 - footSwing * 0.35);
    ctx.lineTo(14, 17 - footSwing * 0.35);
    ctx.lineTo(9, 3);
    ctx.closePath();
    ctx.fill();

    // Long light blonde hair (back layer)
    ctx.fillStyle = '#f7e396';
    ctx.beginPath();
    ctx.roundRect(-13.5, -34, 27, 29, [13, 13, 6, 6]);
    ctx.fill();

    // Slim Hoodie torso
    ctx.fillStyle = '#27273f';
    ctx.beginPath();
    ctx.roundRect(-12, -12, 24, 18, 7);
    ctx.fill();
    // Hoodie kangaroo pocket & hood rim + white drawstrings
    ctx.fillStyle = '#1e1e32';
    ctx.beginPath();
    ctx.roundRect(-7, -2, 14, 6, 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-3.5, -10);
    ctx.lineTo(-3.5, -3);
    ctx.moveTo(3.5, -10);
    ctx.lineTo(3.5, -3);
    ctx.stroke();

    // Slim female head
    ctx.fillStyle = '#fde5d0';
    ctx.beginPath();
    ctx.ellipse(0, -23, 11.2, 12.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Light blonde parted hair & front strands
    ctx.fillStyle = '#fae9a8';
    ctx.beginPath();
    ctx.arc(0, -25, 11.8, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
    ctx.fillStyle = '#f3d87a';
    ctx.beginPath();
    ctx.roundRect(-13, -26, 4, 21, 2);
    ctx.roundRect(9, -26, 4, 21, 2);
    ctx.fill();

    // Eyes (alternating flaring crimson eye bursts during active, both glowing during windup!)
    if (specialActive || isWindup) {
      const flashAlpha = specialActive ? Math.min(1, laserEyeFlashTimer / 0.11) : 0;
      ([-1, 1] as const).forEach((side) => {
        const ex = side * 4.2;
        const ey = -22;
        const isFiringEye = specialActive && side === lastLaserEye && flashAlpha > 0.05;
        const rOuter = isFiringEye ? 3.2 + flashAlpha * 2.0 : specialActive ? 2.5 : 2.8;

        ctx.fillStyle = isFiringEye ? '#ff2d55' : '#f43f5e';
        ctx.shadowColor = '#f43f5e';
        ctx.shadowBlur = isFiringEye ? 18 : specialActive ? 7 : 10;
        ctx.beginPath();
        ctx.arc(ex, ey, rOuter, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fff1f2';
        ctx.beginPath();
        ctx.arc(ex, ey, isFiringEye ? 1.8 + flashAlpha * 0.9 : 1.1, 0, Math.PI * 2);
        ctx.fill();

        // Crisp mini cross-flare on the eye that just fired!
        if (isFiringEye) {
          const flareLen = 7 + flashAlpha * 7;
          ctx.strokeStyle = `rgba(255, 241, 242, ${0.85 * flashAlpha})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(ex - flareLen, ey);
          ctx.lineTo(ex + flareLen, ey);
          ctx.moveTo(ex, ey - flareLen * 0.75);
          ctx.lineTo(ex, ey + flareLen * 0.75);
          ctx.stroke();
        }
      });
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(-4.2, -22, 2.1, 0, Math.PI * 2);
      ctx.arc(4.2, -22, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // =========================================================================
  // CHARACTER 3: Jan: Glatze, Bart, schwarzes T-shirt & Cargohosen
  // =========================================================================
  else {
    // Sturdy boots
    ctx.fillStyle = '#1f1a17';
    ctx.beginPath();
    ctx.ellipse(-7, 18 + footSwing * 0.38, 6.2, 3.8, 0, 0, Math.PI * 2);
    ctx.ellipse(7, 18 - footSwing * 0.38, 6.2, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Olive/Khaki CARGO PANTS with visible side cargo pockets!
    ctx.fillStyle = '#6b7048';
    ctx.beginPath();
    ctx.roundRect(-12, 4, 10.5, 13 + footSwing * 0.25, 2.5);
    ctx.roundRect(1.5, 4, 10.5, 13 - footSwing * 0.25, 2.5);
    ctx.fill();
    // Side cargo pockets
    ctx.fillStyle = '#535836';
    ctx.fillRect(-13.5, 8, 4, 5.5);
    ctx.fillRect(9.5, 8, 4, 5.5);

    // Bare forearms below short-sleeve Black T-Shirt
    ctx.fillStyle = '#f4cfa8';
    ctx.beginPath();
    ctx.roundRect(-18.5, -5, 5.5, 11, 2.5);
    ctx.roundRect(13, -5, 5.5, 11, 2.5);
    ctx.fill();

    // BLACK T-SHIRT torso + short sleeves
    ctx.fillStyle = '#111318';
    ctx.beginPath();
    ctx.roundRect(-14, -12, 28, 19, 5);
    ctx.fill();
    // Short sleeves
    ctx.fillRect(-19, -11, 6, 7.5);
    ctx.fillRect(13, -11, 6, 7.5);

    // Smooth BALD HEAD!
    ctx.fillStyle = '#f7d7b8';
    ctx.beginPath();
    ctx.ellipse(0, -24, 13.5, 14.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Shiny bald dome highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-4.5, -33, 4.5, 2, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // THICK FULL BEARD!
    ctx.fillStyle = '#4a2b17';
    ctx.beginPath();
    ctx.moveTo(-13, -22);
    ctx.quadraticCurveTo(-13, -7, 0, -5.5);
    ctx.quadraticCurveTo(13, -7, 13, -22);
    ctx.quadraticCurveTo(7, -18, 0, -18);
    ctx.quadraticCurveTo(-7, -18, -13, -22);
    ctx.closePath();
    ctx.fill();

    // Fierce eyes (blazing red-orange during Frenzy!)
    ctx.fillStyle = specialActive || isWindup ? '#fb923c' : '#1e293b';
    ctx.beginPath();
    ctx.arc(-4.5, -24, 2.3, 0, Math.PI * 2);
    ctx.arc(4.5, -24, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Name tag pill
  ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  const tw = ctx.measureText(displayName).width + 12;
  ctx.fillStyle = 'rgba(18, 12, 24, 0.76)';
  ctx.beginPath();
  ctx.roundRect(-tw / 2, 24, tw, 16, 8);
  ctx.fill();
  ctx.fillStyle = '#fef3c7';
  ctx.fillText(displayName, 0, 35.5);

  ctx.restore();
}

function drawSpecialEffects(
  ctx: CanvasRenderingContext2D,
  player: { x: number; y: number; aimAngle: number },
  charId: CharacterId,
  time: number
) {
  ctx.save();
  if (charId === 'angelic') {
    ctx.translate(player.x, player.y - 10);
    ctx.rotate(time * 0.7);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      const grad = ctx.createLinearGradient(0, 0, 0, -310);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(-44, -310);
      ctx.lineTo(44, -310);
      ctx.lineTo(10, 0);
      ctx.closePath();
      ctx.fill();
    }
  } else if (charId === 'frenzy') {
    ctx.translate(player.x, player.y);
    for (let r = 0; r < 3; r++) {
      ctx.save();
      ctx.rotate(time * (14 + r * 5) + r * 2.1);
      ctx.strokeStyle = r === 0 ? 'rgba(220, 38, 38, 0.82)' : 'rgba(249, 115, 22, 0.6)';
      ctx.lineWidth = 7 - r * 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 64 + r * 22, 0, Math.PI * 1.35);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawLaserBursts(ctx: CanvasRenderingContext2D, bursts: LaserBurst[]) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  bursts.forEach((b) => {
    const tailDist = Math.max(0, b.headDist - b.boltLen);
    const endDist = Math.min(b.maxDist, b.headDist);
    if (endDist <= tailDist + 1) return;

    const cosA = Math.cos(b.angle);
    const sinA = Math.sin(b.angle);
    const sx = b.originX + cosA * tailDist;
    const sy = b.originY + sinA * tailDist;
    const ex = b.originX + cosA * endDist;
    const ey = b.originY + sinA * endDist;

    // 1. Soft crimson outer glow tapering from bright leading head to fading tail
    const glowGrad = ctx.createLinearGradient(sx, sy, ex, ey);
    glowGrad.addColorStop(0, 'rgba(244, 63, 94, 0)');
    glowGrad.addColorStop(0.55, 'rgba(244, 63, 94, 0.35)');
    glowGrad.addColorStop(1, 'rgba(244, 63, 94, 0.68)');
    ctx.strokeStyle = glowGrad;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // 2. Crisp vibrant rose laser body
    const bodyGrad = ctx.createLinearGradient(sx, sy, ex, ey);
    bodyGrad.addColorStop(0, 'rgba(251, 113, 133, 0)');
    bodyGrad.addColorStop(0.35, 'rgba(251, 113, 133, 0.9)');
    bodyGrad.addColorStop(1, '#ff4d6d');
    ctx.strokeStyle = bodyGrad;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // 3. Hot white-pink core streak
    const coreGrad = ctx.createLinearGradient(sx, sy, ex, ey);
    coreGrad.addColorStop(0, 'rgba(255, 241, 242, 0)');
    coreGrad.addColorStop(0.45, 'rgba(255, 241, 242, 0.85)');
    coreGrad.addColorStop(1, '#ffffff');
    ctx.strokeStyle = coreGrad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // 4. Leading tip energy flare
    if (endDist < b.maxDist) {
      const tipGlow = ctx.createRadialGradient(ex, ey, 1, ex, ey, 14);
      tipGlow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      tipGlow.addColorStop(0.4, 'rgba(244, 63, 94, 0.65)');
      tipGlow.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = tipGlow;
      ctx.beginPath();
      ctx.arc(ex, ey, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]) {
  particles.forEach((p) => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;

    if (p.shape === 'star') {
      drawStar(ctx, 0, 0, 4, p.size, p.size * 0.45);
      ctx.fill();
    } else if (p.shape === 'feather') {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 1.3, p.size * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'slash') {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 2.1, p.size * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'confetti') {
      ctx.fillRect(-p.size * 0.6, -p.size * 0.4, p.size * 1.2, p.size * 0.8);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });
}

function drawLightingAtmosphere(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  player: { x: number; y: number },
  specialPhase: SpecialPhase,
  charId: CharacterId,
  time: number
) {
  const litRatio = candles.filter((c) => c.lit).length / candles.length;
  const darkness = Math.max(0.04, 0.45 - litRatio * 0.39);
  ctx.save();
  ctx.fillStyle = `rgba(10, 12, 28, ${specialPhase === 'active' ? darkness * 0.45 : darkness})`;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  ctx.globalCompositeOperation = 'lighter';
  candles.forEach((c) => {
    if (!c.lit) return;
    const isJet = c.flameStyle === 'afterburner';
    const rad = (isJet ? 155 : 115) + Math.sin(time * 9 + c.flickerOffset) * 8;
    const g = ctx.createRadialGradient(c.x, c.y - c.height - 6, 4, c.x, c.y - c.height - 6, rad);
    if (isJet) {
      g.addColorStop(0, 'rgba(239, 68, 68, 0.32)');
      g.addColorStop(0.5, 'rgba(185, 28, 28, 0.14)');
      g.addColorStop(1, 'rgba(153, 27, 27, 0)');
    } else {
      g.addColorStop(0, 'rgba(255, 210, 110, 0.24)');
      g.addColorStop(0.5, 'rgba(249, 115, 22, 0.08)');
      g.addColorStop(1, 'rgba(249, 115, 22, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, c.y - c.height - 6, rad, 0, Math.PI * 2);
    ctx.fill();
  });

  if (specialPhase === 'active') {
    const pulse = 0.16 + 0.07 * Math.sin(time * 18);
    const tint =
      charId === 'angelic'
        ? `rgba(253, 224, 71, ${pulse})`
        : charId === 'laser'
        ? `rgba(244, 63, 94, ${pulse * 0.9})`
        : `rgba(220, 38, 38, ${pulse})`;

    const g = ctx.createRadialGradient(player.x, player.y, 40, player.x, player.y, 680);
    g.addColorStop(0, tint);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }
  ctx.restore();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.closePath();
}
