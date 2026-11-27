/* Cross-browser synthesized looping alarm. Chrome loads this in offscreen.html; Firefox loads it in its background page. */
function createAlarmAudio() {
  const RATE = 22050;
  const PATTERN = [
    { f: 600, d: 0.35 }, { f: 900, d: 0.35 },
    { f: 600, d: 0.35 }, { f: 900, d: 0.35 },
    { f: 0, d: 1.0 }
  ];
  const FADE = Math.floor(0.01 * RATE);
  const total = Math.floor(PATTERN.reduce((sum, part) => sum + part.d, 0) * RATE);
  const samples = new Int16Array(total);
  let pos = 0;
  for (const segment of PATTERN) {
    const length = Math.floor(segment.d * RATE);
    for (let i = 0; i < length && pos + i < total; i++) {
      if (segment.f > 0) {
        const envelope = i < FADE ? i / FADE : (i > length - FADE ? Math.max(0, (length - i) / FADE) : 1);
        samples[pos + i] = Math.round(Math.sin(2 * Math.PI * segment.f * (i / RATE)) * 0.8 * envelope * 32767);
      }
    }
    pos += length;
  }
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVE');
  write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, samples.length * 2, true);
  new Int16Array(buffer, 44).set(samples);
  const audio = new Audio(URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' })));
  audio.loop = true;
  audio.volume = 1;
  return audio;
}
