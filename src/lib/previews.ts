import { useEffect, useState } from 'react'
import { hasAdultSections, isRiverEntry, type IndexEntry } from './atlas'

export const PREVIEWS_CONTRACT_ID =
  (import.meta.env.VITE_PREVIEWS_CONTRACT_ID as string | undefined) ||
  'Cz2LGzZ2RKFz8Ve77yL68DxZ6p15MxjCVorsgC6rPCm'

export interface PreviewRecord {
  file: string
  fingerprint?: string
  captured_at?: number
  version?: number
}

export interface PreviewManifest {
  version?: number
  updated_at?: number
  previews: Record<string, PreviewRecord>
}

const REFRESH_MS = 5 * 60 * 1000
let cached: PreviewManifest | null = null
let fetchedAt = 0
let inflight: Promise<PreviewManifest | null> | null = null
const listeners = new Set<() => void>()

function gatewayOrigin(): string {
  if (import.meta.env.DEV) {
    const node =
      (import.meta.env.VITE_NODE as string | undefined) ?? '127.0.0.1:7509'
    return `http://${node}`
  }
  return ''
}

export function previewManifestUrl(): string {
  return `${gatewayOrigin()}/v1/contract/web/${PREVIEWS_CONTRACT_ID}/manifest.json`
}

export function previewFileUrl(file: string): string {
  const path = file.includes('/') ? file : `p/${file}`
  return `${gatewayOrigin()}/v1/contract/web/${PREVIEWS_CONTRACT_ID}/${path}`
}

export function loadPreviewManifest(
  force = false,
): Promise<PreviewManifest | null> {
  if (!force && cached && Date.now() - fetchedAt < REFRESH_MS)
    return Promise.resolve(cached)
  if (inflight) return inflight
  inflight = fetch(previewManifestUrl(), { cache: 'no-store' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.json() as Promise<PreviewManifest>
    })
    .then((data) => {
      if (!data || typeof data !== 'object' || !data.previews) return cached
      cached = data
      fetchedAt = Date.now()
      for (const listener of listeners) listener()
      return cached
    })
    .catch(() => cached)
    .finally(() => {
      inflight = null
    })
  return inflight
}

export function usePreview(entry: IndexEntry): string | null {
  const [manifest, setManifest] = useState<PreviewManifest | null>(cached)
  useEffect(() => {
    const listener = () => setManifest(cached)
    listeners.add(listener)
    void loadPreviewManifest().then((next) => {
      if (next) setManifest(next)
    })
    return () => {
      listeners.delete(listener)
    }
  }, [])
  if (hasAdultSections(entry) || isRiverEntry(entry)) return null
  const file = manifest?.previews?.[entry.subject_id]?.file
  return file ? previewFileUrl(file) : null
}
