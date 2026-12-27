import {
  ContractKey,
  DisconnectRequest,
  FreenetWsApi,
  GetRequest,
  type ResponseHandler,
  type UpdateNotification,
} from '@freenetorg/freenet-stdlib'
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

function wsUrl(): URL {
  const envNode = import.meta.env.VITE_NODE as string | undefined
  if (import.meta.env.DEV) {
    return new URL(`ws://${envNode ?? '127.0.0.1:7509'}/v1/contract/command`)
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return new URL(`${proto}//${window.location.host}/v1/contract/command`)
}

function authToken(): string {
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
      api = new FreenetWsApi(wsUrl(), handler, authToken())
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
