import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveDestination,destinationChoices} from '../public/destinations.mjs';
const catalogue=JSON.parse(readFileSync(new URL('../public/destinations.json',import.meta.url)));
const atlas=JSON.parse(readFileSync(new URL('../public/data.json',import.meta.url)));
test('historical Toyota tank-yard extrapolations stay rejected even with an independent inside-fence area approach',()=>{
 const exclusions=JSON.parse(readFileSync(new URL('../scripts/destination-evidence-exclusions.json',import.meta.url)));
 const map=atlas.maps.find(m=>m.id==='toyota');
 const rejected=['A05','A06','A07','A08','A09','A01PPO','P04','P05'];
 assert.deepEqual(Object.keys(exclusions.excludedAutomaticDestinations).sort(),rejected.map(c=>'toyota:'+c).sort());
 for(const code of rejected){
  const parking=map.parkings.find(p=>p.code===code),pin=resolveDestination({map,parking},{},catalogue);
  assert.ok(parking,'the source reference stays searchable');
  assert.match(exclusions.excludedAutomaticDestinations['toyota:'+code].reason,/Fluxys/);
  assert.equal(pin.method,'multi-epoch-source-topology-road-approach');
  assert.equal(pin.precision,'area-approach-only');assert.equal(pin.individualParkingVerified,false);
  const position=code.startsWith('A')?[51.3044111,3.2367224]:[51.3041032,3.2433562];
  assert.deepEqual([pin.lat,pin.lon],position);
  assert.deepEqual([pin.labelPosition.lat,pin.labelPosition.lon],position);
  assert.notEqual(pin.arrivalNode,'6847391526');
  assert.equal(pin.matchModelPoint,undefined);
 }
});
test('current fitted C-row and H61 metadata retain the actual source glyph separately from fitting controls',()=>{
 const map=atlas.maps.find(m=>m.id==='south');
 for(const code of ['IC3','JC3','KC3','LC3','H61']){
  const parking=map.parkings.find(p=>p.code===code),pin=catalogue.destinations['south:'+code];
  assert.ok(Math.hypot(pin.sourcePoint[0]-parking.x/3,pin.sourcePoint[1]-parking.y/3)<.02,code+' actual source position');
  assert.ok(pin.matchModelPoint,code+' keeps the fitting control without calling it a source glyph');
 }
});
test('older POS source focus uses the older plan ordering of its repeated labels',()=>{
 const map=atlas.maps.find(m=>m.id==='bastenaken'),parking=map.parkings.find(p=>p.code==='POS');
 const choices=destinationChoices({map,parking},catalogue);
 assert.deepEqual(choices.find(h=>h.approach==='ge2').approachSourceIndices,[0]);
 assert.deepEqual(choices.find(h=>h.approach==='ee1-de1').approachSourceIndices,[1,2]);
});
