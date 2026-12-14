import {chromium,webkit,devices} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const engine=process.env.PORTWAY_TEST_WEBKIT==='1'?webkit:chromium;
const base=(process.env.PORTWAY_BASE_URL||'http://127.0.0.1:4173').replace(/\/$/,'');
mkdirSync('test-results',{recursive:true});
const browser=await engine.launch();
const errors=[];
async function launch(profile={},standalone=false){
 const context=await browser.newContext({...profile,serviceWorkers:'allow'});
 await context.addInitScript(standalone=>{
  Object.defineProperty(navigator,'standalone',{value:standalone,configurable:true});
  navigator.geolocation.watchPosition=ok=>{ok({timestamp:Date.now(),coords:{latitude:51.30217,longitude:3.22683,accuracy:3,speed:0}});return 1;};
  navigator.geolocation.clearWatch=()=>{};
  window.promptCalls=0;
  window.offer=(outcome='accepted')=>{
   const event=new Event('beforeinstallprompt',{cancelable:true});
   const result={outcome};
   event.prompt=async()=>{window.promptCalls++;if(outcome==='error')throw Error('expired');return result;};
   event.userChoice=Promise.resolve(result);
   return !window.dispatchEvent(event);
  };
 },standalone);
 const page=await context.newPage();
 page.setDefaultTimeout(7500);
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/');
 await page.locator('body[data-ready=true]').waitFor();
 return page;
}
const mobile={...devices['Pixel 5'],viewport:{width:360,height:740}};
const shot=(page,name)=>page.screenshot({scale:'css',path:'test-results/portway-'+name+'-'+engine.name()+'.png'});
try{
 const page=await launch(mobile);
 assert.equal(await page.title(),'PortWay · Zeebrugge Parking');
 assert.equal(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content'),'PortWay');
 const credit=page.locator('#site-credit a');
 assert.equal(await credit.getAttribute('target'),'_blank');
 assert.match(await credit.getAttribute('rel'),/noopener/);
 assert.equal(await credit.getAttribute('href'),'https://cyghost.com/');
 assert.match(await credit.innerText(),/Created by\s*CyGhost/i);
 assert.ok(await credit.locator('img').evaluate(i=>i.complete&&i.naturalWidth>0));
 await page.locator('#install-app').waitFor();
 assert.match(await page.locator('#shortcut-offer').innerText(),/Home Screen/i);
 for(const [width,height] of [[320,568],[390,844],[844,390],[360,740]]){
  await page.setViewportSize({width,height});
  await page.waitForFunction(()=>document.querySelector('#map').getBoundingClientRect().width===innerWidth);
  const layout=await page.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const card=box('#shortcut-offer'),footer=box('#site-credit'),map=box('#map'),link=box('#site-credit a');
    return {overflow:document.documentElement.scrollWidth>innerWidth,clear:map.bottom<=footer.top+1&&footer.bottom<=innerHeight+1,visible:document.elementFromPoint(link.x+link.width/2,link.y+link.height/2)?.closest('a')?.href,
     roomy:!card.width||card.right<=innerWidth&&card.bottom<=map.bottom-14&&card.top>box('#search-form').bottom};
  });
  assert.equal(layout.overflow,false);assert.equal(layout.clear,true);assert.equal(layout.visible,'https://cyghost.com/');assert.equal(layout.roomy,true);
 }
 await shot(page,'android');
 await page.locator('#install-app').click();
 const guide=page.locator('#shortcut-dialog[open]');
 assert.match(await guide.innerText(),/Add to Home Screen/i);
 assert.match(await guide.innerText(),/Create shortcut/i);
 assert.equal(await page.evaluate(()=>window.promptCalls),0);
 await shot(page,'android-guide');
 await page.locator('#close-shortcut').click();
 await page.locator('#dismiss-install').click();
 await page.reload();await page.locator('body[data-ready=true]').waitFor();
 assert.equal(await page.locator('#install-app').isVisible(),false);
 await page.locator('#settings-button').click();
 await page.locator('#install').click();await guide.waitFor();
 assert.equal(await page.evaluate(()=>window.offer('dismissed')),true);
 assert.equal(await page.evaluate(()=>window.promptCalls),0);
 await page.locator('#browser-install').click();
 await page.waitForFunction(()=>window.promptCalls===1&&document.getElementById('browser-install').hidden);
 assert.ok(await guide.isVisible());
 await page.evaluate(()=>window.offer('error'));
 await page.locator('#browser-install').click();await guide.waitFor();
 assert.match(await guide.innerText(),/Create shortcut/i);
 await page.evaluate(()=>window.offer());
 await page.locator('#browser-install').click();
 await guide.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>window.promptCalls),3);
 await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
 assert.equal(await page.locator('#install').isVisible(),false);
 await page.context().close();

 const ios=await launch(devices['iPhone 13']);
 await ios.locator('#install-app').click();
 const instructions=await ios.locator('#shortcut-dialog').innerText();
 for(const pattern of [/Safari/,/Share/,/Add to Home Screen/,/Add\b/])assert.match(instructions,pattern);
 await shot(ios,'ios-guide');
 await ios.keyboard.press('Escape');
 await ios.locator('#shortcut-dialog').waitFor({state:'hidden'});
 await ios.locator('#destination').fill('H61');
 assert.equal(await ios.locator('#shortcut-offer').isVisible(),false);
 await ios.locator('.find-button').click();
 await ios.locator('.destination-code').waitFor();
 await ios.locator('#install-compact').click();
 await ios.locator('#close-shortcut').click();
 assert.equal(await ios.locator('.destination-code').innerText(),'H61');
 await ios.locator('#route-button').click();
 await ios.locator('.road-route').waitFor();
 assert.equal(await ios.locator('#shortcut-offer').isVisible(),false);
 assert.equal(await ios.locator('#install-compact').isVisible(),false);
 await ios.context().close();

 const standalone=await launch(devices['iPhone 13'],true);
 await standalone.evaluate(()=>window.offer());
 assert.equal(await standalone.locator('#install-app').isVisible(),false);
 await standalone.locator('#settings-button').click();
 assert.equal(await standalone.locator('#install').isVisible(),false);
 assert.ok(await standalone.locator('#site-credit a').isVisible());
 await standalone.context().close();

 const direct=await launch(mobile);
 await direct.goto(base+'/?map=south&parking=HC1');
 await direct.locator('.destination-code').waitFor();
 await direct.locator('#install-compact').click();
 assert.match(await direct.locator('#shortcut-dialog').innerText(),/Create shortcut/);
 await direct.locator('#finish-shortcut').click();
 assert.equal(await direct.locator('.destination-code').innerText(),'HC1');
 assert.equal(await direct.locator('#install-compact').isVisible(),false);
 await direct.context().close();

 const desktop=await launch({viewport:{width:1280,height:800}});
 await desktop.locator('#install-app').click();
 assert.match(await desktop.locator('#shortcut-dialog').innerText(),/desktop|Dock/i);
 await desktop.locator('#close-shortcut').click();
 if(engine===chromium){
  await desktop.waitForFunction(()=>navigator.serviceWorker.controller&&document.getElementById('offline-status').textContent==='Maps saved offline');
  await desktop.context().setOffline(true);await desktop.reload();await desktop.locator('body[data-ready=true]').waitFor();
  assert.ok(await desktop.locator('#site-credit img').evaluate(i=>i.complete&&i.naturalWidth>0));
  await desktop.locator('#install-app').click();
  assert.ok(await desktop.locator('#shortcut-dialog').isVisible());
 }
 // An old active worker can satisfy ready while the replacement downloads.
 const upgrading=await browser.newPage();
 await upgrading.addInitScript(()=>{
   const workers=Object.assign(new EventTarget(),{
     ready:Promise.resolve(),register:async()=>{},controller:{postMessage(){window.checkedPrevious=true;}}
   });
   Object.defineProperty(navigator,'serviceWorker',{value:workers,configurable:true});
   window.activatePortWay=()=>{
     workers.controller={postMessage(message){
       if(message==='portway:check-offline'){
         const event=new Event('message');
         Object.assign(event,{source:this,data:'portway:offline-ready'});
         workers.dispatchEvent(event);
       }
     }};
     workers.dispatchEvent(new Event('controllerchange'));
   };
 });
 await upgrading.goto(base+'/');
 await upgrading.waitForFunction(()=>window.checkedPrevious);
 assert.match(await upgrading.locator('#offline-status').innerText(),/Preparing/);
 await upgrading.evaluate(()=>window.activatePortWay());
 assert.equal(await upgrading.locator('#offline-status').innerText(),'Maps saved offline');
 await upgrading.close();
 assert.deepEqual(errors,[]);
 console.log('PASS '+engine.name()+' PortWay shortcut prompts, browser confirmations, Android and iPhone help, desktop, credits, standalone and navigation');
}finally{await browser.close();}
