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
const title='Linux history notebook',encoded=encodeURIComponent(title)
const text="!! Portable Linux note\n''bold'' //italic// `literal code`\n\n* first\n# numbered\n\n[[website|https://tiddlywiki.com/]] [[Other Note]]\n\n> quote\n\n```js\nconst url='https://example.com'; // keep\n```"
const endpoint='/recipes/default/tiddlers/'+encoded
const historyURL='/api/dopame/history?title='+encoded
if(process.argv.includes('--verify-restart')) {
  assert.equal((await json('GET',endpoint)).text,text)
  assert((await json('GET',historyURL)).groups[0].versions.some(version=>version.action==='delete'))
  assert(fs.readFileSync(path.join(data,'tiddlers',title+'.tid'),'utf8').includes('Portable Linux note'))
  fs.writeFileSync(path.join(out,'linux-features-restart.json'),JSON.stringify({restoredTiddler:true,historyPersisted:true},null,2))
  console.log('PASS Linux restart: restored text and history survive')
} else {
  const fields={title,text,tags:['Linux CI'],created:'20261204080000000',modified:'20261204090000000',type:'text/vnd.tiddlywiki'}
  await json('PUT',endpoint,fields);await json('GET','/api/dopame/flush')
  await json('PUT',endpoint,{...fields,text:text+'\n\nUpdated body',modified:'20261204100000000'});await json('GET','/api/dopame/flush')
  let versions=(await json('GET',historyURL)).groups[0].versions
  const original=versions.find(version=>version.action==='update' && version.text===text);assert(original)
  await json('DELETE','/bags/default/tiddlers/'+encoded);await json('GET','/api/dopame/flush')
  versions=(await json('GET',historyURL)).groups[0].versions
  assert(versions.some(version=>version.action==='delete' && version.text.includes('Updated body')))
  await json('POST','/api/dopame/history/restore',{title,revisionId:original.revisionId})
  assert.equal((await json('GET',endpoint)).text,text)
  await json('PUT',endpoint,{...fields,text:'Guarded current body'});await json('GET','/api/dopame/flush')
  await json('POST','/api/dopame/history/restore',{title,revisionId:original.revisionId})
  const history=await json('GET',historyURL)
  assert(history.groups[0].versions.some(version=>version.text==='Guarded current body'))
  const invalid=await request('POST','/api/dopame/history/restore',{title,revisionId:'../../escape'});assert.equal(invalid.status,400)
  assert(fs.readdirSync(path.join(data,'history')).every(name=>/^[a-f0-9]{64}$/.test(name)))
  const single=await request('GET','/api/dopame/export-markdown?title='+encoded)
  assert.equal(single.status,200);assert(single.headers['content-type'].startsWith('text/markdown'))
  for(const token of ['---\ntitle: "Linux history notebook"','tags: ["Linux CI"]','## Portable Linux note','**bold**','*italic*','- first','1. numbered','[website](https://tiddlywiki.com/)','[[Other Note]]',"const url='https://example.com'; // keep"])
    assert(single.text.includes(token),token)
  const all=await request('GET','/api/dopame/export-markdown');assert.equal(all.status,200)
  assert(all.text.startsWith('---\n'));assert(all.text.includes('## Contents'));assert(all.text.includes(title))
  fs.writeFileSync(path.join(out,'linux-history.json'),JSON.stringify(history,null,2))
  fs.writeFileSync(path.join(out,'linux-single.md'),single.text);fs.writeFileSync(path.join(out,'linux-all.md'),all.text)
  fs.writeFileSync(path.join(out,'linux-feature-results.json'),JSON.stringify({historyUpdate:true,historyDelete:true,restoreDeleted:true,restoreProtectsCurrent:true,pathTraversalBlocked:true,markdownSingle:true,markdownAll:true},null,2))
  console.log('PASS Linux Unix socket history update/delete/restore, rollback guard, safe IDs, single/all Markdown and frontmatter')
}
