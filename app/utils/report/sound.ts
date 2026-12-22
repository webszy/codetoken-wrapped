// Seconds from the first touch, frequency, duration, gain, paper noise.
const cues = [
  [.57, 1760, .69, .045], [.98, 4200, .55, .17, true],
  [1.4, 930, .12, .65, true], [1.43, 180, .12, .22], [1.48, 3600, .14, .25, true],
  [1.55, 1319, .9, .063], [1.96, 910, .84, .18, true],
  [2.25, 2750, .66, .12, true], [2.65, 2350, .77, .12, true],
  [3.06, 392, 2.1, .09], [3.23, 587, 2.2, .095], [3.44, 784, 2.6, .09],
  [3.71, 987.8, 2.4, .075], [4, 1174.7, 2.5, .06],
] as const

export function createEnvelopeSound() {
  let context: AudioContext | undefined
  let output: GainNode | undefined
  let enabled = true
  let nextCue = 0

  // Only acquire an audio context from a user gesture. The letter also works silently.
  function enable() {
    if (!enabled || !window.AudioContext) return
    try {
      if (!context) {
        context = new AudioContext()
        output = context.createGain()
        output.gain.value = .55
        output.connect(context.destination)
      }
      void context.resume().catch(() => {})
    }
    catch {
      enabled = false
    }
  }

  function play(frequency: number, duration: number, volume: number, noise = false) {
    if (!context || !output || !enabled) return
    const gain = context.createGain()
    let source: AudioScheduledSourceNode
    if (noise) {
      const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
      const samples = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) {
        samples[i] = (Math.random() * 2 - 1) * (.6 + .32 * Math.sin(i * .005))
      }
      const rustle = context.createBufferSource()
      rustle.buffer = buffer
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = frequency
      filter.Q.value = .85
      rustle.connect(filter).connect(gain)
      source = rustle
    }
    else {
      const note = context.createOscillator()
      note.frequency.value = frequency
      note.connect(gain)
      source = note
    }
    const time = context.currentTime
    gain.connect(output)
    gain.gain.setValueAtTime(.0001, time)
    gain.gain.linearRampToValueAtTime(volume, time + Math.min(.025, duration * .14))
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration)
    source.start()
    source.stop(time + duration)
  }

  return {
    setEnabled(value: boolean) {
      enabled = value
      enable()
      if (context && output) output.gain.setTargetAtTime(value ? .55 : 0, context.currentTime, .02)
      if (value) play(880, .55, .08)
    },
    start() {
      nextCue = 0
      enable()
    },
    update(elapsed: number) {
      while (nextCue < cues.length && cues[nextCue]![0] <= elapsed) {
        const [time, frequency, duration, volume, noise] = cues[nextCue++]!
        if (elapsed - time < .14) play(frequency, duration, volume, noise)
      }
    },
    stop() {
      void context?.close()
      context = undefined
      output = undefined
    },
  }
}
