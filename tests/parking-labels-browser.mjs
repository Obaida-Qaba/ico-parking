import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {observeMap} from './observe-map.mjs';

mkdirSync('test-results',{recursive:true});
const catalogue=JSON.parse(readFileSync('public/destinations.json','utf8'));
const posCatalogue={destinations:{'south:POS':catalogue.destinations['south:POS']}};
assert.ok(posCatalogue.destinations['south:POS']?.chooseApproach,'published catalogue includes explicit POS choices');
const hc1=catalogue.destinations['south:HC1'],gc1=catalogue.destinations['south:GC1'];
const base=(process.env.PORTWAY_BASE_URL||'http://127.0.0.1:4173').replace(/\/$/,'');
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await observeMap(context,'__parkingMap');
await context.addInitScript(()=>{
 window.__gpsStarts=0;window.__gpsStops=0;
 navigator.geolocation.watchPosition=ok=>{
  window.__gpsStarts++;window.__sendParkingFix=ok;
  ok({timestamp:Date.now(),coords:{latitude:51.3019,longitude:3.2270544,accuracy:3,heading:90,speed:2}});return 21;
 };
 navigator.geolocation.clearWatch=()=>window.__gpsStops++;
 Object.defineProperty(Element.prototype,'requestFullscreen',{configurable:true,value:()=>Promise.reject(new DOMException('Use mobile fallback','NotAllowedError'))});
});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const noGroups=async p=>assert.equal(await p.locator('.parking-cluster,.parking-cluster-button,.parking-group-popup,.parking-group-item,[data-parking-codes]').count(),0);
const boxes=async p=>p.locator('.nearby-parking button').evaluateAll(elements=>elements.map(el=>{
 const b=el.getBoundingClientRect();let angle=0;
 for(let current=el;current&&current!==document.body;current=current.parentElement){const transform=getComputedStyle(current).transform;if(transform!=='none'){const m=new DOMMatrixReadOnly(transform);angle+=Math.atan2(m.b,m.a)*180/Math.PI;}}
 return {code:el.textContent,x:b.x,y:b.y,w:b.width,h:b.height,angle:((angle+540)%360)-180};
}));
const assertReadable=async p=>{
 const labels=await boxes(p);
 assert.ok(labels.length>1);
 for(const b of labels){
  assert.ok(Math.abs(b.angle)<1,'parking text remains upright');
  assert.match(b.code,/^[A-Z0-9]+$/,'individual code only');
  assert.ok(b.x>=0&&b.x+b.w<=390&&b.y>=0&&b.y+b.h<=844,'no clipped labels '+JSON.stringify(b));
 }
 for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){
  const a=labels[i],b=labels[j];assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,'parking labels do not overlap '+JSON.stringify([a,b]));
 }
 await noGroups(p);
 return labels;
};
try{
 const fixture=await context.newPage();
 fixture.on('pageerror',e=>errors.push(e.message));
 const fixtureUrl=new URL('__parking-labels-fixture',base+'/').href;
 await fixture.route(fixtureUrl,route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${new URL('vendor/leaflet.css',base+'/').href}"><style>html,body,#fixture-map{margin:0;width:100%;height:100%}</style><div id="fixture-map"></div><script src="${new URL('vendor/leaflet.js',base+'/').href}"></script>`}));
 await fixture.goto(fixtureUrl);
 const mount=async(catalogue,zoom)=>fixture.evaluate(async({catalogue,moduleUrl,zoom})=>{
  const {createParkingLabels}=await import(moduleUrl);
  window.__posMap?.remove();
  window.__posMap=L.map('fixture-map',{zoomControl:false}).setView([51.304,3.221],zoom);
  window.__selected=[];window.__mapClicks=0;
  window.__posMap.on('click',()=>window.__mapClicks++);
  window.__posLabels=createParkingLabels(window.__posMap,catalogue,hit=>window.__selected.push(hit));
  window.__posLabels.update();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 },{catalogue,moduleUrl:new URL('parking-labels.mjs',base+'/').href,zoom});
 await mount(posCatalogue,11);
 await noGroups(fixture);
 await mount(posCatalogue,17);
 const posNames=['POS · Near GE2','POS · Near EE1 / DE1'];
 const represented=await fixture.locator('.nearby-parking').evaluateAll(labels=>labels.map(el=>el.dataset.parkingName));
 assert.deepEqual(represented.sort(),[...posNames].sort(),'both POS compounds have individual descriptive labels');
 await assertReadable(fixture);
 for(const name of posNames){
  const button=fixture.locator('.nearby-parking[data-parking-name="'+name+'"] button');
  assert.ok((await button.getAttribute('aria-label')).includes(name),'button name identifies '+name);
  await button.tap();
 }
 assert.deepEqual(await fixture.evaluate(()=>window.__selected),['ge2','ee1-de1'].map(approach=>({mapId:'south',code:'POS',approach})));
 assert.equal(await fixture.evaluate(()=>window.__mapClicks),0,'clicks do not also select a map point');
 await noGroups(fixture);
 await fixture.evaluate(catalogue=>{
  const points=catalogue.destinations['south:POS'].approaches.map(a=>a.labelPosition);
  window.__posMap.fitBounds(points.map(p=>[p.lat,p.lon]),{padding:[60,60],maxZoom:17,animate:false});
  window.__posLabels.update({activeKey:'south:POS@ge2'});
 },posCatalogue);
 await fixture.waitForTimeout(120);
 assert.equal(await fixture.locator('.nearby-parking[data-parking-name="POS · Near GE2"]').count(),0,'only the selected POS approach is excluded');
 assert.equal(await fixture.locator('.nearby-parking[data-parking-name="POS · Near EE1 / DE1"]').count(),1,'other POS compound remains labelled');
 await fixture.evaluate(catalogue=>{
  const p=catalogue.destinations['south:POS'].approaches.find(a=>a.id==='ee1-de1').labelPosition;
  window.__posLabels.update({activeKey:'south:POS@ge2',saved:{'south:POS@ee1-de1:parking':{lat:p.lat+.0001,lon:p.lon}}});
 },posCatalogue);
 await fixture.waitForTimeout(120);
 const savedPOS=fixture.locator('.nearby-parking[data-parking-name="POS · Near EE1 / DE1"]');
 assert.equal(await savedPOS.getAttribute('data-parking'),'POS','saved approach key keeps the printed code');
 assert.equal(await savedPOS.innerText(),'POS','saved approach suffix is absent from visible code text');
 assert.equal(await savedPOS.getAttribute('title'),'POS · Near EE1 / DE1 · parking','saved approach keeps its matching descriptive name');
 const gate={lat:51.30382,lon:3.22079},anchor={lat:51.304,lon:3.221};
 const sample={destinations:{
  'toyota:Y02':{...gate,labelPosition:gate,rowPosition:{...anchor,precision:'estimated-row'}},
  'toyota:Y04':{...gate,labelPosition:gate,rowPosition:{...anchor,lat:anchor.lat+.000025,precision:'estimated-row'}},
  'toyota:Y06':{...gate,labelPosition:gate,rowPosition:{...anchor,lat:anchor.lat-.000025,precision:'estimated-row'}},
  'south:CH2':{...gate},'south:CH3':{...gate},
  'bastenaken:BDR':{lat:51.3042,lon:3.2211},'south:BDR':{lat:51.30425,lon:3.2208},
 }};
 await mount(sample,19);
 const initial=await assertReadable(fixture);
 assert.equal(initial.length,7,'short leader lines separate crowded codes, independent rows and both BDR sites');
 const row=fixture.locator('.nearby-parking[data-parking="Y02"]');
 const geo=async()=>fixture.evaluate(()=>{let points={};window.__posMap.eachLayer(layer=>{
  const el=layer.getElement?.();if(el?.dataset.parking?.startsWith('Y')){const {lat,lng}=layer.getLatLng();points[el.dataset.parking]=[lat,lng];}
 });return points;});
 for(const code of ['Y02','Y04','Y06']){
  const p=sample.destinations['toyota:'+code].rowPosition;
  assert.deepEqual((await geo())[code],[p.lat,p.lon],'row '+code+' stays geographically anchored');
 }
 assert.ok(await fixture.locator('.nearby-parking[data-parking^="Y"] svg.parking-leader:visible').count()>=1);
 const inset=await fixture.locator('svg.parking-leader:visible path').evaluateAll(lines=>lines.map(line=>{
   const end=line.getPointAtLength(line.getTotalLength()).matrixTransform(line.getScreenCTM());
   const box=line.closest('.nearby-parking').querySelector('button').getBoundingClientRect();
   return Math.min(end.x-box.left,box.right-end.x,end.y-box.top,box.bottom-end.y);
 }));
 assert.ok(inset.length&&inset.every(distance=>Math.abs(distance)<1),'each leader ends at the badge edge');
 assert.match(await row.locator('button').getAttribute('aria-label'),/estimated row/i);
 for(const code of ['CH2','CH3'])assert.match(await fixture.locator('.nearby-parking[data-parking="'+code+'"] button').getAttribute('aria-label'),/shared entrance/i);
 await fixture.locator('.nearby-parking[data-parking="BDR"][data-map-id="bastenaken"] button').tap();
 await row.locator('button').tap();
 assert.deepEqual(await fixture.evaluate(()=>window.__selected.map(({mapId,code})=>[mapId,code])),[['bastenaken','BDR'],['toyota','Y02']]);
 const saved={lat:51.3043,lon:3.221};
 await fixture.evaluate(saved=>window.__posLabels.update({activeKey:'bastenaken:BDR',saved:{'toyota:Y02:parking':saved}}),saved);
 await fixture.waitForTimeout(100);
 assert.deepEqual((await geo()).Y02,[saved.lat,saved.lon],'a personal measurement overrides an estimated row');
 assert.doesNotMatch(await row.locator('button').getAttribute('aria-label'),/estimated row/i);
 assert.equal(await fixture.locator('.nearby-parking[data-parking="BDR"]').count(),1);
 assert.equal(await fixture.locator('.nearby-parking[data-parking="BDR"]').getAttribute('data-map-id'),'south');
 await fixture.evaluate(()=>{
  const badge=document.querySelector('[data-parking="Y04"] button').getBoundingClientRect();
  const entry=document.createElement('div'),text=document.createElement('span');
  entry.className='row-entry';text.textContent='Entry';
  Object.assign(text.style,{position:'fixed',left:badge.left+'px',top:badge.top+'px',width:badge.width+'px',height:badge.height+'px'});
  entry.append(text);document.body.append(entry);
  window.__posLabels.update({activeKey:'toyota:Y02'});
 });
 await fixture.waitForTimeout(100);
 const entry=await fixture.locator('.row-entry span').boundingBox();
 for(const b of await boxes(fixture))assert.ok(b.x+b.w<=entry.x||b.x>=entry.x+entry.width||b.y+b.h<=entry.y||b.y>=entry.y+entry.height,'the entry label stays clear');
 await fixture.close();
 await page.goto(base+'/?map=south&parking=HC1');
 await page.locator('.destination-code').waitFor();
 await page.locator('#route-button').click();
 await page.locator('.road-route').waitFor();
 await page.waitForTimeout(500);
 assert.ok(await page.locator('.nearby-parking').count()>1,'other parking labels are drawn while HC1 navigation is active');
 assert.equal(await page.locator('.nearby-parking[data-parking="HC1"]').count(),0,'destination has one distinct label');
 await page.evaluate(({a,b})=>{const m=window.__parkingMap;m.fire('dragstart');m.stopHeadingUp();m.setBearing(0);m.fitBounds([[a.lat,a.lon],[b.lat,b.lon]],{padding:[60,60],maxZoom:18,animate:false});},{a:hc1,b:gc1});
 await page.waitForTimeout(100);
 const nearby=page.locator('.nearby-parking[data-parking="GC1"]');
 assert.ok(await nearby.isVisible(),'GC1 is visible beside HC1');
 const gc1Box=await nearby.locator('button').boundingBox();
 await page.touchscreen.tap(gc1Box.x+gc1Box.width/2,gc1Box.y+gc1Box.height/2);
 assert.equal(await page.locator('#navigation-destination').innerText(),'HC1','tapping a nearby code cannot switch an active route');
 await assertReadable(page);
 await page.screenshot({path:'test-results/mobile-nearby-parking-labels.png',fullPage:true});
 await page.evaluate(()=>window.__parkingMap.setBearing(270));
 await page.waitForTimeout(100);await assertReadable(page);
 await page.locator('#map-fullscreen').click();
 assert.ok(await page.locator('.nearby-parking').count()>1,'labels remain in fullscreen');
 await page.evaluate(()=>window.__sendParkingFix({timestamp:Date.now(),coords:{latitude:51.30191,longitude:3.22705,accuracy:3,heading:180,speed:2}}));
 assert.equal(await page.locator('#navigation-destination').innerText(),'HC1');
 assert.equal(await page.locator('.road-route').count(),1);
 assert.ok(await page.locator('.nearby-parking').count()>1,'GPS redraw keeps other parking labels');
 assert.equal(await page.evaluate(()=>window.__gpsStarts),1);
 assert.equal(await page.evaluate(()=>window.__gpsStops),0);
 await page.evaluate(()=>{
  const m=window.__parkingMap;m.fire('dragstart');m.stopHeadingUp();
  window.__sendParkingFix({timestamp:Date.now(),coords:{latitude:51.3071,longitude:3.2215,accuracy:3,heading:333,speed:2}});
  m.setBearing(27);m.setView([51.3071,3.2215],16,{animate:false});
 });
 await page.waitForTimeout(150);
 const overview=await assertReadable(page);
 assert.ok(overview.length>=4,'VPC overview includes multiple separately readable parking codes');
 assert.ok(overview.reduce((sum,b)=>sum+b.w*b.h,0)<390*844*.14,'overview leaves room for the roads');
 await page.screenshot({path:'test-results/mobile-parking-codes-overview.png',fullPage:true});
 const writes=await page.evaluate(async()=>{
  let count=0;const observer=new MutationObserver(records=>count+=records.length);
  for(const el of document.querySelectorAll('.nearby-parking'))observer.observe(el,{attributes:true,attributeFilter:['hidden']});
  for(let i=0;i<100;i++)window.__parkingMap.fire('rotate');
  await new Promise(resolve=>setTimeout(resolve,120));observer.disconnect();return count;
 });
 assert.ok(writes<40,'unchanged rotation events do not repeatedly rewrite every label visibility attribute');
 await page.screenshot({path:'test-results/mobile-parking-codes-rotated.png',fullPage:true});
 await context.setOffline(true);await page.reload();
 await page.locator('.destination-code').waitFor();await page.locator('#route-button').click();
 await page.locator('.road-route').waitFor();
 assert.ok(await page.locator('.nearby-parking').count()>1,'nearby labels also work offline');
 assert.deepEqual(errors,[]);
 console.log('PASS individual parking buttons, shared entrances, per-row anchors, distinct destination, GC1 visible, upright spaced labels, rotation, GPS redraw, fullscreen and offline');
}finally{await browser.close();}
