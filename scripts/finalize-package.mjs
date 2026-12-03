// Complete fields that acdev 0.1.3 drops. Config remains the only source of truth.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.join(root, '.acde')
const config = JSON.parse(fs.readFileSync(path.join(root, 'acde.config.jsonc'), 'utf8'))
const manifestPath = path.join(output, 'package.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const app = manifest.acde.apps.find(app => app.id === config.id)
if (!app?.backend) throw new Error('Build the configured backend before finalizing the package')
for (const file of config.backend.files) {
  const source = path.resolve(root, file)
  const target = path.resolve(output, 'backend', file)
  if (!source.startsWith(root) || !target.startsWith(path.join(output,'backend') + path.sep)) {
    throw new Error(`Backend file escapes package: ${file}`)
  }
  fs.cpSync(source, target, {recursive:true})
}
app.actions = config.actions
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(`Package finalized: ${config.backend.files.join(', ')}; ${app.actions.length} actions`)
