import {
  ContractKey,
  DeltaUpdate,
  DisconnectRequest,
  FreenetWsApi,
  GetRequest,
  UpdateData,
  UpdateDataType,
  UpdateRequest,
  type ResponseHandler,
  type UpdateNotification,
} from '@freenetorg/freenet-stdlib'
import bs58 from 'bs58'
import {
  CLICK_CONTRACT_CODE_HASH,
  CLICK_CONTRACT_ID,
  decodeClickCounts,
  encodeClickDelta,
  newClickEventId,
} from './clicks'
import {
  ATLAS_FALLBACK_INDEX_ID,
  ATLAS_POINTER_KEY,
  decodeAtlasState,
  deriveIndexId,
  parsePointerState,
  type AtlasSnapshot,
} from './atlas'

export type AtlasStatus =
  | 'connecting'
  | 'resolving'
  | 'loading'
  | 'ready'
  | 'retrying'
  | 'error'

export type IndexSource = 'pointer' | 'env' | 'fallback'

export interface AtlasMeta {
  indexId: string | null
  source: IndexSource | null
  pointerError: string | null
  updatedAt: number | null
  stateBytes: number
}

export interface AtlasCallbacks {
  onSnapshot: (snapshot: AtlasSnapshot) => void
  onStatus: (status: AtlasStatus, detail?: string) => void
  onMeta: (meta: AtlasMeta) => void
  onRefresh?: () => void
}

const INITIAL_META: AtlasMeta = {
  indexId: null,
  source: null,
  pointerError: null,
  updatedAt: null,
  stateBytes: 0,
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

export function freenetWsUrl(): URL {
  const envNode = import.meta.env.VITE_NODE as string | undefined
  if (import.meta.env.DEV) {
    return new URL(`ws://${envNode ?? '127.0.0.1:7509'}/v1/contract/command`)
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return new URL(`${proto}//${window.location.host}/v1/contract/command`)
}

export function freenetAuthToken(): string {
  const injected = (window as unknown as { __FREENET_AUTH_TOKEN__?: unknown })
    .__FREENET_AUTH_TOKEN__
  // Always pass a string: leaving this undefined makes freenet-stdlib read
  // document.cookie, which throws inside Freenet's opaque-origin sandboxed iframe.
  // In the gateway sandbox the parent shell injects authToken into the socket URL.
  return typeof injected === 'string' ? injected : ''
}

/**
 * Connect to the local Freenet node, resolve the current Atlas index address
 * via its pointer contract, GET+SUBSCRIBE the index and keep it live.
 */
export function connectAtlas(callbacks: AtlasCallbacks): { close: () => void; refresh: () => void } {
  let disposed = false
  let api: FreenetWsApi | null = null
  let indexId: string | null = null
  let meta: AtlasMeta = { ...INITIAL_META }
  let attempts = 0
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let refreshTimer: ReturnType<typeof setTimeout> | null = null
  let fetchSeq = 0
  let fetching = false

  const setMeta = (patch: Partial<AtlasMeta>) => {
    meta = { ...meta, ...patch }
    if (!disposed) callbacks.onMeta(meta)
  }

  const setStatus = (status: AtlasStatus, detail?: string) => {
    if (!disposed) callbacks.onStatus(status, detail)
  }

  const explicitIndexId = (import.meta.env.VITE_ATLAS_INDEX_ID as string | undefined) || null

  const scheduleFetch = (delay: number) => {
    if (refreshTimer) clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void fetchIndex()
    }, delay)
  }

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer) return
    const delay = Math.min(15000, 1500 * 2 ** attempts)
    attempts++
    setStatus('retrying', `Reconnecting to Freenet node in ${Math.round(delay / 1000)}s…`)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delay)
  }

  async function fetchIndex() {
    if (disposed || !api || !indexId) return
    if (fetching) return
    fetching = true
    const seq = ++fetchSeq
    try {
      const res = await withTimeout(
        api.get(new GetRequest(ContractKey.fromInstanceId(indexId), false, true)),
        20000,
        'Index request',
      )
      if (disposed || seq !== fetchSeq) return
      const snapshot = decodeAtlasState(Uint8Array.from(res.state))
      setMeta({ updatedAt: Date.now(), stateBytes: snapshot.stateBytes })
      callbacks.onSnapshot(snapshot)
      setStatus('ready')
    } catch (error) {
      if (disposed || seq !== fetchSeq) return
      const message = error instanceof Error ? error.message : String(error)
      if (/not found/i.test(message)) {
        setStatus('retrying', 'Index not reachable on this node yet — retrying…')
      } else {
        setStatus('retrying', message)
      }
      scheduleFetch(4000)
    } finally {
      fetching = false
    }
  }

  async function start() {
    setStatus('resolving')
    let resolvedId: string | null = null
    let source: IndexSource = 'fallback'
    let pointerError: string | null = null

    if (explicitIndexId) {
      resolvedId = explicitIndexId
      source = 'env'
    } else {
      try {
        const res = await withTimeout(
          api!.get(new GetRequest(ContractKey.fromInstanceId(ATLAS_POINTER_KEY), false, false)),
          8000,
          'Pointer request',
        )
        if (disposed) return
        const codeHash = parsePointerState(Uint8Array.from(res.state))
        if (codeHash) {
          resolvedId = deriveIndexId(codeHash)
          source = 'pointer'
        } else {
          pointerError = 'Pointer record was malformed; using fallback index id.'
        }
      } catch (error) {
        if (disposed) return
        pointerError = error instanceof Error ? error.message : String(error)
      }
    }

    if (!resolvedId) {
      resolvedId = ATLAS_FALLBACK_INDEX_ID
      source = 'fallback'
    }
    indexId = resolvedId
    setMeta({ indexId, source, pointerError })
    setStatus('loading')
    await fetchIndex()
  }

  function connect() {
    if (disposed) return
    setStatus('connecting')
    const handler: ResponseHandler = {
      onContractPut() {},
      onContractGet() {},
      onContractUpdate() {},
      onContractUpdateNotification(notification: UpdateNotification) {
        if (disposed) return
        try {
          const key = notification.key?.encode?.()
          if (key && indexId && key === indexId) {
            callbacks.onRefresh?.()
            scheduleFetch(350)
          }
        } catch {
          // A notification for an unrelated contract must not break the feed.
        }
      },
      onContractNotFound() {},
      onDelegateResponse() {},
      onErr(err) {
        if (disposed) return
        console.warn('Freenet host error:', err.cause)
      },
      onOpen() {
        if (disposed) return
        attempts = 0
        void start().catch((error: unknown) => {
          if (disposed) return
          setStatus('retrying', error instanceof Error ? error.message : String(error))
          scheduleReconnect()
        })
      },
      onClose() {
        if (disposed) return
        api = null
        scheduleReconnect()
      },
    }
    try {
      api = new FreenetWsApi(freenetWsUrl(), handler, freenetAuthToken())
    } catch (error) {
      setStatus('error', error instanceof Error ? error.message : String(error))
      scheduleReconnect()
    }
  }

  connect()

  return {
    close() {
      disposed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (refreshTimer) clearTimeout(refreshTimer)
      try {
        void api?.disconnect(new DisconnectRequest()).catch(() => {})
      } catch {
        // Closing an already-closed socket is harmless.
      }
      api = null
    },
    refresh() {
      setStatus('loading')
      void fetchIndex()
    },
  }
}

/**
 * Subscribe to the shared click counter contract and record opens. Updates
 * are queued until the contract key is known/reconnected, then sent one at a
 * time; each click carries its own random event id so retries are idempotent.
 */
export function connectClicks(callbacks: {
  onCounts: (counts: Map<string, number>) => void
}): { close: () => void; record: (subjectId: string) => Promise<void> } {
  let disposed = false
  let api: FreenetWsApi | null = null
  // The full key is known up front so updates can be sent without waiting for
  // the initial GET, which otherwise drops clicks right after a reload.
  const key = new ContractKey(
    bs58.decode(CLICK_CONTRACT_ID),
    bs58.decode(CLICK_CONTRACT_CODE_HASH),
  )
  let attempts = 0
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let refreshTimer: ReturnType<typeof setTimeout> | null = null
  const pending: Array<{ subjectId: string; eventId: Uint8Array; resolve: () => void }> = []
  let fetching = false
  let flushing = false
  let fetchSeq = 0

  const scheduleFetch = (delay: number) => {
    if (disposed) return
    if (refreshTimer) clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void fetchClicks()
    }, delay)
  }

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer) return
    const delay = Math.min(15000, 1500 * 2 ** attempts)
    attempts++
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delay)
  }

  async function flushPending() {
    if (disposed || !api || flushing) return
    flushing = true
    try {
      while (!disposed && api && pending.length > 0) {
        const click = pending[0]
        const delta = encodeClickDelta(click.subjectId, click.eventId)
        const update = new UpdateData(UpdateDataType.DeltaUpdate, new DeltaUpdate(Array.from(delta)))
        try {
          await api.update(new UpdateRequest(key, update))
          pending.shift()
          click.resolve()
        } catch (error) {
          console.warn('Click counter update failed:', error)
          click.resolve()
          scheduleFetch(4000)
          break
        }
      }
    } finally {
      flushing = false
    }
  }

  async function fetchClicks() {
    if (disposed || !api || fetching) return
    fetching = true
    const seq = ++fetchSeq
    try {
      const res = await withTimeout(
        api.get(new GetRequest(key, false, true)),
        15000,
        'Click counter request',
      )
      if (disposed || seq !== fetchSeq) return
      callbacks.onCounts(decodeClickCounts(Uint8Array.from(res.state)))
      void flushPending()
    } catch {
      if (!disposed && seq === fetchSeq) scheduleFetch(4000)
    } finally {
      fetching = false
    }
  }

  function connect() {
    if (disposed) return
    const handler: ResponseHandler = {
      onContractPut() {},
      onContractGet() {},
      onContractUpdate() {},
      onContractUpdateNotification(notification: UpdateNotification) {
        if (disposed) return
        try {
          const notified = notification.key?.encode?.()
          if (notified && notified === CLICK_CONTRACT_ID) scheduleFetch(350)
        } catch {
          // Ignore notifications for unrelated contracts.
        }
      },
      onContractNotFound() {
        if (!disposed) scheduleFetch(4000)
      },
      onDelegateResponse() {},
      onErr(err) {
        if (!disposed) console.warn('Freenet host error:', err.cause)
      },
      onOpen() {
        if (disposed) return
        attempts = 0
        void flushPending()
        void fetchClicks()
      },
      onClose() {
        if (disposed) return
        api = null
        scheduleReconnect()
      },
    }
    try {
      api = new FreenetWsApi(freenetWsUrl(), handler, freenetAuthToken())
    } catch {
      scheduleReconnect()
    }
  }

  connect()

  return {
    close() {
      disposed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (refreshTimer) clearTimeout(refreshTimer)
      try {
        void api?.disconnect(new DisconnectRequest()).catch(() => {})
      } catch {
        // Closing an already-closed socket is harmless.
      }
      api = null
    },
    record(subjectId: string): Promise<void> {
      if (disposed) return Promise.resolve()
      return new Promise<void>((resolve) => {
        // Keep the event id across retries so a lost response never double-counts.
        pending.push({ subjectId, eventId: newClickEventId(), resolve })
        void flushPending()
      })
    },
  }
}
