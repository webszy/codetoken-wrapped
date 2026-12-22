import { constants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { join, resolve, isAbsolute } from 'node:path'
import { createZstdDecompress } from 'node:zlib'
import type { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import type { Collection } from './local.ts'

// All file discovery starts at an explicit adapter root. Never follow paths from logs.
export function localPath(path: string) {
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path) || path.includes('\0')) throw new Error('INVALID_ROOT')
  return resolve(path)
}

export async function stat(path: string) {
  try {
    const info = await lstat(localPath(path))
    if (info.isSymbolicLink()) throw new Error('SYMLINK')
    return info
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

export async function entries(directory: string, batch: Collection) {
  try {
    if (!(await stat(directory))?.isDirectory()) return []
    const items = await readdir(directory, { withFileTypes: true })
    return items.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  }
  catch {
    batch.skip('PARSE_ERROR', true)
    return []
  }
}

export async function textFile(path: string, maxSize: number) {
  const info = await stat(path)
  if (!info) return null
  if (!info.isFile() || info.size > maxSize) throw new Error('INVALID_FILE')
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const data = Buffer.alloc(info.size)
    const read = await file.read(data)
    if (read.bytesRead !== info.size || (await file.stat()).ino !== info.ino) throw new Error('FILE_CHANGED')
    return data.toString('utf8')
  }
  finally {
    await file.close()
  }
}

// A single oversized, corrupt or incomplete record must not consume unbounded
// memory, block later records, or leak the parser's error text into diagnostics.
const maxLine = 8 * 1024 * 1024
async function* lines(path: string, batch: Collection) {
  const before = await stat(path)
  if (!before?.isFile() || !before.size) return
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.ino !== before.ino || info.dev !== before.dev) throw new Error('FILE_CHANGED')
    const source = handle.createReadStream({ autoClose: false, end: before.size - 1 })
    const stream = path.endsWith('.zst') ? source.pipe(createZstdDecompress()) : source
    if (stream !== source) source.on('error', error => stream.destroy(error))
    let parts: Buffer[] = []
    let size = 0
    try {
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        let start = 0
        while (start < chunk.length) {
          const lineEnd = chunk.indexOf(10, start)
          const end = lineEnd === -1 ? chunk.length : lineEnd
          size += end - start
          if (size <= maxLine) parts.push(chunk.subarray(start, end))
          if (lineEnd === -1) break
          if (size > maxLine) batch.skip('PARSE_ERROR')
          else if (size) yield Buffer.concat(parts, size).toString('utf8')
          parts = []
          size = 0
          start = end + 1
        }
      }
      if (size > maxLine) batch.skip('PARSE_ERROR')
      else if (size) yield Buffer.concat(parts, size).toString('utf8')
      const after = await stat(path)
      if (!after || after.ino !== before.ino || after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
        batch.skip('INCOMPLETE_SESSION', true)
      }
    }
    finally {
      source.destroy()
    }
  }
  finally {
    await handle.close()
  }
}

export type Fields = Record<string, unknown>

export function object(value: unknown): Fields | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Fields
}

export async function* jsonLines(path: string, batch: Collection) {
  try {
    for await (const line of lines(path, batch)) {
      if (!line.trim()) continue
      try {
        const row = object(JSON.parse(line))
        if (row) yield row
        else batch.skip('PARSE_ERROR')
      }
      catch {
        batch.skip('PARSE_ERROR')
      }
    }
  }
  catch {
    batch.skip('PARSE_ERROR', true)
  }
}

export async function readonlyDatabase(path: string, read: (db: DatabaseSync) => void) {
  if (!(await stat(path))?.isFile()) throw new Error('INVALID_DATABASE')
  const wal = await stat(path + '-wal')
  const shm = await stat(path + '-shm')
  if (wal && (!wal.isFile() || !shm?.isFile())) throw new Error('INCOMPLETE_WAL')
  if (await stat(path + '-journal')) throw new Error('PENDING_TRANSACTION')
  const { DatabaseSync } = await import('node:sqlite')
  // Only a checkpointed WAL database without sidecars needs immutable mode
  // to avoid creating an index. Ordinary databases must honor writer locks.
  const header = Buffer.alloc(20)
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try { await handle.read(header) }
  finally { await handle.close() }
  const checkpoint = !wal && header[18] === 2 && header[19] === 2
  const uri = pathToFileURL(path)
  uri.search = '?mode=ro&immutable=1'
  const db = new DatabaseSync(checkpoint ? uri.href : path, { readOnly: true, allowExtension: false })
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=100; BEGIN')
    read(db)
  }
  finally {
    db.close()
  }
}

export function columns(db: DatabaseSync, table: string) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name=? AND type='table' AND sql NOT LIKE 'CREATE VIRTUAL%'").get(table)) {
    return new Set<string>()
  }
  return new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all(table).map(row => String(row.name)))
}

export async function* datedRollouts(root: string, batch: Collection, depth = 0): AsyncGenerator<string> {
  const parts = [/^\d{4}$/, /^(0[1-9]|1[0-2])$/, /^(0[1-9]|[12]\d|3[01])$/]
  for (const entry of await entries(root, batch)) {
    if (entry.isDirectory() && parts[depth]?.test(entry.name)) yield* datedRollouts(join(root, entry.name), batch, depth + 1)
    if (!entry.name.startsWith('rollout-')) continue
    if (entry.isFile() && /^rollout-[\w.-]+\.jsonl(?:\.zst)?$/.test(entry.name)) yield join(root, entry.name)
    else if (entry.isFile()) batch.skip('UNSUPPORTED_LOG_FORMAT', true)
    else if (entry.isSymbolicLink()) batch.skip('PARSE_ERROR', true)
  }
}
