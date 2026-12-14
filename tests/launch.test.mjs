import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {resolveDestination} from '../public/destinations.mjs';
import * as guidance from '../public/guidance.mjs';

const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');

test('offline layouts contain the printed codes without embedded operator artwork',()=>{
 const maps=JSON.parse(read('data.json')).maps;
 assert.deepEqual(readdirSync(new URL('../public/maps/',import.meta.url)).sort(),maps.map(m=>m.image.split('/').pop()).sort());
 for(const map of maps){
  assert.match(map.image,/\.svg$/);
  const layout=read(map.image);
  assert.doesNotMatch(layout,/<image|<script|\bICO\b|\bhref=/i);
  assert.doesNotMatch(map.note,/\bICO\b/i);
  const labels=[...layout.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map(m=>m[1]).sort();
  assert.deepEqual(labels,[...new Set(map.parkings.flatMap(p=>p.points.map(q=>[p.printedRange||p.code,q.x,q.y].join('|'))))].map(id=>id.split('|')[0]).sort());
 }
});

test('older plans cannot borrow a saved location for an unrelated current namesake',()=>{
 const hit={map:{id:'bastenaken',historical:true},parking:{code:'BDR'},line:'4'};
 const saved={'south:BDR:4':{lat:51.308,lon:3.214}};
 const catalogue={destinations:{'south:BDR':{lat:51.307,lon:3.213,supportedMaps:['south']}}};
 assert.equal(resolveDestination(hit,saved,catalogue),null);
 assert.equal(resolveDestination({...hit,map:{id:'south'}},saved,catalogue).lat,51.308);
 assert.equal(resolveDestination(hit,{'bastenaken:BDR:4':{lat:51.30,lon:3.22}},catalogue).lon,3.22);
});

test('a nearby point on a parallel one-way lane does not trigger an arrival',()=>{
 const fix={lat:51.30,lon:3.22,accuracy:4},pin={lat:51.30008,lon:3.22};
 assert.equal(guidance.nearDestination(fix,pin,{available:true,distance:250}),false);
 assert.equal(guidance.nearDestination(fix,pin,{available:true,distance:9}),true);
 assert.equal(guidance.nearDestination({...fix,accuracy:33},{...pin,lat:51.30026},{available:true,distance:30}),false);
 assert.equal(guidance.nearDestination(fix,pin,{available:false}),false);
});

test('published routes retain every current code, and list actionable limitations for field checks',()=>{
 const report=JSON.parse(read('parking-audit.json')),csv=read('parking-audit.csv');
 assert.equal(report.summary.references,725);
 assert.equal(report.rows.length,729);
 const missing=report.rows.filter(row=>!row.target);
 assert.deepEqual(missing.map(r=>r.reference).sort(),['TP10','TP4','TP5','TP8','TP9'].map(code=>'bastenaken:'+code));
 assert.ok(missing.every(row=>row.locationLimitation));
 for(const row of report.rows.filter(row=>row.target)){
  assert.equal(row.withinTerminalReady,true,row.reference);
  assert.equal(row.locationEvidenceConsistent,true,row.reference);
  assert.ok(row.routes.every(r=>r.available||(row.map==='nissan'&&r.scope==='inter-terminal')),row.reference);
 }
 assert.equal(csv.trim().split('\n').length,report.rows.length+1);
 assert.match(csv.split('\n')[0],/approachLatitude,approachLongitude,locationLimitation/);
 for(const row of missing)assert.ok(csv.includes(row.locationLimitation),row.code);
});
