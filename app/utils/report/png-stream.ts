// One zlib stream for the whole image. IDAT boundaries are independent of
// scanlines, so even very tall prints only need a small strip of raw pixels.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  return c
})

function chunk(type: 'IHDR' | 'IDAT' | 'IEND', bytes = new Uint8Array(0)) {
  const data = new Uint8Array(bytes.length + 12)
  const view = new DataView(data.buffer)
  view.setUint32(0, bytes.length)
  for (let i = 0; i < 4; i++) data[4 + i] = type.charCodeAt(i)
  data.set(bytes, 8)
  let crc = 0xffffffff
  for (let i = 4; i < data.length - 4; i++) crc = crcTable[(crc ^ data[i]!) & 255]! ^ (crc >>> 8)
  view.setUint32(data.length - 4, ~crc)
  return data
}

// All stationery is opaque. Use PNG filter 1 (Sub) for lossless RGB. Reject
// transparent readbacks, e.g. if the browser discarded the canvas under pressure.
function scanlines(width: number, rgba: Uint8ClampedArray) {
  const rows = rgba.length / (width * 4)
  if (!Number.isInteger(rows) || !rows) throw new RangeError('Incomplete PNG row')
  const bytes = new Uint8Array(rows * (1 + width * 3))
  let src = 0
  let dst = 0
  for (let y = 0; y < rows; y++) {
    bytes[dst++] = 1
    for (let x = 0; x < width; x++, src += 4) {
      if (rgba[src + 3] !== 255) throw new Error('Incomplete page')
      for (let c = 0; c < 3; c++) bytes[dst++] = rgba[src + c]! - (x ? rgba[src + c - 4]! : 0)
    }
  }
  return bytes
}

export async function encodePng(width: number, height: number, strips: AsyncGenerator<Uint8ClampedArray>) {
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 0x7fffffff)) {
    throw new RangeError('Invalid PNG dimensions')
  }
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 2], 8) // 8-bit truecolor, standard compression, no interlace
  const parts: BlobPart[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header)]
  let remaining = height
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      const strip = await strips.next()
      if (strip.done) {
        if (remaining !== 0) throw new RangeError('Incomplete PNG')
        controller.close()
        return
      }
      remaining -= strip.value.length / (width * 4)
      if (remaining < 0) throw new RangeError('Too many PNG rows')
      controller.enqueue(scanlines(width, strip.value))
    },
  })

  // Move compressed data into immutable blobs in batches, limiting JS heap use.
  let batch: BlobPart[] = []
  let size = 0
  try {
    await source.pipeThrough(new CompressionStream('deflate')).pipeTo(new WritableStream({
      write(bytes) {
        batch.push(chunk('IDAT', bytes))
        size += bytes.length
        if (size >= 1024 * 1024) {
          parts.push(new Blob(batch))
          batch = []
          size = 0
        }
      },
    }))
    return new Blob([...parts, ...batch, chunk('IEND')], { type: 'image/png' })
  }
  finally {
    await strips.return(undefined)
  }
}
