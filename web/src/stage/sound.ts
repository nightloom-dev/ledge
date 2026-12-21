// Coin clinks, the click of a key and the hum of the pusher, made on the spot. Silent until the player first touches the page.

const PITCH = [4300, 3500, 2300]
const PARTIALS = [[1, 0.05], [1.51, 0.032], [2.32, 0.018]] as const

export class Sound {
  #context: AudioContext | null = null
  #out: GainNode | null = null
  #hum: GainNode | null = null
  #noise: AudioBuffer | null = null
  #muted = false
  #last = 0

  unlock() {
    if (this.#context) return
    const context = (this.#context = new AudioContext())
    const out = (this.#out = context.createGain())
    out.gain.value = this.#muted ? 0 : 1
    out.connect(context.destination)
    const buffer = (this.#noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate))
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const noise = context.createBufferSource()
    noise.buffer = buffer
    noise.loop = true
    const low = context.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 170
    const hum = (this.#hum = context.createGain())
    hum.gain.value = 0
    noise.connect(low).connect(hum).connect(out)
    noise.start()
  }

  mute(on: boolean) {
    this.#muted = on
    if (this.#out) this.#out.gain.value = on ? 0 : 1
  }

  /** A coin of this kind hits something. Clinks closer than 25 ms merge into one. */
  clink(kind: number) {
    const context = this.#context
    if (!context || !this.#out || this.#muted || context.currentTime - this.#last < 0.025) return
    const now = (this.#last = context.currentTime)
    const base = PITCH[kind]! * (0.92 + Math.random() * 0.16)
    const ring = kind === 2 ? 0.34 : 0.15
    for (const [ratio, level] of PARTIALS) {
      const tone = context.createOscillator()
      const gain = context.createGain()
      tone.frequency.value = base * ratio
      gain.gain.setValueAtTime(level, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + ring)
      tone.connect(gain).connect(this.#out)
      tone.start(now)
      tone.stop(now + ring + 0.02)
    }
  }

  /** A key reaches the bottom of its travel, or springs back up. */
  click(down: boolean) {
    const context = this.#context
    if (!context || !this.#out || this.#muted) return
    const now = context.currentTime
    const snap = context.createBufferSource()
    snap.buffer = this.#noise
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = down ? 1700 : 2600
    const hiss = context.createGain()
    hiss.gain.setValueAtTime(down ? 0.32 : 0.16, now)
    hiss.gain.exponentialRampToValueAtTime(0.0001, now + 0.03)
    snap.connect(band).connect(hiss).connect(this.#out)
    snap.start(now, Math.random(), 0.04)
    if (!down) return
    const body = context.createOscillator()
    const thump = context.createGain()
    body.frequency.setValueAtTime(210, now)
    body.frequency.exponentialRampToValueAtTime(90, now + 0.05)
    thump.gain.setValueAtTime(0.16, now)
    thump.gain.exponentialRampToValueAtTime(0.0001, now + 0.07)
    body.connect(thump).connect(this.#out)
    body.start(now)
    body.stop(now + 0.08)
  }

  rumble(on: boolean) {
    if (this.#context) this.#hum?.gain.setTargetAtTime(on ? 0.4 : 0, this.#context.currentTime, 0.08)
  }

  close() {
    void this.#context?.close()
  }
}
