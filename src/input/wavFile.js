// 32-bit float WAV, so a take saved from /input is exactly what the detectors heard
// (src/synths/wav.js reads it back for offline tests).

export function encodeWav(channels, rate) {
    const frames = channels[0].length, count = channels.length, bytes = 44 + frames * count * 4;
    const view = new DataView(new ArrayBuffer(bytes));
    const tag = (at, s) => { for (let i = 0; i < 4; i++) view.setUint8(at + i, s.charCodeAt(i)); };
    tag(0, 'RIFF'); view.setUint32(4, bytes - 8, true); tag(8, 'WAVE');
    tag(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 3, true); view.setUint16(22, count, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * count * 4, true); view.setUint16(32, count * 4, true); view.setUint16(34, 32, true);
    tag(36, 'data'); view.setUint32(40, frames * count * 4, true);
    let at = 44;
    for (let i = 0; i < frames; i++) for (let c = 0; c < count; c++) { view.setFloat32(at, channels[c][i], true); at += 4; }
    return new Uint8Array(view.buffer);
}
