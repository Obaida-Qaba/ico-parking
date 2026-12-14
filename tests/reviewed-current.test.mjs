import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {buildGraph,nearestRoad,routeRoads} from '../public/navigation.mjs';
import {isAreaApproach,resolveDestination} from '../public/destinations.mjs';

const cwd=new URL('../',import.meta.url);
const read=file=>JSON.parse(readFileSync(new URL(file,cwd)));
const run=args=>JSON.parse(execFileSync('python',args,{cwd,encoding:'utf8'}));
const script='scripts/build_reviewed_current_destinations.py';
const output=run([script,'--stdout']),published=read('public/destinations.json');
const atlas=read('public/data.json'),roads=read('public/roads.json'),graph=buildGraph(roads);
const points=output.destinations;
const expected={
 south:{HFX:'6986702550',GFX:'2494511761',FFX:'2494511768',EFX:'2494511768',DFX:'2494511787',DRALD:'2494477588'},
 north:{A1:'2494559037',A23:undefined,A46:'2494558943',B1:'2494559020',B23:'2494558964',B46:'2494558940',
        B:'2494559085',DRA001:'12545020804',DRA002:'12545020806',DRA003:'2494558950',DRQ:'2494558944',KA:'2494558929',KE:'2494558929'},
};

test('current approaches retain the correct plan, private road and aerial controls',()=>{
 const keys=[];
 for(const [id,codes] of Object.entries(expected))for(const [code,node] of Object.entries(codes)){
  const key=id+':'+code;keys.push(key);
  const map=atlas.maps.find(m=>m.id===id),parking=map.parkings.find(p=>p.code===code);
  const pin=resolveDestination({map,parking,line:'15'},{},published);
  assert.ok(isAreaApproach(pin),key);
  assert.deepEqual(published.destinations[key],points[key],key+' uses the reviewed builder');
  assert.equal(pin.arrivalNode,node,key);
  assert.deepEqual(pin.supportedMaps,[id]);assert.equal(pin.sourcePage,map.page);
  assert.equal(pin.sourcePoints.length,parking.points.length);assert.equal(pin.historical,false);
  assert.equal(pin.individualParkingVerified,false);assert.equal(pin.exactLine,false);
  assert.deepEqual([pin.lat,pin.lon],[pin.labelPosition.lat,pin.labelPosition.lon]);
  assert.equal(pin.imageryEvidence.flightDate,'2026-03-05');
  const road=roads.ways.find(w=>w.id===pin.roadWay);assert.equal(road.private,true);
  if(node)assert.deepEqual(road.points[road.nodes.indexOf(node)],[pin.lat,pin.lon]);
  else{
   assert.equal(key,'north:A23');assert.equal(pin.roadFraction,.5);
   assert.deepEqual(pin.roadSegment,['12545020806','2494558952']);
  }
  if(id==='south')assert.equal(resolveDestination({map:{id:'bastenaken'},parking},{},output),null);
 }
 assert.deepEqual(Object.keys(points).sort(),keys.sort());
});

test('the numbered A and B ends, gate strip, ALD and FX frontage keep separate approaches',()=>{
 for(const prefix of ['north:A','north:B']){
  assert.ok(points[prefix+'1'].lat>points[prefix+'23'].lat&&points[prefix+'23'].lat>points[prefix+'46'].lat);
 }
 assert.ok(points['north:B'].lat>points['north:B1'].lat);
 assert.equal(points['north:KA'].areaName,'VPC1 · PDI');
 assert.deepEqual(points['north:KE'].roadSegment,['2494558929','2494558928']);
 assert.equal(points['south:DRALD'].roadWay,'746744823');
 assert.deepEqual(points['south:DRALD'].roadSegment,['2494477586','2494477588']);
 const fx=['HFX','GFX','FFX','EFX','DFX'].map(code=>points['south:'+code]);
 assert.ok(fx.every((p,i)=>p.roadWay==='746582122'&&(!i||p.lat>=fx[i-1].lat)));
 assert.equal(new Set(fx.map(p=>p.arrivalNode)).size,4);
});

test('every reviewed road approach is reachable from both sides of the port',()=>{
 for(const [key,p] of Object.entries(points)){
  const target=[p.lat,p.lon];
  assert.ok(nearestRoad(graph,target).distance<.1,key);
  for(const origin of ['north:BB','south:HC1','south:H61']){
   const start=published.destinations[origin],route=routeRoads(graph,[start.lat,start.lon],target);
   assert.ok(route.available&&route.endOffset<.1,origin+' to '+key);
  }
 }
});

test('moved callouts, blocked roads and direction changes invalidate current approaches',()=>{
 const result=run(['-c',`import json,runpy
module=runpy.run_path('${script}')
build=module['build']
atlas=module['read']('data.json')
roads=module['read']('roads.json')
rejected=[]
def check(label):
 try:build(atlas,roads)
 except ValueError:rejected.append(label)
 else:raise AssertionError(label)
for key in build(atlas,roads)['destinations']:
 source,code=key.split(':')
 parking=next(p for m in atlas['maps'] if m['id']==source for p in m['parkings'] if p['code']==code)
 for point in parking['points']:
  old=point['x'];point['x']+=15
  check(key)
  point['x']=old
for w in roads['ways']:
 if w['id'] not in module['GEOMETRY']:continue
 for field,change in [('private',False),('oneway',not w['oneway']),('blocked',w['nodes'][:1]),
                      ('excludedSegments',[w['nodes'][:2]]),('points',w['points'][::-1])]:
  original=dict(w);w[field]=change
  check(w['id']+':'+field)
  w.clear();w.update(original)
print(json.dumps(len(rejected)))`]);
 assert.equal(result,21+18*5);
});
