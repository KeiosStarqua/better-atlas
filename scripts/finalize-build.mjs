import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const client = join(root, 'dist/client')
const shellPath = join(client, '_shell.html')
if (!existsSync(shellPath)) {
  console.error('finalize-build: dist/client/_shell.html not found; run vite build first')
  process.exit(1)
}

// TanStack Start emits absolute "/./assets/..." preloads in the SPA shell even
// with base "./". A Freenet web container serves this archive under
// /v1/contract/web/<id>/, so rewrite them to relative paths.
const shell = readFileSync(shellPath, 'utf8').replaceAll('"/./assets/', '"./assets/')
writeFileSync(shellPath, shell)
writeFileSync(join(client, 'index.html'), shell)

const webapp = join(root, 'dist/webapp')
rmSync(webapp, { recursive: true, force: true })
mkdirSync(webapp, { recursive: true })
cpSync(join(client, 'assets'), join(webapp, 'assets'), { recursive: true })
writeFileSync(join(webapp, 'index.html'), shell)

const archive = join(root, 'dist/webapp.tar.xz')
rmSync(archive, { force: true })
const tar = spawnSync('tar', ['-cJf', archive, '-C', webapp, '.'], { stdio: 'inherit' })
if (tar.status !== 0) {
  console.error('finalize-build: tar failed')
  process.exit(tar.status ?? 1)
}
console.log(`finalize-build: wrote ${webapp} and ${archive}`)
