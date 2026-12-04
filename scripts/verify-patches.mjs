// Check portable diffs against the exact upstream revision, without changing the vendor tree.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../',import.meta.url))
const base = 'node_modules/.tiddlywiki-patch-check'
const revision = 'd391595836e2aead565480763f9bf9eb52e29e75'
const patches = (await fs.readdir(path.join(root,'patches'))).filter(name => /^0[1-7]-.*\.patch$/.test(name)).sort()
if(patches.length !== 7) throw new Error('Expected all seven migration patches')
const sources = new Set()
for(const name of patches) {
  const patch = await fs.readFile(path.join(root,'patches',name),'utf8')
  for(const match of patch.matchAll(/^--- a\/(.+)$/gm)) sources.add(match[1])
}
for(const source of sources) {
  const target = path.join(root,base,source)
  let cached = false
  try { await fs.access(target); cached = true } catch {}
  if(!cached) {
    let lastError
    for(let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(`https://raw.githubusercontent.com/TiddlyWiki/TiddlyWiki5/${revision}/${source}`)
        if(!response.ok) throw new Error(`Upstream ${source}: HTTP ${response.status}`)
        await fs.mkdir(path.dirname(target),{recursive:true})
        await fs.writeFile(target,Buffer.from(await response.arrayBuffer()))
        lastError = null
        break
      } catch(error) {
        lastError = error
        if(attempt < 3) await new Promise(resolve => setTimeout(resolve,1000 * attempt))
      }
    }
    if(lastError) throw lastError
  }
}
for(const name of patches) {
  const result = spawnSync('git',['apply','--check',`--directory=${base}`,`patches/${name}`],{cwd:root,encoding:'utf8'})
  if(result.status !== 0) throw new Error(`${name}: ${result.stderr || result.error}`)
  console.log(`PASS ${name} against v5.4.1 (${revision})`)
}
