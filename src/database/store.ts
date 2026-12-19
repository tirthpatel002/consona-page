import type { JsonObject } from '../editor/core/json'
import { DatabaseSchemaError, validateSchema } from './schema'
import {
  DATABASE_FORMAT,
  type DatabaseChange,
  type DatabaseSchema,
  type DatabaseSummary,
  type RowWrite,
  type StoredDatabase,
  type StoredRow,
} from './types'

export interface PutDatabaseOptions {
  /** A number: write only if the stored revision is this. `null`: write only if it does not exist. Omitted: unconditional. */
  readonly expectedRevision?: number | null
}

/** Thrown when an `expectedRevision` check fails. Nothing was written. */
export class StaleRecordError extends Error {
  readonly key: string
  readonly expected: number | null
  readonly actual: number | null
  constructor(key: string, expected: number | null, actual: number | null) {
    super(`"${key}" changed: expected revision ${String(expected)}, found ${String(actual)}`)
    this.name = 'StaleRecordError'
    this.key = key
    this.expected = expected
    this.actual = actual
  }
}

export class DatabaseNotFoundError extends Error {
  readonly databaseId: string
  constructor(databaseId: string) {
    super(`No database "${databaseId}".`)
    this.name = 'DatabaseNotFoundError'
    this.databaseId = databaseId
  }
}

/**
 * Storage contract for databases and their rows. It says nothing about pages, editors or a browser, so a
 * server, an app database or a test double can implement it. Anything that does must pass
 * `runDatabaseStoreConformance` (see conformance.ts).
 *
 * Rules every adapter keeps:
 * - Values go in and come out as detached copies; changing a returned object changes nothing stored.
 * - A write with a failed revision check throws `StaleRecordError` and changes nothing.
 * - `putRows` is all or nothing: one failed check or write leaves every row untouched.
 * - Row `seq`, `createdAt` and the database `createdAt` are set on first write and never change.
 * - Writing a row into a database that does not exist throws `DatabaseNotFoundError`.
 * - `allocateUniqueId` never hands out the same number twice, even for concurrent callers.
 */
export interface DatabaseStore {
  getDatabase(id: string): Promise<StoredDatabase | null>
  /** Validates the schema (`DatabaseSchemaError` when invalid) and stores it as the next revision. */
  putDatabase(id: string, schema: DatabaseSchema, options?: PutDatabaseOptions): Promise<StoredDatabase>
  /** Removes the database, all its rows and its counters. Removing an unknown id is not an error. */
  removeDatabase(id: string): Promise<void>
  listDatabases(): Promise<readonly DatabaseSummary[]>
  getRow(databaseId: string, id: string): Promise<StoredRow | null>
  putRows(databaseId: string, writes: readonly RowWrite[]): Promise<readonly StoredRow[]>
  removeRows(databaseId: string, ids: readonly string[]): Promise<void>
  /** Rows in creation order (`seq`). */
  listRows(databaseId: string): Promise<readonly StoredRow[]>
  /** The next positive integer for a unique-id property of this database, starting at 1. */
  allocateUniqueId(databaseId: string, propertyId: string): Promise<number>
  /** Optional. Calls `listener` after a successful write or removal. Returns an unsubscribe function. */
  subscribe?(listener: (change: DatabaseChange) => void): () => void
}

export const clone = <T>(value: T): T => structuredClone(value)

export const rowKey = (databaseId: string, id: string): string => `${databaseId}\u0000${id}`

export function assertExpected(
  key: string,
  current: { readonly revision: number } | null | undefined,
  expected: number | null | undefined,
): void {
  if (expected === undefined) return
  const actual = current ? current.revision : null
  if (actual !== expected) throw new StaleRecordError(key, expected, actual)
}

/** Checks a row write's shape (ids and JSON values). Adapters call it before touching storage. */
export function checkRowWrite(write: RowWrite): void {
  if (typeof write.id !== 'string' || write.id === '' || write.id.length > 200 || write.id.includes('\u0000'))
    throw new DatabaseSchemaError('invalid_row', 'A row needs an id of 1 to 200 characters.')
  if (typeof write.values !== 'object' || write.values === null || Array.isArray(write.values))
    throw new DatabaseSchemaError('invalid_row', 'Row values must be an object.')
  try {
    JSON.stringify(write.values)
  } catch {
    throw new DatabaseSchemaError('invalid_row', 'Row values must be plain JSON.')
  }
  if (write.rank !== undefined && write.rank !== null && !Number.isFinite(write.rank))
    throw new DatabaseSchemaError('invalid_row', 'A row rank must be a finite number.')
}

export function checkDatabaseId(id: string): void {
  if (typeof id !== 'string' || id === '' || id.length > 200 || id.includes('\u0000'))
    throw new DatabaseSchemaError('invalid_database', 'A database needs an id of 1 to 200 characters.')
}

export function nextDatabase(
  id: string,
  schema: DatabaseSchema,
  current: StoredDatabase | null,
  now: number,
): StoredDatabase {
  checkDatabaseId(id)
  validateSchema(schema)
  return {
    id,
    schema: clone(schema),
    format: DATABASE_FORMAT,
    revision: (current?.revision ?? 0) + 1,
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
  }
}

export function nextRow(
  databaseId: string,
  write: RowWrite,
  current: StoredRow | null,
  seq: number,
  now: number,
): StoredRow {
  const cover = write.cover === undefined ? current?.cover : write.cover
  const createdBy = current?.createdBy ?? (write.createdBy === undefined ? undefined : write.createdBy)
  const lastEditedBy = write.lastEditedBy === undefined ? current?.lastEditedBy : write.lastEditedBy
  const reactions = write.reactions === undefined ? current?.reactions : write.reactions
  return {
    id: write.id,
    databaseId,
    ...(write.icon === undefined ? (current?.icon === undefined ? {} : { icon: current.icon }) : { icon: write.icon }),
    ...(cover === undefined ? {} : { cover }),
    values: clone(write.values) as JsonObject as StoredRow['values'],
    ...(createdBy === undefined ? {} : { createdBy: clone(createdBy) }),
    ...(lastEditedBy === undefined ? {} : { lastEditedBy: clone(lastEditedBy) }),
    ...(reactions === undefined || reactions === null ? {} : { reactions: clone(reactions) }),
    revision: (current?.revision ?? 0) + 1,
    seq: current?.seq ?? seq,
    ...(write.rank === null
      ? {}
      : write.rank !== undefined
        ? { rank: write.rank }
        : current?.rank !== undefined
          ? { rank: current.rank }
          : {}),
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
    // A write states the row's trash state: omitted means live. Undo writes the row as it was, so a restored
    // row is one whose write carries no trash time, not one that quietly keeps the old one.
    trashedAt: write.trashedAt ?? null,
  }
}

export function duplicateWriteIds(writes: readonly RowWrite[]): string | null {
  const seen = new Set<string>()
  for (const write of writes) {
    if (seen.has(write.id)) return write.id
    seen.add(write.id)
  }
  return null
}
