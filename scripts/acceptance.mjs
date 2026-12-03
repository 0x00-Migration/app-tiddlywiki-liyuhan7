import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { deflateSync } from 'node:zlib'

const root = fileURLToPath(new URL('../',import.meta.url))
const runtime = path.join(root,'node_modules/.tiddlywiki-local')
const evidence = path.join(runtime,'evidence')
fs.mkdirSync(evidence,{recursive:true})
const data = path.join(runtime,'data/acde/apps/tiddlywiki')
const transcript = path.join(evidence,'transcript.txt')
fs.writeFileSync(transcript,`Acceptance started ${new Date().toISOString()}\n`)
const results = []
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
  const snapshot = tree(win)
  const line = snapshot.split('\n').find(line => line.includes(`- ${role} "${name}"`))
  assert(line,`Missing ${role} ${name}:\n${snapshot}`)
  return line.match(/\[(w\d+\.\d+)\]/)[1]
}
function click(role,name,win='w1') {return cli(['act',ref(role,name,win),'click'])}
function edit(title,win='w1') {
  const selector=`[data-tiddler-title=${JSON.stringify(title)}] button[aria-label="Edit this tiddler"]`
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
let dev, devLog
async function start(label) {
  devLog=fs.openSync(path.join(evidence,label+'-runtime.log'),'w')
  dev=spawn(process.execPath,['scripts/acdev-local.mjs','dev','--desktop','./tests/desktop','--headless'],{cwd:root,stdio:['ignore',devLog,devLog],windowsHide:true})
  const deadline=Date.now()+180000
  while(Date.now()<deadline) {
    await sleep(2000)
    const r=cli(['eval','tiddlywiki#1','-'],`!!(window.$tw?.syncer && document.querySelector('[data-dopame]') && $tw.wiki.getTiddlerText('$:/status/IsLoggedIn') === 'yes')`,true)
    if(r==='true') {log(`${label}: runtime ready`); return}
    if(dev.exitCode !== null) throw new Error('Runtime exited: '+fs.readFileSync(path.join(evidence,label+'-runtime.log'),'utf8'))
  }
  throw new Error('Runtime did not become ready')
}
async function stop() {
  cli(['stop'],undefined,true)
  if(dev) {await Promise.race([new Promise(resolve=>dev.once('exit',resolve)),sleep(6000)]); dev=null}
  if(devLog) {fs.closeSync(devLog);devLog=null}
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
  await start('pass1')
  for (const pass of [1,2]) {
    const title=`Migration Pass ${pass}`,tag=`Migration-${pass}`,keyword=`persist-keyword-${pass}`
    assert(evaluate(`$tw.wiki.getTiddler('$:/plugins/tiddlywiki/tiddlyweb') !== undefined`))
    assert.equal(evaluate('$tw.syncer.pollTimerInterval'),3000)
    assert(tree().includes('Server status / sync now'))
    if(pass===1) {
      click('button','New window')
      wait(`!!window.$tw?.syncer`,'tiddlywiki#2')
    }
    log(`Pass ${pass}: two real pages available`)
    click('button','new tiddler')
    input('textbox','Tiddler title',title)
    input('textbox','Tiddler content',`! Migration notebook\n${keyword}\n[[TiddlyWiki website|https://tiddlywiki.com/]]`)
    input('textbox','Add tag',tag)
    click('button','add')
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
    click('button','Sync now')
    // The original sidebar cloud control must initiate a pull itself.
    const syncBefore=evaluate('$tw.syncer.timestampLastSyncFromServer.valueOf()','tiddlywiki#2')
    click('button','Server status / sync now','w2')
    wait(`$tw.syncer.timestampLastSyncFromServer.valueOf() > ${syncBefore}`,'tiddlywiki#2')
    cli(['act','w2','key','escape'])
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
    assert(tree().includes('dialog "Confirm delete"'))
    assert(tree().includes(title),'The confirmation must identify the exact target tiddler')
    shot(`pass${pass}-delete-dialog`)
    click('button','Cancel')
    assert(disk(title))
    click('button','Delete this tiddler')
    click('button','Confirm delete')
    await diskWait(title,null)
    wait(`!$tw.wiki.tiddlerExists(${JSON.stringify(title)})`)
    log(`Pass ${pass}: UI delete -> Cancel preserves file; confirm removes UI and .tid`)
    cleanErrors(`pass${pass}`)
    results.push({pass,syncMs,created:created.file,edited:true,deleted:true,image:imageFile,actions:5,errors:0,failedRequests:0})
    if(pass===1) {
      await restartAndVerify(pass)
      click('button','New window')
      wait('!!window.$tw?.syncer','tiddlywiki#2')
    }
  }
  // Verify the extension as a real export, not just a download notification.
  click('button','Stats and backup')
  shot('stats-backup')
  const backup=path.join(evidence,'tiddlywiki-backup.json')
  cli(['choose','save',backup])
  click('button','Export JSON backup')
  wait(`document.querySelector('.dopame-dialog [role=status]').textContent.startsWith('Backup saved:')`)
  const exported=JSON.parse(fs.readFileSync(backup,'utf8'))
  assert(exported.some(t=>t.title==='migration-image-1.png'&&t.text))
  assert(exported.some(t=>t.title==='migration-image-2.png'&&t.text))
  shot('backup-saved');click('button','Close')
  // The welcome tiddler's real outbound link goes to the host default browser.
  click('link','https://tiddlywiki.com/')
  wait(`!!document.documentElement.dataset.externalOpenResult`)
  log('External open real return: '+evaluate('document.documentElement.dataset.externalOpenResult'))
  cleanErrors('pass2-extensions')
  await restartAndVerify(2)
  cleanErrors('final-restart')
  fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({finished:new Date().toISOString(),results,backupTiddlers:exported.length},null,2))
  log('PASS: both full rounds, actions, export and complete restart persistence')
} finally {
  await stop()
  fs.writeFileSync(packagePath,originalPackage)
  if(held) fs.renameSync(heldLock,lock)
  fs.mkdirSync(path.join(root,'local/acceptance'),{recursive:true})
  fs.cpSync(evidence,path.join(root,'local/acceptance'),{recursive:true})
}

async function requestFlush() {return evaluate(`fetch('/api/dopame/flush').then(r=>r.json())`)}
async function restartAndVerify(pass) {
  // Both windows close before acdev stop. The last close ends this standalone session.
  const windows=[...tree().matchAll(/^- window .*\[app=tiddlywiki\].*\[(w\d+)\]/gm)].map(match=>match[1])
  for(const win of windows.reverse()) cli(['act',win,'close'])
  assert(!cli(['webs']).includes('tiddlywiki#'),'Every app window must close before stopping the session')
  await stop(); await start(`restart${pass}`)
  for(let i=1;i<=pass;i++) {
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
