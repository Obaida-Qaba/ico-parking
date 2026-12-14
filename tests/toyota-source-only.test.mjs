import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchParkings} from '../public/core.mjs';
import {resolveDestination,isAreaApproach,isAreaEntry,destinationEvidenceGap} from '../public/destinations.mjs';

const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));
const atlas=read('../public/data.json'),catalogue=read('../public/destinations.json');
const toyota=atlas.maps.find(map=>map.id==='toyota');

test('all 167 historical Toyota codes resolve to reviewed shared areas without projected parking or line positions',()=>{
 assert.equal(toyota.parkings.length,167);
 assert.deepEqual(catalogue.coverageAudit.toyota,{total:167,routable:167,missing:[]});
 for(const parking of toyota.parkings){
  const code=parking.code,key='toyota:'+code;
  const hit=searchParkings(atlas.maps,code,'toyota').find(item=>item.map.id==='toyota'&&item.parking.code===code);
  assert.ok(hit,key+' searchable by its exact printed code');
  const pin=resolveDestination({...hit,line:'15'},{},catalogue);
  assert.ok(isAreaApproach(pin)||isAreaEntry(pin),key+' area-level route');
  assert.equal(pin.individualParkingVerified,false);assert.equal(pin.historical,true);
  assert.equal(pin.exactLine,false);assert.equal(pin.lineExact,false);
  assert.deepEqual([pin.labelPosition.lat,pin.labelPosition.lon],[pin.lat,pin.lon]);
  assert.equal(catalogue.labels?.[key],undefined,key+' has no alternative GPS label');
  assert.equal(destinationEvidenceGap(hit,catalogue),null);
  if(/^[AHIJPWX]/.test(code))assert.equal(pin.method,'multi-epoch-source-topology-road-approach');
 }
});

test('Toyota area approaches preserve independently measured parking and line refinements',()=>{
 const parkingPin={lat:51.3019547,lon:3.2428032,method:'gps',accuracy:3};
 for(const [code,line] of [['I01','12'],['H01',null],['J01','15']]){
  const parking=toyota.parkings.find(item=>item.code===code),hit={map:toyota,parking,line};
  assert.ok(isAreaApproach(resolveDestination(hit,{},catalogue)),code+' starts at the shared area approach');
  const measured=resolveDestination(hit,{['toyota:'+code+':parking']:parkingPin},catalogue);
  assert.equal(measured.automatic,false);assert.equal(measured.exactLine,false);
  assert.deepEqual([measured.lat,measured.lon],[parkingPin.lat,parkingPin.lon]);
  if(line){
   const exactPin={...parkingPin,lon:3.2429};
   const exact=resolveDestination(hit,{['toyota:'+code+':parking']:parkingPin,['toyota:'+code+':'+line]:exactPin},catalogue);
   assert.equal(exact.automatic,false);assert.equal(exact.exactLine,true);
   assert.deepEqual([exact.lat,exact.lon],[exactPin.lat,exactPin.lon]);
  }
 }
});
