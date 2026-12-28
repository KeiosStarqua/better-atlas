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
import type {
  ResponseHandler,
  UpdateNotification,
} from '@freenetorg/freenet-stdlib'
import {
  ApplicationMessagesT,
  ClientRequestT,
  ClientRequestType,
  DelegateCodeT,
  DelegateContainerT,
  DelegateKeyT,
  DelegateRequestT,
  DelegateRequestType,
  DelegateType,
  InboundDelegateMsgT,
  InboundDelegateMsgType,
  RegisterDelegateT,
  RelatedContractsT,
  WasmDelegateV1T,
} from '@freenetorg/freenet-stdlib/client-request'
import {
  ApplicationMessageT,
  ContractCodeT,
} from '@freenetorg/freenet-stdlib/common'
import { blake3 } from '@noble/hashes/blake3.js'
import wasmUrl from '#/contracts/bookmarks-contract.wasm?url'
import delegateWasmUrl from '#/contracts/bookmark-key-delegate.wasm?url'
import { freenetAuthToken, freenetWsUrl } from './freenet'
import {
  bytesToHex,
  canonicalItems,
  deriveBookmarkContractKey,
  encodeRecoveryKey,
  identityFromRecovery,
  identityFromSecret,
  newIdentity,
  recoveryPhrase,
  signBookmarkState,
  verifyBookmarkState,
} from './bookmarks'
import type {
  BookmarkIdentity,
  DerivedContractKey,
  SavedItem,
} from './bookmarks'

const STORAGE_IDENTITY = 'better-atlas.bookmark-identity'
const STORAGE_CACHE = 'better-atlas.bookmark-cache'
const LEGACY_SAVED = 'better-atlas.saved'

export type BookmarkSyncStatus =
  'local' | 'connecting' | 'syncing' | 'ready' | 'error'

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

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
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
  return /not found/i.test(
    error instanceof Error ? error.message : String(error),
  )
}

let wasmPromise: Promise<Uint8Array> | null = null

async function loadBookmarkWasm(): Promise<Uint8Array> {
  if (!wasmPromise) {
    wasmPromise = fetch(wasmUrl)
      .then(async (res) => {
        if (!res.ok)
          throw new Error(
            `Bookmark contract WASM failed to load (${res.status})`,
          )
        return new Uint8Array(await res.arrayBuffer())
      })
      .catch((error: unknown) => {
        wasmPromise = null
        throw error
      })
  }
  return wasmPromise
}

let delegateWasmPromise: Promise<Uint8Array> | null = null

async function loadDelegateWasm(): Promise<Uint8Array> {
  if (!delegateWasmPromise) {
    delegateWasmPromise = fetch(delegateWasmUrl)
      .then(async (res) => {
        if (!res.ok)
          throw new Error(
            `Bookmark key delegate WASM failed to load (${res.status})`,
          )
        return new Uint8Array(await res.arrayBuffer())
      })
      .catch((error: unknown) => {
        delegateWasmPromise = null
        throw error
      })
  }
  return delegateWasmPromise
}

interface DelegateReply {
  ok: boolean
  secret?: string | null
  error?: string
}

interface DelegateInfo {
  wasm: Uint8Array
  codeHash: Uint8Array
  key: Uint8Array
}

interface DelegateWaiter {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
  expectPayload: boolean
}

export class BookmarkSync {
  private items: SavedItem[] = []
  private version = 1
  private identity: BookmarkIdentity | null = null
  private derived: DerivedContractKey | null = null
  private wasm: Uint8Array | null = null
  private api: FreenetWsApi | null = null
  private useDelegate = false
  private delegateInfo: DelegateInfo | null = null
  private delegateRegistered = false
  private delegateWaiters: DelegateWaiter[] = []
  private delegateSyncedSecret: string | null = null
  private loaded = false
  private contractKnown = false
  private remoteVersion = 0
  private restorePending = false
  private freshIdentity = false
  private chain: Promise<void> = Promise.resolve()
  private disposed = false
  private attempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private persistentStorage = false
  private status: BookmarkSyncStatus = 'local'
  private statusDetail: string | null = null

  constructor(
    private readonly onState: (state: BookmarkSyncState) => void,
    private readonly onStatus: (
      status: BookmarkSyncStatus,
      detail: string | null,
    ) => void,
  ) {}

  start(): void {
    this.persistentStorage = storageWorks()
    // The published gateway iframe is an opaque origin, so localStorage throws
    // there; keep the identity in the local node's delegate secret store instead.
    this.useDelegate = !this.persistentStorage
    this.loadLocal()
    this.emitState()
    if (!this.identity && this.items.length > 0) {
      this.identity = newIdentity()
      this.freshIdentity = true
      this.persistIdentity()
    }
    if (this.identity || this.items.length > 0 || this.useDelegate) {
      this.emitState()
      this.enqueue(() => this.syncNow())
    } else {
      this.setStatus(
        'local',
        'Bookmarks are stored on this device until you save one.',
      )
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    const api = this.api
    this.api = null
    this.failDelegateWaiters('Bookmark sync stopped')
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

  async exportRecovery(): Promise<{ key: string; phrase: string }> {
    this.wasm = await loadBookmarkWasm()
    let created = false
    if (!this.identity) {
      this.identity = newIdentity()
      this.freshIdentity = true
      this.delegateSyncedSecret = null
      this.persistIdentity()
      created = true
    }
    this.recomputeDerived()
    this.emitState()
    // Persist a brand-new key in the node delegate store (sandbox lacks localStorage).
    if (created) void this.enqueue(() => this.syncNow())
    return {
      key: encodeRecoveryKey(this.identity.secretKey),
      phrase: recoveryPhrase(this.identity.secretKey),
    }
  }

  async restoreRecovery(text: string): Promise<void> {
    const identity = identityFromRecovery(text)
    const wasm = await loadBookmarkWasm()
    const derived = deriveBookmarkContractKey(wasm, identity.publicKey)
    // Fetch the existing contract before swapping identity so a bad network
    // does not replace the current key with a fresh one.
    await this.ensureConnected()
    if (this.disposed) return
    let remote: ReturnType<typeof verifyBookmarkState> | null = null
    try {
      remote = await this.fetchStateFor(identity, derived)
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
    this.wasm = wasm
    this.identity = identity
    this.derived = derived
    this.items = remote ? remote.items : []
    this.version = remote ? remote.version : 1
    this.loaded = true
    this.contractKnown = remote !== null
    this.remoteVersion = remote ? remote.version : 0
    this.delegateSyncedSecret = null
    this.freshIdentity = false
    this.restorePending = false
    this.persistIdentity()
    this.persistCache()
    this.emitState()
    await this.enqueue(() => this.syncNow())
  }

  private loadLocal(): void {
    const rawIdentity = readStorage(STORAGE_IDENTITY)
    if (rawIdentity) {
      try {
        const parsed = JSON.parse(rawIdentity) as { secretKey?: unknown }
        if (
          typeof parsed.secretKey === 'string' &&
          /^[0-9a-f]{64}$/.test(parsed.secretKey)
        ) {
          this.identity = identityFromSecret(
            hexToBytesForRestore(parsed.secretKey),
          )
        }
      } catch {
        // Ignore a corrupt identity; a backup can restore it.
      }
    }
    const rawCache = readStorage(STORAGE_CACHE)
    if (rawCache) {
      try {
        const parsed = JSON.parse(rawCache) as {
          version?: unknown
          items?: unknown
        }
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
          const ids = parsed.filter(
            (x): x is string => typeof x === 'string' && x.length > 0,
          )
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
      JSON.stringify({
        version: 1,
        secretKey: bytesToHex(this.identity.secretKey),
      }),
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
    this.freshIdentity = true
    this.delegateSyncedSecret = null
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
    if (!this.derived)
      throw new Error('Bookmark contract key is not derived yet')
    return new ContractKey(this.derived.instanceId, this.derived.codeHash)
  }

  private async ensureConnected(): Promise<void> {
    if (this.api) return
    this.setStatus('connecting', null)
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
    this.delegateRegistered = false
    this.setStatus('syncing', null)
  }

  private async ensureDerived(): Promise<void> {
    if (!this.identity) throw new Error('No bookmark identity')
    if (!this.wasm) {
      this.wasm = await loadBookmarkWasm()
      this.recomputeDerived()
      this.emitState()
    } else if (!this.derived) {
      this.recomputeDerived()
      this.emitState()
    }
  }

  private failDelegateWaiters(message: string): void {
    const waiters = this.delegateWaiters.splice(0)
    for (const waiter of waiters) {
      clearTimeout(waiter.timer)
      waiter.reject(new Error(message))
    }
  }

  private handleDelegateResponse(response: unknown): void {
    const values =
      (
        response as {
          values?: Array<{ inbound?: { payload?: ArrayLike<number> } }>
        }
      ).values ?? []
    let payload: Uint8Array | null = null
    for (const value of values) {
      const raw = value.inbound?.payload
      if (raw && raw.length > 0) {
        payload = Uint8Array.from(raw)
        break
      }
    }
    const waiter = this.delegateWaiters.shift()
    if (!waiter) return
    clearTimeout(waiter.timer)
    if (!waiter.expectPayload) {
      waiter.resolve(null)
      return
    }
    if (!payload) {
      waiter.reject(new Error('Bookmark key delegate returned no reply'))
      return
    }
    try {
      waiter.resolve(JSON.parse(new TextDecoder().decode(payload)) as unknown)
    } catch {
      waiter.reject(new Error('Bookmark key delegate reply was malformed'))
    }
  }

  private sendDelegateRequest(
    request: unknown,
    expectPayload: boolean,
  ): Promise<unknown> {
    const api = this.api
    if (!api) return Promise.reject(new Error('Not connected'))
    return new Promise((resolve, reject) => {
      const waiter: DelegateWaiter = {
        resolve,
        reject,
        expectPayload,
        timer: setTimeout(() => {
          const index = this.delegateWaiters.indexOf(waiter)
          if (index >= 0) this.delegateWaiters.splice(index, 1)
          reject(new Error('Bookmark key delegate request timed out'))
        }, 10000),
      }
      this.delegateWaiters.push(waiter)
      try {
        ;(
          api as unknown as { sendRequest: (req: unknown) => void }
        ).sendRequest(request)
      } catch (error) {
        const index = this.delegateWaiters.indexOf(waiter)
        if (index >= 0) this.delegateWaiters.splice(index, 1)
        clearTimeout(waiter.timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  private async ensureDelegateInfo(): Promise<DelegateInfo> {
    if (!this.delegateInfo) {
      const wasm = await loadDelegateWasm()
      const codeHash = blake3(wasm)
      const key = blake3(codeHash)
      this.delegateInfo = { wasm, codeHash, key }
    }
    return this.delegateInfo
  }

  private async ensureDelegateRegistered(): Promise<void> {
    if (!this.useDelegate || this.delegateRegistered) return
    const info = await this.ensureDelegateInfo()
    const code = new DelegateCodeT(
      Array.from(info.wasm),
      Array.from(info.codeHash),
    )
    const key = new DelegateKeyT(
      Array.from(info.key),
      Array.from(info.codeHash),
    )
    const delegate = new WasmDelegateV1T([], code, key)
    const container = new DelegateContainerT(
      DelegateType.WasmDelegateV1,
      delegate,
    )
    const register = new RegisterDelegateT(
      container,
      new Array(32).fill(0),
      new Array(24).fill(0),
    )
    const request = new ClientRequestT(
      ClientRequestType.DelegateRequest,
      new DelegateRequestT(DelegateRequestType.RegisterDelegate, register),
    )
    await this.sendDelegateRequest(request, false)
    this.delegateRegistered = true
  }

  private async callDelegate(request: {
    op: 'get' | 'set'
    secret?: string
  }): Promise<DelegateReply> {
    await this.ensureDelegateRegistered()
    const info = await this.ensureDelegateInfo()
    const payload = Array.from(
      new TextEncoder().encode(JSON.stringify(request)),
    )
    const appMessage = new ApplicationMessageT(payload, [], false)
    const inbound = new InboundDelegateMsgT(
      InboundDelegateMsgType.common_ApplicationMessage,
      appMessage,
    )
    const applicationMessages = new ApplicationMessagesT(
      new DelegateKeyT(Array.from(info.key), Array.from(info.codeHash)),
      [],
      [inbound],
    )
    const raw = new ClientRequestT(
      ClientRequestType.DelegateRequest,
      new DelegateRequestT(
        DelegateRequestType.ApplicationMessages,
        applicationMessages,
      ),
    )
    const reply = (await this.sendDelegateRequest(
      raw,
      true,
    )) as DelegateReply | null
    if (!reply || typeof reply !== 'object' || !reply.ok) {
      throw new Error(reply?.error ?? 'Bookmark key delegate refused request')
    }
    return reply
  }

  private async syncIdentityToDelegate(): Promise<void> {
    if (!this.useDelegate || !this.identity) return
    const secret = bytesToHex(this.identity.secretKey)
    if (this.delegateSyncedSecret === secret) return
    await this.callDelegate({ op: 'set', secret })
    this.delegateSyncedSecret = secret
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
        onDelegateResponse: (response) => {
          this.handleDelegateResponse(response)
        },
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
          if (!this.disposed)
            console.warn('Bookmark contract host error:', err.cause)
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
    this.loaded = false
    this.delegateRegistered = false
    this.failDelegateWaiters('Freenet node disconnected')
    this.setStatus(
      'error',
      'Freenet node disconnected — saved locally; reconnecting…',
    )
    this.scheduleReconnect()
  }

  private async fetchState(): Promise<ReturnType<typeof verifyBookmarkState>> {
    if (!this.identity) throw new Error('Not connected')
    return this.fetchStateFor(this.identity, this.derived)
  }

  private async fetchStateFor(
    identity: BookmarkIdentity,
    derived: DerivedContractKey | null,
  ): Promise<ReturnType<typeof verifyBookmarkState>> {
    const api = this.api
    if (!api) throw new Error('Not connected')
    if (!derived) throw new Error('Bookmark contract key is not derived yet')
    const res = await withTimeout(
      api.get(
        new GetRequest(
          new ContractKey(derived.instanceId, derived.codeHash),
          false,
          true,
        ),
      ),
      15000,
      'Bookmark contract request',
    )
    return verifyBookmarkState(
      Uint8Array.from(res.state),
      bytesToHex(identity.publicKey),
    )
  }

  private isDisposed(): boolean {
    return this.disposed
  }

  private async syncNow(): Promise<void> {
    if (this.disposed) return
    if (this.restorePending) {
      await this.pushRestored()
      return
    }
    await this.ensureConnected()
    if (this.isDisposed()) return
    if (this.useDelegate) {
      await this.ensureDelegateRegistered()
      if (!this.identity) {
        const reply = await this.callDelegate({ op: 'get' })
        if (reply.secret && /^[0-9a-f]{64}$/.test(reply.secret)) {
          this.identity = identityFromSecret(hexToBytesForRestore(reply.secret))
          this.delegateSyncedSecret = reply.secret
          this.persistIdentity()
          this.emitState()
        }
      }
      if (this.identity) await this.syncIdentityToDelegate()
    }
    if (!this.identity) {
      this.setStatus(
        'local',
        'Bookmarks are stored on this device until you save one.',
      )
      return
    }
    await this.ensureDerived()
    if (this.isDisposed()) return
    if (this.freshIdentity && this.items.length > 0) {
      // A brand-new key has no existing contract; PUT directly instead of
      // risking a slow network GET for a contract that cannot exist yet.
      this.loaded = true
      this.contractKnown = false
      this.remoteVersion = 0
      await this.pushCurrent()
      this.freshIdentity = false
      this.setStatus('ready', null)
      return
    }
    if (!this.loaded) {
      try {
        const remote = await this.fetchState()
        this.contractKnown = true
        this.remoteVersion = remote.version
        if (remote.version >= this.version) {
          this.items = remote.items
          this.version = remote.version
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
    await this.ensureConnected()
    if (this.isDisposed()) return
    if (this.useDelegate) await this.syncIdentityToDelegate()
    let remoteVersion = 0
    try {
      const remote = await this.fetchState()
      remoteVersion = remote.version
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
    if (!api || !this.identity || !this.derived)
      throw new Error('Not connected')
    const { bytes } = signBookmarkState(
      this.identity.secretKey,
      this.version,
      this.items,
    )
    const key = this.key()
    const put = async () => {
      const code = new ContractCodeT(
        Array.from(this.wasm!),
        Array.from(this.derived!.codeHash),
      )
      const contractKey = new ContractKey(
        this.derived!.instanceId,
        this.derived!.codeHash,
      )
      const contract = new WasmContractV1(
        code,
        Array.from(this.identity!.publicKey),
        contractKey,
      )
      const container = new ContractContainer(
        ContractType.WasmContractV1,
        contract,
      )
      await withTimeout(
        api.put(
          new PutRequest(
            container,
            Array.from(bytes),
            new RelatedContractsT(),
            true,
            false,
          ),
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
