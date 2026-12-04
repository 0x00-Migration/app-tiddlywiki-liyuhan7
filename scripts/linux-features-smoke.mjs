import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'

assert(process.versions.bun && process.platform==='linux','Run this smoke in the Linux Bun container')
const socket=path.join(process.env.ACDE_APP_SOCKETS || '/tmp/tiddlywiki-sockets','8080.sock')
const data=process.env.ACDE_APP_DATA || '/tmp/tiddlywiki-data',out=process.env.CI_OUT || '/out'
function request(method,url,body) {
  return new Promise((resolve,reject)=>{
    const payload=body ? JSON.stringify(body) : ''
    const req=http.request({socketPath:socket,path:url,method,headers:{'X-Requested-With':'TiddlyWiki',
      'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}},response=>{
      let text='';response.setEncoding('utf8');response.on('data',chunk=>text+=chunk)
      response.on('end',()=>resolve({status:response.statusCode,text,headers:response.headers}))
    });req.on('error',reject);req.end(payload)
  })
}
async function json(method,url,body) {
  const response=await request(method,url,body);assert(response.status>=200 && response.status<300,response.text)
  return response.text ? JSON.parse(response.text) : null
}
const title='Linux markdown notebook',encoded=encodeURIComponent(title)
const text=[
  '!! Portable Linux note',
  "''bold'' //italic// ~~strike~~ __under__ ^^2^^ ,,x,, @@highlight@@ `literal code`",
  'desk_sync_demo ~TiddlyWiki -- en --- em',
  '',
  '[img[Diagram|diagram.png]]',
  '',
  '|!Col A|!Col B|',
  '|one|two|',
  '',
  '* first',
  '** nested',
  '# numbered',
  '',
  ';Term',
  ':Definition',
  '',
  '[[website|https://tiddlywiki.com/]] [[Other Note]]',
  '',
  '<<<',
  'quote line',
  '<<< Author',
  '',
  '```js',
  "const url='https://example.com'; // keep",
  '```'
].join('\n')
const endpoint='/recipes/default/tiddlers/'+encoded
if(process.argv.includes('--verify-restart')) {
  assert.equal((await json('GET',endpoint)).text,text)
  assert(fs.readFileSync(path.join(data,'tiddlers',title+'.tid'),'utf8').includes('Portable Linux note'))
  assert(!fs.existsSync(path.join(data,'history')),'Session-only card undo/redo must not write disk history')
  fs.writeFileSync(path.join(out,'linux-features-restart.json'),JSON.stringify({persistedTiddler:true,noDiskHistory:true},null,2))
  console.log('PASS Linux restart: note persists and no disk history directory is created')
} else {
  const fields={title,text,tags:['Linux CI'],created:'20261204080000000',modified:'20261204090000000',type:'text/vnd.tiddlywiki'}
  await json('PUT',endpoint,fields);await json('GET','/api/dopame/flush')
  const single=await request('GET','/api/dopame/export-markdown?title='+encoded)
  assert.equal(single.status,200);assert(single.headers['content-type'].startsWith('text/markdown'))
  for(const token of [
    '---\ntitle: "Linux markdown notebook"','tags: ["Linux CI"]','## Portable Linux note',
    '**bold**','*italic*','~~strike~~','<u>under</u>','<sup>2</sup>','<sub>x</sub>','<mark>highlight</mark>',
    'desk_sync_demo TiddlyWiki – en — em','![Diagram](diagram.png)',
    '| Col A | Col B |','| one | two |',
    '- first\n    - nested','1. numbered','**Term**\n: Definition',
    '[website](https://tiddlywiki.com/)','[[Other Note]]','> quote line','> — *Author*',
    "const url='https://example.com'; // keep"
  ]) assert(single.text.includes(token),token)
  const all=await request('GET','/api/dopame/export-markdown');assert.equal(all.status,200)
  assert(all.text.startsWith('---\n'));assert(all.text.includes('## Contents'));assert(all.text.includes(title))
  assert(!fs.existsSync(path.join(data,'history')),'No disk history directory should be created')
  fs.writeFileSync(path.join(out,'linux-single.md'),single.text);fs.writeFileSync(path.join(out,'linux-all.md'),all.text)
  fs.writeFileSync(path.join(out,'linux-feature-results.json'),JSON.stringify({markdownSingle:true,markdownAll:true,noDiskHistory:true},null,2))
  console.log('PASS Linux Unix socket full-format single/all Markdown export and clean session-only storage')
}
