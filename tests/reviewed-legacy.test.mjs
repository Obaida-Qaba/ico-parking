import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {isAreaApproach,resolveDestination,savedKey} from '../public/destinations.mjs';
import {auditParkings,auditOrigins} from '../scripts/lib/parking-audit.mjs';

const cwd=new URL('../',import.meta.url);
const read=file=>JSON.parse(readFileSync(new URL(file,cwd)));
const atlas=read('public/data.json'),roads=read('public/roads.json'),published=read('public/destinations.json');
const run=args=>JSON.parse(execFileSync('python',args,{cwd,encoding:'utf8',maxBuffer:2e6}));
const candidate=run(['scripts/build_reviewed_legacy_destinations.py','--stdout']);
const expected={
 '2494511799':'EC2 EC3','2494511769':'FC1 FC2 FC3',
 '6986702540':'ED2 ED3 ED4','2494511766':'FD2 FD3 FD4',
 '2494511782':'EE2 EE3 EE4','2494511763':'FE1 FE2 FE3 FE4',
 '6987015338':'GE3 GE4','2494511813':'DB4',
 '6986702536':'CLT1 CLT2 TES','2494511854':'PRE','6986702544':'DLT',
 '2494511819':'BWH BDA','12487520977':'CH1 DH1','6988020118':'H69',
 '2494511753':'BDR'
};

test('historical area roads retain the reviewed source identity and cannot create new current aliases',()=>{
 const keys=[];
 for(const [arrival,group] of Object.entries(expected))for(const code of group.split(' ')){
  const map=atlas.maps.find(m=>m.id===(code==='H69'?'hanze':'bastenaken')),parking=map.parkings.find(p=>p.code===code);
  const key=map.id+':'+code;keys.push(key);
  const pin=resolveDestination({map,parking,line:'15'},{},candidate);
  assert.ok(isAreaApproach(pin),key);assert.equal(pin.arrivalNode,arrival);
  assert.equal(pin.historical,true);assert.equal(pin.individualParkingVerified,false);assert.equal(pin.exactLine,false);
  assert.deepEqual(pin.supportedMaps,[map.id]);assert.equal(pin.sourcePage,map.page);
  assert.deepEqual(pin.sourcePoints,parking.points.map(p=>[+(p.x/3+45).toFixed(4),+(p.y/3+90).toFixed(4)]));
  assert.deepEqual([pin.lat,pin.lon],[pin.labelPosition.lat,pin.labelPosition.lon]);
  assert.match(pin.areaAccessNote,/older plan/i);assert.match(pin.name,/older plan/i);
  assert.doesNotMatch([pin.areaAccessNote,pin.name,pin.areaName].join(' '),/\bICO\b/i);
  assert.equal(resolveDestination({map:{id:'south'},parking},{},candidate),null);
  const current=published.destinations['south:'+code];
  if(current&&code!=='BDR')assert.deepEqual([pin.lat,pin.lon],[current.lat,current.lon],'no conflicting current pin '+code);
 }
 assert.deepEqual(Object.keys(candidate.destinations).sort(),keys.sort());
});

test('historical BDR is at the H/I cross-road and never inherits the newer H-field marker or saved point',()=>{
 const catalogue={destinations:{...published.destinations,...candidate.destinations}};
 const hit=id=>({map:atlas.maps.find(m=>m.id===id),parking:{code:'BDR'},line:null});
 const current=hit('south'),old=hit('bastenaken');
 assert.equal(savedKey(old,catalogue),'bastenaken:BDR:parking');
 const pin=resolveDestination(old,{'south:BDR:parking':{lat:51.3075,lon:3.214}},catalogue);
 assert.deepEqual([pin.lat,pin.lon],[51.3019136,3.2274775]);
 assert.match(pin.areaAccessNote,/current BDR/i);
 const live=resolveDestination(current,{'bastenaken:BDR:parking':{lat:51.3018,lon:3.227}},catalogue);
 assert.deepEqual([live.lat,live.lon],[51.3075696,3.2140528]);
});

test('changed truck park names and fence labels never borrow a generic yard road',()=>{
 for(const code of ['TP4','TP5','TP8','TP9','TP10','DFX','EFX','FFX','GFX','HFX']){
  assert.equal(candidate.destinations['bastenaken:'+code],undefined);
  const gap=candidate.unresolved.find(p=>p.sourceMap==='bastenaken'&&p.code===code);
  assert.ok(gap?.reason);assert.equal(gap.geographicMatchVerified,false);
  assert.equal(gap.sourcePoints.length,code==='TP5'?2:1);
 }
});

test('all reviewed older approaches route over existing roads from independent origins and lane ends',()=>{
 const maps=atlas.maps.map(m=>({...m,parkings:m.parkings.filter(p=>candidate.destinations[m.id+':'+p.code])})).filter(m=>m.parkings.length);
 const report=auditParkings({atlas:{maps},catalogue:candidate,roads,origins:auditOrigins(published)});
 assert.equal(report.summary.references,32);
 for(const row of report.rows){
  assert.equal(row.routeReady,true,row.reference+JSON.stringify(row.issues));
  assert.equal(row.locationEvidenceConsistent,true);assert.equal(row.arrivalRoadConsistent,true);
  assert.equal(row.surveyedDestination,false);assert.equal(row.precision,'area-approach-only');
 }
});

test('a revised drawing, changed junction, revoked access or closed road invalidates historical routing',()=>{
 const result=run(['-c',`import json,runpy
from pathlib import Path
m=runpy.run_path('scripts/build_reviewed_legacy_destinations.py')
a=json.loads(Path('public/data.json').read_text(encoding='utf-8'))
r=json.loads(Path('public/roads.json').read_text(encoding='utf-8'))
result=[]
def check():
 try:m['build'](a,r);result.append(False)
 except ValueError:result.append(True)
for mid,code in [('hanze','H69'),('bastenaken','DLT'),('bastenaken','BDA'),('south','EC1')]:
 p=next(p for mm in a['maps'] if mm['id']==mid for p in mm['parkings'] if p['code']==code)['points'][-1]
 old=p['x'];p['x']+=1;check();p['x']=old
for ident in m['ROAD_GUARDS']:
 w=next(w for w in r['ways'] if w['id']==ident)
 for field,value in [('private',False),('oneway',not w['oneway']),('blocked',w['nodes'][:1]),('excludedSegments',[w['nodes'][:2]])]:
  old=w.copy();w[field]=value;check();w.clear();w.update(old)
 old=w['points'][0][0];w['points'][0][0]+=.001;check();w['points'][0][0]=old
print(json.dumps(result))`]);
 assert.ok(result.length>50);assert.ok(result.every(Boolean));
});

test('page 23 FX matches the inside POS-side corridor, with no external or truck parking shortcut',()=>{
 const map=atlas.maps.find(m=>m.id==='bastenaken');
 for(const code of ['HFX','GFX','FFX','EFX','DFX']){
  const parking=map.parkings.find(p=>p.code===code),pin=resolveDestination({map,parking},{},published);
  assert.ok(isAreaApproach(pin),code);
  assert.deepEqual(pin.supportedMaps,['bastenaken']);
  assert.equal(pin.roadWay,'746582122');assert.equal(pin.historical,true);
  assert.equal(pin.sourcePage,23);assert.equal(pin.individualParkingVerified,false);
  assert.deepEqual(pin.sourcePoints,parking.points.map(p=>[+(p.x/3+45).toFixed(4),+(p.y/3+90).toFixed(4)]));
  assert.equal(pin.arrivalNode,published.destinations['south:'+code].arrivalNode);
  assert.match(pin.basis,/POS/);assert.match(pin.areaAccessNote,/older/i);
 }
 for(const code of ['TP4','TP5','TP8','TP9','TP10']){
  assert.equal(resolveDestination({map,parking:{code}},{},published),null);
  assert.ok(published.evidenceGaps.find(g=>g.sourceMap==='bastenaken'&&g.code===code)?.reason);
 }
});
