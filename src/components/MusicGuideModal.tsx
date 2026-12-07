import React, { useRef, useState } from 'react';
import {
  X,
  Music2,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Volume2,
  Square,
  Upload,
  Trash2,
  Sliders,
  Disc3,
  Radio,
} from 'lucide-react';
import { MusicTrackId } from '../types';
import { GameTuningConfig, DEFAULT_GAME_TUNING } from '../config/gameConfig';
import { CustomTrackInfo, musicEngine } from '../audio/MusicEngine';

interface MusicGuideModalProps {
  gameTuning: GameTuningConfig;
  onTuningChange: (next: GameTuningConfig) => void;
  onClose: () => void;
}

interface TrackSlotMeta {
  id: MusicTrackId;
  title: string;
  subtitle: string;
  badge: string;
  accent: string;
  prompt?: string;
}

const TRACK_SLOTS: TrackSlotMeta[] = [
  {
    id: 'sleighbells',
    title: 'Default Background — Sleigh Bell Tinkle',
    subtitle: 'Plays while dashing around & lighting candles',
    badge: 'DEFAULT',
    accent: 'border-amber-300/40 bg-amber-500/10 text-amber-200',
    prompt:
      'Whimsical cozy Christmas video game background loop, tinkling music box celesta, gentle jingling sleigh bells, playful pizzicato strings, warm Victorian holiday parlor vibe, cheerful, light, seamless instrumental loop, 124 BPM',
  },
  {
    id: 'angelic',
    title: 'Mom: Angelic Blast (1st & 2nd Trigger)',
    subtitle: 'Full Christmas Choir + Cathedral Pipe Organ',
    badge: 'CHOIR + ORGAN',
    accent: 'border-yellow-300/50 bg-yellow-400/15 text-yellow-100',
    prompt:
      'Monumental Christmas cathedral choir singing soaring harmonies, gigantic thunderous gothic pipe organ chords, booming timpani and tubular bells, dramatic holiday miracle, massive cathedral reverb, epic orchestral non-electronic',
  },
  {
    id: 'angelic_tier3',
    title: 'Mom: Angelic Blast — 3rd Trigger ULTIMATE',
    subtitle: 'Even stronger Choir + Mega-Organ (Divine Halo Candles)',
    badge: '3RD ULTIMATE',
    accent: 'border-yellow-200/80 bg-yellow-400/25 text-yellow-50',
    prompt:
      'Apocalyptic glorious Christmas cathedral finale, massive 100-voice soprano choir soaring high octaves, earth-shaking cathedral pipe organ full stops, crashing orchestral cymbals, tubular bells and triumphant brass fanfare, radiant divine miracle',
  },
  {
    id: 'laser',
    title: 'Teen: Laser Eyes (1st & 2nd Trigger)',
    subtitle: 'Drop-D Nu-Metal Heavy Groove',
    badge: 'NU-METAL',
    accent: 'border-rose-400/50 bg-rose-500/15 text-rose-100',
    prompt:
      '2000s nu-metal instrumental riff, heavy drop-D palm-muted distorted electric guitars, bouncy syncopated groove, high-pitched cracking acoustic snare drum, growling slap bass, subtle turntable scratch texture, aggressive energetic teen anthem, no vocals',
  },
  {
    id: 'laser_tier3',
    title: 'Teen: Laser Eyes — 3rd Trigger ULTIMATE',
    subtitle: 'Even heavier Drop-C Nu-Metal Overdrive (Map-Wide Fires)',
    badge: '3RD ULTIMATE',
    accent: 'border-rose-300/80 bg-rose-500/25 text-rose-50',
    prompt:
      'Massive crushing drop-C nu-metal climax breakdown, double-tracked ultra-heavy distorted guitars, furious double-kick accents, screaming harmonic guitar squeals, explosive live drums, unstoppable wildfire energy, instrumental no vocals',
  },
  {
    id: 'frenzy',
    title: 'Dad: Frenzy (1st & 2nd Trigger)',
    subtitle: '212 BPM Thrash Metal Bloodbath Whirlwind',
    badge: 'THRASH METAL',
    accent: 'border-orange-400/50 bg-orange-500/15 text-orange-100',
    prompt:
      'Blistering 1980s thrash metal instrumental blast, 212 BPM relentless double-kick bass drum barrage, fast galloping high-gain distorted electric guitar riffs in E minor, explosive crash cymbals, berserker battle fury, raw live guitars and drums, no vocals',
  },
  {
    id: 'frenzy_tier3',
    title: 'Dad: Frenzy — 3rd Trigger ULTIMATE',
    subtitle: '236 BPM Hyper-Thrash Blast Beats (Red Jet Afterburner Candles + Ending Card)',
    badge: '3RD ULTIMATE',
    accent: 'border-red-400/80 bg-red-600/25 text-red-50',
    prompt:
      'Insane 236 BPM hyper-thrash speed metal climax, relentless machine-gun blast beats and double-kick drums, harmonized twin-guitar shred solo over ferocious tremolo riffs, raw analog metal chaos, explosive live stadium drums, instrumental',
  },
];

const AI_TOOLS = [
  {
    name: 'Suno (v4+)',
    bestFor: 'Full Choir + Pipe Organ, Nu-Metal & Thrash Metal',
    url: 'https://suno.com',
    notes:
      'Authentic at non-electronic genres — real-sounding distorted guitars, cathedral choirs, live acoustic drums, and delicate celesta. Toggle "Instrumental" on, download the MP3, and load it directly in the Mixer tab!',
  },
  {
    name: 'Udio',
    bestFor: 'Raw Organic Metal Guitars & Acoustic Ensembles',
    url: 'https://udio.com',
    notes:
      'Excels at realistic guitar amp tone, natural acoustic snare punch, and lush orchestral/choral dynamics. Great for generating 32-second ability stingers.',
  },
  {
    name: 'ElevenLabs Music & SFX',
    bestFor: 'Short Stingers, Match Strikes & Monster Squeaks',
    url: 'https://elevenlabs.io',
    notes:
      'Great for exact-length sound effects (candle snuff, laser zap, jet afterburner roar) and custom instrumental clips.',
  },
  {
    name: 'Stable Audio',
    bestFor: 'Exact-Duration Loops (e.g., 8s or 16s Stingers)',
    url: 'https://stableaudio.com',
    notes:
      'Lets you specify exact BPM and clip length in seconds so your special-ability music drop matches your ability duration cleanly.',
  },
];

const FREE_LIBRARIES = [
  {
    name: 'OpenGameArt.org',
    url: 'https://opengameart.org/art-search-advanced?field_art_type_tid[]=12',
    desc: 'CC0 & CC-BY indie game music loops — chiptune, orchestral, metal, and holiday tracks.',
  },
  {
    name: 'Incompetech (Kevin MacLeod)',
    url: 'https://incompetech.com/music/royalty-free/music.html',
    desc: 'Royalty-free game music vault with Holiday/Christmas, Choir, and Heavy Rock/Metal categories.',
  },
  {
    name: 'Freesound.org',
    url: 'https://freesound.org',
    desc: 'Real recordings: sleigh bells, cathedral organ chords, match strikes, and candle blowouts.',
  },
  {
    name: 'Pixabay Music',
    url: 'https://pixabay.com/music/',
    desc: 'Zero-hassle royalty-free MP3s for Christmas jingles, choir hits, and heavy rock snippets.',
  },
];

export const MusicGuideModal: React.FC<MusicGuideModalProps> = ({
  gameTuning,
  onTuningChange,
  onClose,
}) => {
  const [tab, setTab] = useState<'mixer' | 'prompts'>('mixer');
  const [activePreview, setActivePreview] = useState<MusicTrackId | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customTracks, setCustomTracks] = useState<Partial<Record<MusicTrackId, CustomTrackInfo>>>(
    () => musicEngine.getCustomTrackMap()
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [loadingTrackId, setLoadingTrackId] = useState<MusicTrackId | null>(null);
  const fileInputRefs = useRef<Partial<Record<MusicTrackId, HTMLInputElement | null>>>({});

  const handleBlendPreview = (trackId: MusicTrackId) => {
    musicEngine.unlock();
    if (activePreview === trackId) {
      musicEngine.stop(0.25);
      setActivePreview(null);
    } else {
      // Uses the user's configured crossfade duration so they can feel the exact blend!
      const useSwell = trackId !== 'sleighbells';
      musicEngine.transitionTo(trackId, gameTuning.musicCrossfadeSec, useSwell);
      setActivePreview(trackId);
    }
  };

  const handleFileSelected = async (trackId: MusicTrackId, file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setLoadingTrackId(trackId);
    try {
      await musicEngine.loadCustomTrackFromFile(trackId, file);
      setCustomTracks(musicEngine.getCustomTrackMap());
    } catch {
      setUploadError(`Could not decode "${file.name}". Please choose a valid .mp3, .wav, or .ogg file.`);
    } finally {
      setLoadingTrackId(null);
    }
  };

  const handleClearTrack = (trackId: MusicTrackId) => {
    musicEngine.clearCustomTrack(trackId);
    setCustomTracks(musicEngine.getCustomTrackMap());
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleClose = () => {
    if (activePreview) {
      musicEngine.transitionTo('sleighbells', 0.4, false);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-md">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-amber-200/25 bg-[#1b1424] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/15 bg-gradient-to-r from-[#281c36] via-[#24192e] to-[#2a1b24] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-300/40">
              <Music2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif-festive text-xl font-bold text-amber-50 sm:text-2xl">
                MP3 Music Mixer, Timings &amp; AI Studio
              </h2>
              <p className="text-xs text-amber-100/70 sm:text-sm">
                Swap in your own .mp3 files, test crossfade blending &amp; tweak candle/wind-up timings
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activePreview && (
              <button
                onClick={() => {
                  musicEngine.stop(0.2);
                  setActivePreview(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/30"
              >
                <Square className="h-3 w-3 fill-current" /> Stop Audio
              </button>
            )}
            <button
              onClick={handleClose}
              className="rounded-xl p-2 text-amber-100/70 transition hover:bg-white/10 hover:text-white"
              aria-label="Close music studio"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-white/10 bg-black/25 px-6 pt-2.5">
          <button
            onClick={() => setTab('mixer')}
            className={`mr-2 inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider transition ${
              tab === 'mixer'
                ? 'border-amber-300 text-amber-200'
                : 'border-transparent text-amber-100/55 hover:text-amber-100'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" /> MP3 Swapper, Crossfade &amp; Timings
          </button>
          <button
            onClick={() => setTab('prompts')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider transition ${
              tab === 'prompts'
                ? 'border-amber-300 text-amber-200'
                : 'border-transparent text-amber-100/55 hover:text-amber-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> AI Prompts &amp; Music Sources
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="custom-scroll flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {tab === 'mixer' ? (
            <>
              {/* Live Crossfade & Gameplay Timing Sliders */}
              <section className="rounded-2xl border border-amber-300/25 bg-white/[0.04] p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sliders className="h-4 w-4 text-amber-300" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                      Live Blending &amp; Candle Timing Controls
                    </h3>
                  </div>
                  <button
                    onClick={() => onTuningChange(DEFAULT_GAME_TUNING)}
                    className="text-[11px] font-bold text-amber-300/80 underline hover:text-amber-200"
                  >
                    Reset Defaults
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="mb-1 flex items-center justify-between text-xs font-bold">
                      <span className="text-amber-100">Music Crossfade</span>
                      <span className="font-mono-tech text-amber-300">
                        {gameTuning.musicCrossfadeSec.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="4.0"
                      step="0.1"
                      value={gameTuning.musicCrossfadeSec}
                      onChange={(e) =>
                        onTuningChange({
                          ...gameTuning,
                          musicCrossfadeSec: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </label>

                  <label className="block rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="mb-1 flex items-center justify-between text-xs font-bold">
                      <span className="text-amber-100">Special Wind-Up</span>
                      <span className="font-mono-tech text-amber-300">
                        {gameTuning.specialWindupSec.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.5"
                      max="4.0"
                      step="0.1"
                      value={gameTuning.specialWindupSec}
                      onChange={(e) =>
                        onTuningChange({
                          ...gameTuning,
                          specialWindupSec: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </label>

                  <label className="block rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="mb-1 flex items-center justify-between text-xs font-bold">
                      <span className="text-amber-100">Candle Light Time</span>
                      <span className="font-mono-tech text-yellow-300">
                        {gameTuning.candleLightTimeSec.toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.1"
                      max="1.5"
                      step="0.05"
                      value={gameTuning.candleLightTimeSec}
                      onChange={(e) =>
                        onTuningChange({
                          ...gameTuning,
                          candleLightTimeSec: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-yellow-400"
                    />
                  </label>

                  <label className="block rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="mb-1 flex items-center justify-between text-xs font-bold">
                      <span className="text-amber-100">Candle Snuff Time</span>
                      <span className="font-mono-tech text-rose-300">
                        {gameTuning.candleSnuffTimeSec.toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.1"
                      max="1.5"
                      step="0.05"
                      value={gameTuning.candleSnuffTimeSec}
                      onChange={(e) =>
                        onTuningChange({
                          ...gameTuning,
                          candleSnuffTimeSec: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-rose-400"
                    />
                  </label>
                </div>
              </section>

              {uploadError && (
                <div className="rounded-xl border border-red-400/50 bg-red-500/20 px-4 py-2.5 text-xs font-semibold text-red-100">
                  {uploadError}
                </div>
              )}

              {/* 8 Track Slots: Upload MP3 + Live Blend Test */}
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Radio className="h-4 w-4 text-amber-300" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                    Custom .MP3 Track Slots — Click Two Tracks in a Row to Hear the Crossfade Blend!
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {TRACK_SLOTS.map((slot) => {
                    const custom = customTracks[slot.id];
                    const isPlayingThis = activePreview === slot.id;
                    const isLoading = loadingTrackId === slot.id;

                    return (
                      <div
                        key={slot.id}
                        className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                          isPlayingThis
                            ? 'border-amber-300/80 bg-amber-400/15 shadow-lg shadow-amber-500/10'
                            : 'border-white/10 bg-white/[0.04]'
                        }`}
                      >
                        <div>
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 font-mono-tech text-[10px] font-bold ${slot.accent}`}
                            >
                              {slot.badge}
                            </span>
                            <button
                              onClick={() => handleBlendPreview(slot.id)}
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                                isPlayingThis
                                  ? 'bg-amber-400 text-stone-950'
                                  : 'bg-white/10 text-amber-100 hover:bg-white/20'
                              }`}
                            >
                              {isPlayingThis ? (
                                <>
                                  <Square className="h-3 w-3 fill-current" /> Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="h-3.5 w-3.5" /> Blend Play
                                </>
                              )}
                            </button>
                          </div>

                          <h4 className="font-serif-festive text-sm font-bold text-white sm:text-base">
                            {slot.title}
                          </h4>
                          <p className="mb-3 text-xs text-amber-100/65">{slot.subtitle}</p>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            {custom ? (
                              <div className="truncate text-xs font-bold text-emerald-300">
                                MP3: {custom.fileName}{' '}
                                <span className="font-mono-tech text-[10px] text-emerald-200/70">
                                  ({custom.durationSec.toFixed(1)}s)
                                </span>
                              </div>
                            ) : (
                              <div className="text-xs text-amber-100/60">
                                Active: <strong className="text-amber-200">Built-in Web Audio Synth</strong>
                              </div>
                            )}
                          </div>

                          <input
                            ref={(el) => {
                              fileInputRefs.current[slot.id] = el;
                            }}
                            type="file"
                            accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,.mp3,.wav,.ogg,.m4a"
                            className="hidden"
                            onChange={(e) => {
                              handleFileSelected(slot.id, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => fileInputRefs.current[slot.id]?.click()}
                              disabled={isLoading}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-100 transition hover:bg-amber-400/25"
                            >
                              <Upload className="h-3 w-3" />
                              {isLoading ? 'Loading...' : custom ? 'Swap MP3' : 'Load .mp3'}
                            </button>
                            {custom && (
                              <button
                                onClick={() => handleClearTrack(slot.id)}
                                title="Revert to built-in synth"
                                className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-rose-300 transition hover:bg-rose-500/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Permanent Config Code Note */}
              <section className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-4 text-xs leading-relaxed text-emerald-100/90">
                <strong className="text-emerald-200">Hosting your card with permanent .mp3 files?</strong> Drop
                your files into <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono-tech">public/music/</code>{' '}
                and set their paths in{' '}
                <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono-tech">src/config/gameConfig.ts</code>{' '}
                under <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono-tech">DEFAULT_MP3_TRACKS</code>.
                You can also permanently tweak{' '}
                <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono-tech">candleLightTimeSec</code> (0.5s) and{' '}
                <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono-tech">candleSnuffTimeSec</code> (0.25s) in
                that same file!
              </section>
            </>
          ) : (
            <>
              {/* AI Prompt Recipes for all tracks including Tier 3 */}
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                    Copy-Paste AI Prompts (Standard + 3rd-Trigger Ultimate Tracks)
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {TRACK_SLOTS.filter((s) => s.prompt).map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-4"
                    >
                      <div>
                        <span
                          className={`mb-2 inline-block rounded-full border px-2.5 py-0.5 font-mono-tech text-[10px] font-bold ${r.accent}`}
                        >
                          {r.badge}
                        </span>
                        <h4 className="font-serif-festive text-sm font-bold text-white">{r.title}</h4>
                        <p className="mb-2.5 text-xs text-amber-100/60">{r.subtitle}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
                        <p className="mb-2 text-xs leading-relaxed text-amber-50/85">“{r.prompt}”</p>
                        <button
                          onClick={() => handleCopy(r.id, r.prompt!)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 hover:text-amber-200"
                        >
                          {copiedId === r.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied AI Prompt!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy Prompt for Suno / Udio
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* AI Tools */}
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                    Best AI Music Tools for Choir, Organ &amp; Metal (Non-Electronic)
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {AI_TOOLS.map((tool) => (
                    <a
                      key={tool.name}
                      href={tool.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition hover:border-amber-300/40 hover:bg-white/[0.07]"
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-serif-festive text-base font-bold text-amber-50 group-hover:text-amber-300">
                          {tool.name}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 text-amber-200/50 group-hover:text-amber-300" />
                      </div>
                      <p className="mb-1.5 text-xs font-semibold text-amber-300/90">{tool.bestFor}</p>
                      <p className="text-xs leading-relaxed text-amber-50/75">{tool.notes}</p>
                    </a>
                  ))}
                </div>
              </section>

              {/* Royalty-Free Libraries */}
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Disc3 className="h-4 w-4 text-amber-300" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                    Royalty-Free Human-Made Game Music Libraries
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {FREE_LIBRARIES.map((lib) => (
                    <a
                      key={lib.name}
                      href={lib.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 transition hover:border-emerald-300/40 hover:bg-white/[0.06]"
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-sm font-bold text-emerald-200 group-hover:text-emerald-100">
                          {lib.name}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 text-emerald-200/50" />
                      </div>
                      <p className="text-xs leading-relaxed text-amber-50/75">{lib.desc}</p>
                    </a>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
