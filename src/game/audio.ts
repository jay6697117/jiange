import { secondaryGain, soundGain } from '../engine/combatFeedback';
import type { SoundEvent } from '../engine/types';

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private impactNoise: AudioBuffer | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  setMuted(m: boolean): void {
    this.muted = m;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private playContact(ctx: AudioContext, heavy: boolean): void {
    const now = ctx.currentTime;
    const end = now + (heavy ? 0.125 : 0.062);

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = heavy ? 'triangle' : 'sine';
    body.frequency.setValueAtTime(heavy ? 156 : 235, now);
    body.frequency.exponentialRampToValueAtTime(heavy ? 54 : 94, now + (heavy ? 0.076 : 0.036));
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(heavy ? 0.21 : 0.125, now + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, end);
    body.connect(bodyGain).connect(ctx.destination);
    body.start(now);
    body.stop(end);

    if (!this.impactNoise) {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.075), ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      let seed = 0x47af31;
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[i] = seed / 0x80000000 - 1;
      }
      this.impactNoise = buffer;
    }
    const edge = ctx.createBufferSource();
    edge.buffer = this.impactNoise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 1850 : 1200, now);
    filter.Q.setValueAtTime(heavy ? 1.8 : 0.85, now);
    const edgeGain = ctx.createGain();
    edgeGain.gain.setValueAtTime(heavy ? 0.4 : 0.22, now);
    edgeGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.073 : 0.027));
    edge.connect(filter).connect(edgeGain).connect(ctx.destination);
    edge.start(now);
    edge.stop(now + (heavy ? 0.074 : 0.03));
  }

  playQueued(queue: SoundEvent[]): void {
    if (!queue.length) return;
    const secondary = secondaryGain(queue);
    for (const ev of queue) this.play(ev, soundGain(ev, secondary));
    queue.length = 0;
  }

  play(ev: SoundEvent, level = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ev.type === 'contact' || ev.type === 'contact_heavy') {
      this.playContact(ctx, ev.type === 'contact_heavy');
      return;
    }

    const now = ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    if (level < 1) {
      const trim = ctx.createGain();
      trim.gain.value = level;
      gain.connect(trim).connect(ctx.destination);
    } else gain.connect(ctx.destination);

    switch (ev.type) {
      case 'swing': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240 * pitchJitter, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.08);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      }
      case 'death': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(102 * pitchJitter, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.055);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        osc.start(now);
        osc.stop(now + 0.08);
        break;
      }
      case 'warning': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(480, now);
        osc.frequency.setValueAtTime(720, now + 0.06);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.205);
        break;
      }
      case 'danger_impact': {
        osc.type = 'square';
        osc.frequency.setValueAtTime(105, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
        gain.gain.setValueAtTime(0.075, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.145);
        break;
      }
      case 'skill': {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340 * pitchJitter, now);
        osc.frequency.exponentialRampToValueAtTime(680 * pitchJitter, now + 0.16);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.23);
        break;
      }
      case 'ultimate': {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(540, now + 0.28);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.start(now);
        osc.stop(now + 0.38);
        break;
      }
      case 'card': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(65, now + 0.18);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.22);
        break;
      }
      case 'forge': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1320, now + 0.08);
        gain.gain.setValueAtTime(0.13, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.start(now);
        osc.stop(now + 0.34);
        break;
      }
      case 'gold':
      case 'level_up': {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.3, now);
        osc.frequency.setValueAtTime(880, now + 0.08);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.26);
        break;
      }
      case 'bag_swap': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.07);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      }
      case 'heal': {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(740, now + 0.22);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.start(now);
        osc.stop(now + 0.28);
        break;
      }
      case 'boss':
      case 'alarm': {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.linearRampToValueAtTime(92, now + 0.34);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.start(now);
        osc.stop(now + 0.4);
        break;
      }
      case 'victory': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.12);
        osc.frequency.setValueAtTime(783.99, now + 0.24);
        osc.frequency.setValueAtTime(1046.5, now + 0.36);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
        osc.start(now);
        osc.stop(now + 0.68);
        break;
      }
      case 'defeat': {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(130, now + 0.5);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.start(now);
        osc.stop(now + 0.58);
        break;
      }
    }
  }
}

export const gameAudio = new GameAudioEngine();
