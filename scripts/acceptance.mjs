import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { deflateSync } from 'node:zlib'

const root = fileURLToPath(new URL('../',import.meta.url))
process.env.ACDEV_LOCAL_PROFILE = '.tiddlywiki-acceptance'
const runtime = path.join(root,'node_modules',process.env.ACDEV_LOCAL_PROFILE)
const evidence = path.join(runtime,'evidence')
fs.rmSync(evidence,{recursive:true,force:true})
fs.mkdirSync(evidence,{recursive:true})
const data = path.join(runtime,'data/acde/apps/tiddlywiki')
const transcript = path.join(evidence,'transcript.txt')
fs.writeFileSync(transcript,`Acceptance started ${new Date().toISOString()}\n`)
const results = []
let chinese = false
let englishWelcomeShape
const portableSource=[
  '!! Portable notebook',
  "''Bold note'' //Italic note// ~~strike~~ __under__ ^^2^^ ,,x,, @@highlight@@ `literal code`",
  'desk_sync_demo ~TiddlyWiki -- en --- em',
  '',
  '[img[Diagram|diagram.png]]',
  '',
  '|!Col A|!Col B|',
  '|one|two|',
  '',
  '* first item',
  '** nested item',
  '# numbered item',
  '',
  ';Term One',
  ':Definition one',
  '',
  '[[TiddlyWiki|https://tiddlywiki.com/]] [[Other Note]]',
  '',
  '<<<',
  'quoted note',
  '<<< Ada',
  '',
  '```js',
  "const url='https://example.com'; // keep code",
  '```'
].join('\n')
const names = {
  'new tiddler':'添加条目', 'Confirm changes to this tiddler':'确定对此条目的更改',
  'Delete this tiddler':'删除此条目', 'Tiddler title':'条目标题', 'Tiddler content':'条目正文',
  'Add tag':'添加标签', 'add':'添加', 'More':'更多', 'Tags':'标签', 'Import':'导入',
  'Search tiddlers':'搜索条目', 'Sync now':'立即同步', 'New window':'新开窗口',
  'Server status / sync now':'服务器状态 / 立即同步', 'Stats and backup':'统计与备份',
  'Export JSON backup':'导出 JSON 备份', 'Close':'关闭', 'Cancel':'取消', 'Confirm delete':'确认删除',
  'Quick open':'快速跳转', 'Quick search tiddlers and commands':'快速搜索条目与命令',
  'Quick results':'快速跳转结果', 'New tiddler':'新建条目', 'Switch language':'切换中英文',
  'Markdown export scope':'Markdown 导出范围', 'Export Markdown (.md)':'导出 Markdown'
}
function log(text) {console.log(text); fs.appendFileSync(transcript,text+'\n')}
function cli(args,input,allowFail=false) {
  const r = spawnSync(process.execPath,['scripts/acdev-local.mjs',...args],{cwd:root,input,encoding:'utf8',windowsHide:true,timeout:90000,maxBuffer:8*1024*1024})
  fs.appendFileSync(transcript,`\n$ acdev ${args.join(' ')}\n${input || ''}\n${r.stdout || ''}${r.stderr || ''}`)
  if (!allowFail) assert.equal(r.status,0,`${args.join(' ')}\n${r.stdout}\n${r.stderr}`)
  return r.stdout?.trim() || ''
}
function evaluate(expression,web='tiddlywiki#1') {return JSON.parse(cli(['eval',web,'-'],expression))}
function wait(expression,web='tiddlywiki#1',timeout=30000) {return JSON.parse(cli(['wait','eval',web,'-','--timeout',String(timeout)],expression))}
function tree(win='w1') {return cli(['inspect','--window',win,'--offscreen'])}
function ref(role,name,win='w1') {
  if(chinese) name = names[name] || name
  const snapshot = tree(win)
  const line = snapshot.split('\n').find(line => line.includes(`- ${role} "${name}"`))
  assert(line,`Missing ${role} ${name}:\n${snapshot}`)
  return line.match(/\[(w\d+\.\d+)\]/)[1]
}
function click(role,name,win='w1') {
  // TiddlyWiki can replace a tag-picker button between snapshot and click.
  const args=['act',ref(role,name,win),'click']
  const result=cli(args,undefined,true)
  if(result) return result
  return cli(['act',ref(role,name,win),'click'])
}
function edit(title,win='w1') {
  const selector=`[data-tiddler-title=${JSON.stringify(title)}] button[aria-label="${chinese ? '编辑此条目' : 'Edit this tiddler'}"]`
  const found=cli(['query',selector,'--window',win])
  const refs=[...found.matchAll(/\[(w\d+\.\d+)\]/g)]
  assert.equal(refs.length,1,found)
  cli(['act',refs[0][1],'click'])
  assert.equal(evaluate(`document.querySelector('input.tc-titlebar').value`,win==='w1'?'tiddlywiki#1':'tiddlywiki#2'),title)
}
function input(role,name,text,win='w1') {return cli(['act',ref(role,name,win),'settext',text])}
function action(name,args={}) {
  const result = JSON.parse(cli(['action','tiddlywiki',name,'-'],JSON.stringify(args)))
  assert.equal(result.ok,true,JSON.stringify(result)); return result.output
}
function shot(name,web='tiddlywiki#1') {cli(['shot',web,'-o',path.join(evidence,name+'.png')])}
function disk(title) {
  const folder = path.join(data,'tiddlers')
  const files = fs.readdirSync(folder,{recursive:true}).filter(file=>String(file).endsWith('.tid'))
  for (const file of files) {
    const absolute = path.join(folder,String(file)), text = fs.readFileSync(absolute,'utf8')
    if (text.split(/\r?\n/).includes('title: '+title)) return {file:absolute,text}
  }
  return null
}
async function diskWait(title,contains) {
  for(let i=0;i<100;i++) {
    const value = disk(title)
    if(contains === null ? !value : value?.text.includes(contains)) return value
    await sleep(100)
  }
  throw new Error(`Disk verification failed: ${title} ${contains}`)
}
function cleanErrors(label) {
  const errors = cli(['console','--level','errors']), failures=cli(['network','--failed'])
  assert.equal(errors,'',errors); assert.equal(failures,'',failures)
  fs.writeFileSync(path.join(evidence,label+'-console.txt'),errors || '0 console errors\n')
  fs.writeFileSync(path.join(evidence,label+'-network.txt'),failures || '0 failed requests\n')
}
let dev, devLog, launches=0
async function start(label) {
  label += `-${++launches}`
  devLog=fs.openSync(path.join(evidence,label+'-runtime.log'),'w')
  dev=spawn(process.execPath,['scripts/acdev-local.mjs','dev','--desktop','./tests/desktop','--headless'],{cwd:root,stdio:['ignore',devLog,devLog],windowsHide:true})
  const deadline=Date.now()+180000
  while(Date.now()<deadline) {
    await sleep(2000)
    const r=cli(['eval','tiddlywiki#1','-'],`!!(window.$tw?.syncer && document.querySelector('[data-dopame]') && $tw.wiki.getTiddlerText('$:/status/IsLoggedIn') === 'yes')`,true)
    if(r==='true') {
      assert(Array.isArray(action('list_tiddlers').tiddlers))
      log(`${label}: first action call succeeded immediately after page readiness`)
      return
    }
    if(dev.exitCode !== null) throw new Error('Runtime exited: '+fs.readFileSync(path.join(evidence,label+'-runtime.log'),'utf8'))
  }
  throw new Error('Runtime did not become ready')
}
async function stop() {
  cli(['stop'],undefined,true)
  if(dev) {await Promise.race([new Promise(resolve=>dev.once('exit',resolve)),sleep(6000)]); dev=null}
  if(devLog) {fs.closeSync(devLog);devLog=null}
  for(const file of fs.readdirSync(evidence).filter(name => name.endsWith('-runtime.log'))) {
    const runtimeLog=fs.readFileSync(path.join(evidence,file),'utf8')
    assert(!/Unhandled(Rejection|PromiseRejection)|uncaught|\bat .+:\d+:\d+|no handler|unregistered action|registered no handler/i.test(runtimeLog),file+' contains a backend exception or missing action handler')
  }
}
// A deterministic, visibly sized binary PNG fixture (no external image dependency).
function png(file) {
  function crc(bytes) {let c=0xffffffff; for(const b of bytes) {c^=b;for(let i=0;i<8;i++) c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
  function chunk(type,bytes) {const t=Buffer.from(type),n=Buffer.alloc(4),c=Buffer.alloc(4);n.writeUInt32BE(bytes.length);c.writeUInt32BE(crc(Buffer.concat([t,bytes])));return Buffer.concat([n,t,bytes,c])}
  const width=240,height=140,raw=Buffer.alloc((width*3+1)*height)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {const i=y*(width*3+1)+1+x*3; const color=(x>24&&x<216&&y>25&&y<115)?[229,170,70]:[45,96,137];raw.set(color,i)}
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2
  fs.writeFileSync(file,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]))
}
const packagePath=path.join(root,'package.json'), originalPackage=fs.readFileSync(packagePath,'utf8')
const lock=path.join(root,'bun.lock'), heldLock=path.join(runtime,'bun.lock.held')
let held=false
try {
  const pkg=JSON.parse(originalPackage);pkg.packageManager='npm@11.11.1';fs.writeFileSync(packagePath,JSON.stringify(pkg,null,2)+'\n')
  if(fs.existsSync(lock)) {fs.renameSync(lock,heldLock);held=true}
  // This runner owns only this disposable wiki, never the user's installed app data.
  for(const owned of [data,path.join(runtime,'storage')]) {
    assert(path.resolve(owned).startsWith(path.resolve(runtime)+path.sep))
    fs.rmSync(owned,{recursive:true,force:true})
  }
  cli(['check','--platform','linux'])
  cli(['build'])
  const featureTests=spawnSync(process.execPath,['scripts/test-desktop-features.mjs'],{cwd:root,encoding:'utf8'})
  assert.equal(featureTests.status,0,featureTests.stdout+featureTests.stderr);log(featureTests.stdout.trim())
  const native=spawnSync(process.execPath,['scripts/verify-package.mjs'],{cwd:root,encoding:'utf8'})
  assert.equal(native.status,0,native.stdout+native.stderr);log(native.stdout.trim())
  log('Windows acdev 1.2.3: check --platform linux + build exited 0 on Node.js')
  await start('pass1')
  assert.equal(evaluate(`$tw.wiki.getTiddlerText('$:/language')`),'$:/languages/en-GB')
  assert(evaluate(`$tw.wiki.tiddlerExists('$:/languages/zh-Hans')`))
  assert(tree().includes('button "new tiddler"'))
  assert(tree().includes('button "Switch to Simplified Chinese"'))
  log('Cold start: official Chinese pack available; original wiki and desktop UI default to English')
  for (const pass of [1,2]) {
    const title=`Migration Pass ${pass}`,tag=`Migration-${pass}`,keyword=`persist-keyword-${pass}`
    assert(evaluate(`$tw.wiki.getTiddler('$:/plugins/tiddlywiki/tiddlyweb') !== undefined`))
    assert.equal(evaluate('$tw.syncer.pollTimerInterval'),3000)
    assert(tree().includes(chinese ? names['Server status / sync now'] : 'Server status / sync now'))
    if(pass===1) {
      click('button','New window')
      wait(`!!window.$tw?.syncer`,'tiddlywiki#2')
    }
    log(`Pass ${pass}: two real pages available`)
    checkSidebarAndWelcome(pass)
    click('button','new tiddler')
    input('textbox','Tiddler title',title)
    input('textbox','Tiddler content',`! Migration notebook\n${keyword}\n[[TiddlyWiki website|https://tiddlywiki.com/]]`)
    input('textbox','Add tag',tag)
    click('button','add')
    checkEditorLayout(pass)
    checkEditorCaretClicks(pass)
    click('button','Confirm changes to this tiddler')
    const created=await diskWait(title,keyword);assert(created.text.includes('tags: '+tag))
    wait(`!$tw.syncer.isDirty() && $tw.syncer.numTasksInProgress === 0`)
    log(`Pass ${pass}: UI create + tag persisted at ${created.file}`)
    const syncStarted=Date.now()
    wait(`!!$tw.wiki.getTiddler(${JSON.stringify(title)})`,'tiddlywiki#2',12000)
    const syncMs=Date.now()-syncStarted
    // The content keyword is absent from the title; this exercises full-text search.
    input('searchbox','Search tiddlers',keyword,'w2')
    click('link',title,'w2')
    assert(tree('w2').includes(keyword))
    input('searchbox','Search tiddlers','','w2')
    log(`Pass ${pass}: B acquired A's new tiddler in ${syncMs}ms; full-text result clicked`)
    // Keep just this tiddler open in A so editor controls have unambiguous names.
    edit(title)
    input('textbox','Tiddler content',`! Migration notebook\n${keyword} edited\n[[TiddlyWiki website|https://tiddlywiki.com/]]`)
    click('button','Confirm changes to this tiddler')
    const updated=await diskWait(title,keyword+' edited');assert.notEqual(updated.text,created.text)
    click('tab','More')
    fs.writeFileSync(path.join(evidence,`pass${pass}-tags.txt`),tree())
    click('tab','Tags')
    click('button',tag)
    assert(tree().includes(title))
    log(`Pass ${pass}: tag view contains the saved tiddler`)
    await checkQuickOpen(pass,title,tag,keyword)
    click('button','Sync now')
    // The original sidebar cloud control must initiate a pull itself.
    const syncBefore=evaluate('$tw.syncer.timestampLastSyncFromServer.valueOf()','tiddlywiki#2')
    click('button','Server status / sync now','w2')
    wait(`$tw.syncer.timestampLastSyncFromServer.valueOf() > ${syncBefore}`,'tiddlywiki#2')
    click('button','Server status / sync now','w2')
    shot(`pass${pass}-wiki`)
    const fixture=path.join(evidence,`migration-image-${pass}.png`);png(fixture)
    cli(['act','w1','raise'])
    cli(['drop','tiddlywiki#1',fixture,'--at','420,350'])
    wait(`!!document.querySelector('.tc-import-table')`)
    fs.writeFileSync(path.join(evidence,`pass${pass}-drop.txt`),tree())
    click('button','Import')
    wait(`!!$tw.wiki.getTiddler('migration-image-${pass}.png')`)
    await requestFlush()
    const imageFile=path.join(data,`tiddlers/migration-image-${pass}.png`)
    assert(fs.readFileSync(imageFile).equals(fs.readFileSync(fixture)))
    assert(fs.existsSync(imageFile+'.meta'))
    log(`Pass ${pass}: dataTransfer.files import persisted separate PNG + .meta`)
    // Open the imported image via its actual link.
    click('link',`migration-image-${pass}.png`)
    wait(`Array.from(document.querySelectorAll('[data-tiddler-title="migration-image-${pass}.png"] img')).some(img => img.complete && img.naturalWidth===240)`)
    shot(`pass${pass}-image`)
    // Exercise the five declared actions against the same server and disk.
    const a=`Action Pass ${pass}`
    assert.equal(action('save_tiddler',{title:a,text:'action body '+keyword,tags:[tag]}).synced,true)
    wait(`!!document.querySelector('[data-tiddler-title="${a}"]')`)
    await diskWait(a,'action body')
    assert(action('list_tiddlers',{tag}).tiddlers.some(t=>t.title===a))
    assert.equal(action('get_tiddler',{title:a}).text,'action body '+keyword)
    assert(action('search_tiddlers',{query:'action body',tag}).results.some(t=>t.title===a))
    assert.equal(action('save_tiddler',{title:a,text:'updated action body',openInStory:false}).created,false)
    await diskWait(a,'updated action body')
    assert.equal(action('delete_tiddler',{title:a}).deleted,true)
    await diskWait(a,null)
    log(`Pass ${pass}: all five acde:actions returned ok:true; save/update/delete confirmed on disk`)
    // Delete the text tiddler through the editor's genuine delete control.
    input('searchbox','Search tiddlers',keyword)
    click('link',title)
    input('searchbox','Search tiddlers','')
    edit(title)
    click('button','Delete this tiddler')
    assert(tree().includes(`dialog "${chinese ? '确认删除' : 'Confirm delete'}"`))
    cli(['act','w1','key','ctrl+k'])
    assert.equal(evaluate(`document.querySelectorAll('[aria-modal=true]').length`),1)
    assert(!evaluate(`!!document.querySelector('.dopame-quick')`),'Delete confirmation keeps control of the modal')
    assert(tree().includes(title),'The confirmation must identify the exact target tiddler')
    shot(`pass${pass}-delete-dialog`)
    click('button','Cancel')
    assert(disk(title))
    click('button','Delete this tiddler')
    click('button','Confirm delete')
    await diskWait(title,null)
    wait(`!$tw.wiki.tiddlerExists(${JSON.stringify(title)})`)
    log(`Pass ${pass}: UI delete -> Cancel preserves file; confirm removes UI and .tid`)
    await checkHistoryAndMarkdown(pass)
    cleanErrors(`pass${pass}`)
    results.push({pass,language:chinese ? 'zh-Hans' : 'en-GB',syncMs,created:created.file,edited:true,deleted:true,image:imageFile,actions:5,errors:0,failedRequests:0})
    if(pass===1) {
      await switchLanguage(true)
      await checkBackup('chinese',1)
      cleanErrors('chinese-extensions')
      await restartAndVerify(pass)
      click('button','New window')
      wait('!!window.$tw?.syncer','tiddlywiki#2')
    }
  }
  // Verify the extension as a real export, not just a download notification.
  const exported = await checkBackup('chinese-pass2',2)
  cleanErrors('pass2-extensions')
  await restartAndVerify(2)
  click('button','New window')
  wait('!!window.$tw?.syncer','tiddlywiki#2')
  click('button','Stats and backup')
  await switchLanguage(false,'w2')
  const liveDialog=tree()
  for(const caption of ['dialog "Stats and backup"','Tiddlers','Tags','Images & media','Stored data','Export JSON backup','Close'])
    assert(liveDialog.includes(caption),liveDialog)
  shot('live-dialog-english-restored')
  click('button','Close')
  await checkBackup('english',2)
  // The English welcome link has a single hit box, suitable for semantic CLI clicks.
  click('link','https://tiddlywiki.com/')
  wait(`!!document.documentElement.dataset.externalOpenResult`)
  log('External open real return: '+evaluate('document.documentElement.dataset.externalOpenResult'))
  cleanErrors('english-restored')
  await restartAndVerify(2)
  cleanErrors('final-restart')
  await stop()
  fs.writeFileSync(path.join(evidence,'backend-log-check.json'),JSON.stringify({unhandledExceptions:0,missingActionHandlers:0,logs:fs.readdirSync(evidence).filter(file=>file.endsWith('-runtime.log'))},null,2))
  fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({finished:new Date().toISOString(),results,backupTiddlers:exported.length,quickOpenRounds:2,cardUndoRedoRounds:2,markdownRounds:2,caretClicksVerified:true,backendUnhandledExceptions:0,missingActionHandlers:0},null,2))
  log('PASS: both full rounds, actions, export and complete restart persistence')
} finally {
  try {await stop()}
  finally {
    fs.writeFileSync(packagePath,originalPackage)
    if(held) fs.renameSync(heldLock,lock)
    fs.mkdirSync(path.join(root,'local/acceptance-final'),{recursive:true})
    fs.cpSync(evidence,path.join(root,'local/acceptance-final'),{recursive:true})
  }
}

async function requestFlush() {return evaluate(`fetch('/api/dopame/flush').then(r=>r.json())`)}

function select(role,name,value) {cli(['act',ref(role,name),'select',value])}
function cardNavState(title) {
  return evaluate(`(() => {
    const frame=[...document.querySelectorAll('.tc-tiddler-frame[data-tiddler-title]')].find(n=>n.dataset.tiddlerTitle===${JSON.stringify(title)});
    const undo=frame?.querySelector('button[data-dopame-card-action="undo"]');
    const redo=frame?.querySelector('button[data-dopame-card-action="redo"]');
    return {hasUndo:!!undo,hasRedo:!!redo,undoDisabled:!!undo?.disabled,redoDisabled:!!redo?.disabled,undoLabel:undo?.getAttribute('aria-label'),redoLabel:redo?.getAttribute('aria-label')};
  })()`)
}
function clickCardNav(title,actionKind) {
  const label = chinese
    ? (actionKind === 'undo' ? `后退到上一版：${title}` : `前进到下一版：${title}`)
    : (actionKind === 'undo' ? `Undo last save for ${title}` : `Redo save for ${title}`)
  cli(['act',ref('button',label),'click'])
}
async function checkHistoryAndMarkdown(pass) {
  const title=`Notebook ${pass}`,tag=`CardNav-${pass}`
  const v1=portableSource, v2=portableSource+`\n\nRevision two ${pass}`, v3=portableSource+`\n\nRevision three ${pass}`, vBranch=portableSource+`\n\nBranched revision ${pass}`
  // Verify clean 5-button sidebar.
  assert.equal(evaluate(`document.querySelectorAll('.dopame-toolbar button[data-dopame]').length`),5,'Sidebar must have 5 clean desktop buttons')
  // Create via UI so session card undo/redo starts clean.
  click('button','new tiddler')
  input('textbox','Tiddler title',title)
  input('textbox','Tiddler content',v1)
  input('textbox','Add tag',tag)
  click('button','add')
  click('button','Confirm changes to this tiddler')
  await diskWait(title,'Portable notebook')
  wait(`!$tw.syncer.isDirty() && $tw.syncer.numTasksInProgress === 0`)
  let nav=cardNavState(title)
  assert(nav.hasUndo && nav.hasRedo && nav.undoDisabled && nav.redoDisabled,JSON.stringify(nav))
  // No-op save must NOT record a revision.
  edit(title);click('button','Confirm changes to this tiddler')
  await sleep(250)
  nav=cardNavState(title)
  assert(nav.undoDisabled && nav.redoDisabled,'No-op save must not push a revision: '+JSON.stringify(nav))
  // Save v2 -> undo enabled, redo disabled.
  edit(title);input('textbox','Tiddler content',v2);click('button','Confirm changes to this tiddler')
  await diskWait(title,`Revision two ${pass}`)
  nav=cardNavState(title)
  assert(!nav.undoDisabled && nav.redoDisabled,JSON.stringify(nav))
  // Save v3 -> undo to v2, undo to v1, redo to v2 (without adding new revisions).
  edit(title);input('textbox','Tiddler content',v3);click('button','Confirm changes to this tiddler')
  await diskWait(title,`Revision three ${pass}`)
  clickCardNav(title,'undo')
  await diskWait(title,`Revision two ${pass}`)
  wait(`($tw.wiki.getTiddlerText(${JSON.stringify(title)})||'').includes(${JSON.stringify('Revision two '+pass)})`,'tiddlywiki#2')
  nav=cardNavState(title)
  assert(!nav.undoDisabled && !nav.redoDisabled,JSON.stringify(nav))
  shot(`pass${pass}-card-undo-redo`)
  clickCardNav(title,'undo')
  await diskWait(title,'Portable notebook')
  assert(!disk(title).text.includes(`Revision two ${pass}`))
  nav=cardNavState(title)
  assert(nav.undoDisabled && !nav.redoDisabled,JSON.stringify(nav))
  clickCardNav(title,'redo')
  await diskWait(title,`Revision two ${pass}`)
  nav=cardNavState(title)
  assert(!nav.undoDisabled && !nav.redoDisabled,JSON.stringify(nav))
  // Editing & saving from historical v2 must truncate old v3 forward branch (Word behavior).
  edit(title);input('textbox','Tiddler content',vBranch);click('button','Confirm changes to this tiddler')
  await diskWait(title,`Branched revision ${pass}`)
  nav=cardNavState(title)
  assert(!nav.undoDisabled && nav.redoDisabled,'Saving from an earlier revision must truncate redo branch: '+JSON.stringify(nav))
  // Step back twice so persisted text is v1 for Markdown export & restart verification.
  clickCardNav(title,'undo')
  await diskWait(title,`Revision two ${pass}`)
  clickCardNav(title,'undo')
  await diskWait(title,'Portable notebook')
  assert(!fs.existsSync(path.join(data,'history')),'Session-only undo/redo must not write disk history')
  // Full Markdown export (single, cancel, all, Quick open command).
  click('button','Stats and backup');select('combobox','Markdown export scope',title)
  const single=path.join(evidence,`pass${pass}-single.md`)
  cli(['choose','save',single]);click('button','Export Markdown (.md)')
  wait(`document.querySelector('.dopame-dialog [role=status]').textContent.startsWith('${chinese ? '已导出 Markdown：' : 'Markdown exported:'}')`)
  const markdown=fs.readFileSync(single,'utf8'),front=markdown.split('---')[1]
  assert(front.includes('title: '+JSON.stringify(title)));assert(front.includes('tags: '+JSON.stringify([tag])))
  assert(front.includes('created: "'));assert(front.includes('modified: "'))
  for(const token of [
    '## Portable notebook','**Bold note**','*Italic note*','~~strike~~','<u>under</u>','<sup>2</sup>','<sub>x</sub>','<mark>highlight</mark>',
    '`literal code`','desk_sync_demo TiddlyWiki – en — em','![Diagram](diagram.png)',
    '| Col A | Col B |','| one | two |','- first item\n    - nested item','1. numbered item',
    '**Term One**\n: Definition one','[TiddlyWiki](https://tiddlywiki.com/)','[[Other Note]]',
    '> quoted note','> — *Ada*',"const url='https://example.com'; // keep code"
  ]) assert(markdown.includes(token),token)
  shot(`pass${pass}-markdown-exported`)
  cli(['choose','save','--cancel']);click('button','Export Markdown (.md)')
  wait(`document.querySelector('.dopame-dialog [role=status]').textContent === '${chinese ? '已取消 Markdown 导出。' : 'Markdown export cancelled.'}'`)
  select('combobox','Markdown export scope','')
  const all=path.join(evidence,`pass${pass}-all.md`)
  cli(['choose','save',all]);click('button','Export Markdown (.md)')
  wait(`document.querySelector('.dopame-dialog [role=status]').textContent.startsWith('${chinese ? '已导出 Markdown：' : 'Markdown exported:'}')`)
  assert(fs.readFileSync(all,'utf8').includes('## Contents'))
  assert(fs.readFileSync(all,'utf8').includes(title))
  click('button','Close')
  click('button','Quick open');cli(['choose','save','--cancel']);click('option','Export Markdown (.md)')
  wait(`document.querySelector('#dopame-status').textContent === '${chinese ? '已取消 Markdown 导出。' : 'Markdown export cancelled.'}'`)
  fs.writeFileSync(path.join(evidence,`pass${pass}-card-nav-markdown.json`),JSON.stringify({title,noOpIgnored:true,undoRedoSynced:true,branchTruncated:true,noDiskHistory:true,markdownSingle:single,markdownAll:all,markdownCancel:true,quickCommand:true},null,2))
  log(`Pass ${pass}: per-card Word-style undo/redo (no-op filter, branch truncate, cross-window sync, zero disk history) and full-format Markdown exports passed`)
}

function clickAt(x,y,web='tiddlywiki#1') {
  cli(['input',web,'-'],JSON.stringify([{type:'move',x,y},{type:'down',x,y,button:'left'},{type:'up',x,y,button:'left'}]))
}
function checkEditorCaretClicks(pass) {
  const origTitle=evaluate(`document.querySelector('input.tc-titlebar').value`)
  const origBody=evaluate(`document.querySelector('textarea.tc-edit-texteditor').value`)
  const sampleTitle='Alpha Beta Gamma Delta Epsilon'
  const sampleBody='First line alpha beta gamma\nSecond line middle words here\n第三行中文点击光标位置测试'
  input('textbox','Tiddler title',sampleTitle)
  input('textbox','Tiddler content',sampleBody)
  const boxes=evaluate(`(() => {
    const title=document.querySelector('input.tc-titlebar');
    const body=document.querySelector('textarea.tc-edit-texteditor');
    title.scrollIntoView({block:'center'});
    const r=el=>{const b=el.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,lh:parseFloat(getComputedStyle(el).lineHeight)||18}};
    return {title:r(title),body:r(body)};
  })()`)
  // Click early & middle of title input.
  const tx1=Math.round(boxes.title.x+45), ty=Math.round(boxes.title.y+boxes.title.h*0.5)
  clickAt(tx1,ty)
  const tSel1=evaluate(`document.querySelector('input.tc-titlebar').selectionStart`)
  const tx2=Math.round(boxes.title.x+190)
  clickAt(tx2,ty)
  const tSel2=evaluate(`document.querySelector('input.tc-titlebar').selectionStart`)
  assert(tSel1>0 && tSel1<12,`Title click 1 caret out of range: ${tSel1}`)
  assert(tSel2>tSel1 && tSel2<sampleTitle.length,`Title click 2 caret out of range: ${tSel2} vs ${tSel1}`)
  // Click line 0 mid, line 1 mid, and line 2 (Chinese) mid of body textarea.
  const bx=Math.round(boxes.body.x+90)
  const by0=Math.round(boxes.body.y+4+boxes.body.lh*0.5)
  const by1=Math.round(boxes.body.y+4+boxes.body.lh*1.5)
  const by2=Math.round(boxes.body.y+4+boxes.body.lh*2.5)
  clickAt(bx,by0)
  const bSel0=evaluate(`document.querySelector('textarea.tc-edit-texteditor').selectionStart`)
  clickAt(bx,by1)
  const bSel1=evaluate(`document.querySelector('textarea.tc-edit-texteditor').selectionStart`)
  clickAt(bx,by2)
  const bSel2=evaluate(`document.querySelector('textarea.tc-edit-texteditor').selectionStart`)
  const line1Start=sampleBody.indexOf('\n')+1, line2Start=sampleBody.indexOf('\n',line1Start)+1
  assert(bSel0>0 && bSel0<line1Start-1,`Textarea line 0 caret out of range: ${bSel0} (line1Start=${line1Start})`)
  assert(bSel1>line1Start && bSel1<line2Start-1,`Textarea line 1 caret out of range: ${bSel1} (range ${line1Start}..${line2Start})`)
  assert(bSel2>line2Start && bSel2<sampleBody.length,`Textarea line 2 caret out of range: ${bSel2} (range ${line2Start}..${sampleBody.length})`)
  // Type a marker right at line 2 clicked caret and verify it inserts in-place (not at end!).
  cli(['input','tiddlywiki#1','-'],JSON.stringify([{type:'text',text:'[OK]'}]))
  const afterType=evaluate(`document.querySelector('textarea.tc-edit-texteditor').value`)
  assert(afterType.includes('[OK]') && !afterType.endsWith('[OK]'),`Typed text should insert at clicked middle caret, got: ${afterType}`)
  fs.writeFileSync(path.join(evidence,`pass${pass}-caret-clicks.json`),JSON.stringify({tSel1,tSel2,bSel0,bSel1,bSel2,insertedInMiddle:true},null,2))
  // Restore original title & body for the rest of the acceptance pass.
  input('textbox','Tiddler title',origTitle)
  input('textbox','Tiddler content',origBody)
  log(`Pass ${pass}: editor caret clicks calibrated (title ${tSel1}/${tSel2}, body lines ${bSel0}/${bSel1}/${bSel2}, mid-line insert OK)`)
}

async function checkQuickOpen(pass,title,tag,keyword) {
  const openingChinese=chinese
  const search='Quick search tiddlers and commands'
  const focused=() => evaluate(`document.activeElement === document.querySelector('.dopame-quick input')`)
  const open=() => {
    click('button','Quick open')
    wait(`!!document.querySelector('.dopame-quick [role=option]') && !document.querySelector('.dopame-quick [role=status]').textContent.includes('…')`)
    assert(focused()); assert(tree().includes(`listbox "${chinese ? names['Quick results'] : 'Quick results'}"`))
  }
  open()
  cli(['act','w1','key','shift+tab'])
  assert(evaluate(`document.activeElement?.hasAttribute('data-close')`),'Reverse Tab stays in the modal')
  cli(['act','w1','key','tab'])
  assert(focused(),'Tab returns to Quick search')
  input('searchbox',search,`Migrat Pass ${pass}`)
  assert(tree().includes(`option "${title}"`),'Fuzzy title search')
  cli(['act','w1','key','escape'])
  assert(evaluate(`document.activeElement?.dataset.dopame === 'quick-open'`),'Escape restores toolbar focus')
  // Hide the target before jumping so a pre-existing story card cannot satisfy the test.
  evaluate(`(() => {const story=new $tw.Story();story.saveStoryList(story.getStoryList().filter(t=>t!==${JSON.stringify(title)}));return true})()`)
  wait(`!document.querySelector('[data-tiddler-title="${title}"]')`)
  cli(['act','w1','key','ctrl+k'])
  assert(focused())
  input('searchbox',search,keyword)
  assert(tree().includes(`option "${title}"`),'Body search')
  cli(['act','w1','key','down up enter'])
  wait(`!!document.querySelector('[data-tiddler-title="${title}"]') && !document.querySelector('.dopame-quick')`)
  assert.equal(evaluate(`document.activeElement?.dataset.tiddlerTitle`),title)
  open();input('searchbox',search,tag)
  click('option',title)
  assert(!evaluate(`!!document.querySelector('.dopame-quick')`))
  open();input('searchbox',search,'zz-no-match-987')
  assert(tree().includes(chinese ? '没有匹配的条目或命令。' : 'No matching tiddlers or commands.'))
  input('searchbox',search,'')
  shot(`pass${pass}-quick-open`)
  fs.writeFileSync(path.join(evidence,`pass${pass}-quick-open-inspect.txt`),tree())
  click('option','Sync now')
  wait(`document.querySelector('#dopame-status').textContent === '${chinese ? '已请求同步' : 'Sync requested'}'`)
  open();input('searchbox',search,chinese ? '立即同步' : 'Sync now')
  cli(['act','w1','key','up enter'])
  assert(!evaluate(`!!document.querySelector('.dopame-quick')`),'Keyboard executes the selected command')
  open();click('option','Stats and backup')
  wait(`!!document.querySelector('[data-backup]')`)
  cli(['act','w1','key','ctrl+k'])
  assert.equal(evaluate(`document.querySelectorAll('[aria-modal=true]').length`),1,'No nested modal on Ctrl+K')
  assert(!evaluate(`!!document.querySelector('.dopame-quick')`))
  click('button','Close')
  open();click('option','New tiddler')
  input('textbox','Tiddler title',`Quick command ${pass}`)
  input('textbox','Tiddler content','Created from Quick open')
  click('button','Confirm changes to this tiddler')
  await diskWait(`Quick command ${pass}`,'Created from Quick open')
  action('delete_tiddler',{title:`Quick command ${pass}`});await diskWait(`Quick command ${pass}`,null)
  // Execute the language command, then keep A's panel open while B switches it back.
  open();click('option','Switch language')
  chinese=!openingChinese
  const selected=chinese ? '$:/languages/zh-Hans' : '$:/languages/en-GB'
  for(const web of ['tiddlywiki#1','tiddlywiki#2']) wait(`$tw.wiki.getTiddlerText('$:/language') === '${selected}' && document.documentElement.lang === '${chinese ? 'zh-Hans' : 'en-GB'}'`,web)
  await diskWait('$:/language',selected)
  open()
  await switchLanguage(openingChinese,'w2')
  wait(`document.querySelector('.dopame-quick')?.getAttribute('aria-label') === '${chinese ? '快速跳转' : 'Quick open'}'`)
  assert(tree().includes(`searchbox "${chinese ? names[search] : search}"`))
  shot(`pass${pass}-quick-open-live-language`)
  cli(['act','w1','key','escape'])
  assert(!evaluate(`!!document.querySelector('[aria-modal=true]')`))
  fs.writeFileSync(path.join(evidence,`pass${pass}-quick-open.json`),JSON.stringify({language:chinese?'zh-Hans':'en-GB',button:true,shortcut:true,titleFuzzy:true,body:true,tag:true,arrowsEnter:true,pointerJump:true,commands:5,keyboardCommand:true,tabFocusTrap:true,liveLanguage:true,escapeFocus:true,modalConflict:false},null,2))
  log(`Pass ${pass}: Quick open button/Ctrl+K, title/tag/body search, keyboard/click navigation, five commands, live cross-window translation and Escape passed`)
}
async function restartAndVerify(pass) {
  // Both windows close before acdev stop. The last close ends this standalone session.
  const windows=[...tree().matchAll(/^- window .*\[app=tiddlywiki\].*\[(w\d+)\]/gm)].map(match=>match[1])
  for(const win of windows.reverse()) cli(['act',win,'close'])
  assert(!cli(['webs']).includes('tiddlywiki#'),'Every app window must close before stopping the session')
  await stop(); await start(`restart${pass}`)
  assert.equal(evaluate(`$tw.wiki.getTiddlerText('$:/language')`),chinese ? '$:/languages/zh-Hans' : '$:/languages/en-GB')
  assert(tree().includes(chinese ? 'button "切换为英文"' : 'button "Switch to Simplified Chinese"'))
  log(`Restart ${pass}: language persisted as ${chinese ? 'zh-Hans' : 'en-GB'}`)
  for(let i=1;i<=pass;i++) {
    assert(disk(`Notebook ${i}`)?.text.includes('Portable notebook'))
    assert(!fs.existsSync(path.join(data,'history')),'No disk history after restart')
    assert(evaluate(`($tw.wiki.getTiddlerText('Notebook ${i}')||'').includes('Portable notebook')`))
    // Open Notebook i and verify its session undo/redo stack reset on close.
    evaluate(`new $tw.Story().navigateTiddler('Notebook ${i}'); true`)
    wait(`!!document.querySelector('[data-tiddler-title="Notebook ${i}"] button[data-dopame-card-action="undo"]')`)
    const resetNav=cardNavState(`Notebook ${i}`)
    assert(resetNav.undoDisabled && resetNav.redoDisabled,'Card undo/redo must reset after restart: '+JSON.stringify(resetNav))
    assert.equal(evaluate(`$tw.wiki.getTiddler('migration-image-${i}.png').fields.type`),'image/png')
    input('searchbox','Search tiddlers',`migration-image-${i}.png`)
    click('link',`migration-image-${i}.png`)
    input('searchbox','Search tiddlers','')
    wait(`Array.from(document.querySelectorAll('[data-tiddler-title="migration-image-${i}.png"] img')).some(img=>img.complete&&img.naturalWidth===240)`)
    assert.equal(disk(`Migration Pass ${i}`),null)
  }
  shot(`restart${pass}-persisted-images`)
  cleanErrors(`restart${pass}`)
  log(`Restart ${pass}: all windows closed + acdev stop + fresh backend; images render and deleted text stays absent`)
}

async function switchLanguage(toChinese,sourceWindow='w1') {
  click('button',toChinese ? 'Switch to Simplified Chinese' : '切换为英文',sourceWindow)
  const selected = toChinese ? '$:/languages/zh-Hans' : '$:/languages/en-GB'
  wait(`$tw.wiki.getTiddlerText('$:/language') === ${JSON.stringify(selected)} && document.documentElement.lang === '${toChinese ? 'zh-Hans' : 'en-GB'}'`)
  const started = Date.now()
  wait(`$tw.wiki.getTiddlerText('$:/language') === ${JSON.stringify(selected)} && document.documentElement.lang === '${toChinese ? 'zh-Hans' : 'en-GB'}'`,'tiddlywiki#2',12000)
  await diskWait('$:/language',selected)
  chinese = toChinese
  for(const win of ['w1','w2']) {
    const snapshot = tree(win)
    if(snapshot.includes('- dialog ')) continue // The live stats panel makes its own page inert.
    for(const [role,name] of [['button','new tiddler'],['button','Sync now'],['button','New window'],['button','Stats and backup'],['searchbox','Search tiddlers']])
      assert(snapshot.includes(`${role} "${chinese ? names[name] : name}"`),snapshot)
  }
  const expectedTitle = toChinese ? '我的 TiddlyWiki' : 'My TiddlyWiki'
  const expectedSubtitle = toChinese ? '卡片式个人网页笔记' : 'a non-linear personal web notebook'
  const expectedHeading = toChinese ? '将更改同步到服务器' : 'Syncing Changes to the Server'
  for(const web of ['tiddlywiki#1','tiddlywiki#2']) {
    wait(`document.title.startsWith(${JSON.stringify(expectedTitle)}) && document.querySelector('.tc-site-title')?.textContent?.trim() === ${JSON.stringify(expectedTitle)} && document.querySelector('.tc-site-subtitle')?.textContent?.trim() === ${JSON.stringify(expectedSubtitle)}`,web,12000)
  }
  const liveGsHeading = evaluate(`document.querySelector('[data-tiddler-title="GettingStarted"] .tc-tiddler-body h1')?.textContent?.trim() || ''`)
  if(liveGsHeading) assert.equal(liveGsHeading,expectedHeading,'GettingStarted body must update live on language switch')
  shot(toChinese ? 'language-chinese' : 'language-english-restored')
  log(`Language ${selected}: UI button -> disk .tid -> B synced + document.title/SiteTitle/GettingStarted live updated in ${Date.now()-started}ms`)
}

function checkSidebarAndWelcome(pass) {
  const welcome=evaluate(`(() => {
    const body=document.querySelector('[data-tiddler-title="GettingStarted"] .tc-tiddler-body');
    return {shape:Array.from(body.querySelectorAll('*')).map(n=>n.tagName),
      heading:body.querySelector('h1')?.textContent,
      steps:body.querySelectorAll('ol > li').length, forms:body.querySelectorAll('input,textarea,table').length};
  })()`)
  assert.equal(welcome.steps,4); assert.equal(welcome.forms,0)
  assert.equal(welcome.heading,chinese ? '将更改同步到服务器' : 'Syncing Changes to the Server')
  if(chinese) assert.deepEqual(welcome.shape,englishWelcomeShape)
  else englishWelcomeShape=welcome.shape
  shot(`pass${pass}-server-welcome`)
  const hitAreas=evaluate(`Array.from(document.querySelectorAll('.tc-sidebar-tabs-main > .tc-tab-buttons [role=tab]')).map(button=>{
    const rect=button.getBoundingClientRect();let hits=0;
    for(const x of [.15,.5,.85]) for(const y of [.15,.5,.85]) {
      const node=document.elementFromPoint(rect.x+rect.width*x,rect.y+rect.height*y);
      if(node?.closest('[role=tab]')===button) hits++;
    }
    return {name:button.textContent.trim(),width:rect.width,height:rect.height,hits};
  })`)
  assert.equal(hitAreas.length,4)
  for(const area of hitAreas) {assert.equal(area.hits,9,JSON.stringify(area));assert(area.height>=30)}
  let clicks=0
  for(let round=0;round<3;round++) for(const name of (chinese ? ['工具','更多','开启','最近'] : ['Tools','More','Open','Recent'])) {
    // One genuine pointer click per switch; no retries may conceal a missed click.
    cli(['act',ref('tab',name),'click'])
    const selected=evaluate(`Array.from(document.querySelectorAll('.tc-sidebar-tabs-main > .tc-tab-buttons [aria-selected=true]')).map(n=>n.textContent.trim())`)
    assert.deepEqual(selected,[name]);clicks++
  }
  fs.writeFileSync(path.join(evidence,`pass${pass}-sidebar-welcome.json`),JSON.stringify({welcome,hitAreas,clicks},null,2))
  log(`Pass ${pass}: server welcome has four steps and matching layout; sidebar 36/36 hit samples and ${clicks} single-click switches passed`)
}

function checkEditorLayout(pass) {
  const found=cli(['query','.tc-edit-tags .tc-btn-dropdown','--window','w1'])
  const match=found.match(/\[(w\d+\.\d+)\]/); assert(match,found)
  if(found.includes('[collapsed]')) cli(['act',match[1],'click'])
  wait(`!!document.querySelector('.tc-block-tags-dropdown .tc-tag-picker-heading')`)
  const layout=evaluate(`(() => {
    const dropdown=document.querySelector('.tc-block-tags-dropdown');
    const box=node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};
    return {headings:Array.from(dropdown.querySelectorAll('.tc-tag-picker-heading')).map(node=>node.textContent),
      dropdown:box(dropdown), input:box(document.querySelector('.tc-edit-tags input')),
      add:box(document.querySelector('.tc-add-tag-button button')),
      typeDisplay:getComputedStyle(document.querySelector('.tc-edit-type-selector-wrapper')).display,
      fieldDisplay:getComputedStyle(document.querySelector('.tc-edit-field-add')).display};
  })()`)
  assert.deepEqual(layout.headings,chinese ? ['用户标签','系统标签'] : ['User tags','System tags'])
  assert(layout.dropdown.width >= 240 && layout.dropdown.height > 0)
  assert(layout.input.width > 0 && layout.add.width > 0)
  assert(Math.abs((layout.input.y+layout.input.height/2)-(layout.add.y+layout.add.height/2)) < 5,JSON.stringify(layout))
  assert.equal(layout.typeDisplay,'flex'); assert.equal(layout.fieldDisplay,'flex')
  fs.writeFileSync(path.join(evidence,`pass${pass}-editor-layout.json`),JSON.stringify(layout,null,2))
  shot(`pass${pass}-tag-dropdown-editor`)
  const expanded=cli(['query','.tc-edit-tags .tc-btn-dropdown','--window','w1'])
  cli(['act',expanded.match(/\[(w\d+\.\d+)\]/)[1],'click'])
  log(`Pass ${pass}: tag dropdown headings visible, tag controls aligned, Type/field rows retain flex layout`)
}

async function checkBackup(label,images) {
  click('button','Stats and backup')
  const snapshot=tree()
  for(const caption of (chinese ? ['统计与备份','条目','标签','图片与媒体','存储占用','关闭','导出 JSON 备份'] : ['Stats and backup','Tiddlers','Tags','Images & media','Stored data','Close','Export JSON backup']))
    assert(snapshot.includes(caption),snapshot)
  const backup=path.join(evidence,`tiddlywiki-backup-${label}.json`)
  cli(['choose','save',backup]); click('button','Export JSON backup')
  wait(`document.querySelector('.dopame-dialog [role=status]').textContent.startsWith('${chinese ? '备份已保存：' : 'Backup saved:'}')`)
  const exported=JSON.parse(fs.readFileSync(backup,'utf8'))
  for(let i=1;i<=images;i++) assert(exported.some(t=>t.title===`migration-image-${i}.png`&&t.text))
  shot(`backup-${label}-saved`)
  cli(['choose','save','--cancel']); click('button','Export JSON backup')
  wait(`document.querySelector('.dopame-dialog [role=status]').textContent === '${chinese ? '已取消备份。' : 'Backup cancelled.'}'`)
  click('button','Close')
  return exported
}
