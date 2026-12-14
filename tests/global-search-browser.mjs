import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const atlas=JSON.parse(readFileSync('public/data.json'));
const base=(process.env.PORTWAY_BASE_URL||'http://127.0.0.1:4173').replace(/\/$/,'');
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
await context.addInitScript(()=>{
 navigator.geolocation.watchPosition=ok=>{ok({timestamp:Date.now(),coords:{latitude:51.301,longitude:3.242,accuracy:3,speed:0}});return 1;};
 navigator.geolocation.clearWatch=()=>{};
});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(4500);
try{
 await page.goto(base+'/?map=toyota&parking=Y02');
 await page.locator('.destination-code').waitFor();
 const input=page.locator('#destination'),go=page.locator('.find-button');
 await input.fill('H61');
 const first=page.locator('.result-row').first();
 await first.filter({hasText:'H61'}).waitFor();
 assert.equal(await first.locator('strong').innerText(),'H61');
 assert.equal(await first.locator('.result-area').innerText(),'Hanze');
 assert.equal(await page.locator('.result-row').count(),1);
 assert.equal(await page.locator('#map-options,#map-library,#terminal-filter,.map-card').count(),0);
 await page.screenshot({path:'test-results/find-h61.png'});
 await first.click();
 assert.equal(await page.locator('.destination-meta .area-name').innerText(),'Hanze');
 await input.fill('Bastenaken H61 line 8');await go.click();
 assert.equal(await page.locator('.destination-code').innerText(),'H61');
 assert.match(await page.locator('.destination-line').innerText(),/8/);
 await input.fill('H');await page.waitForFunction(()=>document.querySelectorAll('.result-row').length>40);
 assert.ok(await page.locator('.result-row').filter({hasText:'H85'}).count());
 await input.fill('Y');
 const codeList=atlas.maps.find(m=>m.id==='toyota').parkings.filter(p=>/^Y\d/.test(p.code)).map(p=>p.code);
 await page.waitForFunction(n=>document.querySelectorAll('.result-row[data-terminal="toyota"]').length===n,codeList.length);
 assert.deepEqual(await page.locator('.result-row[data-terminal="toyota"] strong').allInnerTexts(),codeList);
 assert.equal(await first.locator('strong').innerText(),'Y02','local Y rows first');
 await go.click();
 assert.ok(await page.locator('#result-list').isVisible(),'show all Y rows after submit');
 assert.deepEqual(await page.locator('.result-row[data-terminal="toyota"] strong').allInnerTexts(),codeList,'pressing search on Y keeps the Toyota rows');
 await input.fill('Y038');await go.click();
 assert.equal(await page.locator('.destination-code').innerText(),'Y38');
 assert.equal(await page.locator('.area-name').innerText(),'Toyota');
 await input.fill('Y01');await go.click();
 assert.equal(await page.locator('.destination-code').isVisible(),false);
 assert.match(await page.locator('#result-list').innerText(),/Y01/);
 assert.doesNotMatch(await page.locator('#result-list').innerText(),/another map|wrong map|change map/i);
 assert.deepEqual(await page.locator('.result-row[data-terminal="toyota"] strong').allInnerTexts(),codeList,'offer the actual Y list without choosing a replacement for Y01');
 assert.equal(await page.locator('.result-row').count(),21);
 await input.fill('BB');await go.click();
 assert.match(await page.locator('.area-name').innerText(),/Noordelijke Insteek/);
 await input.fill('HC1');await go.click();
 assert.equal(await page.locator('.area-name').innerText(),'Bastenaken');
 await input.fill('Z03');await go.click();
 const places=await page.locator('.result-area').allInnerTexts();
 assert.deepEqual(new Set(places),new Set(['Toyota','Noordelijke Insteek']));
 await page.goto(base+'/?map=toyota&parking=H61');
 await page.locator('.destination-code').waitFor();
 assert.equal(await page.locator('.area-name').innerText(),'Hanze');
 // Exercise the real suggestions renderer for every name against one GPS context.
 // A source alias can merge only with the same terminal, code and destination.
 const expected=new Map();
 for(const map of atlas.maps)for(const parking of map.parkings){
   const {code,terminal}=parking;
   const places=expected.get(code)||new Set();
   places.add(terminal);expected.set(code,places);
 }
 const missing=await page.evaluate(entries=>{
   const input=document.getElementById('destination'),missing=[];
   for(const [code,terminals] of entries){
     input.value=code;
     input.dispatchEvent(new FocusEvent('focus'));
     const results=Array.from(document.querySelectorAll('#result-list .result-row')).filter(b=>
       b.querySelector('strong').textContent===code&&b.querySelector('.result-area')?.textContent.trim());
     for(const terminal of terminals){
       if(!results.some(b=>b.dataset.terminal===terminal))missing.push({code,terminal});
     }
   }
   return missing;
 },[...expected].map(([code,terminals])=>[code,[...terminals]]));
 assert.deepEqual(missing,[],'the results list includes every printed code and its terminal');
 console.log('PASS '+expected.size+' different codes across every source terminal in the search UI');
 assert.deepEqual(errors,[]);
 console.log('PASS one search across all locations, captions, no Maps tab, distinct results beyond 40, Y038 and unknown Y01');
}finally{await browser.close();}
