// Per-user bookmark contract client.
//
// Persists the bookmarks as one owner-signed state document in a Freenet
// contract addressed by the user's Ed25519 public key. localStorage is only a
// cache and key store; the contract is the shared, backup-restorable copy.

import {
  ContractContainer,
  ContractKey,
  ContractType,
  DisconnectRequest,
  FreenetWsApi,
  GetRequest,
  PutRequest,
  StateUpdate,
  UpdateData,
  UpdateDataType,
  UpdateRequest,
  WasmContractV1,
} from '@freenetorg/freenet-stdlib'
import type { ResponseHandler, UpdateNotification } from '@freenetorg/freenet-stdlib'
import { ContractCodeT } from '@freenetorg/freenet-stdlib/common'
import { RelatedContractsT } from '@freenetorg/freenet-stdlib/client-request'
import wasmUrl from '#/contracts/bookmarks-contract.wasm?url'
import { freenetAuthToken, freenetWsUrl } from './freenet'
import {
  bytesToHex,
  canonicalItems,
  createBackup,
  deriveBookmarkContractKey,
  identityFromSecret,
  newIdentity,
  parseBackup,
  signBookmarkState,
  verifyBookmarkState,
} from './bookmarks'
import type { BookmarkIdentity, DerivedContractKey, SavedItem } from './bookmarks'

const STORAGE_IDENTITY = 'better-atlas.bookmark-identity'
const STORAGE_CACHE = 'better-atlas.bookmark-cache'
const LEGACY_SAVED = 'better-atlas.saved'

export type BookmarkSyncStatus = 'local' | 'connecting' | 'syncing' | 'ready' | 'error'

export interface BookmarkSyncState {
  items: SavedItem[]
  contractId: string | null
  publicKey: string | null
  persistentStorage: boolean
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function storageWorks(): boolean {
  try {
    const probe = 'better-atlas.storage-probe'
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

function isNotFound(error: unknown): boolean {
  return /not found/i.test(error instanceof Error ? error.message : String(error))
}

let wasmPromise: Promise<Uint8Array> | null = null

async function loadBookmarkWasm(): Promise<Uint8Array> {
  if (!wasmPromise) {
    wasmPromise = fetch(wasmUrl)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Bookmark contract WASM failed to load (${res.status})`)
        return new Uint8Array(await res.arrayBuffer())
      })
      .catch((error: unknown) => {
        wasmPromise = null
        throw error
      })
  }
  return wasmPromise
}

export class BookmarkSync {
  private items: SavedItem[] = []
  private version = 1
  private identity: BookmarkIdentity | null = null
  private derived: DerivedContractKey | null = null
  private wasm: Uint8Array | null = null
  private api: FreenetWsApi | null = null
  private sessionOwner: string | null = null
  private loaded = false
  private contractKnown = false
  private remoteVersion = 0
  private restorePending = false
  private chain: Promise<void> = Promise.resolve()
  private disposed = false
  private attempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private persistentStorage = false
  private status: BookmarkSyncStatus = 'local'
  private statusDetail: string | null = null

  constructor(
    private readonly onState: (state: BookmarkSyncState) => void,
    private readonly onStatus: (status: BookmarkSyncStatus, detail: string | null) => void,
  ) {}

  start(): void {
    this.persistentStorage = storageWorks()
    this.loadLocal()
    this.emitState()
    if (!this.identity && this.items.length > 0) {
      this.identity = newIdentity()
      this.persistIdentity()
    }
    if (this.identity) {
      this.emitState()
      this.enqueue(() => this.syncNow())
    } else {
      this.setStatus('local', 'Bookmarks are stored on this device until you save one.')
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    const api = this.api
    this.api = null
    this.sessionOwner = null
    try {
      void api?.disconnect(new DisconnectRequest()).catch(() => {})
    } catch {
      // Already closed.
    }
  }

  toggle(id: string): void {
    if (this.disposed) return
    const existing = this.items.findIndex((item) => item.id === id)
    if (existing >= 0) this.items.splice(existing, 1)
    else this.items.push({ id, saved_at: Date.now() })
    this.items = canonicalItems(this.items)
    this.version += 1
    this.ensureIdentityForWrite()
    this.persistCache()
    this.emitState()
    this.enqueue(() => this.syncNow())
  }

  clear(): void {
    if (this.disposed) return
    this.items = []
    this.version += 1
    this.persistCache()
    this.emitState()
    if (this.identity) this.enqueue(() => this.syncNow())
  }

  async exportBackup(): Promise<string> {
    const wasm = await loadBookmarkWasm()
    this.wasm = wasm
    let identity = this.identity
    if (!identity) {
      identity = newIdentity()
      this.identity = identity
      this.persistIdentity()
      this.recomputeDerived()
      this.emitState()
    }
    const derived = this.derived
    if (!derived) throw new Error('Bookmark contract key is unavailable')
    const backup = createBackup(identity, derived.contractId, this.version, this.items)
    return JSON.stringify(backup, null, 2)
  }

  async restoreBackup(text: string): Promise<void> {
    const backup = parseBackup(text)
    const wasm = await loadBookmarkWasm()
    const identity = identityFromSecret(hexToBytesForRestore(backup.secretKey))
    const derived = deriveBookmarkContractKey(wasm, identity.publicKey)
    if (backup.contractId !== derived.contractId) {
      throw new Error('Backup was created for a different bookmark contract version')
    }
    await this.closeSession()
    this.wasm = wasm
    this.identity = identity
    this.derived = derived
    this.items = backup.items
    this.version = backup.stateVersion
    this.loaded = false
    this.contractKnown = false
    this.remoteVersion = 0
    this.restorePending = true
    this.persistIdentity()
    this.persistCache()
    this.emitState()
    await this.enqueue(() => this.pushRestored())
  }

  private loadLocal(): void {
    const rawIdentity = readStorage(STORAGE_IDENTITY)
    if (rawIdentity) {
      try {
        const parsed = JSON.parse(rawIdentity) as { secretKey?: unknown }
        if (typeof parsed.secretKey === 'string' && /^[0-9a-f]{64}$/.test(parsed.secretKey)) {
          this.identity = identityFromSecret(hexToBytesForRestore(parsed.secretKey))
        }
      } catch {
        // Ignore a corrupt identity; a backup can restore it.
      }
    }
    const rawCache = readStorage(STORAGE_CACHE)
    if (rawCache) {
      try {
        const parsed = JSON.parse(rawCache) as { version?: unknown; items?: unknown }
        if (
          typeof parsed.version === 'number' &&
          Number.isSafeInteger(parsed.version) &&
          parsed.version >= 1 &&
          Array.isArray(parsed.items)
        ) {
          this.version = parsed.version
          this.items = canonicalItems(parsed.items as SavedItem[])
          return
        }
      } catch {
        // Ignore a corrupt cache.
      }
    }
    const legacy = readStorage(LEGACY_SAVED)
    if (legacy) {
      try {
        const parsed: unknown = JSON.parse(legacy)
        if (Array.isArray(parsed)) {
          const ids = parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)
          const seen = new Set<string>()
          this.items = canonicalItems(
            ids
              .filter((id) => {
                if (seen.has(id)) return false
                seen.add(id)
                return true
              })
              .map((id) => ({ id, saved_at: 0 })),
          )
          this.version = 1
        }
      } catch {
        // Ignore legacy corrupt data.
      }
    }
  }

  private persistIdentity(): void {
    if (!this.identity) return
    writeStorage(
      STORAGE_IDENTITY,
      JSON.stringify({ version: 1, secretKey: bytesToHex(this.identity.secretKey) }),
    )
  }

  private persistCache(): void {
    const ok = writeStorage(
      STORAGE_CACHE,
      JSON.stringify({ version: this.version, items: this.items }),
    )
    if (!ok) this.persistentStorage = false
  }

  private ensureIdentityForWrite(): void {
    if (this.identity) return
    this.identity = newIdentity()
    this.persistIdentity()
  }

  private recomputeDerived(): void {
    if (!this.wasm || !this.identity) {
      this.derived = null
      return
    }
    this.derived = deriveBookmarkContractKey(this.wasm, this.identity.publicKey)
  }

  private emitState(): void {
    this.onState({
      items: this.items,
      contractId: this.derived?.contractId ?? null,
      publicKey: this.identity ? bytesToHex(this.identity.publicKey) : null,
      persistentStorage: this.persistentStorage,
    })
  }

  private setStatus(status: BookmarkSyncStatus, detail: string | null): void {
    this.status = status
    this.statusDetail = detail
    if (!this.disposed) this.onStatus(status, detail)
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    this.chain = this.chain.then(task).catch((error: unknown) => {
      if (this.disposed) return
      const message = error instanceof Error ? error.message : String(error)
      this.setStatus('error', message)
      if (!/backup|valid|malformed|duplicate|secret|json/i.test(message)) {
        this.scheduleReconnect()
      }
    })
    return this.chain
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer || !this.identity) return
    const delay = Math.min(15000, 1500 * 2 ** this.attempts)
    this.attempts += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.disposed) return
      void this.enqueue(() => {
        this.loaded = false
        return this.syncNow()
      })
    }, delay)
  }

  private key(): ContractKey {
    if (!this.derived) throw new Error('Bookmark contract key is not derived yet')
    return new ContractKey(this.derived.instanceId, this.derived.codeHash)
  }

  private async closeSession(): Promise<void> {
    const api = this.api
    this.api = null
    this.sessionOwner = null
    this.loaded = false
    if (api) {
      try {
        await api.disconnect(new DisconnectRequest())
      } catch {
        // Already closed.
      }
    }
  }

  private async ensureSession(): Promise<void> {
    if (!this.identity) throw new Error('No bookmark identity')
    const owner = bytesToHex(this.identity.publicKey)
    if (this.api && this.sessionOwner === owner) return
    await this.closeSession()
    if (!this.wasm) {
      this.wasm = await loadBookmarkWasm()
      this.recomputeDerived()
      this.emitState()
    }
    this.setStatus('connecting', null)
    this.sessionOwner = owner
    const api = await this.openSocket()
    if (this.disposed) {
      try {
        await api.disconnect(new DisconnectRequest())
      } catch {
        // Ignore.
      }
      return
    }
    this.api = api
    this.attempts = 0
    this.setStatus('syncing', null)
  }

  private openSocket(): Promise<FreenetWsApi> {
    return new Promise<FreenetWsApi>((resolve, reject) => {
      let settled = false
      const fail = (error: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(error)
      }
      const handler: ResponseHandler = {
        onContractPut() {},
        onContractGet() {},
        onContractUpdate() {},
        onContractNotFound() {},
        onDelegateResponse() {},
        onContractUpdateNotification: (notification: UpdateNotification) => {
          try {
            const notified = notification.key.encode()
            if (notified === this.derived?.contractId) {
              void this.enqueue(() => {
                this.loaded = false
                return this.syncNow()
              })
            }
          } catch {
            // Ignore notifications for unrelated contracts.
          }
        },
        onErr: (err) => {
          if (!this.disposed) console.warn('Bookmark contract host error:', err.cause)
        },
        onOpen: () => {
          if (settled || !created) return
          settled = true
          clearTimeout(timer)
          resolve(created)
        },
        onClose: () => {
          if (!settled) {
            fail(new Error('Could not connect to the Freenet node'))
            return
          }
          if (created) this.handleClose(created)
        },
      }
      let created: FreenetWsApi | null = null
      const timer = setTimeout(() => {
        fail(new Error('Freenet node connection timed out'))
        try {
          void created?.disconnect(new DisconnectRequest()).catch(() => {})
        } catch {
          // Ignore.
        }
      }, 10000)
      try {
        created = new FreenetWsApi(freenetWsUrl(), handler, freenetAuthToken())
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  private handleClose(api: FreenetWsApi): void {
    if (this.disposed || this.api !== api) return
    this.api = null
    this.sessionOwner = null
    this.loaded = false
    this.setStatus('error', 'Freenet node disconnected — saved locally; reconnecting…')
    this.scheduleReconnect()
  }

  private async fetchState(): Promise<{ state: ReturnType<typeof verifyBookmarkState> }> {
    const api = this.api
    if (!api || !this.identity) throw new Error('Not connected')
    const res = await withTimeout(
      api.get(new GetRequest(this.key(), false, true)),
      15000,
      'Bookmark contract request',
    )
    const state = verifyBookmarkState(
      Uint8Array.from(res.state),
      bytesToHex(this.identity.publicKey),
    )
    return { state }
  }

  private isDisposed(): boolean {
    return this.disposed
  }

  private async syncNow(): Promise<void> {
    if (this.disposed || !this.identity) return
    if (this.restorePending) {
      await this.pushRestored()
      return
    }
    await this.ensureSession()
    if (this.isDisposed()) return
    if (!this.loaded) {
      try {
        const remote = await this.fetchState()
        this.contractKnown = true
        this.remoteVersion = remote.state.version
        if (remote.state.version >= this.version) {
          this.items = remote.state.items
          this.version = remote.state.version
          this.persistCache()
          this.emitState()
        }
        this.loaded = true
      } catch (error) {
        if (isNotFound(error)) {
          this.contractKnown = false
          this.remoteVersion = 0
          this.loaded = true
        } else {
          throw error
        }
      }
    }
    const shouldPush = this.contractKnown
      ? this.version > this.remoteVersion
      : this.items.length > 0
    if (shouldPush) {
      await this.pushCurrent()
    }
    this.setStatus(
      'ready',
      this.contractKnown ? null : 'No saved data on this contract yet.',
    )
  }

  private async pushRestored(): Promise<void> {
    if (this.disposed || !this.identity) return
    await this.ensureSession()
    if (this.isDisposed()) return
    let remoteVersion = 0
    try {
      const remote = await this.fetchState()
      remoteVersion = remote.state.version
      this.contractKnown = true
    } catch (error) {
      if (isNotFound(error)) {
        this.contractKnown = false
      } else {
        throw error
      }
    }
    // Restore is explicit: overwrite whatever is in the contract, but keep the
    // version strictly above both sides so the merge picks the restored state.
    this.version = Math.max(this.version, remoteVersion) + 1
    this.items = canonicalItems(this.items)
    this.persistCache()
    this.emitState()
    await this.pushCurrent()
    this.loaded = true
    this.remoteVersion = this.version
    this.restorePending = false
    this.setStatus('ready', null)
  }

  private async pushCurrent(): Promise<void> {
    const api = this.api
    if (!api || !this.identity || !this.derived) throw new Error('Not connected')
    const { bytes } = signBookmarkState(this.identity.secretKey, this.version, this.items)
    const key = this.key()
    const put = async () => {
      const code = new ContractCodeT(Array.from(this.wasm!), Array.from(this.derived!.codeHash))
      const contractKey = new ContractKey(this.derived!.instanceId, this.derived!.codeHash)
      const contract = new WasmContractV1(
        code,
        Array.from(this.identity!.publicKey),
        contractKey,
      )
      const container = new ContractContainer(ContractType.WasmContractV1, contract)
      await withTimeout(
        api.put(
          new PutRequest(container, Array.from(bytes), new RelatedContractsT(), true, false),
        ),
        20000,
        'Bookmark contract put',
      )
    }
    if (this.contractKnown) {
      try {
        const update = new UpdateData(
          UpdateDataType.StateUpdate,
          new StateUpdate(Array.from(bytes)),
        )
        await withTimeout(
          api.update(new UpdateRequest(key, update)),
          15000,
          'Bookmark contract update',
        )
      } catch (error) {
        if (!isNotFound(error)) throw error
        await put()
      }
    } else {
      await put()
    }
    this.contractKnown = true
    this.remoteVersion = this.version
  }

  statusSnapshot(): { status: BookmarkSyncStatus; detail: string | null } {
    return { status: this.status, detail: this.statusDetail }
  }
}

function hexToBytesForRestore(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}


