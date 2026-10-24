// AudioWorklet: zbiera próbki z wejścia i wysyła paczki po 512 (bezpośrednio do workera detektora). Worker oddaje
// bufory po analizie — wątek audio nie alokuje pamięci co paczkę (zbieranie śmieci w nim to trzaski i przerwy).
const POOL_MAX = 32;

class MicCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 512;
    this.pool = [];
    this.buf = new Float32Array(this.size);
    this.n = 0;
    this.t0 = 0;
    this.out = null;
    this.stopped = false;
    this.port.onmessage = (e) => {
      if (e.data && e.data.port) {
        // nowy port (także po ponownym uruchomieniu workera) — stary przestaje dostawać paczki
        this.out = e.data.port;
        this.out.onmessage = (m) => this.recycle(m.data);
      }
      if (e.data && e.data.stop) this.stopped = true;
    };
  }

  recycle(d) {
    const b = d && d.recycle;
    if (b instanceof Float32Array && b.length === this.size && this.pool.length < POOL_MAX) this.pool.push(b);
  }

  process(inputs) {
    if (this.stopped) return false;
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const a = input[0];
    const b = input.length > 1 ? input[1] : null;
    for (let i = 0; i < a.length; i++) {
      if (this.n === 0) this.t0 = currentTime + i / sampleRate;
      this.buf[this.n++] = b ? 0.5 * (a[i] + b[i]) : a[i];
      if (this.n === this.size) {
        const target = this.out || this.port;
        target.postMessage({ samples: this.buf, time: this.t0 }, [this.buf.buffer]);
        this.buf = this.pool.pop() || new Float32Array(this.size);
        this.n = 0;
      }
    }
    return true;
  }
}

registerProcessor('mic-capture', MicCapture);
