import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {buildGraph,routeRoads,nearestRoad} from '../public/navigation.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const rules=read('../scripts/nissan-road-corrections.json'),roads=read('../public/roads.json');
const catalogue=read('../public/destinations.json').destinations,graph=buildGraph(roads);
const expected=['V','VA','VAX','VB','VC','VD','VE','VF','VG','VH001','VH002','VK','VZ001','VZ002'];

test('Nissan roads form the reviewed private island without an invented public gate',()=>{
 assert.equal(roads.alignmentSource.nissan.reviewed,rules.reviewed);
 for(const addition of rules.additions){
  const actual=roads.ways.find(w=>w.id===addition.id);assert.ok(actual,addition.id);
  assert.deepEqual(actual.nodes,addition.nodes);assert.deepEqual(actual.points,addition.points);
  assert.ok(actual.nodes.every(n=>n.startsWith('portway-nissan-')),'no external/public junction is borrowed');
 }
 assert.ok(!roads.ways.some(w=>w.id==='portway-nissan-v-divider'||w.id==='portway-nissan-south-cross'),'rejected storage crossings and the old unmeasured shortcut are absent');
 assert.ok(!roads.ways.some(w=>!w.id.startsWith('portway-nissan-')&&w.nodes.some(n=>n.startsWith('portway-nissan-'))));
});

test('refresh is idempotent and rejects unreviewed closures, directions, control shifts and outside links',()=>{
 const output=execFileSync('python',['-c',`import copy,json,runpy
refresh=runpy.run_path('scripts/refresh_nissan_roads.py')['refresh']
with open('public/roads.json',encoding='utf8') as f:roads=json.load(f)
with open('scripts/nissan-road-corrections.json',encoding='utf8') as f:review=json.load(f)
assert refresh(roads,review)==roads
for mutation in ['blocked','excluded','direction','node','measured','external','permission']:
 data=copy.deepcopy(roads)
 rule=copy.deepcopy(review)
 lane=next(w for w in data['ways'] if w['id'].startswith('portway-nissan-'))
 if mutation=='blocked':lane['blocked']=lane['nodes'][:1]
 if mutation=='excluded':lane['excludedSegments']=[lane['nodes'][:2]]
 if mutation=='direction':lane['oneway']=not lane['oneway']
 if mutation=='node':lane['points'][0][0]+=.001
 if mutation=='measured':rule['junctionControls'][0]['photoPixel'][0]+=10
 if mutation=='external':data['ways'][0]['nodes'].append(lane['nodes'][0])
 if mutation=='permission':rule['publicGateAudit']['connect']=True
 try:refresh(data,rule)
 except ValueError:continue
 raise AssertionError(mutation)
print('ok')`],{cwd:new URL('../',import.meta.url),encoding:'utf8'});
 assert.equal(output.trim(),'ok');
});

test('all fourteen source codes retain internal-only scope and V has three real choices',()=>{
 for(const code of expected){
  const p=catalogue['nissan:'+code];assert.ok(p,code);assert.equal(p.routingScope,'terminal-internal');
  assert.equal(p.publicConnectionVerified,false);assert.equal(p.lineExact,false);
 }
 const v=catalogue['nissan:V'];assert.equal(v.chooseApproach,true);assert.equal(v.approaches.length,3);
 assert.deepEqual(v.approaches.flatMap(a=>a.sourceIndices).sort(),[0,1,2]);
 for(const code of ['VB','VF','VG']){
  const p=catalogue['nissan:'+code];
  assert.equal(p.precision,'area-approach-only','no individual strip or gate is claimed');
  assert.equal(p.individualParkingVerified,false);
  assert.deepEqual([p.labelPosition.lat,p.labelPosition.lon],[p.lat,p.lon]);
 }
 assert.equal(new Set(['VB','VF','VG'].map(code=>catalogue['nissan:'+code].roadWay)).size,3);
});

test('Nissan coordinates reproduce measured pixels and preserve source arrows around the median and bank ends',()=>{
 const nodes=new Map();
 assert.equal(rules.imagery.flightDate,'2026-03-05');
 for(const {node,photoPixel:[x,y],coordinate,frame} of rules.junctionControls){
  const {bbox:[south,west,north,east],width,height}=rules.imagery.frames[frame];
  assert.deepEqual(coordinate,[north-(north-south)*y/height,west+(east-west)*x/width].map(x=>Number(x.toFixed(10))));
  nodes.set(node,coordinate);
 }
 for(const lane of rules.additions)assert.deepEqual(lane.nodes.map(node=>nodes.get(node)),lane.points);
 const path=(id,list,direction)=>{
  const way=rules.additions.find(w=>w.id==='portway-nissan-'+id);
  assert.deepEqual(way.nodes,list.map(n=>'portway-nissan-j'+n));assert.equal(way.oneway,direction);
 };
 path('spine-1-west',['13w','12w'],true);path('spine-1-east',['12','13'],true);
 path('west-north-return',['03','03a','13w'],true);
 path('v-end-west',['00','10'],true);path('v-end-east',['10','20','30'],false);
 assert.ok(!graph.segments.some(s=>[s.a,s.b].includes('portway-nissan-j12s')&&[s.a,s.b].includes('portway-nissan-j13')),'no shortcut through the median');
});

test('every internal Nissan approach can reach all others while North BB cannot',()=>{
 const destinations=expected.flatMap(code=>{const p=catalogue['nissan:'+code];return p?.chooseApproach?p.approaches:[p];});
 for(const s of destinations){
  const origin=s.parking;
  for(const p of destinations){
   assert.ok(p);assert.ok(nearestRoad(graph,[p.lat,p.lon]).distance<.1);
   const route=routeRoads(graph,[s.lat,s.lon],[p.lat,p.lon]);assert.ok(route.available,`${origin} to ${p.parking}/${p.id||''}`);
   assert.ok(route.endOffset<.1);
  }
 }
 const outside=catalogue['north:BB'];
 for(const p of destinations)assert.equal(routeRoads(graph,[outside.lat,outside.lon],[p.lat,p.lon]).available,false,'no cross-port certification through an unproved gate');
});
