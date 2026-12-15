import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {observeMap} from './observe-map.mjs';
import {staffParkings} from '../public/staff-parking.mjs';

const base=(process.env.PORTWAY_BASE_URL||'http://127.0.0.1:4173').replace(/\/$/,'');
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
await observeMap(context);
await context.addInitScript(()=>{
  navigator.geolocation.watchPosition=ok=>{
    window.sendFix=(latitude,longitude)=>ok({timestamp:Date.now(),coords:{latitude,longitude,accuracy:3,speed:0}});
    window.sendFix(51.30217,3.22683);
    return 17;
  };
  navigator.geolocation.clearWatch=()=>{};
  navigator.share=async data=>{window.shared=data;};
});
const page=await context.newPage(),errors=[];
page.on('pageerror',error=>errors.push(error.message));
page.setDefaultTimeout(7500);
const input=page.locator('#destination'),go=page.locator('.find-button');
const results=page.locator('#result-list [data-staff]');
async function search(query){
  await input.fill(query);
  await go.click();
}
async function checkPlace(place){
  const {id,name,lat,lon}=place;
  assert.equal(await page.locator('.staff-name').innerText(),name);
  assert.equal(new URL(page.url()).search,'?staff='+id);
  assert.equal(await page.locator('.gps-target,.road-route,#route-button').count(),0);
  assert.equal(await page.locator('.staff-pin').count(),1);
  const marker=await page.evaluate(()=>{
    let coords;
    window.__map.eachLayer(layer=>{
      if(layer.getElement?.()?.classList.contains('staff-pin')){
        const point=layer.getLatLng();coords=[point.lat,point.lng];
      }
    });
    return coords;
  });
  assert.deepEqual(marker,[lat,lon],name+' marker');
  const pin=await page.locator('.staff-pin span').boundingBox();
  const card=await page.locator('#destination-card').boundingBox();
  assert.ok(pin && pin.x>=0 && pin.x+pin.width<=360 && pin.y>0 && pin.y+pin.height<card.y,name+' visible on mobile');
  const directions=page.locator('.staff-directions');
  assert.ok(await directions.isVisible());
  const link=new URL(await directions.getAttribute('href'));
  assert.equal(link.origin+link.pathname,'https://www.google.com/maps/dir/');
  assert.deepEqual(Object.fromEntries(link.searchParams),{
    api:'1',destination:lat+','+lon,travelmode:'driving',dir_action:'navigate'
  },name+' directions');
}
try{
  await page.goto(base);
  await page.locator('body[data-ready=true]').waitFor();
  await input.focus();await page.locator('#staff-browse').click();
  assert.equal(await results.count(),staffParkings.length);
  assert.equal(await page.locator('#result-list [data-staff="ndq"]').count(),1);
  await page.locator('#result-list [data-staff="po"]').click();
  await checkPlace(staffParkings.find(place=>place.id==='po'));
  for(const [query,count] of [['ICO',3],['CLdN',3],['WWL',3],['Toyota',2],['Canada kaai',2]]){
    await search(query);
    assert.equal(await results.count(),count,query);
    assert.ok(await page.locator('#result-list').isVisible());
  }
  for(const prefix of ['HA','IC','CL']){
    await search(prefix);
    assert.ok(await results.count()>0);
    assert.ok(await page.locator('#result-list [data-terminal]').count()>0);
  }
  for(const place of staffParkings){
    await search(place.name);
    await checkPlace(place);
  }
  for(const [name,id] of [['CSP','csp-cosco'],['COSCO','csp-cosco'],['Albert 2','cldn-albert-ii-dok'],['PO','po']]){
    await search(name);
    await checkPlace(staffParkings.find(place=>place.id===id));
  }
  await search('POS');
  assert.equal(await results.count(),0);
  const posChoices=page.locator('#result-list [data-terminal]').filter({hasText:'POS'});
  assert.equal(await posChoices.count(),2);
  await posChoices.filter({hasText:'Near GE2'}).click();
  assert.equal(await page.locator('.destination-code').innerText(),'POS');
  assert.equal(await page.locator('.staff-pin,.staff-directions').count(),0);
  await search('ICO Toyota');
  const shared=staffParkings.find(place=>place.id==='ico-hanze-toyota');
  await checkPlace(shared);
  const fix=()=>page.evaluate(()=>window.sendFix(51.326,3.213));
  await fix();await checkPlace(shared);
  await page.locator('#share-button').click();
  assert.equal(await page.evaluate(()=>window.shared.url),base+'/?staff='+shared.id);
  await page.locator('#clear-destination').click();
  assert.equal(await page.locator('.staff-pin').count(),0);
  assert.equal(new URL(page.url()).search,'');
  await input.focus();
  await page.locator('#recent-list [data-staff="ico-hanze-toyota"]').click();
  await checkPlace(shared);
  await search('H61 line 15');
  assert.equal(await page.locator('.destination-code').innerText(),'H61');
  assert.equal(await page.locator('.staff-pin,.staff-directions').count(),0);
  await page.locator('#route-button').waitFor();
  await input.fill('Canada kaai');
  await page.locator('#result-list [data-staff="wwl-canadakaai"]').click();
  const wwl=staffParkings.find(place=>place.id==='wwl-canadakaai');
  await checkPlace(wwl);
  await page.waitForFunction(()=>navigator.serviceWorker.controller&&document.getElementById('offline-status').textContent==='Maps saved offline');
  await context.setOffline(true);
  await page.goto(base+'/?staff='+shared.id);
  await page.locator('body[data-ready=true]').waitFor();
  await fix();await checkPlace(shared);
  await search('WWL Canada kaai');await checkPlace(wwl);
  assert.deepEqual(errors,[]);
  console.log('PASS all '+staffParkings.length+' staff parking pins and driving links, company search, GPS preview, mobile, code switching, recents and offline shared links');
}finally{await browser.close();}
