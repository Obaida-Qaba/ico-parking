// Read-only deployment checks. No requests to the billable Google Maps SDK.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {extname} from 'node:path';

const base='https://portway.be/';
const query='?map=south&parking=AH4&line=15';
const types={
  '.js':/^(text|application)\/javascript\b/i, '.mjs':/^(text|application)\/javascript\b/i,
  '.html':/^text\/html\b/i, '.css':/^text\/css\b/i, '.json':/^application\/json\b/i,
  '.webmanifest':/^application\/(manifest\+)?json\b/i, '.png':/^image\/png\b/i,
  '.svg':/^image\/svg\+xml\b/i,
};
const request=url=>fetch(url,{redirect:'manual',signal:AbortSignal.timeout(20000)});
for(const host of ['http://portway.be/','http://www.portway.be/','https://www.portway.be/']){
  let url=host+query;
  for(let n=0;n<3 && url!==base+query;n++){
    const response=await request(url);
    await response.body?.cancel();
    assert.ok([301,302,307,308].includes(response.status),url+' should redirect');
    const next=new URL(response.headers.get('location'),url);
    assert.ok([base,'https://www.portway.be/'].includes(next.origin+'/'),url+' unsafe redirect');
    url=next.href;
  }
  assert.equal(url,base+query);
}
console.log('PASS HTTP and www redirect to the HTTPS apex with parking parameters intact.');

const hash=(data,file)=>createHash('sha256').update(file.endsWith('.png')?data:data.toString('utf8').replaceAll('\r\n','\n')).digest('hex');
const files=execFileSync('git',['ls-files','-z','--','public/'],{encoding:'utf8'}).split('\0').filter(Boolean).map(s=>s.slice(7));
async function verify(file){
  const name=file===query?'index.html':file;
  const response=await request(base+file);
  assert.equal(response.status,200,file);
  const type=types[extname(name)];
  if(type)assert.match(response.headers.get('content-type')||'',type,file);
  const body=Buffer.from(await response.arrayBuffer());
  if(name==='google-config.mjs'){
    const config=body.toString();
    assert.ok(config.includes('"siteOrigin":"https://portway.be"') && /"apiKey":"AIza[\w-]{30,60}"/.test(config),'Missing portway.be Maps configuration');
    return;
  }
  assert.equal(hash(body,name),hash(readFileSync('public/'+name),name),file+' is stale or changed');
}
await verify(query);
for(let i=0;i<files.length;i+=4)await Promise.all(files.slice(i,i+4).map(verify));
console.log('PASS HTTPS parking link and all '+files.length+' public resources, including satellite config and worker MIME type.');
