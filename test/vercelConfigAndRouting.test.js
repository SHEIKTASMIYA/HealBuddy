import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('Vercel Configuration & Routing Test Suite', async (t) => {
  const rootDir = process.cwd()

  await t.test('1. vercel.json exists and is valid JSON', () => {
    const vercelConfigPath = path.join(rootDir, 'vercel.json')
    assert.ok(fs.existsSync(vercelConfigPath), 'vercel.json must exist in project root')

    const raw = fs.readFileSync(vercelConfigPath, 'utf8')
    let parsed
    assert.doesNotThrow(() => {
      parsed = JSON.parse(raw)
    }, 'vercel.json must be valid JSON')
    assert.ok(parsed && typeof parsed === 'object')
  })

  await t.test('2. vercel.json contains an SPA rewrite to index.html with no conflicting rules', () => {
    const vercelConfigPath = path.join(rootDir, 'vercel.json')
    const config = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'))

    assert.ok(Array.isArray(config.rewrites), 'rewrites must be an array')
    assert.equal(config.rewrites.length, 1, 'Should have exactly one canonical SPA rewrite rule')

    const rule = config.rewrites[0]
    assert.equal(rule.source, '/(.*)', 'Rewrite source should match all routes')
    assert.equal(rule.destination, '/index.html', 'Rewrite destination should be /index.html')
  })

  await t.test('3. manifest.json uses root start_url and scope to prevent mobile 404s', () => {
    const manifestPath = path.join(rootDir, 'public', 'manifest.json')
    assert.ok(fs.existsSync(manifestPath), 'public/manifest.json must exist')

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    assert.equal(manifest.start_url, '/', 'start_url must be the application root /')
    assert.equal(manifest.scope, '/', 'scope must be /')
    assert.equal(manifest.display, 'standalone')
  })

  await t.test('4. manifest.json provides valid shortcuts for quick navigation', () => {
    const manifestPath = path.join(rootDir, 'public', 'manifest.json')
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

    assert.ok(Array.isArray(manifest.shortcuts), 'shortcuts should be configured')
    const dosesShortcut = manifest.shortcuts.find((s) => s.url.includes('/medicines?tab=doses'))
    assert.ok(dosesShortcut, 'Medication doses shortcut must exist')

    const symptomsShortcut = manifest.shortcuts.find((s) => s.url === '/symptoms')
    assert.ok(symptomsShortcut, 'Record symptom shortcut must exist')
  })
})
