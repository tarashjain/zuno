const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const loadTs = require('./load-ts.cjs')

test('APP_VERSION matches package.json SemVer and has a matching CHANGELOG.md entry', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'))
  const versionMod = loadTs('lib/version.ts', { '../package.json': pkg })

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json version must be MAJOR.MINOR.PATCH')
  assert.equal(versionMod.APP_VERSION, pkg.version)

  const changelog = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8')
  assert.ok(
    changelog.includes(`## [${pkg.version}]`),
    `CHANGELOG.md must contain a section heading for ## [${pkg.version}]`
  )
})
