export const reportByteLimit = 110000

export function utf8Bytes(value: string) {
  return new TextEncoder().encode(value).byteLength
}
