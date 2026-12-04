import { open } from 'acde:open'
import { window as appWindow } from 'acde:window'
import { actions } from 'acde:actions'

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
  'User tags':'用户标签', 'System tags':'系统标签',
  'Quick open':'快速跳转', 'Quick search tiddlers and commands':'快速搜索条目与命令',
  'Quick results':'快速跳转结果', 'Commands':'快捷命令', 'New tiddler':'新建条目',
  'Switch language':'切换中英文', 'Loading tiddlers…':'正在加载条目…',
  '{0} results · ↑ ↓ to select, Enter to open':'{0} 个结果 · ↑ ↓ 选择，回车打开',
  'No matching tiddlers or commands.':'没有匹配的条目或命令。',
  'History':'历史版本', 'History tiddler':'历史条目', 'History version':'历史快照',
  'Tiddler':'条目', 'Version':'版本', 'Historical content':'历史正文',
  'Restore this version':'恢复此版本', 'Restored {0}':'已恢复 {0}',
  'Before update':'更新前', 'Before delete':'删除前',
  '{0} · {1} characters · Tags: {2}':'{0} · {1} 字符 · 标签：{2}',
  'No saved versions yet. Edit or delete a text tiddler to create a snapshot.':'暂无历史版本。编辑覆盖或删除文本条目后会自动创建快照。',
  'Export Markdown (.md)':'导出 Markdown', 'Markdown export scope':'Markdown 导出范围',
  'All text tiddlers':'全部文本条目', 'Current: {0}':'当前条目：{0}',
  'Markdown exported: {0}':'已导出 Markdown：{0}', 'Markdown exported: all text tiddlers':'已导出 Markdown：全部文本条目', 'Markdown export cancelled.':'已取消 Markdown 导出。',
  'Markdown export failed: {0}':'Markdown 导出失败：{0}', 'Markdown document':'Markdown 文档'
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

function modal(markup) {
  if(document.querySelector('[aria-modal="true"]')) return null
  const previous = document.activeElement
  const previousTool=previous?.dataset.dopame || 'quick-open'
  const backdrop = document.createElement('div')
  backdrop.className = 'dopame-backdrop'
  backdrop.style.top = `${window.scrollY}px`
  const oldOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  backdrop.innerHTML = markup
  localise(backdrop.querySelector('[data-close]'),'Close')
  const siblings = [...document.body.children].map(node => ({node, inert: node.inert}))
  siblings.forEach(({node}) => {node.inert = true})
  function close() {
    document.removeEventListener('keydown', key, true)
    backdrop.remove()
    document.body.style.overflow = oldOverflow
    siblings.forEach(({node, inert}) => {node.inert = inert})
    if (previous?.isConnected) previous.focus()
    else document.querySelector(`[data-dopame="${previousTool}"]`)?.focus()
    if(backdrop.querySelector('.dopame-quick')) quickRefresh = null
    if(backdrop.querySelector('.dopame-history')) historyRefresh = null
  }
  function key(event) {
    if (event.key === 'Escape') {event.preventDefault(); event.stopImmediatePropagation(); close()}
    if (event.key === 'Tab') {
      const controls=[...backdrop.querySelectorAll('input,select,textarea,button,[tabindex="0"]')].filter(node => !node.disabled && node.tabIndex >= 0)
      const index=controls.indexOf(document.activeElement)
      event.preventDefault()
      controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus()
    }
  }
  backdrop.querySelector('[data-close]').onclick = close
  document.body.append(backdrop)
  document.addEventListener('keydown', key, true)
  return {backdrop,close}
}

async function statsPanel() {
  await saved()
  const stats = await request('/api/dopame/stats')
  const panel=modal(`<section class="dopame-dialog" role="dialog" aria-label="Stats and backup" aria-modal="true">
    <h2>Stats &amp; backup</h2><div class="dopame-stats"></div>
    <div class="dopame-markdown"><label><span data-scope-label></span><select data-markdown-scope></select></label>
    <button type="button" data-markdown></button></div>
    <p role="status" aria-live="polite"></p><div class="dopame-dialog-controls">
    <button type="button" data-close>Close</button><button type="button" class="dopame-primary" data-backup>Export JSON backup</button></div></section>`)
  if(!panel) return
  const {backdrop}=panel
  const grid = backdrop.querySelector('.dopame-stats')
  for (const [label, value] of [['Tiddlers',stats.tiddlers],['Tags',stats.tags],['Images & media',stats.binary],['Stored data',`${(stats.diskBytes/1024).toFixed(1)} KB`]]) {
    const item = document.createElement('div'); item.className = 'dopame-stat'
    const number = document.createElement('strong'); number.textContent = value
    const caption = document.createElement('span'); localise(caption,label)
    item.append(number, caption); grid.append(item)
  }
  localise(backdrop.querySelector('h2'),'Stats & backup')
  localise(backdrop.querySelector('[data-backup]'),'Export JSON backup')
  localise(backdrop.querySelector('[data-scope-label]'),'Markdown export scope')
  localise(backdrop.querySelector('[data-markdown]'),'Export Markdown (.md)')
  const scope=backdrop.querySelector('[data-markdown-scope]')
  scope.dataset.dopameLabel='Markdown export scope'
  const all=document.createElement('option');all.value='';localise(all,'All text tiddlers');scope.append(all)
  const $tw=await tw(), current=new $tw.Story().getStoryList()[0]
  for(const t of (await snapshot()).filter(t=>isTextType(t.type))) {
    const option=document.createElement('option');option.value=t.title
    if(t.title===current) localise(option,'Current: {0}',t.title)
    else option.textContent=t.title
    scope.append(option)
  }
  backdrop.querySelector('[data-markdown]').onclick=() => exportMarkdown(scope.value || undefined,backdrop.querySelector('[role=status]'))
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
  refreshLanguage()
  backdrop.querySelector('[data-close]').focus()
}

const isTextType=type => !type || type.startsWith('text/') || ['application/json','application/javascript','application/xml'].includes(type)
async function exportMarkdown(title,output=document.getElementById('dopame-status')) {
  try {
    const suggestedName=title ? title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')+'.md' : 'tiddlywiki-notes.md'
    const file=await showSaveFilePicker({suggestedName,types:[{description:translate('Markdown document'),accept:{'text/markdown':['.md']}}]})
    await saved()
    const response=await fetch('/api/dopame/export-markdown'+(title ? '?title='+encodeURIComponent(title) : ''))
    if(!response.ok) throw new Error(`HTTP ${response.status}`)
    const writable=await file.createWritable()
    await writable.write(await response.text());await writable.close()
    if(title) localise(output,'Markdown exported: {0}',title)
    else localise(output,'Markdown exported: all text tiddlers')
  } catch(error) {
    if(error.name==='AbortError') localise(output,'Markdown export cancelled.')
    else {localise(output,'Markdown export failed: {0}',error.message);console.error(error)}
  }
}

let historyRefresh=null
async function historyPanel() {
  await saved()
  const $tw=await tw(), panel=modal(`<section class="dopame-dialog dopame-history" role="dialog" aria-modal="true" data-dopame-label="History">
    <h2></h2><div class="dopame-history-selectors">
    <label><span data-title-label></span><select data-history-title data-dopame-label="History tiddler"></select></label>
    <label><span data-version-label></span><select data-history-version data-dopame-label="History version"></select></label></div>
    <p data-history-meta></p><pre tabindex="0" data-dopame-label="Historical content"></pre>
    <p role="status" aria-live="polite"></p><div class="dopame-dialog-controls">
    <button type="button" data-close>Close</button><button type="button" data-restore class="dopame-primary"></button></div></section>`)
  if(!panel) return
  const {backdrop}=panel, titles=backdrop.querySelector('[data-history-title]'), versions=backdrop.querySelector('[data-history-version]'),
    restore=backdrop.querySelector('[data-restore]'), preview=backdrop.querySelector('pre'), output=backdrop.querySelector('[role=status]')
  localise(backdrop.querySelector('h2'),'History')
  localise(backdrop.querySelector('[data-title-label]'),'Tiddler')
  localise(backdrop.querySelector('[data-version-label]'),'Version')
  localise(restore,'Restore this version')
  let groups=[]
  const selected=() => groups.find(group=>group.title===titles.value)?.versions.find(version=>version.revisionId===versions.value)
  function previewVersion() {
    const version=selected();restore.disabled=!version
    preview.textContent=version?.text || ''
    const meta=backdrop.querySelector('[data-history-meta]')
    if(version) localise(meta,'{0} · {1} characters · Tags: {2}',
      translate(version.action==='delete' ? 'Before delete' : 'Before update'),version.characters,version.tags.join(', ') || '—')
    else text(meta,'')
  }
  function renderVersions(preferred=versions.value) {
    versions.replaceChildren()
    for(const [index,version] of (groups.find(group=>group.title===titles.value)?.versions || []).entries()) {
      const option=document.createElement('option');option.value=version.revisionId
      option.textContent=`#${index+1} · `+new Date(version.savedAt).toLocaleString(isChinese() ? 'zh-CN' : 'en-GB')+' · '+translate(version.action==='delete' ? 'Before delete' : 'Before update')
      versions.append(option)
    }
    if([...versions.querySelectorAll('option')].some(option=>option.value===preferred)) versions.value=preferred
    previewVersion()
  }
  async function load() {
    const previous=titles.value
    groups=(await request('/api/dopame/history')).groups
    titles.replaceChildren()
    for(const group of groups) {const option=document.createElement('option');option.value=group.title;option.textContent=group.title;titles.append(option)}
    if(groups.some(group=>group.title===previous)) titles.value=previous
    renderVersions()
    if(!groups.length) localise(output,'No saved versions yet. Edit or delete a text tiddler to create a snapshot.')
  }
  titles.onchange=() => renderVersions('')
  versions.onchange=previewVersion
  restore.onclick=async () => {
    const version=selected();if(!version) return
    restore.disabled=true
    try {
      await saved()
      await request('/api/dopame/history/restore',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'TiddlyWiki'},
        body:JSON.stringify({title:version.title,revisionId:version.revisionId})})
      const restored=await request('/recipes/default/tiddlers/'+encodeURIComponent(version.title))
      $tw.syncer.storeTiddler($tw.syncer.syncadaptor.convertTiddlerFromTiddlyWebFormat(restored))
      localStorage.setItem(pingKey,`${Date.now()}:${Math.random()}`)
      $tw.syncer.syncFromServer();new $tw.Story().navigateTiddler(version.title)
      await load();localise(output,'Restored {0}',version.title)
    } catch(error) {localise(output,'Failed: {0}',error.message);console.error(error)}
    finally {restore.disabled=!selected()}
  }
  historyRefresh=() => {renderVersions();refreshLanguage()}
  try {await load();refreshLanguage();titles.focus()}
  catch(error) {localise(output,'Failed: {0}',error.message);console.error(error)}
}

async function toggleLanguage() {
  const $tw = await tw()
  $tw.wiki.addTiddler(new $tw.Tiddler($tw.wiki.getTiddler('$:/language'), {
    title:'$:/language', text:isChinese() ? '$:/languages/en-GB' : '$:/languages/zh-Hans'
  },$tw.wiki.getModificationFields()))
  await saved()
  status('Language saved')
}

let quickRefresh = null
async function quickOpen() {
  const $tw = await tw()
  const panel=modal(`<section class="dopame-dialog dopame-quick" role="dialog" aria-modal="true">
    <h2></h2><input type="search" autocomplete="off" aria-controls="dopame-quick-results">
    <p role="status" aria-live="polite"></p><div id="dopame-quick-results" role="listbox"></div>
    <div class="dopame-dialog-controls"><button type="button" data-close>Close</button></div></section>`)
  if(!panel) return
  const {backdrop,close}=panel, search=backdrop.querySelector('input'), list=backdrop.querySelector('[role=listbox]')
  const output=backdrop.querySelector('[role=status]')
  let entries=[], selected=0, tiddlers=[]
  const commands=[
    ['New tiddler',() => {
      const label=$tw.language.getString('Buttons/NewTiddler/Caption')
      const button=[...document.querySelectorAll('button[aria-label]')].find(node => node.getAttribute('aria-label') === label)
      if(!button) throw new Error('New tiddler button unavailable')
      button.click()
    }],
    ['Sync now',async () => {await syncNow(); status('Sync requested')}],
    ['Switch language',toggleLanguage], ['Stats and backup',statsPanel],
    ['History',historyPanel], ['Export Markdown (.md)',() => exportMarkdown()]
  ]
  function select(index) {
    selected=(index+entries.length)%entries.length
    list.querySelectorAll('[role=option]').forEach((node,i) => {
      attribute(node,'aria-selected',String(i===selected))
      node.tabIndex=i===selected ? 0 : -1
    })
    if(entries.length) {
      attribute(search,'aria-activedescendant',`dopame-quick-${selected}`)
      list.children[selected]?.scrollIntoView({block:'nearest'})
    } else search.removeAttribute('aria-activedescendant')
  }
  async function run(index) {
    const entry=entries[index]
    if(!entry) return
    close()
    try {
      if(entry.command) await entry.command()
      else {
        new $tw.Story().navigateTiddler(entry.title)
        // Story rendering is deferred to the wiki change event.
        await pause(50)
        const frame=[...document.querySelectorAll('[data-tiddler-title]')].find(node => node.dataset.tiddlerTitle===entry.title)
        if(frame) {frame.tabIndex=-1;frame.focus();frame.scrollIntoView({block:'nearest'})}
      }
    } catch(error) {report(error)}
  }
  function matches(value,query) {
    value=value.toLowerCase()
    if(value.includes(query)) return true
    let i=0
    for(const character of value) if(character===query[i]) i++
    return i===query.length
  }
  function render() {
    const query=search.value.trim().toLowerCase()
    attribute(backdrop.querySelector('[role=dialog]'),'aria-label',translate('Quick open'))
    localise(backdrop.querySelector('h2'),'Quick open')
    attribute(search,'aria-label',translate('Quick search tiddlers and commands'))
    attribute(list,'aria-label',translate('Quick results'))
    entries=tiddlers.filter(t => [t.title,t.tags,t.text].some(value => matches(value || '',query)))
      .sort((a,b) => Number(b.title.toLowerCase().includes(query))-Number(a.title.toLowerCase().includes(query)) || a.title.localeCompare(b.title))
      .slice(0,20).map(t => ({title:t.title,detail:(t.text || '').replace(/\s+/g,' ').slice(0,120)}))
    for(const [label,command] of commands) if(matches(`${label} ${translate(label)}`,query))
      entries.push({title:translate(label),detail:translate('Commands'),command})
    list.replaceChildren()
    entries.forEach((entry,index) => {
      const button=document.createElement('button')
      button.type='button';button.id=`dopame-quick-${index}`;button.setAttribute('role','option')
      button.setAttribute('aria-label',entry.title)
      const title=document.createElement('strong');title.textContent=entry.title
      const detail=document.createElement('span');detail.textContent=entry.detail
      button.append(title,detail);button.onclick=() => run(index);list.append(button)
    })
    select(0)
    localise(output,entries.length ? '{0} results · ↑ ↓ to select, Enter to open' : 'No matching tiddlers or commands.',entries.length)
  }
  search.oninput=render
  backdrop.addEventListener('keydown',event => {
    if(event.isComposing) return
    if(['ArrowDown','ArrowUp'].includes(event.key) && entries.length) {
      event.preventDefault();event.stopPropagation()
      const current=[...list.children].indexOf(document.activeElement)
      select((current<0 ? selected : current)+(event.key==='ArrowDown' ? 1 : -1));search.focus()
    } else if(event.key==='Enter' && document.activeElement===search) {
      event.preventDefault();event.stopPropagation();run(selected)
    }
  })
  render();search.focus();localise(output,'Loading tiddlers…')
  quickRefresh=render
  try {
    tiddlers=(await snapshot()).filter(t => !t.title.startsWith('$:/')).map(t => ({...t,
      text:($tw.config.contentTypeInfo[t.type] || {}).encoding==='base64' ? '' : t.text}))
    if(backdrop.isConnected) render()
  } catch(error) {if(backdrop.isConnected) localise(output,'Failed: {0}',error.message);report(error)}
}

document.addEventListener('keydown',event => {
  if((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k') {
    event.preventDefault();event.stopImmediatePropagation()
    if(!document.querySelector('[aria-modal="true"]')) quickOpen().catch(report)
  }
},true)

document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-dopame]')
  if (button) {
    const operation = {sync: async () => {await syncNow(); status('Sync requested')},
      window: async () => {const result = await open('tiddlywiki', undefined, {newWindow:true}); status('New window opened'); console.info('New window result', JSON.stringify(result))},
      stats: statsPanel,
      history: historyPanel,
      'quick-open': quickOpen,
      language: toggleLanguage}[button.dataset.dopame]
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
  },() => callback(null,tiddlers))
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
    ['input[type=search]:not([aria-controls="dopame-quick-results"])','Search tiddlers'], ['input.tc-titlebar','Tiddler title'],
    ['textarea.tc-edit-texteditor','Tiddler content'], ['.tc-edit-tags input','Add tag'],
    ['.dopame-toolbar','Wiki desktop tools']
  ]) document.querySelectorAll(selector).forEach(node => attribute(node,'aria-label',translate(label)))
  document.querySelectorAll('.dopame-dialog[role=dialog]').forEach(node => {
    if(node.querySelector('[data-backup]')) attribute(node,'aria-label',translate('Stats and backup'))
  })
  document.querySelectorAll('[data-dopame-label]').forEach(node => attribute(node,'aria-label',translate(node.dataset.dopameLabel)))
  for(const [kind,caption,label] of [['sync','Sync now','Sync now'],['window','New window','New window'],['stats','Stats & backup','Stats and backup'],['quick-open','Quick open','Quick open'],['history','History','History']]) {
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
$tw.wiki.addEventListener('change', changes => {if(changes['$:/language']) {refreshLanguage();quickRefresh?.();historyRefresh?.()}})
refreshLanguage()
console.info('Dopame TiddlyWiki bridge ready; five actions registered')
