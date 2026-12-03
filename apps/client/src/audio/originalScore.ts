type Score = 'menu' | 'matchmaking' | 'exploration' | 'warfare' | 'siege' | 'victory' | 'defeat' | 'ambience';
type Voice = 'lute' | 'reed' | 'strings' | 'horn' | 'drum';
type Arrangement = {
  pulse: number;
  meter: number[];
  roots: number[];
  lines: number[][];
  lead: Voice;
  rhythm?: 'muster' | 'battle' | 'siege';
};

const RATE = 24000;
const TAU = Math.PI * 2;
const TABLE_SIZE = 2048;
const tables: Record<Exclude<Voice, 'drum'>, Float32Array> = {
  lute: wave([1, .43, .19, .16, .07, .04, .02]),
  reed: wave([1, .12, .31, .10, .15, .04, .06]),
  strings: wave([1, .39, .23, .15, .09, .08, .05, .04]),
  horn: wave([1, .35, .26, .11, .06]),
};

function wave(partials: number[]): Float32Array {
  const table = new Float32Array(TABLE_SIZE);
  const normalization = partials.reduce((sum, a) => sum + a, 0);
  for (let s = 0; s < table.length; s++) {
    let value = 0;
    for (let i = 0; i < partials.length; i++) value += partials[i] * Math.sin(TAU * s * (i + 1) / table.length);
    table[s] = value / normalization;
  }
  return table;
}

const court = [[62, 65, 69], [67, 65, 62], [60, 64, 67], [65, 64, 62], [62, 65, 69], [72, 69, 67], [65, 64, 60], [60, 61, 62]];
const arrangements = {
  menu: { pulse: .37, meter: [2, 2, 2, 2], roots: [50, 46, 48, 45, 50, 46, 48, 45], lead: 'lute', lines: court },
  matchmaking: { pulse: .30, meter: [2, 2, 3], roots: [50, 50, 48, 45, 50, 46, 48, 45], lead: 'reed', rhythm: 'muster', lines: [[62, 0, 69], [62, 65, 69], [60, 64, 67], [61, 0, 64], [62, 65, 69], [70, 69, 65], [67, 64, 60], [64, 61, 62]] },
  exploration: { pulse: .39, meter: [2, 2, 3], roots: [50, 48, 46, 50, 50, 48, 46, 45], lead: 'reed', lines: [[74, 77, 81], [79, 77, 74], [70, 74, 77], [76, 74, 0], [81, 77, 74], [79, 76, 72], [74, 77, 73], [76, 73, 74]] },
  warfare: { pulse: .255, meter: [2, 2, 2, 3], roots: [38, 38, 41, 36, 38, 34, 36, 37], lead: 'horn', rhythm: 'battle', lines: [[62, 62, 65], [69, 67, 65], [65, 69, 72], [67, 65, 64], [62, 65, 69], [70, 69, 65], [67, 64, 67], [64, 61, 62]] },
  siege: { pulse: .31, meter: [2, 3, 2], roots: [38, 37, 38, 34, 38, 37, 34, 33], lead: 'horn', rhythm: 'siege', lines: [[50, 57, 0], [49, 56, 0], [50, 53, 57], [58, 53, 0], [62, 57, 53], [61, 56, 0], [58, 53, 49], [52, 49, 50]] },
} satisfies Record<Exclude<Score, 'ambience' | 'victory' | 'defeat'>, Arrangement>;

function synth(samples: Float32Array, voice: Voice, midi: number, at: number, seconds: number, level: number): void {
  if (!midi) return;
  const attack = voice === 'lute' || voice === 'drum' ? .007 : voice === 'strings' ? .19 : .07;
  const duration = Math.round(seconds * RATE);
  const hz = 440 * 2 ** ((midi - 69) / 12);
  let dst = Math.round(at * RATE) % samples.length;
  let phase = 0;
  let noise = 0;
  let seed = (dst + midi * 733) | 1;
  const table = voice === 'drum' ? null : tables[voice];
  for (let i = 0; i < duration; i++) {
    const t = i / RATE;
    const remaining = Math.max(0, (duration - i - 1) / RATE);
    let envelope = Math.min(1, t / attack, remaining / (voice === 'strings' ? .24 : .095));
    let sample: number;
    if (!table) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      noise += ((seed / 2147483648) - noise) * .55;
      phase += TAU * (hz + 62 / (1 + t * 58)) / RATE;
      sample = Math.sin(phase) * .86 + noise * .14;
      envelope *= 1 / (1 + t * t * 108);
    } else {
      const step = hz * TABLE_SIZE / RATE;
      const idx = phase | 0;
      const a = table[idx & (TABLE_SIZE - 1)];
      const b = table[(idx + 1) & (TABLE_SIZE - 1)];
      sample = a + (b - a) * (phase - idx);
      if (voice === 'strings' || voice === 'reed') {
        sample *= .91 + .09 * Math.sin(t * 34);
        phase += step * (1 + .0025 * Math.sin(t * 29));
      } else {
        phase += step;
        if (voice === 'lute') envelope *= 1 / (1 + t * 6);
      }
    }
    samples[dst] += sample * envelope * level;
    if (++dst === samples.length) dst = 0;
  }
}

function arrange(samples: Float32Array, cue: Arrangement, bar: number): void {
  for (let i = 0; i < cue.roots.length; i++) {
    const start = i * bar;
    const root = cue.roots[i];
    synth(samples, 'strings', root, start, bar + .22, .21);
    synth(samples, 'strings', root + 7, start + .07, bar + .1, .12);
    if (cue.rhythm === 'siege') synth(samples, 'horn', root - 12, start, bar * .84, .29);
    let beat = 0;
    cue.meter.forEach((group, index) => {
      const at = start + beat * cue.pulse;
      const phrase = cue.lines[i][index];
      const hold = group * cue.pulse;
      if (phrase) {
        synth(samples, cue.lead, phrase, at, hold + .12, index === 0 ? .29 : .24);
        synth(samples, cue.lead === 'lute' ? 'reed' : 'lute', phrase - 12, at + .09, hold * .84, .13);
      }
      synth(samples, 'lute', root + (index % 2 ? 12 : 19), at + cue.pulse * (group - 1), .46, .18);
      if (cue.rhythm && (cue.rhythm !== 'muster' || index === 0)) {
        synth(samples, 'drum', index === 0 ? 31 : 40, at, .40, index === 0 ? .37 : .22);
      }
      if (cue.rhythm === 'battle' && group === 3) synth(samples, 'drum', 39, at + cue.pulse * 2, .29, .15);
      beat += group;
    });
  }
}

function ambience(samples: Float32Array): void {
  let seed = 80372;
  let breeze = 0;
  let rustle = 0;
  // Prime both filters with the same periodic noise before writing the loop.
  for (let pass = 0; pass < 2; pass++) {
    seed = 80372;
    for (let i = 0; i < samples.length; i++) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      const white = seed / 2147483648;
      breeze += (white - breeze) * .027;
      rustle += (white - rustle) * .17;
      const phase = TAU * i / samples.length;
      if (pass) samples[i] = breeze * (.50 + .15 * Math.sin(phase * 3)) + (rustle - breeze) * (.11 + .046 * Math.sin(phase * 5));
    }
  }
  for (const [at, note] of [[2.2, 89], [2.38, 93], [7.1, 84], [10.2, 91], [10.42, 95]]) {
    synth(samples, 'reed', note, at, .17, .07);
  }
}

function ending(samples: Float32Array, victory: boolean): void {
  const notes = victory ? [62, 65, 69, 74] : [69, 65, 64, 62];
  for (let i = 0; i < notes.length; i++) {
    synth(samples, victory ? 'horn' : 'reed', notes[i], .05 + i * .26, i === 3 ? 1.44 : .54, .34);
    synth(samples, 'lute', notes[i] + 12, .09 + i * .26, .5, .15);
  }
  synth(samples, 'strings', victory ? 50 : 38, .05, 2.71, .31);
  synth(samples, 'strings', victory ? 57 : 45, .26, 2.42, .18);
  if (victory) synth(samples, 'drum', 34, .83, .59, .31);
}

export async function renderOriginalCue(cue: Score): Promise<AudioBuffer> {
  const loop = cue !== 'ambience' && cue !== 'victory' && cue !== 'defeat' ? arrangements[cue] : undefined;
  const bar = loop ? loop.meter.reduce((length, group) => length + group, 0) * loop.pulse : 0;
  const seconds = cue === 'ambience' ? 12 : loop ? loop.roots.length * bar : 2.8;
  const buffer = new AudioBuffer({ length: Math.round(seconds * RATE), sampleRate: RATE, numberOfChannels: 1 });
  const samples = buffer.getChannelData(0);
  if (loop) arrange(samples, loop, bar);
  else if (cue === 'ambience') ambience(samples);
  else ending(samples, cue === 'victory');
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const gain = Math.min(1.48, (cue === 'ambience' ? .38 : .72) / peak);
  for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  return buffer;
}
