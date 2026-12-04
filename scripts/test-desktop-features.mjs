import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url)), require=createRequire(import.meta.url)
const cache=path.join(root,'node_modules/.tiddlywiki-feature-tests')
fs.mkdirSync(cache,{recursive:true})
const $tw=require('../tiddlywiki/boot/boot.js').TiddlyWiki()
$tw.boot.argv=['+plugins/dopame/acde-compat','--version']
await new Promise(resolve=>$tw.boot.boot(resolve))
$tw.dopameDataDir=fs.mkdtempSync(path.join(cache,'history-'))
const history=$tw.modules.execute('$:/plugins/dopame/acde-compat/history.js')
const markdown=$tw.modules.execute('$:/plugins/dopame/acde-compat/markdown.js')
const wiki=new $tw.Wiki(), title='../escape/..\\note', original={title,text:'Original body',tags:['two words','colon: tag'],
  type:'text/vnd.tiddlywiki',created:'20261204080000000',modified:'20261204090000000','custom-field':'preserved'}
for(let i=0;i<25;i++) history.capture(new $tw.Tiddler({...original,text:'Version '+i}),'update')
const versions=history.list(title)[0].versions
assert.equal(versions.length,20);assert.equal(versions[0].text,'Version 24')
assert.equal(versions.at(-1).text,'Version 5')
assert.deepEqual(Array.from(versions[0].tags),original.tags)
const folders=fs.readdirSync(path.join($tw.dopameDataDir,'history'))
assert.equal(folders.length,1);assert.match(folders[0],/^[a-f0-9]{64}$/)
assert(fs.readdirSync(path.join($tw.dopameDataDir,'history',folders[0])).every(name=>/^[a-f0-9]{64}\.json$/.test(name)))
assert.throws(()=>history.restore(wiki,title,'../../escape'),/Invalid/)
wiki.addTiddler({...original,text:'Current body'})
history.restore(wiki,title,versions[0].revisionId)
assert.equal(wiki.getTiddlerText(title),'Version 24')
assert.equal(wiki.getTiddler(title).fields['custom-field'],'preserved')
assert.equal(history.list(title)[0].versions[0].text,'Current body','Restore protects the current version')
const deleted=history.capture(wiki.getTiddler(title),'delete')
wiki.deleteTiddler(title);history.restore(wiki,title,deleted.revisionId)
assert.equal(wiki.getTiddlerText(title),'Version 24')
wiki.addTiddler({title,type:'image/png',text:'AA=='})
assert.throws(()=>history.restore(wiki,title,deleted.revisionId),/not a text tiddler/)
assert.equal(wiki.getTiddler(title).fields.type,'image/png')
for(const fields of [{title:'$:/excluded',text:'x'},{title:'draft',text:'x','draft.of':'note'},{title:'image',type:'image/png',text:'AA=='}])
  assert.equal(history.capture(new $tw.Tiddler(fields),'update'),undefined)

const source="!! Heading\n''bold'' //italic// `inline *code*` [[label|https://example.com/a_(b)]] [[Other Note]]\n\n* item\n** nested\n# numbered\n\n> quote\n\n```js\nconst url='https://example.com'; // literal\n```"
wiki.addTiddler({title:'Portable note',text:source,tags:original.tags,created:original.created,modified:original.modified})
wiki.addTiddler({title:'$:/system-secret',text:'never-export-this'})
wiki.addTiddler({title:'draft',text:'never-export-draft','draft.of':'Portable note'})
wiki.addTiddler({title:'binary',text:'never-export-binary',type:'image/png'})
const single=markdown.export(wiki,'Portable note')
assert(single.startsWith('---\ntitle: "Portable note"\ntags: ["two words","colon: tag"]\n'))
for(const text of ['## Heading','**bold**','*italic*','`inline *code*`','[label](https://example.com/a_%28b%29)','[[Other Note]]','- item','    - nested','1. numbered','> quote',"const url='https://example.com'; // literal"])
  assert(single.includes(text),text+' missing from export')
const merged=markdown.export(wiki)
assert(merged.startsWith('---\n'));assert(merged.includes('## Contents'));assert(merged.includes('## 1.'))
for(const text of ['never-export-this','never-export-draft','never-export-binary']) assert(!merged.includes(text))
fs.writeFileSync(path.join(cache,'portable-note.md'),single)
fs.writeFileSync(path.join(cache,'results.json'),JSON.stringify({retention:20,pathTraversalBlocked:true,currentVersionProtected:true,deletedRestored:true,customFieldsPreserved:true,syntaxConversion:true,systemDraftBinaryExcluded:true},null,2))
console.log('PASS history retention, safe paths, restore guards, full fields, Markdown syntax/code/link conversion and export filtering')
