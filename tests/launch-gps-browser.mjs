import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
const base=(process.env.PORTWAY_BASE_URL||'http://127.0.0.1:4173').replace(/\/$/,'');
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true,serviceWorkers:'block'});
await context.addInitScript(()=>{
 navigator.geolocation.watchPosition=(ok,fail)=>{
   window.fix=()=>ok({timestamp:Date.now(),coords:{latitude:51.3019,longitude:3.2270544,accuracy:3,speed:0}});
   window.fail=fail;window.fix();return 5;
 };
 navigator.geolocation.clearWatch=()=>{};
 navigator.geolocation.getCurrentPosition=ok=>window.pendingCapture=ok;
});
const page=await context.newPage(),errors=[];
page.on('pageerror',err=>errors.push(err.message));
page.setDefaultTimeout(7500);
try{
 await page.goto(base+'/?map=south&parking=H61');
 await page.locator('#route-button').click();
 const route=page.locator('.road-route');
 await route.waitFor();
 for(const code of [2,3]){
  await page.evaluate(code=>window.fail({code}),code);
  assert.equal(await route.count(),0,'stale route cleared after GPS failure '+code);
  assert.match(await page.locator('#navigation-instruction').innerText(),/paused/i);
  assert.equal(await page.locator('#navigation-distance').innerText(),'—');
  await page.evaluate(()=>window.fix());await route.waitFor();
 }
 await page.locator('#stop-navigation').click();
 await page.locator('#map-options').click();
 await page.locator('#save-gps-button').click();
 await page.locator('#capture-parking').click();
 await page.locator('#close-dialog').click();
 if(await page.locator('#close-map-options').isVisible())await page.locator('#close-map-options').click();
 await page.locator('#destination').fill('HC1');await page.locator('.find-button').click();
 assert.equal(await page.locator('.destination-code').innerText(),'HC1');
 await page.evaluate(()=>window.pendingCapture({timestamp:Date.now(),coords:{latitude:51.302,longitude:3.226,accuracy:3}}));
 assert.equal(await page.evaluate(()=>localStorage.getItem('portway-gps-pins')),null,'cancelled GPS capture cannot silently overwrite a point');
 assert.equal(await page.locator('#navigation-panel').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('PASS GPS loss pauses guidance, fresh fixes resume and cancelled capture cannot navigate');
}finally{await browser.close();}
