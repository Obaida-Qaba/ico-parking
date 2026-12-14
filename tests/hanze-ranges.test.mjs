import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchParkings} from '../public/core.mjs';
import {resolveDestination,isAreaApproach} from '../public/destinations.mjs';
import {buildGraph,distanceMetres,routeRoads} from '../public/navigation.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../public/'+name,import.meta.url)));
const {maps}=read('data.json'),catalogue=read('destinations.json'),graph=buildGraph(read('roads.json'));
const pos=p=>[p.lat,p.lon];
test('the K504 MAX 5ton sign cannot be searched or routed as a parking',()=>{
 assert.equal(searchParkings(maps,'MAX').length,0);
 assert.equal(catalogue.destinations['south:MAX'],undefined);
 assert.ok(catalogue.destinations['south:BWF']);
});
test('the three printed ranges resolve to distinct perimeter junctions without manufactured numbered bays',()=>{
 for(const [names,node] of [['DRT001 DRT002','6988020134'],['DRT003 DRT004 DRT005 DRT006','6988001053'],['ALD1 ALD2 ALD3 ALD4 ALD5 ALD6 ALD7','2494477588']]){
  for(const name of names.split(' ')){
   const hits=searchParkings(maps,'Hanze '+name.replace('DRT00','DRT')+' line 23').filter(m=>m.exactMatch);
   assert.equal(hits.length,1,name);
   const pin=resolveDestination(hits[0],{},catalogue);
   assert.equal(hits[0].parking.code,name);
   assert.ok(isAreaApproach(pin),name);
   assert.deepEqual(pos(pin),graph.nodes.get(node));
   assert.deepEqual(pos(pin.labelPosition),pos(pin));
   assert.equal(pin.exactLine,false);
   assert.equal(pin.individualParkingVerified,false);
   assert.ok(routeRoads(graph,pos(catalogue.destinations['south:H61']),pos(pin)).available);
  }
 }
 for(const code of ['ALD8','DRT007'])assert.equal(searchParkings(maps,code).length,0);
});
test('H61 lies between H16 and H71 beyond the same cross-street as H62 and H63',()=>{
 const get=code=>catalogue.destinations['south:'+code];
 const h=get('H61'),other=get('H70'),row=['H16','H61','H71'].map(code=>pos(get(code).labelPosition));
 assert.ok(distanceMetres(row[0],row[1])>110);
 assert.ok(distanceMetres(row[1],row[2])>95);
 assert.ok(distanceMetres(row[0],row[1])+distanceMetres(row[1],row[2])-distanceMetres(row[0],row[2])<2);
 assert.ok(distanceMetres(pos(h),row[1])>25&&distanceMetres(pos(h),row[1])<40);
 assert.ok(distanceMetres(row[1],pos(get('H62').labelPosition))<80);
 assert.deepEqual(h.roadSegment,['6988001032','6988020156']);
 assert.equal(h.roadWay,'746744831');
 assert.deepEqual(pos(other),graph.nodes.get('6988020151'));
 assert.ok(other.precision==='area-approach-only');
});
test('new H80–H85 stop at the reviewed H60/H71–73 boundary, never on a projected spot in earthworks',()=>{
 for(const [code,node] of [['H80','6988001032'],['H81','6988001032'],['H82','6988020157'],['H83','6988020157'],['H84','6988020161'],['H85','6988020161']]){
  const pin=catalogue.destinations['south:'+code];
  assert.equal(pin.roadWay,'746744790');assert.equal(pin.precision,'area-approach-only');
  assert.equal(pin.individualParkingVerified,false);
  assert.deepEqual(pos(pin),graph.nodes.get(node));
  assert.deepEqual(pos(pin.labelPosition),pos(pin));
  assert.ok(routeRoads(graph,pos(catalogue.destinations['south:H61']),pos(pin)).available);
 }
});

test('west bank work areas use established boundary roads, avoiding markers inside active works',()=>{
 for(const [code,node] of [['H50','12487520950'],['H53','12487520950'],['H54','6988020120']]){
  const pin=catalogue.destinations['south:'+code];
  assert.equal(pin.roadWay,'1349890056');assert.equal(pin.precision,'area-approach-only');
  assert.deepEqual(pos(pin),graph.nodes.get(node));
  assert.deepEqual(pos(pin.labelPosition),pos(pin));
  assert.ok(routeRoads(graph,pos(catalogue.destinations['south:H61']),pos(pin)).available);
 }
});
