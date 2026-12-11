import { MusicTrackId } from '../types';

/**
 * Easy-to-tweak gameplay & audio timing constants.
 * Adjust these numbers anytime to fine-tune the feel of your Christmas card game!
 */
export interface GameTuningConfig {
  /** Seconds player must stand near an unlit candle to light it (default: 0.5s) */
  candleLightTimeSec: number;
  /** Seconds a Snuff-Critter takes to blow out a lit candle (default: 0.25s) */
  candleSnuffTimeSec: number;
  /** Seconds of anticipation wind-up before a special attack launches (default: 2.0s) */
  specialWindupSec: number;
  /** Seconds the active special attack lasts after the wind-up completes */
  specialDurationSec: number;
  /** Seconds to smoothly crossfade between background and special music tracks */
  musicCrossfadeSec: number;
  /** Total special triggers allowed per run (1st & 2nd normal, 3rd = Ultimate!) */
  maxSpecialUses: number;
  /** Seconds to let the 3rd-trigger all-candle spectacle shine before showing the Victory Card */
  ultimateVictoryDelaySec: number;
}

export const DEFAULT_GAME_TUNING: GameTuningConfig = {
  candleLightTimeSec: 0.5,
  candleSnuffTimeSec: 0.25,
  specialWindupSec: 1.5,
  specialDurationSec: 5.5,
  musicCrossfadeSec: 1.0,
  maxSpecialUses: 3,
  ultimateVictoryDelaySec: 3.4,
};

/**
 * OPTIONAL STATIC MP3 OVERRIDES:
 * Drop your .mp3 files into the `public/music/` folder and set their paths here
 * (for example: `sleighbells: '/music/sleighbells.mp3'`).
 * Leave any entry empty (`''`) to use the built-in Web Audio synthesizer for that slot.
 * You can also load local .mp3 files live at runtime inside the in-game Music Mixer!
 */
export const DEFAULT_MP3_TRACKS: Record<MusicTrackId, string> = {
  sleighbells: '/music/ChristmasTuneCutToSize.mp3',
};
export const NORA_MP3_TRACKS: Record<MusicTrackId, string> = {
  angelic: '/music/GloriaChoirShotOneBlastOne.mp3',
  angelic_tier3: '/music/GloriaChoirShotOneBlastThree.mp3',
};
export const ENNA_MP3_TRACKS: Record<MusicTrackId, string> = {
  laser: '/music/HyperTechnoShotOneBlastTwo.mp3',
  laser_tier3: '/music/HyperTechnoShotTwoCutToSize.mp3',
};
export const JAN_MP3_TRACKS: Record<MusicTrackId, string> = {
  frenzy: '/music/DeathMetalShotOneBlastOne.mp3',
  frenzy_tier3: '/music/DeathMetalShotOneBlastThree.mp3',
};
