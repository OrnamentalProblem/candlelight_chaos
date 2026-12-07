export type CharacterId = 'angelic' | 'laser' | 'frenzy';

export type MusicTrackId =
  | 'sleighbells'
  | 'angelic'
  | 'angelic_tier3'
  | 'laser'
  | 'laser_tier3'
  | 'frenzy'
  | 'frenzy_tier3';

export type MusicMode = MusicTrackId;

export type SpecialPhase = 'idle' | 'windup' | 'active';

export type CandleFlameStyle = 'normal' | 'divine' | 'laserfire' | 'afterburner';

export interface CharacterConfig {
  id: CharacterId;
  defaultName: string;
  roleTitle: string;
  abilityName: string;
  ultimateName: string;
  musicLabel: string;
  ultimateMusicLabel: string;
  musicBpm: number;
  abilityShortDesc: string;
  ultimateShortDesc: string;
  accentColor: string;
  accentGlow: string;
  badgeBg: string;
  speedBonus: number;
}

export interface FamilyCardSettings {
  familyName: string;
  greetingHeadline: string;
  greetingMessage: string;
  year: string;
  characterNames: Record<CharacterId, string>;
}

export const CHARACTERS: Record<CharacterId, CharacterConfig> = {
  angelic: {
    id: 'angelic',
    defaultName: 'Nora',
    roleTitle: 'Cozy Christmas Angel',
    abilityName: 'Angelic Blast',
    ultimateName: 'Divine Illumination (3rd Use)',
    musicLabel: 'Christmas Choir & Cathedral Organ',
    ultimateMusicLabel: 'Apocalyptic Cathedral Choir & Mega-Organ',
    musicBpm: 96,
    abilityShortDesc:
      'Sends luminous screen ripples blasting critters away with cathedral choir & organ.',
    ultimateShortDesc:
      '3rd Trigger: Ignites ALL candles in divine fire, crowning flames with a glowing halo!',
    accentColor: '#f8d264',
    accentGlow: 'rgba(248, 210, 100, 0.55)',
    badgeBg: 'from-amber-400/25 to-yellow-600/20 border-amber-300/50 text-amber-100',
    speedBonus: 1.02,
  },
  laser: {
    id: 'laser',
    defaultName: 'Enna',
    roleTitle: 'Hoodie Laser Prodigy',
    abilityName: 'Laser Eyes',
    ultimateName: 'Wildfire Blaze (3rd Use)',
    musicLabel: 'HyperTechno Nu-Metal Riff',
    ultimateMusicLabel: 'Heavy Drop-C Nu-Metal Breakdown',
    musicBpm: 202,
    abilityShortDesc:
      'Twin eye laser beams zap critters into submission to Nu-Metal Techno Break Down.',
    ultimateShortDesc:
      '3rd Trigger: Sparks little fires all across the parlor floor, setting every candle ablaze!',
    accentColor: '#f43f5e',
    accentGlow: 'rgba(244, 63, 94, 0.6)',
    badgeBg: 'from-rose-500/25 to-fuchsia-700/20 border-rose-400/50 text-rose-100',
    speedBonus: 1.12,
  },
  frenzy: {
    id: 'frenzy',
    defaultName: 'Jan',
    roleTitle: 'Bearded Yule Berserker',
    abilityName: 'Frenzy',
    ultimateName: 'Crimson Afterburner (3rd Use)',
    musicLabel: '221 BPM Thrash Metal Blast',
    ultimateMusicLabel: '221 BPM Hyper-Thrash Shred Barrage',
    musicBpm: 221,
    abilityShortDesc:
      'Diablo-style spinning whirlwind that shreds critters to little soggy bits with Death/Thrash riffs.',
    ultimateShortDesc:
      '3rd Trigger: Erupts ALL candles into soaring, roaring hellfire!',
    accentColor: '#fb923c',
    accentGlow: 'rgba(251, 146, 60, 0.6)',
    badgeBg: 'from-orange-500/25 to-red-700/25 border-orange-400/50 text-orange-100',
    speedBonus: 1.0,
  },
};

export const DEFAULT_CARD_SETTINGS: FamilyCardSettings = {
  familyName: 'Bredehöft & Macheel',
  greetingHeadline: 'Frohe Weihnachten & einen guten Rutsch!',
  greetingMessage:
    'Wir wünschen Euch Freude, hell brennende Kerzen und genau die richtige festliche Musik für die Feiertage!',
  year: '2026',
  characterNames: {
    angelic: 'Nora',
    laser: 'Enna',
    frenzy: 'Jan',
  },
};

export function loadCardSettingsFromUrl(): FamilyCardSettings {
  try {
    const params = new URLSearchParams(window.location.search);
    const family = params.get('fam');
    const headline = params.get('hl');
    const msg = params.get('msg');
    const year = params.get('yr');
    const c1 = params.get('c1');
    const c2 = params.get('c2');
    const c3 = params.get('c3');

    return {
      familyName: family || DEFAULT_CARD_SETTINGS.familyName,
      greetingHeadline: headline || DEFAULT_CARD_SETTINGS.greetingHeadline,
      greetingMessage: msg || DEFAULT_CARD_SETTINGS.greetingMessage,
      year: year || DEFAULT_CARD_SETTINGS.year,
      characterNames: {
        angelic: c1 || DEFAULT_CARD_SETTINGS.characterNames.angelic,
        laser: c2 || DEFAULT_CARD_SETTINGS.characterNames.laser,
        frenzy: c3 || DEFAULT_CARD_SETTINGS.characterNames.frenzy,
      },
    };
  } catch {
    return DEFAULT_CARD_SETTINGS;
  }
}

export function buildShareUrl(settings: FamilyCardSettings): string {
  const url = new URL(window.location.href);
  url.search = '';
  if (settings.familyName !== DEFAULT_CARD_SETTINGS.familyName) {
    url.searchParams.set('fam', settings.familyName);
  }
  if (settings.greetingHeadline !== DEFAULT_CARD_SETTINGS.greetingHeadline) {
    url.searchParams.set('hl', settings.greetingHeadline);
  }
  if (settings.greetingMessage !== DEFAULT_CARD_SETTINGS.greetingMessage) {
    url.searchParams.set('msg', settings.greetingMessage);
  }
  if (settings.year !== DEFAULT_CARD_SETTINGS.year) {
    url.searchParams.set('yr', settings.year);
  }
  if (settings.characterNames.angelic !== DEFAULT_CARD_SETTINGS.characterNames.angelic) {
    url.searchParams.set('c1', settings.characterNames.angelic);
  }
  if (settings.characterNames.laser !== DEFAULT_CARD_SETTINGS.characterNames.laser) {
    url.searchParams.set('c2', settings.characterNames.laser);
  }
  if (settings.characterNames.frenzy !== DEFAULT_CARD_SETTINGS.characterNames.frenzy) {
    url.searchParams.set('c3', settings.characterNames.frenzy);
  }
  return url.toString();
}
