// Microphone -> 16 kHz frames of 512 samples, straight to the hearing worker. Input 1 is Pip's own voice, used as an echo reference.
class Mic extends AudioWorkletProcessor {
  constructor() {
    super(); this.port.onmessage = e => { if (e.data.port) this.out = e.data.port; if ('on' in e.data) { this.on = e.data.on; this.n = 0 } }
    this.on = true; this.r = sampleRate / 16000; const N = Math.ceil(this.r * 10) * 2 + 1, c = .47 / this.r; this.h = new Float32Array(N); let s = 0 // low-pass at 7.5 kHz
    for (let i = 0; i < N; i++) { const t = i - (N - 1) / 2; this.h[i] = (t ? Math.sin(2 * Math.PI * c * t) / (Math.PI * t) : 2 * c) * (.54 + .46 * Math.cos(2 * Math.PI * t / (N - 1))); s += this.h[i] }
    for (let i = 0; i < N; i++) this.h[i] /= s
    this.ring = new Float32Array(4096); this.w = 0; this.pos = N; this.f = new Float32Array(512); this.n = 0; this.rs = 0; this.rc = 0
  }
  process(inp) {
    const x = inp[0][0], ref = inp[1]?.[0]
    if (ref) for (let i = 0; i < ref.length; i += 2) { this.rs += ref[i] * ref[i]; this.rc++ }
    if (!this.out || !this.on) return true
    const len = x ? x.length : 128; for (let i = 0; i < len; i++) this.ring[(this.w + i) & 4095] = x ? x[i] : 0
    this.w += len; const h = this.h, N = h.length
    while (this.pos < this.w) {
      const p = Math.floor(this.pos), fr = this.pos - p; let a = 0, b = 0
      for (let k = 0; k < N; k++) { const v = this.ring[(p - k) & 4095]; a += h[k] * v; if (fr) b += h[k] * this.ring[(p - k - 1) & 4095] }
      this.f[this.n++] = fr ? b * (1 - fr) + a * fr : a; this.pos += this.r
      if (this.n === 512) {
        const f = this.f; this.f = new Float32Array(512); this.n = 0
        this.out.postMessage({ f, t: currentTime + (this.pos - this.w) / sampleRate, ref: this.rc ? Math.sqrt(this.rs / this.rc) : 0 }, [f.buffer]); this.rs = this.rc = 0
      }
    }
    return true
  }
}
registerProcessor('pip-mic', Mic)
