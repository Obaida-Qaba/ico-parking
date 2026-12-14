import {chromium} from '@playwright/test';
import {observeMap} from './observe-map.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const base=(process.env.PORTWAY_BASE_URL||'http://127.0.0.1:4173').replace(/\/$/,'');
const pins=JSON.parse(readFileSync('public/destinations.json')).destinations;
const rows=Object.entries(pins).filter(([key,pin])=>key.startsWith('toyota:Y')&&pin.rowPosition);
assert.equal(rows.length,21);
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await observeMap(context);
await context.addInitScript(()=>{
 navigator.geolocation.watchPosition=ok=>{ok({timestamp:Date.now(),coords:{latitude:51.301,longitude:3.242,accuracy:3,speed:0}});return 1;};
 navigator.geolocation.clearWatch=()=>{};
});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(5000);
try{
 await page.goto(base+'/?map=toyota&parking=Y02');
 await page.locator('.gps-target span').waitFor();
 assert.equal(await page.locator('.gps-target span').innerText(),'Y02');
 assert.match(await page.locator('.line-note').innerText(),/estimated row/i);
 assert.match(await page.locator('.line-note').innerText(),/shared entrance/i);
 const chips=page.locator('.same-access button');
 assert.equal(await chips.count(),21);
 for(const [key,pin] of rows){
   const code=key.split(':')[1];
   if(code!=='Y02')await chips.filter({hasText:code}).click();
   assert.equal(await page.locator('.destination-code').innerText(),code);
   const displayed=await page.evaluate(({lat,lon})=>{
    const m=window.__map,target=m.latLngToContainerPoint([lat,lon]),box=document.querySelector('.gps-target span').getBoundingClientRect();
    const card=document.querySelector('#destination-card').getBoundingClientRect();
    return {error:Math.hypot(box.x+box.width/2-target.x,box.y+box.height/2-target.y),
      inView:box.top>130&&box.bottom<card.top&&box.left>0&&box.right<innerWidth-58};
   },pin.rowPosition);
   assert.ok(displayed.error<2&&displayed.inView,code+' '+JSON.stringify(displayed));
 }
 await page.locator('.parking-code-button').filter({hasText:'Y37'}).first().waitFor();
 await page.screenshot({path:'test-results/rows-y38.png'});
 assert.equal(await page.locator('.parking-cluster-button').count(),0);
 await page.locator('.parking-code-button').filter({hasText:'Y37'}).first().click();
 assert.equal(await page.locator('.destination-code').innerText(),'Y37');
 await page.locator('#route-button').click();
 await page.locator('.road-route').waitFor();
 assert.match(await page.locator('#navigation-destination').innerText(),/Y37.*area entrance/i);
 await page.evaluate(()=>{const m=window.__map;m.fire('dragstart');m.stopHeadingUp();m.setBearing(0);m.setView([51.30246,3.24258],17.5,{animate:false});});
 await page.waitForFunction(()=>document.querySelector('.route-endpoint')?.getBoundingClientRect().width);
 const error=await page.evaluate(({lat,lon})=>{
  const m=window.__map,expected=m.latLngToContainerPoint([lat,lon]),box=document.querySelector('.route-endpoint').getBoundingClientRect();
  return Math.hypot(box.x+box.width/2-expected.x,box.y+box.height/2-expected.y);
 },pins['toyota:Y37']);
 assert.ok(error<2,'route ends at the mapped entrance');
 await page.screenshot({path:'test-results/rows-route.png'});
 await page.locator('#stop-navigation').click();
 const blocks=Object.entries(pins).filter(([key,pin])=>key.startsWith('toyota:H')&&pin.blockPosition);
 assert.ok(blocks.length>=8,'at least the first eight H blocks have separate positions');
 for(const [key,pin] of blocks){
   const code=key.split(':')[1];
   await page.goto(base+'/?map=toyota&parking='+code);
   await page.locator('.gps-target span').waitFor();
   assert.equal(await page.locator('.gps-target span').innerText(),code);
   assert.match(await page.locator('.line-note').innerText(),/estimated block/i);
   assert.equal(await page.locator('.estimated-strip').count(),0);
   assert.equal(await page.evaluate(({lat,lon})=>{
     const marker=Object.values(window.__map._layers).find(layer=>layer.getElement?.()?.classList.contains('gps-target'));
     return marker.getLatLng().equals([lat,lon]);
   },pin.blockPosition),true);
 }
 await page.goto(base+'/?map=toyota&parking=F01');
 await page.locator('.destination-code').waitFor();
 assert.ok(await chips.count()>1);
 const sibling=chips.nth(1),next=await sibling.innerText();
 await sibling.click();
 assert.equal(await page.locator('.destination-code').innerText(),next);
 assert.deepEqual(errors,[]);
 console.log('PASS distinct estimated Y positions, individual row selection, shared road arrival and other codes with common access');
}finally{await browser.close();}
