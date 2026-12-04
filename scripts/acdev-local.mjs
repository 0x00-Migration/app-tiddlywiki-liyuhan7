// Keep the development runtime's data, sessions and caches inside this checkout.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
// node_modules is excluded by acdev's source watcher; wiki writes must not reload the app.
const local = path.join(root, 'node_modules', process.env.ACDEV_LOCAL_PROFILE || '.tiddlywiki-local')
const cli = process.env.ACDEV_CLI || path.join(os.homedir(), '.acdev', 'current', 'lib', 'acdev', 'dist', 'cli.js')
const env = {...process.env, XDG_DATA_HOME:path.join(local,'data'), XDG_STATE_HOME:path.join(local,'state'),
  XDG_CONFIG_HOME:path.join(local,'config'), XDG_CACHE_HOME:path.join(local,'cache'),
  XDG_RUNTIME_DIR:path.join(local,'runtime'), ACDE_STORAGE:path.join(local,'storage'),
  LOCALAPPDATA:path.join(local,'appdata-local'), APPDATA:path.join(local,'appdata'), NO_COLOR:'1'}
for (const key of ['XDG_DATA_HOME','XDG_STATE_HOME','XDG_CONFIG_HOME','XDG_CACHE_HOME','XDG_RUNTIME_DIR','LOCALAPPDATA','APPDATA']) mkdirSync(env[key],{recursive:true})
const child = spawn(process.execPath,[cli,...process.argv.slice(2)],{cwd:root,env,stdio:'inherit',windowsHide:true})
child.on('exit',code => process.exit(code ?? 1))
