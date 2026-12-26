import type { SqlDriver } from '../../db/driver'

export const dbRef: { current: SqlDriver | null } = { current: null }
export const dbKeyRef: { current: string | null } = { current: null }

export const dbMock = {
  getDb: async () => dbRef.current,
  setDbKey: (k: string | null) => {
    dbKeyRef.current = k
  },
  getDbKey: () => dbKeyRef.current,
  hasDbKey: () => dbKeyRef.current !== null,
  closeDb: async () => undefined,
  encryptDatabase: async () => undefined,
  rekeyDatabase: async () => undefined,
}
