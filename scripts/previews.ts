#!/usr/bin/env node
/**
 * Preview collector worker for Better Atlas.
 *
 * Captures screenshots of Atlas entries through the local Freenet gateway and
 * publishes them as a separate static website contract (`better-atlas-previews`).
 *
 * Commands: run | loop | start | stop | status | pause | resume | prepare
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ContractKey,
  DisconnectRequest,
  FreenetWsApi,
  GetRequest,
  type ResponseHandler,
} from '@freenetorg/freenet-stdlib'
import {
  ATLAS_FALLBACK_INDEX_ID,
  ATLAS_POINTER_KEY,
  decodeAtlasState,
  deriveIndexId,
  hasAdultSections,
  isRiverEntry,
  parsePointerState,
  resolveLocator,
  type AppRecord,
  type AtlasSnapshot,
  type IndexEntry,
} from '../src/lib/atlas.ts'

const SCRIPT = fileURLToPath(import.meta.url)
const ROOT = resolve(dirname(SCRIPT), '..')

const NODE = process.env.FREENET_NODE ?? '127.0.0.1:7509'
const STATE_DIR =
  process.env.PREVIEWS_STATE_DIR ??
  join(homedir(), '.local/state/better-atlas-previews')
const STAGE_DIR = join(STATE_DIR, 'stage')
const MANIFEST_PATH = join(STAGE_DIR, 'manifest.json')
const INDEX_HTML_PATH = join(STAGE_DIR, 'index.html')
const IMAGES_DIR = join(STAGE_DIR, 'p')
const STATE_PATH = join(STATE_DIR, 'state.json')
const PAUSED_PATH = join(STATE_DIR, 'paused')
const PID_PATH = join(STATE_DIR, 'worker.pid')
const LOCK_PATH = join(STATE_DIR, 'run.lock')
const LOG_PATH = join(STATE_DIR, 'worker.log')

const KEY_NAME = process.env.PREVIEWS_KEY ?? 'better-atlas-previews'
const CONTRACT_ID =
  process.env.PREVIEWS_CONTRACT_ID ??
  'Cz2LGzZ2RKFz8Ve77yL68DxZ6p15MxjCVorsgC6rPCm'
const INTERVAL_MS = Number(process.env.PREVIEWS_INTERVAL_MS ?? 10 * 60 * 1000)
const CONCURRENCY = Math.max(1, Number(process.env.PREVIEWS_CONCURRENCY ?? 2))
const MAX_QUEUE = process.env.PREVIEWS_LIMIT
  ? Number(process.env.PREVIEWS_LIMIT)
  : Infinity
const VIEWPORT = { width: 640, height: 400 }
const JPEG_QUALITY = 70
const GATEWAY_ORIGIN = `http://${NODE}`
const SETTLE_MS = Number(process.env.PREVIEWS_SETTLE_MS ?? 1500)
const LOAD_TIMEOUT_MS = Number(process.env.PREVIEWS_TIMEOUT_MS ?? 20000)
const RETRY_BASE_MS = Number(process.env.PREVIEWS_RETRY_MS ?? 30 * 60 * 1000)
const RETRY_MAX_MS = 24 * 60 * 60 * 1000

interface PreviewRecord {
  file: string
  fingerprint: string
  captured_at: number
  version: number
}

interface PreviewManifest {
  version: number
  updated_at: number
  previews: Record<string, PreviewRecord>
}

interface FailureRecord {
  count: number
  next_at: number
  error: string
}

interface WorkerState {
  failures: Record<string, FailureRecord>
  published_hash: string | null
  last_run?: {
    at: number
    entries: number
    eligible: number
    captured: number
    failed: number
    published: boolean
    duration_ms: number
  }
}

interface Options {
  executablePath: string
  headless: boolean
  args: string[]
}

interface BrowserLike {
  newContext(options: Record<string, unknown>): Promise<ContextLike>
  close(): Promise<void>
}

interface ContextLike {
  newPage(): Promise<PageLike>
  close(): Promise<void>
}

interface PageLike {
  goto(
    url: string,
    options?: Record<string, unknown>,
  ): Promise<{ status(): number } | null>
  waitForLoadState(
    state: string,
    options?: Record<string, unknown>,
  ): Promise<void>
  waitForTimeout(ms: number): Promise<void>
  screenshot(options: Record<string, unknown>): Promise<Buffer>
  on(event: string, handler: (arg: any) => void): void
}

const activeBrowsers = new Set<BrowserLike>()
let stopping = false

function log(...args: unknown[]) {
  console.log(new Date().toISOString(), ...args)
}

function sleep(ms: number) {
  return new Promise<void>((resolvePromise) => setTimeout(resolvePromise, ms))
}

function ensureDirs() {
  mkdirSync(IMAGES_DIR, { recursive: true })
  ensureDefaultFiles()
}

function ensureDefaultFiles() {
  mkdirSync(IMAGES_DIR, { recursive: true })
  if (!existsSync(INDEX_HTML_PATH)) {
    writeFileSync(
      INDEX_HTML_PATH,
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Better Atlas previews</title></head>' +
        '<body><h1>Better Atlas previews</h1><p>Preview images for the Atlas discovery index. ' +
        'See <a href="./manifest.json">manifest.json</a>.</p></body></html>\n',
    )
  }
  if (!existsSync(MANIFEST_PATH)) {
    writeJson(MANIFEST_PATH, {
      version: 1,
      updated_at: Date.now(),
      previews: {},
    } satisfies PreviewManifest)
  }
}

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
  spawnSync('mv', ['-f', tmp, path])
}

function readState(): WorkerState {
  const raw = readJson<Partial<WorkerState>>(STATE_PATH, {})
  return {
    failures: raw.failures ?? {},
    published_hash: raw.published_hash ?? null,
    last_run: raw.last_run,
  }
}

function writeState(state: WorkerState) {
  writeJson(STATE_PATH, state)
}

function manifestHash(manifest: PreviewManifest): string {
  return createHash('sha256')
    .update(JSON.stringify(manifest))
    .digest('hex')
    .slice(0, 16)
}

function fingerprintFor(entry: IndexEntry): string {
  const payload = JSON.stringify({
    version: entry.version,
    added_at: entry.added_at,
    title: entry.title,
    locator: entry.locator,
  })
  return createHash('sha256').update(payload).digest('hex').slice(0, 10)
}

function safeId(subjectId: string): string {
  return subjectId.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)
}

function isPaused(): boolean {
  return existsSync(PAUSED_PATH)
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function readPid(): number | null {
  try {
    const pid = Number(readFileSync(PID_PATH, 'utf8').trim())
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

function acquireLock(): boolean {
  mkdirSync(STATE_DIR, { recursive: true })
  try {
    const fd = openSync(LOCK_PATH, 'wx')
    writeFileSync(fd, String(process.pid))
    closeSync(fd)
    return true
  } catch {
    const holder = Number(readFileSync(LOCK_PATH, 'utf8').trim())
    if (Number.isInteger(holder) && holder > 0 && pidAlive(holder)) return false
    rmSync(LOCK_PATH, { force: true })
    const fd = openSync(LOCK_PATH, 'wx')
    writeFileSync(fd, String(process.pid))
    closeSync(fd)
    return true
  }
}

function releaseLock() {
  try {
    const holder = Number(readFileSync(LOCK_PATH, 'utf8').trim())
    if (!Number.isInteger(holder) || holder === process.pid)
      rmSync(LOCK_PATH, { force: true })
  } catch {
    // lock already gone
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolvePromise(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

async function openApi(): Promise<FreenetWsApi> {
  return new Promise<FreenetWsApi>((resolvePromise, reject) => {
    let settled = false
    let api: FreenetWsApi
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        reject(new Error('Freenet node connection timed out'))
      }
    }, 8000)
    const handler: ResponseHandler = {
      onContractPut() {},
      onContractGet() {},
      onContractUpdate() {},
      onContractUpdateNotification() {},
      onContractNotFound() {},
      onDelegateResponse() {},
      onErr(err) {
        log('freenet error:', err?.cause ?? err)
      },
      onOpen() {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolvePromise(api)
      },
      onClose() {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(new Error('Freenet node connection closed'))
      },
    }
    api = new FreenetWsApi(
      new URL(`ws://${NODE}/v1/contract/command`),
      handler,
      '',
    )
  })
}

async function fetchAtlasSnapshot(): Promise<AtlasSnapshot> {
  const api = await openApi()
  try {
    let indexId = ATLAS_FALLBACK_INDEX_ID
    try {
      const pointer = await withTimeout(
        api.get(
          new GetRequest(
            ContractKey.fromInstanceId(ATLAS_POINTER_KEY),
            false,
            false,
          ),
        ),
        8000,
        'Pointer request',
      )
      const codeHash = parsePointerState(Uint8Array.from(pointer.state))
      if (codeHash) indexId = deriveIndexId(codeHash)
    } catch (error) {
      log('pointer resolve failed, using fallback index:', errorMessage(error))
    }
    const res = await withTimeout(
      api.get(
        new GetRequest(ContractKey.fromInstanceId(indexId), false, false),
      ),
      20000,
      'Index request',
    )
    return decodeAtlasState(Uint8Array.from(res.state))
  } finally {
    try {
      await api.disconnect(new DisconnectRequest())
    } catch {
      // already closed
    }
    try {
      ;(api as unknown as { ws?: { close?: () => void } }).ws?.close?.()
    } catch {
      // ignore
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function findChromium(): string {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH
  const candidates = [
    '/home/keios/.nix-profile/bin/chromium',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return 'chromium'
}

async function launchBrowser(): Promise<BrowserLike> {
  const { chromium } = await import('playwright-core')
  const options: Options = {
    executablePath: findChromium(),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  }
  return (await chromium.launch(options)) as unknown as BrowserLike
}

function captureTarget(
  entry: IndexEntry,
  apps: Record<string, AppRecord>,
): { url: string; isExternal: boolean } | null {
  const href = resolveLocator(entry.locator, apps)
  if (!href) return null
  if ('External' in entry.locator) return { url: href, isExternal: true }
  const url = new URL(href, GATEWAY_ORIGIN)
  url.searchParams.set('__sandbox', '1')
  return { url: url.toString(), isExternal: false }
}

async function capturePreview(target: {
  url: string
  isExternal: boolean
}): Promise<Buffer> {
  const browser = await launchBrowser()
  activeBrowsers.add(browser)
  try {
    return await captureWithBrowser(browser, target)
  } finally {
    activeBrowsers.delete(browser)
    await browser.close().catch(() => {})
  }
}

async function captureWithBrowser(
  browser: BrowserLike,
  target: { url: string; isExternal: boolean },
): Promise<Buffer> {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    colorScheme: 'light',
    reducedMotion: 'reduce',
    acceptDownloads: false,
  })
  try {
    const page = await context.newPage()
    page.on('dialog', (dialog: { dismiss?: () => Promise<void> }) => {
      void dialog.dismiss?.().catch(() => {})
    })
    if (!target.isExternal) {
      // Keep Freenet captures local: the gateway sandbox blocks external
      // subresources anyway, and aborting early avoids long network hangs.
      await (
        page as unknown as {
          route?: (
            pattern: string,
            handler: (route: any) => Promise<void>,
          ) => Promise<void>
        }
      ).route?.('**/*', async (route) => {
        const requestUrl = String(route.request?.()?.url?.() ?? '')
        if (
          requestUrl.startsWith(GATEWAY_ORIGIN) ||
          requestUrl.startsWith('data:') ||
          requestUrl.startsWith('blob:') ||
          requestUrl.startsWith('about:')
        ) {
          await route.continue()
        } else {
          await route.abort()
        }
      })
    }
    const response = await page.goto(target.url, {
      waitUntil: 'domcontentloaded',
      timeout: LOAD_TIMEOUT_MS,
    })
    if (response && response.status() >= 400) {
      throw new Error(`HTTP ${response.status()}`)
    }
    await page
      .waitForLoadState('networkidle', { timeout: 4000 })
      .catch(() => {})
    await page.waitForTimeout(SETTLE_MS)
    const shot = await page.screenshot({
      type: 'jpeg',
      quality: JPEG_QUALITY,
      fullPage: false,
      animations: 'disabled',
    })
    if (shot.length < 1500)
      throw new Error(`blank screenshot (${shot.length} bytes)`)
    return shot
  } finally {
    await context.close().catch(() => {})
  }
}

function pruneUnusedImages(manifest: PreviewManifest) {
  const keep = new Set(
    Object.values(manifest.previews).map((preview) => preview.file),
  )
  let removed = 0
  try {
    for (const file of readdirImages()) {
      if (!keep.has(file)) {
        unlinkSync(join(IMAGES_DIR, file))
        removed++
      }
    }
  } catch {
    // best effort
  }
  if (removed > 0) log(`pruned ${removed} unused preview image(s)`)
}

function readdirImages(): string[] {
  return readdirSync(IMAGES_DIR)
}

function publishStage(): { ok: boolean; error?: string } {
  log(`publishing previews contract (${KEY_NAME})…`)
  const result = spawnSync(
    'fdev',
    ['website', 'update', '--key', KEY_NAME, STAGE_DIR],
    {
      cwd: ROOT,
      encoding: 'utf8',
    },
  )
  if (result.status === 0) {
    log(
      'published previews contract:',
      result.stdout?.trim().split('\n').pop() ?? '',
    )
    return { ok: true }
  }
  const message = (
    result.stderr ||
    result.stdout ||
    `exit ${result.status}`
  ).trim()
  log('previews publish failed:', message)
  return { ok: false, error: message }
}

interface PassSummary {
  entries: number
  eligible: number
  captured: number
  failed: number
  published: boolean
}

async function runPass(): Promise<PassSummary> {
  ensureDirs()
  if (isPaused()) {
    log('worker is paused; skipping pass')
    return { entries: 0, eligible: 0, captured: 0, failed: 0, published: false }
  }
  if (!acquireLock()) {
    throw new Error('another previews pass is already running')
  }
  const startedAt = Date.now()
  try {
    const snapshot = await fetchAtlasSnapshot()
    const entries = snapshot.entries
    const apps = snapshot.apps
    const manifest = readJson<PreviewManifest>(MANIFEST_PATH, {
      version: 1,
      updated_at: 0,
      previews: {},
    })
    manifest.previews ??= {}
    const state = readState()
    state.failures ??= {}

    const eligible = new Map<
      string,
      { entry: IndexEntry; target: { url: string; isExternal: boolean } }
    >()
    for (const entry of entries) {
      if (hasAdultSections(entry) || isRiverEntry(entry)) continue
      const target = captureTarget(entry, apps)
      if (!target) continue
      eligible.set(entry.subject_id, { entry, target })
    }

    let manifestChanged = false
    let stateChanged = false

    // Drop previews/failures for entries that are gone, tombstoned, adult, or unresolvable.
    for (const subjectId of Object.keys(manifest.previews)) {
      if (!eligible.has(subjectId)) {
        delete manifest.previews[subjectId]
        manifestChanged = true
      }
    }
    for (const subjectId of Object.keys(state.failures)) {
      if (!eligible.has(subjectId)) {
        delete state.failures[subjectId]
        stateChanged = true
      }
    }

    const now = Date.now()
    const queue: Array<{
      entry: IndexEntry
      target: { url: string; isExternal: boolean }
      fp: string
    }> = []
    for (const { entry, target } of eligible.values()) {
      const fp = fingerprintFor(entry)
      const existing = manifest.previews[entry.subject_id]
      if (
        existing &&
        existing.fingerprint === fp &&
        existsSync(join(IMAGES_DIR, existing.file))
      ) {
        continue
      }
      const failure = state.failures[entry.subject_id]
      if (failure && failure.next_at > now) continue
      queue.push({ entry, target, fp })
    }
    queue.sort((a, b) => b.entry.added_at - a.entry.added_at)

    const todo = queue.slice(0, Math.max(0, MAX_QUEUE))
    log(
      `atlas: ${entries.length} entries, ${eligible.size} eligible, queue ${todo.length}` +
        (Number.isFinite(MAX_QUEUE) && queue.length > todo.length
          ? ` (of ${queue.length})`
          : ''),
    )

    let captured = 0
    let failed = 0
    let cursor = 0

    async function processOne(job: (typeof todo)[number]): Promise<void> {
      try {
        let shot: Buffer
        try {
          shot = await capturePreview(job.target)
        } catch (error) {
          // A browser can be killed/crash mid-pass; retry once with a fresh one.
          if (
            !/browser has been closed|browser has disconnected/i.test(
              errorMessage(error),
            )
          ) {
            throw error
          }
          shot = await capturePreview(job.target)
        }
        const file = `${safeId(job.entry.subject_id)}-${job.fp}.jpg`
        mkdirSync(IMAGES_DIR, { recursive: true })
        writeFileSync(join(IMAGES_DIR, file), shot)
        const previous = manifest.previews[job.entry.subject_id]
        manifest.previews[job.entry.subject_id] = {
          file,
          fingerprint: job.fp,
          captured_at: Date.now(),
          version: job.entry.version,
        }
        if (previous && previous.file !== file) {
          rmSync(join(IMAGES_DIR, previous.file), { force: true })
        }
        delete state.failures[job.entry.subject_id]
        manifestChanged = true
        stateChanged = true
        captured++
        log(
          `captured ${job.entry.subject_id} (${job.entry.title}) -> ${file} (${shot.length} bytes)`,
        )
        writeJson(MANIFEST_PATH, manifest)
        writeState(state)
      } catch (error) {
        const message = errorMessage(error)
        const prev = state.failures[job.entry.subject_id]
        const count = (prev?.count ?? 0) + 1
        const delay = Math.min(
          RETRY_MAX_MS,
          RETRY_BASE_MS * 2 ** Math.min(count - 1, 6),
        )
        state.failures[job.entry.subject_id] = {
          count,
          next_at: Date.now() + delay,
          error: message.slice(0, 200),
        }
        stateChanged = true
        failed++
        log(`failed ${job.entry.subject_id} (${job.entry.title}): ${message}`)
        writeState(state)
      }
    }

    async function worker() {
      while (!stopping && !isPaused()) {
        const index = cursor++
        if (index >= todo.length) return
        await processOne(todo[index])
      }
    }

    await Promise.all(
      Array.from(
        { length: Math.min(CONCURRENCY, Math.max(1, todo.length)) },
        () => worker(),
      ),
    )

    if (manifestChanged) {
      manifest.version = (manifest.version ?? 0) + 1
      manifest.updated_at = Date.now()
      writeJson(MANIFEST_PATH, manifest)
      pruneUnusedImages(manifest)
    }
    if (stateChanged) writeState(state)

    let published = false
    const hash = manifestHash(manifest)
    if (hash !== state.published_hash) {
      const result = publishStage()
      if (result.ok) {
        state.published_hash = hash
        stateChanged = true
        published = true
      } else {
        stateChanged = true
      }
    }
    if (stateChanged) writeState(state)

    const summary: PassSummary = {
      entries: entries.length,
      eligible: eligible.size,
      captured,
      failed,
      published,
    }
    state.last_run = {
      at: Date.now(),
      ...summary,
      duration_ms: Date.now() - startedAt,
    }
    writeState(state)
    log(
      `pass done: captured ${captured}, failed ${failed}, published ${published} in ${state.last_run.duration_ms}ms`,
    )
    return summary
  } finally {
    releaseLock()
  }
}

function installSignalHandlers() {
  const shutdown = (signal: string) => {
    if (stopping) return
    stopping = true
    log(`received ${signal}, shutting down`)
    const finish = async () => {
      await Promise.all(
        [...activeBrowsers].map((browser) => browser.close().catch(() => {})),
      )
      try {
        releaseLock()
      } catch {
        // ignore
      }
      process.exit(0)
    }
    void finish()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

async function waitUntilInterval(ms: number) {
  const until = Date.now() + ms
  while (!stopping && Date.now() < until) {
    await sleep(Math.min(1000, until - Date.now()))
  }
}

async function cmdLoop() {
  installSignalHandlers()
  writeFileSync(PID_PATH, String(process.pid))
  log(`worker loop started (pid ${process.pid}, interval ${INTERVAL_MS}ms)`)
  try {
    while (!stopping) {
      if (isPaused()) {
        await sleep(2000)
        continue
      }
      try {
        await runPass()
      } catch (error) {
        log('pass failed:', errorMessage(error))
      }
      await waitUntilInterval(INTERVAL_MS)
    }
  } finally {
    const pid = readPid()
    if (pid === process.pid) rmSync(PID_PATH, { force: true })
    log('worker loop stopped')
  }
}

function cmdStart() {
  ensureDirs()
  const existing = readPid()
  if (existing && pidAlive(existing)) {
    console.log(`previews worker already running (pid ${existing})`)
    return
  }
  rmSync(PID_PATH, { force: true })
  const logFd = openSync(LOG_PATH, 'a')
  const child = spawn(process.execPath, [SCRIPT, 'loop'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', logFd, logFd],
    env: process.env,
  })
  child.unref()
  if (child.pid) writeFileSync(PID_PATH, String(child.pid))
  console.log(`previews worker started (pid ${child.pid}); log: ${LOG_PATH}`)
}

async function cmdStop() {
  const pid = readPid()
  if (!pid || !pidAlive(pid)) {
    rmSync(PID_PATH, { force: true })
    console.log('previews worker is not running')
    return
  }
  process.kill(pid, 'SIGTERM')
  for (let i = 0; i < 50; i++) {
    if (!pidAlive(pid)) break
    await sleep(100)
  }
  if (pidAlive(pid)) {
    process.kill(pid, 'SIGKILL')
    console.log(`previews worker (pid ${pid}) did not stop gracefully; killed`)
  } else {
    console.log(`previews worker stopped (pid ${pid})`)
  }
  rmSync(PID_PATH, { force: true })
}

function cmdStatus() {
  const pid = readPid()
  const running = pid !== null && pidAlive(pid)
  const paused = isPaused()
  const manifest = readJson<PreviewManifest>(MANIFEST_PATH, {
    version: 0,
    updated_at: 0,
    previews: {},
  })
  const state = readState()
  const lines = [
    `worker: ${running ? `running (pid ${pid})` : 'stopped'}`,
    `paused: ${paused ? 'yes' : 'no'}`,
    `contract: ${CONTRACT_ID}`,
    `previews: ${Object.keys(manifest.previews ?? {}).length} (manifest v${manifest.version ?? 0}, updated ${
      manifest.updated_at
        ? new Date(manifest.updated_at).toISOString()
        : 'never'
    })`,
    `failures pending: ${Object.keys(state.failures ?? {}).length}`,
  ]
  if (state.last_run) {
    lines.push(
      `last run: ${new Date(state.last_run.at).toISOString()} — entries ${state.last_run.entries}, eligible ${state.last_run.eligible}, captured ${state.last_run.captured}, failed ${state.last_run.failed}, published ${state.last_run.published}`,
    )
  }
  console.log(lines.join('\n'))
}

async function main() {
  const command = process.argv[2] ?? 'run'
  switch (command) {
    case 'prepare':
      ensureDirs()
      console.log(`previews staging ready: ${STAGE_DIR}`)
      return
    case 'run': {
      installSignalHandlers()
      const summary = await runPass()
      console.log(JSON.stringify(summary))
      return
    }
    case 'loop':
      await cmdLoop()
      return
    case 'start':
      cmdStart()
      return
    case 'stop':
      await cmdStop()
      return
    case 'pause':
      ensureDirs()
      writeFileSync(PAUSED_PATH, new Date().toISOString() + '\n')
      console.log('previews worker paused (no captures until resume)')
      return
    case 'resume':
      rmSync(PAUSED_PATH, { force: true })
      console.log('previews worker resumed')
      return
    case 'status':
      cmdStatus()
      return
    default:
      console.error(
        'usage: scripts/previews.ts [run|loop|start|stop|status|pause|resume|prepare]',
      )
      process.exitCode = 2
  }
}

void main().catch((error) => {
  console.error(errorMessage(error))
  process.exitCode = 1
})
