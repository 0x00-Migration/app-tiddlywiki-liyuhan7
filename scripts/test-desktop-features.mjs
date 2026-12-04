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
const markdown=$tw.modules.execute('$:/plugins/dopame/acde-compat/markdown.js')
const wiki=new $tw.Wiki()
const original={tags:['two words','colon: tag'],created:'20261204080000000',modified:'20261204090000000'}

const samplePngB64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
wiki.addTiddler({title:'embedded-pixel.png',text:samplePngB64,type:'image/png'})
wiki.addTiddler({title:'$:/core/images/new-button',text:'\\parameters (size:"22pt")\n<svg width=<<size>> height=<<size>> viewBox="0 0 128 128"><path d="M0 0h10v10H0z"/></svg>'})

const source=[
  '!! Heading',
  "''bold'' //italic// ~~strike~~ __under__ ^^2^^ ,,x,, @@highlight@@ `inline *code*`",
  '[[label|https://example.com/a_(b)]] [[Other Note]] ~TiddlyWiki desk_sync_demo -- en --- em',
  '',
  'Click {{$:/core/images/new-button}} or {{embedded-pixel.png}}',
  '[img[Embedded pixel|embedded-pixel.png]]',
  '[img[Architecture diagram|diagram.png]]',
  '[img[photo.jpg]]',
  '',
  '|!Name|!Score|!Notes|',
  "|Alice|''100''|desk_sync_demo|",
  '|Bob|~~old~~|plain cell|',
  '',
  '* item 1',
  '** nested 2',
  '*** deep 3',
  '# numbered 1',
  '## numbered 2',
  '',
  ';Term One',
  ':Definition one',
  '',
  '<<<',
  'First quoted line',
  'Second quoted line',
  '<<< Ada Lovelace',
  '',
  '```js',
  "const url='https://example.com'; // literal",
  '```'
].join('\n')

wiki.addTiddler({title:'Portable note',text:source,tags:original.tags,created:original.created,modified:original.modified})
wiki.addTiddler({title:'$:/system-secret',text:'never-export-this'})
wiki.addTiddler({title:'draft',text:'never-export-draft','draft.of':'Portable note'})
wiki.addTiddler({title:'binary',text:'never-export-binary',type:'image/png'})

const single=markdown.export(wiki,'Portable note')
assert(single.startsWith('---\ntitle: "Portable note"\ntags: ["two words","colon: tag"]\n'))
for(const expected of [
  '## Heading',
  '**bold**',
  '*italic*',
  '~~strike~~',
  '<u>under</u>',
  '<sup>2</sup>',
  '<sub>x</sub>',
  '<mark>highlight</mark>',
  '`inline *code*`',
  '[label](https://example.com/a_%28b%29)',
  '[[Other Note]]',
  'TiddlyWiki desk_sync_demo – en — em',
  '![new-button](data:image/svg+xml;base64,',
  '![embedded-pixel.png](data:image/png;base64,'+samplePngB64+')',
  '![Embedded pixel](data:image/png;base64,'+samplePngB64+')',
  '![Architecture diagram](diagram.png)',
  '![](photo.jpg)',
  '| Name | Score | Notes |',
  '| --- | --- | --- |',
  '| Alice | **100** | desk_sync_demo |',
  '| Bob | ~~old~~ | plain cell |',
  '- item 1\n    - nested 2\n        - deep 3',
  '1. numbered 1\n    1. numbered 2',
  '**Term One**\n: Definition one',
  '> First quoted line\n> Second quoted line',
  '> — *Ada Lovelace*',
  "const url='https://example.com'; // literal"
]) {
  assert(single.includes(expected),`Missing expected Markdown token:\n${expected}\n\nActual:\n${single}`)
}
assert(!single.includes('desk\\_sync\\_demo'),'Intraword underscores must not be escaped')
assert(!single.includes('~TiddlyWiki'),'Suppressed CamelCase tilde must not leak')

const merged=markdown.export(wiki)
assert(merged.startsWith('---\n'));assert(merged.includes('## Contents'));assert(merged.includes('## 1.'))
for(const forbidden of ['never-export-this','never-export-draft','never-export-binary']) assert(!merged.includes(forbidden))
assert.equal(markdown.isText(wiki.getTiddler('$:/system-secret')),false)
assert.equal(markdown.isText(wiki.getTiddler('draft')),false)
assert.equal(markdown.isText(wiki.getTiddler('binary')),false)
assert.equal(markdown.isText(wiki.getTiddler('Portable note')),true)

fs.writeFileSync(path.join(cache,'portable-note.md'),single)
fs.writeFileSync(path.join(cache,'results.json'),JSON.stringify({
  tables:true,inlineFormats:true,images:true,nestedLists:true,definitionLists:true,
  blockquotesWithCite:true,entitiesAndCamelCase:true,intrawordUnderscoreClean:true,
  systemDraftBinaryExcluded:true
},null,2))
console.log('PASS Markdown full WikiText conversion (tables, inline styles, images, nested/definition lists, cite blockquotes, entities, escaping) and export filtering')
