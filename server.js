import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const twRoot = fileURLToPath(new URL('./tiddlywiki/', import.meta.url))
if (!process.env.ACDE_APP_DATA) throw new Error('ACDE_APP_DATA is required')
const dataDir = path.resolve(process.env.ACDE_APP_DATA)
fs.mkdirSync(path.join(dataDir, 'tiddlers'), { recursive: true })
const infoPath = path.join(dataDir, 'tiddlywiki.info')
if (!fs.existsSync(infoPath)) fs.copyFileSync(path.join(twRoot, 'editions/server/tiddlywiki.info'), infoPath)
const require = createRequire(new URL('./tiddlywiki/tiddlywiki.js', import.meta.url))
const { TiddlyWiki } = require('./boot/boot.js')
const $tw = TiddlyWiki()
$tw.dopameDataDir = dataDir
// v5.4.1 only resolves three-part +library names; load this two-part language by its bundled path.
$tw.boot.extraPlugins = ['+' + path.join(twRoot, 'languages', 'zh-Hans')]
$tw.boot.argv = ['+plugins/dopame/acde-compat', '+languages/zh-Hans', dataDir, '--listen',
  `port=${process.env.PORT || 8080}`, 'host=127.0.0.1', 'gzip=no']
$tw.boot.boot(() => console.log(`[tiddlywiki] ${$tw.version} data=${dataDir}`))
