import { describe, expect, test } from 'bun:test'
import { parsePreviewTitle, previewFetchPath } from './link-preview'

describe('link preview', () => {
  test('builds sandboxed fetch path without hash', () => {
    expect(previewFetchPath('/v1/contract/web/abc/#/room/1')).toBe(
      '/v1/contract/web/abc/?__sandbox=1',
    )
    expect(previewFetchPath('/v1/contract/web/abc/?x=1')).toBe(
      '/v1/contract/web/abc/?x=1&__sandbox=1',
    )
    expect(previewFetchPath('/v1/contract/web/abc/?__sandbox=1#x')).toBe(
      '/v1/contract/web/abc/?__sandbox=1',
    )
  })

  test('extracts title and falls back to og:title', () => {
    expect(
      parsePreviewTitle(
        '<html><head><title>  My &amp; Site </title></head><body></body></html>',
      ),
    ).toBe('My & Site')
    expect(
      parsePreviewTitle(
        '<html><head><meta property="og:title" content="Open Graph Title"></head></html>',
      ),
    ).toBe('Open Graph Title')
  })

  test('ignores script/comment content and gateway shells', () => {
    expect(
      parsePreviewTitle(
        `<html><head><!-- <title>wrong</title> --><script>const t = "<title>fake</title>"</script><title>Real</title></head></html>`,
      ),
    ).toBe('Real')
    expect(
      parsePreviewTitle('<html><body><iframe id="app"></iframe></body></html>'),
    ).toBeNull()
    expect(parsePreviewTitle('<html><body>No head</body></html>')).toBeNull()
  })
})
