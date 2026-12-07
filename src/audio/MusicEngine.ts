import { CharacterId, MusicMode, MusicTrackId } from '../types';
import { DEFAULT_MP3_TRACKS } from '../config/gameConfig';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface CustomTrackInfo {
  trackId: MusicTrackId;
  fileName: string;
  durationSec: number;
}

interface ActiveTrackChannel {
  mode: MusicTrackId;
  busGain: GainNode;
  busFilter: BiquadFilterNode;
  mp3Source: AudioBufferSourceNode | null;
  stepIndex: number;
  nextStepTime: number;
  stopAtTime: number | null; // if fading out, when to clean up
}

class MusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;
  private heavyDistortionCurve: Float32Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Custom MP3 buffers loaded by user or DEFAULT_MP3_TRACKS
  private customBuffers = new Map<MusicTrackId, { buffer: AudioBuffer; fileName: string }>();
  private staticUrlsLoaded = false;

  // Active playing / crossfading channels (up to 2+ during smooth blends!)
  private activeChannels = new Map<MusicTrackId, ActiveTrackChannel>();
  private currentMode: MusicTrackId = 'sleighbells';
  private isPlaying = false;
  private isMuted = false;

  private schedulerId: number | null = null;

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

      this.reverbNode = this.createCathedralReverb(this.ctx, 2.9, 2.5);
      this.reverbNode.connect(this.musicGain);

      this.distortionCurve = this.makeDistortionCurve(85);
      this.heavyDistortionCurve = this.makeDistortionCurve(185);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.staticUrlsLoaded) {
      this.staticUrlsLoaded = true;
      this.preloadConfiguredMp3s();
    }

    return this.ctx;
  }

  private preloadConfiguredMp3s() {
    (Object.entries(DEFAULT_MP3_TRACKS) as [MusicTrackId, string][]).forEach(([trackId, url]) => {
      if (url && url.trim().length > 0) {
        this.loadCustomTrackFromUrl(trackId, url.trim()).catch(() => {});
      }
    });
  }

  public async loadCustomTrackFromUrl(trackId: MusicTrackId, url: string): Promise<CustomTrackInfo> {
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
    return { trackId, fileName, durationSec: audioBuf.duration };
  }

  public async loadCustomTrackFromFile(
    trackId: MusicTrackId,
    file: File
  ): Promise<CustomTrackInfo> {
    const ctx = this.ensureContext();
    if (!ctx) throw new Error('Web Audio API unavailable');
    const arrayBuf = await file.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arrayBuf);
    this.customBuffers.set(trackId, { buffer: audioBuf, fileName: file.name });
    if (this.isPlaying && this.currentMode === trackId) {
      this.transitionTo(trackId, 0.35, false);
    }
    return { trackId, fileName: file.name, durationSec: audioBuf.duration };
  }

  public clearCustomTrack(trackId: MusicTrackId) {
    this.customBuffers.delete(trackId);
    if (this.isPlaying && this.currentMode === trackId) {
      this.transitionTo(trackId, 0.3, false);
    }
  }

  public getCustomTrackMap(): Partial<Record<MusicTrackId, CustomTrackInfo>> {
    const out: Partial<Record<MusicTrackId, CustomTrackInfo>> = {};
    this.customBuffers.forEach((val, key) => {
      out[key] = {
        trackId: key,
        fileName: val.fileName,
        durationSec: val.buffer.duration,
      };
    });
    return out;
  }

  private createCathedralReverb(ctx: AudioContext, duration: number, decay: number): ConvolverNode {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.65;
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    return convolver;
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
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.schedulerId = window.setInterval(() => this.scheduler(), 25);
    }
    this.transitionTo(mode, fadeInSec, false);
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

    const cleanupDelay = Math.ceil((fadeOutSec + 0.1) * 1000);
    window.setTimeout(() => {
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
      if (this.schedulerId === null) {
        this.schedulerId = window.setInterval(() => this.scheduler(), 25);
      }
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
      mode: targetMode,
      busGain,
      busFilter,
      mp3Source,
      stepIndex: 0,
      nextStepTime: now + 0.03,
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

  private getStepDurationSec(mode: MusicTrackId): number {
    switch (mode) {
      case 'sleighbells':
        return 60 / 124 / 2;
      case 'angelic':
        return 60 / 114 / 2;
      case 'angelic_tier3':
        return 60 / 126 / 2; // Grand, driving, monumental cathedral finale!
      case 'laser':
        return 60 / 116 / 4;
      case 'laser_tier3':
        return 60 / 128 / 4; // Harder, faster drop-C Nu-Metal overdrive!
      case 'frenzy':
        return 60 / 212 / 2;
      case 'frenzy_tier3':
        return 60 / 236 / 2; // Blistering 236 BPM Hyper-Thrash!
    }
  }

  private scheduler() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const lookahead = 0.12;

    // Clean up finished faded-out channels
    for (const [key, ch] of this.activeChannels.entries()) {
      if (ch.stopAtTime !== null && now >= ch.stopAtTime) {
        try {
          ch.mp3Source?.stop();
          ch.busGain.disconnect();
          ch.busFilter.disconnect();
        } catch {
          // ignore
        }
        this.activeChannels.delete(key);
        continue;
      }

      // Only schedule synth notes if this channel is NOT using a custom MP3 loop
      if (ch.mp3Source === null) {
        while (ch.nextStepTime < now + lookahead) {
          this.scheduleStep(ch.mode, ch.stepIndex, ch.nextStepTime, ch.busFilter);
          ch.nextStepTime += this.getStepDurationSec(ch.mode);
          ch.stepIndex++;
        }
      }
    }
  }

  private scheduleStep(
    mode: MusicTrackId,
    step: number,
    time: number,
    dest: AudioNode
  ) {
    switch (mode) {
      case 'sleighbells':
        this.scheduleSleighBells(step, time, dest);
        break;
      case 'angelic':
        this.scheduleAngelicChoirOrgan(step, time, dest, false);
        break;
      case 'angelic_tier3':
        this.scheduleAngelicChoirOrgan(step, time, dest, true);
        break;
      case 'laser':
        this.scheduleNuMetal(step, time, dest, false);
        break;
      case 'laser_tier3':
        this.scheduleNuMetal(step, time, dest, true);
        break;
      case 'frenzy':
        this.scheduleThrashMetal(step, time, dest, false);
        break;
      case 'frenzy_tier3':
        this.scheduleThrashMetal(step, time, dest, true);
        break;
    }
  }

  // =========================================================================
  // 1. DEFAULT: Tinkling Christmas Sleigh Bells & Celesta Music Box
  // =========================================================================
  private scheduleSleighBells(step: number, time: number, dest: AudioNode) {
    const melody: (number | null)[] = [
      79, 83, 86, 83, 88, 86, 83, 79,
      84, 88, 91, 88, 86, null, 83, null,
      81, 84, 88, 84, 86, 83, 81, 78,
      79, 83, 86, 91, 86, null, 81, null,
    ];
    const harmony: (number | null)[] = [
      71, null, 74, null, 76, null, 74, null,
      72, null, 76, null, 74, null, 71, null,
      72, null, 76, null, 74, null, 72, null,
      71, null, 74, null, 74, null, 69, null,
    ];
    const bass: (number | null)[] = [
      55, null, null, null, 62, null, null, null,
      60, null, null, null, 55, null, null, null,
      57, null, null, null, 50, null, null, null,
      55, null, 59, null, 62, null, 50, null,
    ];

    const i = step % 32;
    if (melody[i] !== null) this.playCelesta(midiToFreq(melody[i]!), time, 0.42, 0.24, dest);
    if (harmony[i] !== null) this.playCelesta(midiToFreq(harmony[i]!), time, 0.35, 0.11, dest);
    if (bass[i] !== null) this.playPizzicato(midiToFreq(bass[i]!), time, 0.3, 0.2, dest);

    if (i % 2 === 0) {
      this.playSleighBellHit(time, i % 4 === 0 ? 0.15 : 0.085, dest);
    } else if (i % 8 === 7) {
      this.playSleighBellHit(time, 0.07, dest);
    }
  }

  // =========================================================================
  // 2. ANGELIC BLAST (Tier 1/2 & Tier 3 ULTIMATE Choir + Cathedral Organ)
  // =========================================================================
  private scheduleAngelicChoirOrgan(
    step: number,
    time: number,
    dest: AudioNode,
    tier3: boolean
  ) {
    const chords: number[][] = [
      [50, 62, 66, 69, 74],
      [50, 62, 67, 71, 74],
      [49, 61, 64, 69, 76],
      [50, 62, 66, 69, 78],
      [47, 59, 62, 66, 74],
      [43, 55, 62, 67, 79],
      [45, 57, 64, 69, 76],
      [50, 62, 66, 69, 81],
    ];

    const bar = Math.floor((step % 32) / 4);
    const beatInBar = step % 4;
    const chord = chords[bar];
    const stepDur = this.getStepDurationSec(tier3 ? 'angelic_tier3' : 'angelic');

    if (beatInBar === 0) {
      const fullChord = tier3 ? [chord[0] - 12, ...chord, chord[chord.length - 1] + 12] : chord;
      this.playPipeOrganChord(fullChord, time, stepDur * 4.1, tier3 ? 0.32 : 0.24, dest);
      const choirNotes = tier3 ? [...chord.slice(1), chord[chord.length - 1] + 12] : chord.slice(1);
      this.playChoirChord(choirNotes, time, stepDur * 4.0, bar % 2 === 0 ? 'ah' : 'oh', tier3 ? 0.3 : 0.23, dest);
      this.playTubularBell(midiToFreq(chord[chord.length - 1]), time, 1.9, tier3 ? 0.24 : 0.18, dest);
    }

    const fanfare = [74, 78, 81, 86, 83, 81, 78, 86];
    if (beatInBar === 2 || (tier3 && beatInBar === 3)) {
      const fNote = tier3 && beatInBar === 3 ? fanfare[bar] + 5 : fanfare[bar];
      this.playPipeOrganNote(midiToFreq(fNote), time, stepDur * 1.9, tier3 ? 0.2 : 0.14, dest);
      this.playTubularBell(midiToFreq(fNote + 12), time, 1.0, tier3 ? 0.15 : 0.09, dest);
    }

    if (beatInBar === 0 || beatInBar === 2 || (tier3 && beatInBar === 1)) {
      this.playTimpani(midiToFreq(chord[0] - 12), time, tier3 ? 0.44 : 0.34, dest);
    }

    // Tier 3 heavenly crash cymbals on downbeats!
    if (tier3 && beatInBar === 0 && bar % 2 === 0) {
      this.playCrashCymbal(time, 0.2, dest);
    }
  }

  // =========================================================================
  // 3. LASER EYES (Tier 1/2 Drop-D Nu-Metal & Tier 3 Drop-C Breakdown!)
  // =========================================================================
  private scheduleNuMetal(
    step: number,
    time: number,
    dest: AudioNode,
    tier3: boolean
  ) {
    // Shift down 2 semitones to ferocious Drop-C on 3rd Ultimate trigger!
    const shift = tier3 ? -2 : 0;
    const riff: ({ note: number; palmMute: boolean; dur: number } | null)[] = [
      { note: 38 + shift, palmMute: false, dur: 0.22 },
      null,
      { note: 38 + shift, palmMute: true, dur: 0.09 },
      { note: 38 + shift, palmMute: true, dur: 0.09 },
      { note: 41 + shift, palmMute: false, dur: 0.24 },
      null,
      { note: 38 + shift, palmMute: true, dur: 0.09 },
      tier3 ? { note: 38 + shift, palmMute: true, dur: 0.08 } : null,
      { note: 43 + shift, palmMute: false, dur: 0.18 },
      null,
      { note: 41 + shift, palmMute: false, dur: 0.16 },
      null,
      { note: 38 + shift, palmMute: true, dur: 0.1 },
      { note: 38 + shift, palmMute: true, dur: 0.1 },
      { note: 44 + shift, palmMute: false, dur: 0.2 },
      null,
      { note: 38 + shift, palmMute: false, dur: 0.22 },
      null,
      { note: 38 + shift, palmMute: true, dur: 0.09 },
      { note: 41 + shift, palmMute: false, dur: 0.18 },
      null,
      { note: 38 + shift, palmMute: true, dur: 0.09 },
      { note: 38 + shift, palmMute: true, dur: 0.09 },
      tier3 ? { note: 44 + shift, palmMute: false, dur: 0.16 } : null,
      { note: 43 + shift, palmMute: false, dur: 0.22 },
      null,
      { note: 44 + shift, palmMute: false, dur: 0.18 },
      null,
      { note: 41 + shift, palmMute: false, dur: 0.15 },
      null,
      { note: 40 + shift, palmMute: false, dur: 0.16 },
      { note: 38 + shift, palmMute: true, dur: 0.09 },
    ];

    const i = step % 32;
    const hit = riff[i];
    if (hit) {
      this.playDistortedPowerChord(hit.note, time, hit.dur, hit.palmMute, tier3, tier3 ? 0.34 : 0.29, dest);
      this.playHeavyBass(midiToFreq(hit.note - 12), time, hit.dur + 0.05, tier3 ? 0.38 : 0.32, dest);
    }

    if (i === 14 || i === 30 || (tier3 && (i === 6 || i === 22))) {
      this.playNuMetalScreech(midiToFreq(tier3 ? 78 : 75), time, 0.24, tier3 ? 0.13 : 0.09, dest);
    }

    // Tier 3 screaming octave laser-guitar lead!
    if (tier3 && (i === 0 || i === 4 || i === 8 || i === 16 || i === 24)) {
      this.playLeadShred(midiToFreq((hit?.note ?? 38) + 24), time, 0.25, 0.13, dest);
    }

    const kickSteps = tier3
      ? [0, 2, 3, 6, 8, 10, 12, 16, 18, 20, 22, 24, 26, 28, 30]
      : [0, 3, 6, 10, 16, 18, 22, 26, 28];
    const snareSteps = [4, 12, 20, 28];
    if (kickSteps.includes(i)) {
      this.playMetalKick(time, tier3 ? 0.5 : 0.45, tier3, dest);
    }
    if (snareSteps.includes(i)) {
      this.playMetalSnare(time, tier3 ? 0.42 : 0.36, true, dest);
    }
    if (tier3 && (i === 0 || i === 16)) {
      this.playCrashCymbal(time, 0.24, dest);
    } else if (i % 2 === 0) {
      this.playHiHat(time, i % 4 === 0 ? 0.11 : 0.06, i === 0 || i === 16, dest);
    }
  }

  // =========================================================================
  // 4. FRENZY (Tier 1/2 212 BPM Thrash & Tier 3 236 BPM HYPER-THRASH!)
  // =========================================================================
  private scheduleThrashMetal(
    step: number,
    time: number,
    dest: AudioNode,
    tier3: boolean
  ) {
    const thrashRiff: { note: number; pm: boolean }[] = [
      { note: 40, pm: true }, { note: 40, pm: true }, { note: 40, pm: true }, { note: 43, pm: false },
      { note: 40, pm: true }, { note: 40, pm: true }, { note: 41, pm: false }, { note: 40, pm: true },
      { note: 40, pm: true }, { note: 40, pm: true }, { note: 46, pm: false }, { note: 45, pm: false },
      { note: 43, pm: false }, { note: 41, pm: false }, { note: 43, pm: false }, { note: 41, pm: false },
      { note: 40, pm: true }, { note: 40, pm: true }, { note: 47, pm: false }, { note: 40, pm: true },
      { note: 46, pm: false }, { note: 40, pm: true }, { note: 45, pm: false }, { note: 43, pm: false },
      { note: 40, pm: true }, { note: 41, pm: false }, { note: 43, pm: false }, { note: 45, pm: false },
      { note: 46, pm: false }, { note: 45, pm: false }, { note: 43, pm: false }, { note: 41, pm: false },
    ];

    const i = step % 32;
    const n = thrashRiff[i];
    const stepDur = this.getStepDurationSec(tier3 ? 'frenzy_tier3' : 'frenzy');

    this.playDistortedPowerChord(
      n.note,
      time,
      n.pm ? stepDur * 0.72 : stepDur * 1.08,
      n.pm,
      true,
      tier3 ? 0.33 : 0.27,
      dest
    );
    this.playHeavyBass(midiToFreq(n.note - 12), time, stepDur * 0.92, tier3 ? 0.32 : 0.25, dest);

    // Relentless double-kick machine gun
    this.playMetalKick(time, i % 2 === 0 ? 0.46 : 0.36, true, dest);

    // Tier 3 switches to furious blast-beat snares on EVERY offbeat!
    if (tier3 ? i % 2 === 1 : i % 4 === 2) {
      this.playMetalSnare(time, tier3 ? 0.4 : 0.38, false, dest);
    }

    if (i === 0 || i === 16 || i === 10 || i === 28 || (tier3 && i % 8 === 0)) {
      this.playCrashCymbal(time, tier3 ? 0.28 : 0.22, dest);
    } else if (i % 2 === 0) {
      this.playHiHat(time, 0.09, false, dest);
    }

    // Tier 3 blazing harmonized twin-guitar shred solo!
    if (tier3) {
      const shredScale = [64, 67, 69, 70, 71, 74, 76, 79];
      const leadNote = shredScale[(i * 3) % shredScale.length];
      if (i % 2 === 0) {
        this.playLeadShred(midiToFreq(leadNote), time, stepDur * 1.9, 0.14, dest);
        this.playLeadShred(midiToFreq(leadNote + 7), time, stepDur * 1.9, 0.09, dest);
      }
    } else if (i === 18 || i === 20 || i === 28) {
      this.playLeadShred(midiToFreq(n.note + 24), time, stepDur * 1.8, 0.11, dest);
    }
  }

  // =========================================================================
  // SYNTHESIZED INSTRUMENTS (routed to per-channel `dest` bus for crossfades!)
  // =========================================================================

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

  private playPizzicato(freq: number, time: number, dur: number, vol: number, dest: AudioNode) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + dur);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playSleighBellHit(time: number, vol: number, dest: AudioNode) {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(6800 + Math.random() * 1400, time);
    bp.Q.value = 4.5;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.085);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    src.start(time, Math.random() * 1.2, 0.1);

    [4186, 5274].forEach((f, idx) => {
      if (!this.ctx) return;
      const bell = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(f + idx * 140, time);
      bGain.gain.setValueAtTime(vol * 0.22, time);
      bGain.gain.exponentialRampToValueAtTime(0.0005, time + 0.09);
      bell.connect(bGain);
      bGain.connect(dest);
      bell.start(time);
      bell.stop(time + 0.1);
    });
  }

  private playPipeOrganChord(
    midiNotes: number[],
    time: number,
    dur: number,
    vol: number,
    dest: AudioNode
  ) {
    midiNotes.forEach((m, idx) => {
      const weight = idx === 0 ? 1.15 : 0.72;
      this.playPipeOrganNote(
        midiToFreq(m),
        time,
        dur,
        (vol * weight) / Math.sqrt(midiNotes.length),
        dest
      );
    });
  }

  private playPipeOrganNote(
    freq: number,
    time: number,
    dur: number,
    vol: number,
    dest: AudioNode
  ) {
    if (!this.ctx) return;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, time);
    out.gain.linearRampToValueAtTime(vol, time + 0.045);
    out.gain.setValueAtTime(vol * 0.94, time + dur - 0.12);
    out.gain.exponentialRampToValueAtTime(0.001, time + dur);

    const ranks: { mult: number; type: OscillatorType; amp: number; detune: number }[] = [
      { mult: 0.5, type: 'triangle', amp: 0.45, detune: -3 },
      { mult: 1.0, type: 'sawtooth', amp: 0.55, detune: 0 },
      { mult: 2.0, type: 'sawtooth', amp: 0.32, detune: 5 },
      { mult: 4.0, type: 'sine', amp: 0.16, detune: -4 },
    ];

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, time);

    ranks.forEach((r) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = r.type;
      osc.frequency.setValueAtTime(freq * r.mult, time);
      osc.detune.setValueAtTime(r.detune, time);
      g.gain.value = r.amp;
      osc.connect(g);
      g.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    });

    lp.connect(out);
    out.connect(dest);
    if (this.reverbNode) {
      const revSend = this.ctx.createGain();
      revSend.gain.value = 0.5;
      out.connect(revSend);
      revSend.connect(this.reverbNode);
    }
  }

  private playChoirChord(
    midiNotes: number[],
    time: number,
    dur: number,
    vowel: 'ah' | 'oh',
    vol: number,
    dest: AudioNode
  ) {
    if (!this.ctx) return;
    const f1Freq = vowel === 'ah' ? 720 : 450;
    const f2Freq = vowel === 'ah' ? 1150 : 820;

    const mix = this.ctx.createGain();
    mix.gain.setValueAtTime(0.0001, time);
    mix.gain.linearRampToValueAtTime(vol, time + 0.18);
    mix.gain.setValueAtTime(vol * 0.9, time + dur - 0.25);
    mix.gain.exponentialRampToValueAtTime(0.001, time + dur);

    const formant1 = this.ctx.createBiquadFilter();
    formant1.type = 'bandpass';
    formant1.frequency.setValueAtTime(f1Freq, time);
    formant1.Q.value = 5.5;

    const formant2 = this.ctx.createBiquadFilter();
    formant2.type = 'bandpass';
    formant2.frequency.setValueAtTime(f2Freq, time);
    formant2.Q.value = 6.5;

    midiNotes.forEach((m, idx) => {
      if (!this.ctx) return;
      const freq = midiToFreq(m);
      [-7, 7].forEach((det) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, time);
        osc.detune.setValueAtTime(det + idx * 2, time);

        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 5.1 + idx * 0.3;
        lfoGain.gain.value = 6;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.detune);

        osc.connect(formant1);
        osc.connect(formant2);

        osc.start(time);
        lfo.start(time);
        osc.stop(time + dur + 0.05);
        lfo.stop(time + dur + 0.05);
      });
    });

    const f1Gain = this.ctx.createGain();
    f1Gain.gain.value = 1.6;
    const f2Gain = this.ctx.createGain();
    f2Gain.gain.value = 1.25;

    formant1.connect(f1Gain);
    formant2.connect(f2Gain);
    f1Gain.connect(mix);
    f2Gain.connect(mix);
    mix.connect(dest);
    if (this.reverbNode) {
      const revSend = this.ctx.createGain();
      revSend.gain.value = 0.65;
      mix.connect(revSend);
      revSend.connect(this.reverbNode);
    }
  }

  private playTubularBell(freq: number, time: number, dur: number, vol: number, dest: AudioNode) {
    if (!this.ctx) return;
    [1, 2.0, 2.76, 4.07].forEach((r, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * r, time);
      const amp = vol / (idx + 1);
      g.gain.setValueAtTime(amp, time);
      g.gain.exponentialRampToValueAtTime(0.0006, time + dur / (idx * 0.5 + 1));
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    });
  }

  private playTimpani(freq: number, time: number, vol: number, dest: AudioNode) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.35, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(45, freq), time + 0.09);
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.55);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.6);
  }

  private playDistortedPowerChord(
    rootMidi: number,
    time: number,
    dur: number,
    palmMute: boolean,
    thrashMode: boolean,
    vol: number,
    dest: AudioNode
  ) {
    if (!this.ctx) return;
    const freqs = [midiToFreq(rootMidi), midiToFreq(rootMidi + 7), midiToFreq(rootMidi + 12)];

    const preGain = this.ctx.createGain();
    preGain.gain.value = thrashMode ? 1.55 : 1.35;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = thrashMode ? this.heavyDistortionCurve : this.distortionCurve;
    shaper.oversample = '2x';

    const cabFilter = this.ctx.createBiquadFilter();
    cabFilter.type = 'lowpass';
    cabFilter.frequency.setValueAtTime(palmMute ? 1350 : thrashMode ? 3600 : 2800, time);
    cabFilter.Q.value = palmMute ? 2.4 : 1.1;

    const midScoop = this.ctx.createBiquadFilter();
    midScoop.type = 'peaking';
    midScoop.frequency.value = 620;
    midScoop.gain.value = -5.5;
    midScoop.Q.value = 1.4;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.005);
    if (palmMute) {
      env.gain.exponentialRampToValueAtTime(0.001, time + Math.max(0.06, dur));
    } else {
      env.gain.setValueAtTime(vol * 0.85, time + dur * 0.72);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.05);
    }

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, time);
      osc.detune.setValueAtTime(idx === 1 ? 6 : idx === 2 ? -5 : 0, time);
      osc.connect(preGain);
      osc.start(time);
      osc.stop(time + dur + 0.07);
    });

    preGain.connect(shaper);
    shaper.connect(midScoop);
    midScoop.connect(cabFilter);
    cabFilter.connect(env);
    env.connect(dest);
  }

  private playHeavyBass(freq: number, time: number, dur: number, vol: number, dest: AudioNode) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(Math.max(36, freq), time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(280, time);
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playNuMetalScreech(freq: number, time: number, dur: number, vol: number, dest: AudioNode) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.24, time + dur);
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, time);
    bp.Q.value = 5;
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(bp);
    bp.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playLeadShred(freq: number, time: number, dur: number, vol: number, dest: AudioNode) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.heavyDistortionCurve;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.linearRampToValueAtTime(freq * 1.04, time + dur * 0.5);
    osc.frequency.linearRampToValueAtTime(freq, time + dur);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(shaper);
    shaper.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playMetalKick(time: number, vol: number, clickyThrash: boolean, dest: AudioNode) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(clickyThrash ? 185 : 150, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.065);
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.18);

    if (this.noiseBuffer) {
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = clickyThrash ? 3600 : 2400;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(vol * 0.45, time);
      cg.gain.exponentialRampToValueAtTime(0.001, time + 0.018);
      click.connect(bp);
      bp.connect(cg);
      cg.connect(dest);
      click.start(time, 0, 0.025);
    }
  }

  private playMetalSnare(time: number, vol: number, nuMetalPing: boolean, dest: AudioNode) {
    if (!this.ctx || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1350;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol, time);
    ng.gain.exponentialRampToValueAtTime(0.001, time + 0.17);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    noise.start(time, Math.random() * 0.5, 0.19);

    const body = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(nuMetalPing ? 340 : 215, time);
    body.frequency.exponentialRampToValueAtTime(nuMetalPing ? 240 : 125, time + 0.09);
    bg.gain.setValueAtTime(vol * (nuMetalPing ? 0.8 : 0.65), time);
    bg.gain.exponentialRampToValueAtTime(0.001, time + (nuMetalPing ? 0.14 : 0.11));
    body.connect(bg);
    bg.connect(dest);
    body.start(time);
    body.stop(time + 0.16);
  }

  private playHiHat(time: number, vol: number, open: boolean, dest: AudioNode) {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + (open ? 0.18 : 0.045));
    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(time, Math.random() * 0.8, open ? 0.2 : 0.06);
  }

  private playCrashCymbal(time: number, vol: number, dest: AudioNode) {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.55);
    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(time, 0, 0.6);
  }

  // =========================================================================
  // TACTILE GAMEPLAY SFX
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

}

function timeOrNow(t: number): number {
  return t;
}

export const musicEngine = new MusicEngine();
