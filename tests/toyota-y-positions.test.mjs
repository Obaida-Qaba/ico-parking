import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {buildGraph,nearestRoad,routeRoads} from '../public/navigation.mjs';
import {isAreaEntry,resolveDestination} from '../public/destinations.mjs';

const cwd=new URL('../',import.meta.url);
const read=file=>JSON.parse(readFileSync(new URL('../public/'+file,import.meta.url)));
const atlas=read('data.json'),roads=read('roads.json'),toyota=atlas.maps.find(m=>m.id==='toyota');
const run=(...args)=>JSON.parse(execFileSync('python',args,{cwd,encoding:'utf8',maxBuffer:4e6}));
const published=read('destinations.json').destinations;
const built=run('scripts/build_toyota_area_destinations.py','--stdout');
const codes=['Y02','Y04','Y06','Y08','Y10','Y12','Y14','Y16','Y18','Y20','Y22','Y24','Y26','Y28','Y30','Y32','Y34','Y35','Y36','Y37','Y38'];
const pin=code=>built.destinations['toyota:'+code];
const entrance=[51.3019547,3.2428032];
const distance=([lat,lon],[y,x])=>Math.hypot((lat-y)*111320,(lon-x)*69800);

test('the 21 printed Y codes have distinct estimated row labels with independently observed strip axes',()=>{
 const source=toyota.parkings.filter(p=>p.code.startsWith('Y')).sort((a,b)=>a.x-b.x);
 assert.deepEqual(source.map(p=>p.code),codes);
 assert.equal(pin('Y01'),undefined);
 const labels=codes.map(code=>pin(code).rowPosition);
 assert.equal(labels.filter(Boolean).length,21);
 assert.equal(new Set(labels.map(p=>p.lat+','+p.lon)).size,21);
 for(const [i,row] of labels.entries()){
  assert.deepEqual(published['toyota:'+codes[i]].rowPosition,row);
  assert.equal(row.precision,'estimated-row');assert.equal(row.scope,'parking-row-label');
  assert.equal(row.individualParkingVerified,false);assert.equal(row.routeTarget,false);
  const [north,south]=row.axisLatLon;
  assert.ok(north[0]>south[0]&&north[1]<south[1]);
  assert.ok(distance([row.lat,row.lon],[(north[0]+south[0])/2,(north[1]+south[1])/2])<.2);
  assert.ok(distance(north,south)>110&&distance(north,south)<126);
  if(i){
   const previous=labels[i-1];
   assert.ok(row.lat>previous.lat&&row.lon>previous.lon,codes[i]+' follows the printed order toward F/G');
   const gap=distance([row.lat,row.lon],[previous.lat,previous.lon]);
   assert.ok(gap>9&&gap<15,codes[i]+' stays on a distinct strip');
  }
 }
 for(const [code,expected] of [['Y02',[51.302009,3.241016]],['Y20',[51.302450,3.242397]],['Y28',[51.302664,3.243011]],['Y38',[51.303035,3.244113]]]){
  const p=pin(code).rowPosition;assert.ok(distance([p.lat,p.lon],expected)<.3,code+' anchor');
 }
 const length=code=>distance(...pin(code).rowPosition.axisLatLon);
 assert.ok(length('Y26')+2<length('Y28')&&length('Y28')+2<length('Y30'),'the north apron steps at Y28');
 const region=built.regions.find(r=>r.id==='toyota-y-shared-field-entrance');
 assert.ok(region.boundaries.some(b=>b.way==='241869958'&&b.nodes.includes('2494477561')));
 assert.deepEqual(region.rowEvidence.layersCompared,['OMWRGB23VL','OMWRGB25VL','OMWRGB26VL']);
 assert.deepEqual(region.rowEvidence.flightDates,['2023-02-08','2025-02-23','2026-03-05']);
 assert.match(region.rowEvidence.basis,/Y02.*Y28.*Y38/);
 assert.equal(region.rowEvidence.stripAxes.length,21);
 for(const code of ['R01','Z01','Z03','Z04','Z05'])assert.equal(pin(code).rowPosition,undefined);
});

test('Y labels cannot become a route across parked vehicles or an exact line',()=>{
 const graph=buildGraph(roads),origin=[51.3044111,3.2367224];
 for(const code of codes){
  const parking=toyota.parkings.find(p=>p.code===code),hit={map:toyota,parking,line:'15'};
  const p=resolveDestination(hit,{},built);
  assert.ok(isAreaEntry(p));assert.equal(p.exactLine,false);
  assert.deepEqual([p.lat,p.lon],entrance);
  assert.deepEqual([p.labelPosition.lat,p.labelPosition.lon],entrance);
  assert.match(p.areaAccessNote,/estimated/i);
  const row=p.rowPosition;
  assert.ok(nearestRoad(graph,[row.lat,row.lon]).distance>2,'row label is inside its painted strip');
  const route=routeRoads(graph,origin,[p.lat,p.lon]);
  assert.equal(route.available,true);
  assert.deepEqual(route.points.at(-1),entrance);
  const saved=resolveDestination(hit,{['toyota:'+code+':15']:{lat:51.3022,lon:3.2421,method:'gps',accuracy:2}},built);
  assert.equal(saved.exactLine,true);assert.equal(saved.rowPosition,undefined);
 }
});

test('changing the Y inventory, any source glyph, the plan revision or northern apron requires review',()=>{
 const checks=run('-c',`import json,runpy
from pathlib import Path
build=runpy.run_path('scripts/build_toyota_area_destinations.py')['build']
a=json.loads(Path('public/data.json').read_text(encoding='utf-8'))
r=json.loads(Path('public/roads.json').read_text(encoding='utf-8'))
toyota=next(m for m in a['maps'] if m['id']=='toyota')
way=next(w for w in r['ways'] if w['id']=='241869958')
def rejects(obj,key,value):
 old=obj[key]
 obj[key]=value
 try:
  build(a,r)
 except ValueError:
  return True
 finally:
  obj[key]=old
 return False
out=[rejects(toyota,'page',26),rejects(toyota,'historical',False),rejects(toyota,'parkings',toyota['parkings']+[{'code':'Y01'}]),rejects(way,'blocked',['2494477561'])]
for p in toyota['parkings']:
 if p['code'].startswith('Y'):
  out.append(rejects(p['points'][0],'x',p['points'][0]['x']+1))
print(json.dumps(out))`);
 assert.equal(checks.length,25);
 assert.ok(checks.every(Boolean));
});
