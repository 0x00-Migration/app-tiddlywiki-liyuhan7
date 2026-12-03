import { open } from 'acde:open'
import { window as appWindow } from 'acde:window'

// acdev 0.1.3 predates this module in its static whitelist; the OS resolves it at runtime.
const actionsModule = 'acde:actions'
const { actions } = await import(actionsModule)

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const pingKey = 'dopame-tiddlywiki-saved'
const tw = async () => {
  for (let i = 0; i < 300; i++) {
    if (window.$tw?.syncer && window.$tw.rootWidget) return window.$tw
    await pause(50)
  }
  throw new Error('TiddlyWiki did not initialise')
}
const request = async (url, options) => {
  const response = await fetch(url, options)
  if (!response.ok) throw new Error(`${response.status} ${url}`)
  return response.json()
}
function status(text) {
  const node = document.getElementById('dopame-status')
  if (node) node.textContent = text
}
function report(error) {
  console.error('[TiddlyWiki]', error)
  status(`Failed: ${error.message}`)
}
async function syncNow() {
  const $tw = await tw()
  $tw.syncer.syncFromServer()
}
async function saved() {
  const $tw = await tw()
  // The wiki change event is deferred; do not report success before it was queued.
  await pause(50)
  const deadline = Date.now() + 12000
  do {
    $tw.syncer.processTaskQueue()
    if (!$tw.syncer.isDirty() && !$tw.syncer.numTasksInProgress) {
      await request('/api/dopame/flush')
      return
    }
    await pause(50)
  } while (Date.now() < deadline)
  throw new Error('Save timed out; changes are still pending')
}
const snapshot = () => request('/api/dopame/export')
const fields = ($tw, t) => ({...t, tags: $tw.utils.parseStringArray(t.tags || '')})
function checkTitle(title) {
  if (typeof title !== 'string' || !title.trim() || title.startsWith('$:/')) {
    throw new Error('A non-system tiddler title is required')
  }
  return title.trim()
}
function handle(name, callback) {
  actions.handle(name, async args => {
    try { return {ok: true, output: await callback(args || {}, await tw())} }
    catch (error) { return {error: {code: 'tiddler_error', message: error.message}} }
  })
}
handle('list_tiddlers', async (args, $tw) => {
  const all = (await snapshot()).map(t => fields($tw, t)).filter(t => !args.tag || t.tags.includes(args.tag))
  return {total: all.length, tiddlers: all.slice(0, args.limit || 100).map(({text, ...t}) => t)}
})
handle('get_tiddler', async (args, $tw) => {
  const title = checkTitle(args.title)
  const t = (await snapshot()).find(t => t.title === title)
  if (!t) throw new Error(`Tiddler not found: ${title}`)
  return fields($tw, t)
})
handle('save_tiddler', async (args, $tw) => {
  const title = checkTitle(args.title)
  const existing = (await snapshot()).find(t => t.title === title)
  const next = {...existing, title, text: args.text ?? existing?.text ?? '',
    tags: args.tags ?? $tw.utils.parseStringArray(existing?.tags || ''),
    type: args.type ?? existing?.type ?? 'text/vnd.tiddlywiki'}
  $tw.wiki.addTiddler(new $tw.Tiddler($tw.wiki.getCreationFields(), next, $tw.wiki.getModificationFields()))
  if (args.openInStory !== false) new $tw.Story().navigateTiddler(title)
  await saved()
  return {title, created: !existing, synced: true}
})
handle('delete_tiddler', async (args, $tw) => {
  const title = checkTitle(args.title)
  if (!(await snapshot()).some(t => t.title === title)) throw new Error(`Tiddler not found: ${title}`)
  // Ensure even a window with an older snapshot queues a genuine server deletion.
  const response = await fetch(`/bags/default/tiddlers/${encodeURIComponent(title)}`,
    {method:'DELETE',headers:{'X-Requested-With':'TiddlyWiki'}})
  if(!response.ok) throw new Error(`Delete failed: HTTP ${response.status}`)
  $tw.wiki.deleteTiddler(title)
  delete $tw.syncer.tiddlerInfo[title]
  const story = new $tw.Story()
  story.saveStoryList(story.getStoryList().filter(item => item !== title))
  await saved()
  localStorage.setItem(pingKey, `${Date.now()}`)
  return {title, deleted: true, synced: true}
})
handle('search_tiddlers', async (args, $tw) => {
  if (!args.query?.trim()) throw new Error('query is required')
  const needle = args.query.toLowerCase()
  const results = (await snapshot()).map(t => fields($tw, t)).filter(t =>
    (!args.tag || t.tags.includes(args.tag)) && [t.title, t.text, ...t.tags].some(s => s?.toLowerCase().includes(needle)))
  return {total: results.length, results: results.slice(0, args.limit || 50)}
})

async function statsPanel() {
  await saved()
  const stats = await request('/api/dopame/stats')
  const previous = document.activeElement
  const backdrop = document.createElement('div')
  backdrop.className = 'dopame-backdrop'
  backdrop.style.top = `${window.scrollY}px`
  const oldOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  backdrop.innerHTML = `<section class="dopame-dialog" role="dialog" aria-label="Stats and backup" aria-modal="true">
    <h2>Stats &amp; backup</h2><div class="dopame-stats"></div>
    <p role="status" aria-live="polite"></p><div class="dopame-dialog-controls">
    <button type="button" data-close>Close</button><button type="button" class="dopame-primary" data-backup>Export JSON backup</button></div></section>`
  const grid = backdrop.querySelector('.dopame-stats')
  for (const [label, value] of [['Tiddlers',stats.tiddlers],['Tags',stats.tags],['Images & media',stats.binary],['Stored data',`${(stats.diskBytes/1024).toFixed(1)} KB`]]) {
    const item = document.createElement('div'); item.className = 'dopame-stat'
    const number = document.createElement('strong'); number.textContent = value
    const text = document.createElement('span'); text.textContent = label
    item.append(number, text); grid.append(item)
  }
  const siblings = [...document.body.children].map(node => ({node, inert: node.inert}))
  siblings.forEach(({node}) => {node.inert = true})
  function close() {
    document.removeEventListener('keydown', key, true)
    backdrop.remove()
    document.body.style.overflow = oldOverflow
    siblings.forEach(({node, inert}) => {node.inert = inert})
    if (previous?.isConnected) previous.focus()
  }
  const buttons = [...backdrop.querySelectorAll('button')]
  function key(event) {
    if (event.key === 'Escape') {event.preventDefault(); close()}
    if (event.key === 'Tab') {event.preventDefault(); buttons[document.activeElement === buttons[0] ? 1 : 0].focus()}
  }
  backdrop.querySelector('[data-close]').onclick = close
  backdrop.querySelector('[data-backup]').onclick = async () => {
    const output = backdrop.querySelector('[role=status]')
    try {
      const file = await showSaveFilePicker({suggestedName: 'tiddlywiki-backup.json',
        types: [{description:'TiddlyWiki JSON',accept:{'application/json':['.json']}}]})
      await saved()
      const data = await snapshot()
      const writable = await file.createWritable()
      await writable.write(JSON.stringify(data,null,2)); await writable.close()
      output.textContent = `Backup saved: ${data.length} tiddlers (including image data).`
    } catch(error) {
      if(error.name === 'AbortError') output.textContent = 'Backup cancelled.'
      else {output.textContent = `Backup failed: ${error.message}`; console.error(error)}
    }
  }
  document.body.append(backdrop)
  document.addEventListener('keydown', key, true)
  buttons[0].focus()
}

document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-dopame]')
  if (button) {
    const operation = {sync: async () => {await syncNow(); status('Sync requested')},
      window: async () => {const result = await open('tiddlywiki', undefined, {newWindow:true}); status('New window opened'); console.info('New window result', JSON.stringify(result))},
      stats: statsPanel}[button.dataset.dopame]
    if (operation) operation().catch(report)
  }
  const link = event.target.closest?.('a[href]')
  if (!link || event.button !== 0) return
  const url = new URL(link.href, location.href)
  if (!['http:','https:'].includes(url.protocol) || url.origin === location.origin) return
  event.preventDefault(); event.stopPropagation()
  open({kind:'open-link',url:url.href}).then(result => {
    if(result?.error || result?.ok === false) throw new Error(JSON.stringify(result))
    status(`Opened in default browser: ${url.hostname}`)
    console.info('External link result',JSON.stringify({url:url.href,result}))
    document.documentElement.dataset.externalOpenResult = JSON.stringify({url:url.href,result})
  }).catch(report)
},true)
window.addEventListener('storage', event => {if(event.key === pingKey) syncNow().catch(report)})
appWindow.on('activate', () => syncNow().catch(report))
const $tw = await tw()
for (const method of ['saveTiddler','deleteTiddler']) {
  const adaptor = $tw.syncer.syncadaptor, original = adaptor[method].bind(adaptor)
  adaptor[method] = (tiddler, callback, ...rest) => original(tiddler, (error, ...values) => {
    if(!error) localStorage.setItem(pingKey, `${Date.now()}:${Math.random()}`)
    callback(error,...values)
  },...rest)
}
// Make original editors discoverable without replacing TiddlyWiki's editor widgets.
function nameEditors() {
  document.querySelectorAll('input[type=search]').forEach(node => node.setAttribute('aria-label','Search tiddlers'))
  document.querySelectorAll('input.tc-titlebar').forEach(node => node.setAttribute('aria-label','Tiddler title'))
  document.querySelectorAll('textarea.tc-edit-texteditor').forEach(node => node.setAttribute('aria-label','Tiddler content'))
  document.querySelectorAll('.tc-edit-tags input').forEach(node => node.setAttribute('aria-label','Add tag'))
}
new MutationObserver(nameEditors).observe(document.body,{childList:true,subtree:true})
nameEditors()
console.info('Dopame TiddlyWiki bridge ready; five actions registered')
