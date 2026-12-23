import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32, inflateSync } from 'node:zlib'
import { encodePng } from '../app/utils/report/png-stream.ts'

async function* strips(...blocks: number[][]) {
  for (const block of blocks) yield Uint8ClampedArray.from(block)
}

// Independent PNG framing and integrity checks using Node's decoder primitives.
async function unpack(blob: Blob, width: number, height: number) {
  assert.equal(blob.type, 'image/png')
  const png = Buffer.from(await blob.arrayBuffer())
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  const data = []
  let offset = 8
  while (offset < png.length) {
    const size = png.readUInt32BE(offset)
    const end = offset + size + 8
    const type = png.toString('ascii', offset + 4, offset + 8)
    assert.equal(png.readUInt32BE(end), crc32(png.subarray(offset + 4, end)))
    if (offset === 8) {
      assert.equal(type, 'IHDR')
      assert.equal(png.readUInt32BE(offset + 8), width)
      assert.equal(png.readUInt32BE(offset + 12), height)
      assert.deepEqual([...png.subarray(offset + 16, end)], [8, 2, 0, 0, 0])
    }
    else if (end + 4 === png.length) {
      assert.equal(type, 'IEND')
      assert.equal(size, 0)
    }
    else {
      assert.equal(type, 'IDAT')
      data.push(png.subarray(offset + 8, end))
    }
    offset = end + 4
  }
  const rows = inflateSync(Buffer.concat(data))
  assert.equal(rows.length, height * (1 + 3 * width))
  return rows
}

test('opaque strips round-trip with Sub resetting on every row and across pages', async () => {
  const pixels = strips(
    [255, 1, 0, 255, 0, 1, 199, 255, 3, 10, 30, 255, 4, 50, 20, 255],
    [19, 15, 230, 255, 19, 15, 230, 255],
  )
  const rows = await unpack(await encodePng(2, 3, pixels), 2, 3)
  assert.deepEqual([...rows], [
    1, 255, 1, 0, 1, 0, 199,
    1, 3, 10, 30, 1, 40, 246,
    1, 19, 15, 230, 0, 0, 0,
  ])
})

test('height beyond a single canvas preserves the last row', async () => {
  async function* tall() {
    const band = new Uint8ClampedArray(4 * 2000).fill(255)
    for (let i = 0; i < 20; i++) yield band
    yield new Uint8ClampedArray([1, 2, 3, 255])
  }
  const rows = await unpack(await encodePng(1, 40001, tall()), 1, 40001)
  assert.deepEqual([...rows.subarray(-4)], [1, 1, 2, 3])
})

test('aborted, incomplete and transparent canvas reads cannot produce a download', async () => {
  const pixel = [1, 2, 3, 255]
  await assert.rejects(encodePng(0, 1, strips(pixel)), RangeError)
  await assert.rejects(encodePng(1, 0x80000000, strips()), RangeError)
  await assert.rejects(encodePng(1, 2, strips(pixel)), /Incomplete PNG/)
  await assert.rejects(encodePng(2, 1, strips(pixel)), /Incomplete PNG row/)
  await assert.rejects(encodePng(1, 1, strips(pixel, pixel)), /Too many/)
  await assert.rejects(encodePng(1, 1, strips([0, 0, 0, 0])), /Incomplete page/)
  async function* interrupted() {
    yield Uint8ClampedArray.from(pixel)
    throw new Error('Cancelled')
  }
  await assert.rejects(encodePng(1, 2, interrupted()), /Cancelled/)
})
