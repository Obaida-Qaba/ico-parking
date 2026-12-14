import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {observeMap} from './observe-map.mjs';
const base=(process.env.PORTWAY_BASE_URL||'http://127.0.0.1:4173').replace(/\/$/,'');
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
await observeMap(context);
await context.addInitScript(()=>{
 navigator.geolocation.watchPosition=(ok,fail)=>{fail({code:1});return 1;};
 navigator.geolocation.clearWatch=()=>{};
 Object.defineProperty(navigator,'share',{value:async payload=>window.shared=payload});
});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try {
 await page.goto(base+'/?map=toyota&parking=B05&line=16');
 await page.locator('.destination-code').waitFor();
 const manifest=await page.evaluate(()=>fetch(document.querySelector('link[rel=manifest]').href).then(r=>r.json()));
 assert.match(manifest.name,/QuayPin.*Zeebrugge Parking/);
 assert.equal(manifest.short_name,'QuayPin');
 assert.equal(await page.title(),manifest.name);
 assert.doesNotMatch(await page.locator('body').textContent(),/\bICO\b|Portway/i);
 assert.ok(await page.locator('.line-note').isVisible());
 assert.match(await page.locator('.line-note').innerText(),/individual|exact|signs/i);
 assert.match(await page.locator('.destination-meta').innerText(),/older/i);
 assert.match(await page.locator('.gps-target').innerText(),/area/i);
 await page.locator('#share-button').click();
 const payload=await page.evaluate(()=>window.shared);
 assert.match(payload.title,/QuayPin/);assert.doesNotMatch(payload.text,/\bICO\b/i);
 assert.match(payload.text,/B05.*16.*area/i);
 await page.locator('#destination').fill('H61 line 15');await page.locator('.find-button').click();
 await page.waitForFunction(()=>document.querySelector('.destination-code')?.innerText==='H61');
 assert.match(await page.locator('.line-note').innerText(),/15/);
 assert.ok(await page.evaluate(()=>window.__map.getZoom()>=16));
 await page.waitForFunction(()=>{
  const rect=document.querySelector('.gps-target span').getBoundingClientRect();
  return rect.left>0&&rect.right<innerWidth-50&&rect.top>140&&rect.bottom<document.querySelector('#destination-card').getBoundingClientRect().top;
 });
 await page.waitForFunction(()=>getComputedStyle(document.getElementById('destination-card')).opacity==='1');
 await page.screenshot({path:'test-results/quaypin-preview.png'});
 for(const code of ['Z03','H12','BDR']){
  await page.locator('#destination').fill(code);await page.locator('.find-button').click();
  assert.ok(await page.locator('#search-results').isVisible(),code+' must ask which terminal or layout');
  const matches=await page.locator('.result-row').evaluateAll((buttons,code)=>buttons.filter(b=>b.querySelector('strong').innerText===code).map(b=>b.innerText),code);
  assert.equal(matches.length,2,code+' offers both different destinations');
  assert.match(matches[1],/older/i);
 }
 await page.locator('#destination').fill('Toyota Z03');await page.locator('.find-button').click();
 assert.equal(new URL(page.url()).searchParams.get('map'),'toyota');
 await page.locator('#view-plan-button').click();
 await page.locator('.leaflet-image-layer').waitFor();
 const markers=await page.locator('.destination-pin').evaluateAll(nodes=>nodes.map(el=>{
  const box=el.getBoundingClientRect(),card=document.querySelector('#destination-card').getBoundingClientRect();
  const back=document.querySelector('#layout-return').getBoundingClientRect(),tools=document.querySelector('.map-controls').getBoundingClientRect();
  return box.top>back.bottom&&box.bottom<card.top&&box.left>0&&box.right<tools.left;
 }));
 assert.deepEqual(markers,[true,true,true],'all three printed Z03 markers fit above the destination card and clear the controls');
 await page.screenshot({path:'test-results/quaypin-layout.png'});
 await page.locator('#layout-return').click();
 assert.equal(await page.locator('#street-view').getAttribute('aria-pressed'),'true');
 await page.locator('#map-options').click();await page.locator('#about').click();
 assert.match(await page.locator('#dialog-content').innerText(),/truck/i);
 assert.doesNotMatch(await page.locator('#dialog-content').innerText(),/\bICO\b|Portway/i);
 await page.waitForFunction(()=>navigator.serviceWorker.controller&&document.getElementById('offline-status').textContent==='Maps saved offline');
 await context.setOffline(true);
 for(const file of ['terms.html','privacy.html']){
  await page.goto(base+'/'+file);
  assert.match(await page.title(),/QuayPin/);
  assert.doesNotMatch(await page.locator('body').innerText(),/\bICO\b|Portway/i);
  assert.equal(await page.locator('#search-form').count(),0,'offline information links open the right page');
 }
 assert.deepEqual(errors,[]);
 console.log('PASS independent branding, route precision, map preview without GPS and offline terms/privacy');
}finally{await browser.close();}
