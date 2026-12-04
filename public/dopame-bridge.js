import { open } from 'acde:open'
import { window as appWindow } from 'acde:window'

// acdev 0.1.3 predates this module in its static whitelist; the OS resolves it at runtime.
const actionsModule = 'acde:actions'
const { actions } = await import(actionsModule)

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const pingKey = 'dopame-tiddlywiki-saved'
const translations = {
  'Wiki desktop tools':'维基桌面工具', 'Sync now':'立即同步', 'New window':'新开窗口',
  'Stats & backup':'统计与备份', 'Stats and backup':'统计与备份',
  'Search tiddlers':'搜索条目', 'Tiddler title':'条目标题', 'Tiddler content':'条目正文', 'Add tag':'添加标签',
  'Server status / sync now':'服务器状态 / 立即同步', 'Status of synchronisation with server':'服务器同步状态',
  'Server status':'服务器状态', 'Close':'关闭', 'Export JSON backup':'导出 JSON 备份',
  'Tiddlers':'条目', 'Tags':'标签', 'Images & media':'图片与媒体', 'Stored data':'存储占用',
  'Sync requested':'已请求同步', 'New window opened':'已打开新窗口', 'Language saved':'语言设置已保存',
  'Failed: {0}':'操作失败：{0}', 'Opened in default browser: {0}':'已在默认浏览器打开：{0}',
  'Backup saved: {0} tiddlers (including image data).':'备份已保存：{0} 个条目（包含图片数据）。',
  'Backup cancelled.':'已取消备份。', 'Backup failed: {0}':'备份失败：{0}', 'TiddlyWiki JSON':'TiddlyWiki JSON 备份',
  'User tags':'用户标签', 'System tags':'系统标签'
}
const isChinese = () => (window.$tw?.wiki.getTiddlerText('$:/language','') || '').includes('zh-Hans')
function translate(key, ...values) {
  return (isChinese() ? translations[key] || key : key).replace(/\{(\d+)\}/g, (_, index) => values[index])
}
function text(node, value) {if(node && node.textContent !== value) node.textContent = value}
function attribute(node, name, value) {if(node.getAttribute(name) !== value) node.setAttribute(name,value)}
function localise(node, key, ...values) {
  node.dataset.dopameText = key
  node.dataset.dopameValues = JSON.stringify(values)
  text(node,translate(key,...values))
}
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
function status(key, ...values) {
  const node = document.getElementById('dopame-status')
  if (node) localise(node,key,...values)
}
function report(error) {
  console.error('[TiddlyWiki]', error)
  status('Failed: {0}',error.message)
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
    const caption = document.createElement('span'); localise(caption,label)
    item.append(number, caption); grid.append(item)
  }
  localise(backdrop.querySelector('h2'),'Stats & backup')
  localise(backdrop.querySelector('[data-close]'),'Close')
  localise(backdrop.querySelector('[data-backup]'),'Export JSON backup')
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
        types: [{description:translate('TiddlyWiki JSON'),accept:{'application/json':['.json']}}]})
      await saved()
      const data = await snapshot()
      const writable = await file.createWritable()
      await writable.write(JSON.stringify(data,null,2)); await writable.close()
      localise(output,'Backup saved: {0} tiddlers (including image data).',data.length)
    } catch(error) {
      if(error.name === 'AbortError') localise(output,'Backup cancelled.')
      else {localise(output,'Backup failed: {0}',error.message); console.error(error)}
    }
  }
  document.body.append(backdrop)
  refreshLanguage()
  document.addEventListener('keydown', key, true)
  buttons[0].focus()
}

document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-dopame]')
  if (button) {
    const operation = {sync: async () => {await syncNow(); status('Sync requested')},
      window: async () => {const result = await open('tiddlywiki', undefined, {newWindow:true}); status('New window opened'); console.info('New window result', JSON.stringify(result))},
      stats: statsPanel,
      language: async () => {
        const $tw = await tw()
        $tw.wiki.addTiddler(new $tw.Tiddler($tw.wiki.getTiddler('$:/language'), {
          title:'$:/language', text:isChinese() ? '$:/languages/en-GB' : '$:/languages/zh-Hans'
        },$tw.wiki.getModificationFields()))
        await saved()
        status('Language saved')
      }}[button.dataset.dopame]
    if (operation) operation().catch(report)
  }
  const link = event.target.closest?.('a[href]')
  if (!link || event.button !== 0) return
  const url = new URL(link.href, location.href)
  if (!['http:','https:'].includes(url.protocol) || url.origin === location.origin) return
  event.preventDefault(); event.stopPropagation()
  open({kind:'open-link',url:url.href}).then(result => {
    if(result?.error || result?.ok === false) throw new Error(JSON.stringify(result))
    status('Opened in default browser: {0}',url.hostname)
    console.info('External link result',JSON.stringify({url:url.href,result}))
    document.documentElement.dataset.externalOpenResult = JSON.stringify({url:url.href,result})
  }).catch(report)
},true)
window.addEventListener('storage', event => {if(event.key === pingKey) syncNow().catch(report)})
appWindow.on('activate', () => syncNow().catch(report))
const $tw = await tw()
// The server excludes system tiddlers from polling; synchronise just the language preference.
const syncadaptor = $tw.syncer.syncadaptor
const getSkinnyTiddlers = syncadaptor.getSkinnyTiddlers.bind(syncadaptor)
syncadaptor.getSkinnyTiddlers = callback => getSkinnyTiddlers((error,tiddlers) => {
  if(error) return callback(error)
  request(`/recipes/default/tiddlers/${encodeURIComponent('$:/language')}`).then(language => {
    const preference = syncadaptor.convertTiddlerFromTiddlyWebFormat(language)
    callback(null,[...tiddlers.filter(t => t.title !== '$:/language'),preference])
  },callback)
})
for (const method of ['saveTiddler','deleteTiddler']) {
  const adaptor = $tw.syncer.syncadaptor, original = adaptor[method].bind(adaptor)
  adaptor[method] = (tiddler, callback, ...rest) => original(tiddler, (error, ...values) => {
    if(!error) localStorage.setItem(pingKey, `${Date.now()}:${Math.random()}`)
    callback(error,...values)
  },...rest)
}
// Preserve the English automation contract while following the wiki's live language.
function refreshLanguage() {
  const chinese = isChinese()
  attribute(document.documentElement,'lang',chinese ? 'zh-Hans' : 'en-GB')
  for(const [selector,label] of [
    ['input[type=search]','Search tiddlers'], ['input.tc-titlebar','Tiddler title'],
    ['textarea.tc-edit-texteditor','Tiddler content'], ['.tc-edit-tags input','Add tag'],
    ['.dopame-toolbar','Wiki desktop tools']
  ]) document.querySelectorAll(selector).forEach(node => attribute(node,'aria-label',translate(label)))
  document.querySelectorAll('.dopame-dialog[role=dialog]').forEach(node => {
    if(node.querySelector('[data-backup]')) attribute(node,'aria-label',translate('Stats and backup'))
  })
  for(const [kind,caption,label] of [['sync','Sync now','Sync now'],['window','New window','New window'],['stats','Stats & backup','Stats and backup']]) {
    document.querySelectorAll(`[data-dopame=${kind}]`).forEach(node => {
      text(node,translate(caption)); attribute(node,'aria-label',translate(label))
    })
  }
  document.querySelectorAll('[data-dopame=language]').forEach(node => {
    text(node,chinese ? 'English' : '中文')
    attribute(node,'lang',chinese ? 'en' : 'zh-Hans')
    attribute(node,'aria-label',chinese ? '切换为英文' : 'Switch to Simplified Chinese')
  })
  document.querySelectorAll('button .tc-dirty-indicator').forEach(node => {
    const button = node.closest('button')
    attribute(button,'aria-label',translate('Server status / sync now'))
    attribute(button,'title',translate('Status of synchronisation with server'))
    text(node.querySelector('.tc-btn-text'),translate('Server status'))
  })
  document.querySelectorAll('.tc-tag-picker-heading').forEach(node => {
    const key = ['User tags','System tags'].find(key => [key,translations[key]].includes(node.textContent))
    if(key) text(node,translate(key))
  })
  document.querySelectorAll('[data-dopame-text]').forEach(node =>
    text(node,translate(node.dataset.dopameText,...JSON.parse(node.dataset.dopameValues))))
}
new MutationObserver(refreshLanguage).observe(document.body,{childList:true,subtree:true})
$tw.wiki.addEventListener('change', changes => {if(changes['$:/language']) refreshLanguage()})
refreshLanguage()
console.info('Dopame TiddlyWiki bridge ready; five actions registered')
