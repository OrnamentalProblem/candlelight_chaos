import { CharacterId, MusicMode, MusicTrackId } from '../types';
import { DEFAULT_MP3_TRACKS, NORA_MP3_TRACKS, ENNA_MP3_TRACKS, JAN_MP3_TRACKS } from '../config/gameConfig';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ActiveTrackChannel {
  busGain: GainNode;
  busFilter: BiquadFilterNode;
  mp3Source: AudioBufferSourceNode | null;
  stopAtTime: number | null; // if fading out, when to clean up
}

class MusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private heavyDistortionCurve: Float32Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Custom MP3 buffers loaded from DEFAULT_MP3_TRACKS (URL-based)
  private customBuffers = new Map<MusicTrackId, { buffer: AudioBuffer; fileName: string }>();
  private staticUrlsLoaded = false;
  private preloadPromise: Promise<void> | null = null;

  // Active playing / crossfading channels (MP3-backed music tracks)
  private activeChannels = new Map<MusicTrackId, ActiveTrackChannel>();
  private currentMode: MusicTrackId = 'sleighbells';
  private isPlaying = false;
  private isMuted = false;

  private schedulerId: number | null = null;
  private cleanupTimeoutId: number | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.78;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.76;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;

      this.musicGain.connect(compressor);
      this.sfxGain.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.heavyDistortionCurve = this.makeDistortionCurve(185);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.staticUrlsLoaded) {
      this.staticUrlsLoaded = true;
      this.preloadPromise = this.preloadConfiguredMp3s();
    }

    return this.ctx;
  }

  private preloadConfiguredMp3s(): Promise<void> {
    const entries = Object.entries(DEFAULT_MP3_TRACKS) as [MusicTrackId, string][];
    return Promise.allSettled(
      entries.map(([trackId, url]) =>
        url && url.trim().length > 0
          ? this.loadCustomTrackFromUrl(trackId, url.trim())
          : Promise.resolve()
      )
    ).then((results) => {
      for (const r of results) {
        if (r.status === 'rejected') {
          console.warn('[MusicEngine] Failed to preload a music track:', r.reason);
        }
      }
    });
  }

  /**
   * Fetch and decode every configured default track up front (e.g. while the
   * player is still on the character-selection screen) so the first play is
   * hitch-free. Resolves once all tracks have settled, even if one failed.
   */
  public preloadAll(): Promise<void> {
    this.ensureContext();
    return this.preloadPromise ?? Promise.resolve();
  }

  public async loadCustomTrackFromUrl(trackId: MusicTrackId, url: string): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) throw new Error('Web Audio API unavailable');
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Failed to fetch ${url}`);
    const arrayBuf = await resp.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arrayBuf);
    const fileName = url.split('/').pop() || url;
    this.customBuffers.set(trackId, { buffer: audioBuf, fileName });
    // If this track is currently playing, smoothly hot-swap into the MP3!
    if (this.isPlaying && this.currentMode === trackId) {
      this.transitionTo(trackId, 0.35, false);
    }
  }

  private createNoiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, this.ctx.currentTime, 0.03);
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public getMode(): MusicMode {
    return this.currentMode;
  }

  public start(mode: MusicTrackId = 'sleighbells', fadeInSec = 0.25) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // A stop() just before this start() may still have its delayed cleanup
    // pending. Cancel it so it can't tear down this new session, and reuse
    // the still-running scheduler instead of overwriting (and orphaning)
    // its interval ID.
    this.cancelPendingCleanup();
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.ensureScheduler();
    }
    this.transitionTo(mode, fadeInSec, false);
  }

  private ensureScheduler() {
    if (this.schedulerId === null) {
      this.schedulerId = window.setInterval(() => this.scheduler(), 25);
    }
  }

  private cancelPendingCleanup() {
    if (this.cleanupTimeoutId !== null) {
      window.clearTimeout(this.cleanupTimeoutId);
      this.cleanupTimeoutId = null;
    }
  }

  public stop(fadeOutSec = 0.2) {
    if (!this.ctx) {
      this.isPlaying = false;
      return;
    }
    const now = this.ctx.currentTime;
    this.activeChannels.forEach((ch) => {
      try {
        ch.busGain.gain.cancelScheduledValues(now);
        ch.busGain.gain.setValueAtTime(Math.max(0.0001, ch.busGain.gain.value), now);
        ch.busGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
        if (ch.mp3Source) {
          ch.mp3Source.stop(now + fadeOutSec + 0.04);
        }
      } catch {
        // ignore already stopped sources
      }
      ch.stopAtTime = now + fadeOutSec + 0.05;
    });

    // Only the most recent stop() should clean up; drop any earlier
    // pending cleanup so stale timeouts can't clear a newer session.
    this.cancelPendingCleanup();
    const cleanupDelay = Math.ceil((fadeOutSec + 0.1) * 1000);
    this.cleanupTimeoutId = window.setTimeout(() => {
      this.cleanupTimeoutId = null;
      if (!this.isPlaying) {
        this.activeChannels.clear();
        if (this.schedulerId !== null) {
          clearInterval(this.schedulerId);
          this.schedulerId = null;
        }
      }
    }, cleanupDelay);

    this.isPlaying = false;
  }

  /**
   * Smoothly blends from the currently playing track(s) into `targetMode`
   * over `fadeDurationSec`. When `momentumSwell` is true (e.g., during the
   * 2-second special wind-up), a lowpass filter opens smoothly from muted to
   * full brilliance as the new music builds momentum!
   */
  private shouldLoop(trackId: MusicTrackId): boolean {
    return !(
      trackId === 'angelic_tier3' ||
      trackId === 'laser_tier3' ||
      trackId === 'frenzy_tier3'
    );
  }

  public transitionTo(
    targetMode: MusicTrackId,
    fadeDurationSec = 1.6,
    momentumSwell = false
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    if (!this.isPlaying) {
      this.isPlaying = true;
      this.cancelPendingCleanup();
      this.ensureScheduler();
    }

    const now = ctx.currentTime;
    const fade = Math.max(0.06, fadeDurationSec);
    this.currentMode = targetMode;

    // 1. Fade out all OTHER active channels smoothly
    // Keep the background 'sleighbells' track continuously running silently at 0 volume
    // so it resumes right where it left off instead of restarting from the beginning!
    this.activeChannels.forEach((ch, modeKey) => {
      if (modeKey === targetMode) return;
      try {
        ch.busGain.gain.cancelScheduledValues(now);
        const curGain = Math.max(0, ch.busGain.gain.value);
        ch.busGain.gain.setValueAtTime(curGain, now);
        ch.busGain.gain.linearRampToValueAtTime(0, now + fade);
        if (modeKey === 'sleighbells') {
          ch.stopAtTime = null;
        } else {
          if (ch.mp3Source) {
            ch.mp3Source.stop(now + fade + 0.06);
          }
          ch.stopAtTime = now + fade + 0.06;
        }
      } catch {
        // ignore
      }
    });

    // 2. Create or reactivate the target channel
    const existing = this.activeChannels.get(targetMode);
    const customEntry = this.resolveCustomBuffer(targetMode);

    // If an existing channel is still alive (not scheduled to stop) with matching source, fade it back up seamlessly!
    if (existing) {
      const existingIsMp3 = existing.mp3Source !== null;
      const targetIsMp3 = customEntry !== null;
      const sameBuffer =
        !targetIsMp3 || (existing.mp3Source && existing.mp3Source.buffer === customEntry?.buffer);
      if (existing.stopAtTime === null && existingIsMp3 === targetIsMp3 && sameBuffer) {
        existing.stopAtTime = null;
        existing.busGain.gain.cancelScheduledValues(now);
        existing.busGain.gain.setValueAtTime(Math.max(0, existing.busGain.gain.value), now);
        existing.busGain.gain.linearRampToValueAtTime(1.0, now + fade);
        if (momentumSwell) {
          existing.busFilter.frequency.cancelScheduledValues(now);
          existing.busFilter.frequency.setValueAtTime(420, now);
          existing.busFilter.frequency.exponentialRampToValueAtTime(18000, now + fade);
        } else {
          existing.busFilter.frequency.setTargetAtTime(18000, now, 0.08);
        }
        return;
      } else {
        // Tear down old incompatible channel
        try {
          existing.mp3Source?.stop(now + 0.05);
        } catch {
          // ignore
        }
        existing.busGain.disconnect();
        this.activeChannels.delete(targetMode);
      }
    }

    const busFilter = ctx.createBiquadFilter();
    busFilter.type = 'lowpass';
    busFilter.Q.value = 0.7;

    const busGain = ctx.createGain();
    busGain.gain.setValueAtTime(0.0001, now);
    busGain.gain.linearRampToValueAtTime(1.0, now + fade);

    if (momentumSwell) {
      // Dramatic lowpass sweep from muffled -> roaring full brilliance over the 2s windup!
      busFilter.frequency.setValueAtTime(380, now);
      busFilter.frequency.exponentialRampToValueAtTime(18000, now + fade);
    } else {
      busFilter.frequency.setValueAtTime(18000, now);
    }

    busFilter.connect(busGain);
    busGain.connect(this.musicGain);

    let mp3Source: AudioBufferSourceNode | null = null;
    if (customEntry) {
      mp3Source = ctx.createBufferSource();
      mp3Source.buffer = customEntry.buffer;
      mp3Source.loop = this.shouldLoop(targetMode);
      mp3Source.connect(busFilter);
      mp3Source.start(now + 0.01);
    }

    this.activeChannels.set(targetMode, {
      busGain,
      busFilter,
      mp3Source,
      stopAtTime: null,
    });
  }

  /**
   * Backward-compatible shorthand for quick switching.
   */
  public setMode(mode: MusicTrackId, fadeDurationSec = 0.35) {
    this.transitionTo(mode, fadeDurationSec, false);
  }

  private resolveCustomBuffer(
    trackId: MusicTrackId
  ): { buffer: AudioBuffer; fileName: string } | null {
    const direct = this.customBuffers.get(trackId);
    if (direct) return direct;
    return null;
  }

  private scheduler() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Clean up finished faded-out channels (and stop their MP3 sources)
    for (const [key, ch] of this.activeChannels.entries()) {
      if (ch.stopAtTime !== null && now >= ch.stopAtTime) {
        try {
          ch.mp3Source?.stop();
          ch.busGain.disconnect();
          ch.busFilter.disconnect();
        } catch {
          // ignore already stopped sources
        }
        this.activeChannels.delete(key);
      }
    }
  }

  // =========================================================================
  // TACTILE GAMEPLAY SFX (synthesized, routed to the dedicated SFX bus)
  // =========================================================================

  public playWindupRise(characterId: CharacterId, durationSec: number, isUltimate: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const dur = Math.max(0.4, durationSec);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = characterId === 'angelic' ? 'triangle' : 'sawtooth';
    const startFreq = characterId === 'angelic' ? 220 : characterId === 'laser' ? 140 : 95;
    const endFreq = isUltimate ? startFreq * 4.2 : startFreq * 3.0;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(350, now);
    lp.frequency.exponentialRampToValueAtTime(4200, now + dur);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isUltimate ? 0.22 : 0.15, now + dur * 0.92);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.08);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.1);
  }

  public playCandleLight(litCount: number, total: number) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const scale = [67, 69, 71, 74, 76, 79, 81, 83, 86, 88, 91, 95];
    const idx = Math.min(scale.length - 1, Math.max(0, litCount - 1));
    const freq = midiToFreq(scale[idx]);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.5, now + 0.11);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
    void total;
  }

  public playCandleSnuff() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.22);
    bp.Q.value = 2.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 0.26);
  }

  public playDash() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(3200, now + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 0.14);
  }

  public playCritterBonk(characterId: CharacterId) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    if (characterId === 'angelic') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1560, now + 0.14);
    } else if (characterId === 'laser') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.11);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.12);
    }
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(timeOrNow(now) + 0.16);
  }

  public playAbilityTrigger(characterId: CharacterId, isUltimate = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    if (characterId === 'angelic') {
      const notes = isUltimate
        ? [50, 62, 66, 69, 74, 78, 81, 86, 93]
        : [62, 66, 69, 74, 78, 81, 86];
      notes.forEach((m, i) => {
        this.playCelesta(midiToFreq(m), now + i * 0.025, 0.75, isUltimate ? 0.28 : 0.2, this.sfxGain!);
      });
    } else if (characterId === 'laser') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(isUltimate ? 2100 : 1680, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.42);
      g.gain.setValueAtTime(isUltimate ? 0.3 : 0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.46);
    } else {
      // Roaring jet-afterburner / berserker eruption!
      const osc = ctx.createOscillator();
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.heavyDistortionCurve;
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(isUltimate ? 240 : 190, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + (isUltimate ? 0.55 : 0.34));
      g.gain.setValueAtTime(isUltimate ? 0.32 : 0.25, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isUltimate ? 0.58 : 0.36));
      osc.connect(shaper);
      shaper.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + (isUltimate ? 0.6 : 0.38));

      // Jet afterburner roar noise burst on 3rd trigger!
      if (isUltimate && this.noiseBuffer) {
        const jet = ctx.createBufferSource();
        jet.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(520, now);
        bp.frequency.exponentialRampToValueAtTime(1850, now + 0.6);
        bp.Q.value = 1.4;
        const jg = ctx.createGain();
        jg.gain.setValueAtTime(0.32, now);
        jg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
        jet.connect(bp);
        bp.connect(jg);
        jg.connect(this.sfxGain);
        jet.start(now, 0, 1.15);
      }
    }
  }

  // Shared synthesized sparkle used by the angelic ability trigger SFX.
  private playCelesta(freq: number, time: number, dur: number, vol: number, dest: AudioNode) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, time);

    const hGain = this.ctx.createGain();
    hGain.gain.setValueAtTime(0.22, time);
    hGain.gain.exponentialRampToValueAtTime(0.001, time + dur * 0.4);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(gain);
    harmonic.connect(hGain);
    hGain.connect(gain);
    gain.connect(dest);

    osc.start(time);
    harmonic.start(time);
    osc.stop(time + dur + 0.02);
    harmonic.stop(time + dur + 0.02);
  }

}

function timeOrNow(t: number): number {
  return t;
}

export const musicEngine = new MusicEngine();
