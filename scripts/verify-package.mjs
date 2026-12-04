// Assert the native acdev output; never repair or mutate a generated package.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../',import.meta.url))
const config = JSON.parse(fs.readFileSync(path.join(root,'acde.config.jsonc'),'utf8'))
const manifest = JSON.parse(fs.readFileSync(path.join(root,'.acde/package.json'),'utf8'))
const app = manifest.acde.apps.find(app => app.id === config.id)
assert.deepEqual(app.actions,config.actions)
for(const directory of ['core','core-server','plugins','themes','boot','editions/server','languages/zh-Hans'])
  assert(fs.statSync(path.join(root,'.acde/backend/tiddlywiki',directory)).isDirectory(),directory)
for(const file of config.backend.files)
  assert.deepEqual(fs.readdirSync(path.join(root,'.acde/backend',file),{recursive:true}).sort(),
    fs.readdirSync(path.join(root,file),{recursive:true}).sort(),file+' must be copied in full')
console.log('PASS native acdev package: five declared actions and complete backend.files including zh-Hans')
