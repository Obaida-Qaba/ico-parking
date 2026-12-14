import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {buildGraph,nearestRoad,routeRoads} from '../public/navigation.mjs';
import {resolveDestination,isAreaApproach} from '../public/destinations.mjs';

const cwd=new URL('../',import.meta.url);
const read=file=>JSON.parse(readFileSync(new URL('../public/'+file,import.meta.url)));
const atlas=read('data.json'),roads=read('roads.json'),published=read('destinations.json').destinations;
const toyota=atlas.maps.find(m=>m.id==='toyota');
const reviewed=JSON.parse(execFileSync('python',['scripts/build_reviewed_toyota_destinations.py','--stdout'],{cwd,encoding:'utf8',maxBuffer:4e6}));
const range=(prefix,first,last)=>Array.from({length:last-first+1},(_,i)=>prefix+String(first+i).padStart(2,'0'));
const areas=[
 [[...range('A',1,9),'A01PPO'],'2494477622',[51.3044111,3.2367224]],
 [range('H',1,5),'6988020222',[51.3028949,3.2366621]],
 [range('H',6,8),'6988020129',[51.3006847,3.2388022]],
 [['H09'],'6988020200',[51.2996135,3.2396711]],
 [['H10','H11'],'6988020133',[51.2991313,3.2410248]],
 [range('H',12,14),'6988020138',[51.2980117,3.2419342]],
 [[...range('I',1,17),...range('J',1,17)],'2494477513',[51.3009022,3.2440152]],
 [[...range('W',1,6),'X02','X04','X06'],'6988020232',[51.3035458,3.2406585]],
 [['P10','P20','P30','P40','P50','P60','P70'],'2494477571',[51.3035781,3.2437807]],
 [range('P',2,5),'2494477590',[51.3041032,3.2433562]],
];

test('78 historical A/H/I/J/W/X/P names use only their corresponding area junction',()=>{
 const codes=toyota.parkings.map(p=>p.code).filter(code=>/^[AHIJPWX]/.test(code));
 assert.equal(codes.length,78);
 assert.deepEqual(Object.keys(reviewed.destinations).sort(),codes.map(c=>'toyota:'+c).sort());
 assert.equal(reviewed.regions.length,10);
 for(const [members,node,position] of areas){
  const area=reviewed.regions.find(r=>r.arrivalNode===node);
  assert.deepEqual(area.codes,members);
  assert.deepEqual(area.arrivalLatLon,position);
  assert.equal(area.flightEvidence.flightDate,'2026-03-05');
  assert.equal(area.flightEvidence.queryLayer,'OFW_vdc');
  assert.ok(area.imageryEvidence.some(view=>view.layersCompared.length>=2),'retains a cross-year comparison');
  for(const lane of area.boundaryLanes.slice(0,2)){
   const road=roads.ways.find(w=>w.id===lane.way);
   assert.ok(lane.nodes.includes(node)&&reviewed.roadGuards[lane.way]);
   assert.deepEqual(road.points[road.nodes.indexOf(node)],position);
  }
  for(const code of members){
   const parking=toyota.parkings.find(p=>p.code===code);
   const pin=resolveDestination({map:toyota,parking,line:'15'},{},reviewed);
   assert.ok(isAreaApproach(pin),code);
   assert.deepEqual(published['toyota:'+code],reviewed.destinations['toyota:'+code],code+' publishes the reviewed record');
   assert.equal(pin.arrivalNode,node);
   assert.equal(pin.lineExact,false);assert.equal(pin.exactLine,false);
   assert.equal(pin.individualParkingVerified,false);assert.equal(pin.historical,true);
   assert.deepEqual(pin.supportedMaps,['toyota']);
   assert.deepEqual([pin.lat,pin.lon],position);
   assert.deepEqual([pin.labelPosition.lat,pin.labelPosition.lon],position);
   assert.equal(pin.labelPosition.individualParkingVerified,false);
   assert.deepEqual(pin.sourcePointAtlasPixels,[parking.x,parking.y]);
   assert.deepEqual(pin.sourceBounds,area.sourceBounds);
   assert.ok(pin.roadSegment.includes(node));assert.equal(pin.roadWay,area.boundaryLanes[0].way);
  }
 }
 assert.match(reviewed.destinations['toyota:A01'].basis,/tanks in 2012/);
 assert.equal(reviewed.roadGuards['731070738'],undefined);
 assert.match(reviewed.destinations['toyota:H09'].areaAccessNote,/rail access/);
 assert.match(reviewed.destinations['toyota:J17'].areaAccessNote,/crossing access/);
});

test('each reviewed road approach connects to northern, southern and local origins in both directions',()=>{
 const graph=buildGraph(roads);
 for(const [codes,,position] of areas){
  assert.ok(nearestRoad(graph,position).distance<.1);
  for(const key of ['north:BB','south:CD1','south:H61','toyota:Y02']){
   const {lat,lon}=published[key],origin=[lat,lon];
   for(const [start,end] of [[origin,position],[position,origin]]){
    const route=routeRoads(graph,start,end);
    assert.ok(route.available,key+' to/from '+codes[0]);
    assert.ok(route.endOffset<.1&&route.startOffset<.1);
   }
  }
 }
});

test('changed historical source anchors and changed roads require a new review',()=>{
 const counts=JSON.parse(execFileSync('python',['-c',`import json,runpy
from pathlib import Path
m=runpy.run_path('scripts/build_reviewed_toyota_destinations.py')
atlas=json.loads(Path('public/data.json').read_text(encoding='utf-8'))
roads=json.loads(Path('public/roads.json').read_text(encoding='utf-8'))
ways={w['id']:w for w in roads['ways']}
parks={p['code']:p for t in atlas['maps'] if t['id']=='toyota' for p in t['parkings']}
def reject(obj,key,value):
 present=isinstance(obj,list) or key in obj
 old=obj[key] if present else None
 obj[key]=value
 try:
  m['build'](atlas,roads)
 except ValueError:
  return 1
 finally:
  if present:obj[key]=old
  else:del obj[key]
 raise AssertionError('unguarded change: '+str(key))
roadChecks=0
for ident in m['ROAD_GUARDS']:
 w=ways[ident]
 for field,value in [('private',False),('oneway',True),('blocked',[w['nodes'][0]]),('excludedSegments',[w['nodes'][:2]])]:
  roadChecks+=reject(w,field,value)
 roadChecks+=reject(w['points'][0],0,w['points'][0][0]+.0001)
sourceChecks=sum(reject(parks[code]['points'][0],'x',0) for code in m['SOURCE_POINTS'])
print(json.dumps([roadChecks,sourceChecks]))`],{cwd,encoding:'utf8'}));
 assert.deepEqual(counts,[24*5,78]);
});

test('only ten identifiable historical H blocks get separate non-routing labels',()=>{
 const expected={
  H01:[51.303910,3.236491],H02:[51.303324,3.236953],H03:[51.302786,3.237402],
  H04:[51.302250,3.237864],H05:[51.301723,3.238300],H06:[51.301190,3.238922],
  H07:[51.300532,3.239416],H08:[51.300024,3.239771],
  H10:[51.299766,3.241792],H11:[51.299176,3.242279],
 };
 const entries=Object.values(reviewed.destinations).filter(p=>p.blockPosition);
 assert.deepEqual(entries.map(p=>p.parking),Object.keys(expected));
 const graph=buildGraph(roads);
 for(const p of entries){
  const block=p.blockPosition,code=p.parking;
  assert.equal(block.precision,'estimated-block');assert.equal(block.scope,'parking-block-label');
  assert.equal(block.routeTarget,false);assert.equal(block.individualParkingVerified,false);
  assert.deepEqual([block.lat,block.lon],expected[code]);
  assert.ok(nearestRoad(graph,[block.lat,block.lon]).distance>12,code+' is inside its block');
  assert.deepEqual([p.labelPosition.lat,p.labelPosition.lon],[p.lat,p.lon]);
  assert.deepEqual(published['toyota:'+code].blockPosition,block);
  const parking=toyota.parkings.find(item=>item.code===code),hit={map:toyota,parking,line:'15'};
  const automatic=resolveDestination(hit,{},reviewed);
  assert.ok(isAreaApproach(automatic));assert.equal(automatic.exactLine,false);
  const saved=resolveDestination(hit,{['toyota:'+code+':15']:{lat:51.3022,lon:3.2421,method:'gps',accuracy:2}},reviewed);
  assert.equal(saved.exactLine,true);assert.equal(saved.blockPosition,undefined);
  const evidence=reviewed.regions.find(r=>r.id===p.region).blockEvidence;
  assert.equal(evidence.flightDate,'2026-03-05');
  assert.deepEqual(Object.keys(evidence.centresIJ),reviewed.regions.find(r=>r.id===p.region).codes);
  const {width,height,bboxLonLat:[west,south,east,north]}=evidence.view;
  const [x,y]=evidence.centresIJ[code];
  assert.ok(Math.abs(block.lat-(north-y*(north-south)/height))<.00000051);
  assert.ok(Math.abs(block.lon-(west+x*(east-west)/width))<.00000051);
 }
 for(const code of ['H09','H12','H13','H14','P10','P70']){
  assert.equal(published['toyota:'+code].blockPosition,undefined,code+' lacks an individual match');
 }
});
