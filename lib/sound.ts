let audio: AudioContext | null = null;

/** Browsers only allow sound after a click, so call this from one. */
export function unlockSound() {
  audio ??= new AudioContext();
  void audio.resume();
}

/** A short wet pop that climbs in pitch with each grape. */
export function playPop(step: number) {
  if (!audio) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const pitch = 260 * 2 ** (step / 12);
  osc.frequency.setValueAtTime(pitch, t);
  osc.frequency.exponentialRampToValueAtTime(pitch * 2.6, t + 0.07);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.3, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.15);
}
