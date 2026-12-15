import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {staffParkings,searchStaffParkings,directionsURL} from '../public/staff-parking.mjs';

const expected={
  'ico-bastenaken':[51.30141667,3.22261111],
  'ico-hanze-toyota':[51.29319444,3.24561111],
  'ico-cto':[51.32925000,3.21758333],
  'cldn-canadakaai':[51.30780556,3.23891667],
  'wwl-canadakaai':[51.31541667,3.23669444],
  'wwl-toyota':[51.30452778,3.24402778],
  'wwl-orcelle':[51.30744444,3.21325000],
  'cldn-hermez':[51.33975000,3.22616667],
  'cldn-albert-ii-dok':[51.34772222,3.17641667],
  'ndq':[51.30127778,3.22027778],
  'csp-cosco':[51.33994444,3.17805556],
  'psa':[51.34905556,3.17308333],
  'po':[51.33883333,3.18666667]
};
const ids=input=>searchStaffParkings(input).map(place=>place.id);

test('all supplied staff pins use their own coordinates and driving links',()=>{
  assert.deepEqual(staffParkings.map(p=>p.id),Object.keys(expected));
  for(const place of staffParkings){
    const pin=expected[place.id];
    assert.deepEqual([place.lat,place.lon],pin,place.name);
    assert.deepEqual(searchStaffParkings(place.name),[place]);
    assert.deepEqual(ids(place.id),[place.id]);
    const url=new URL(directionsURL(place));
    assert.equal(url.origin+url.pathname,'https://www.google.com/maps/dir/');
    assert.deepEqual(Object.fromEntries(url.searchParams),{
      api:'1',destination:pin.join(','),travelmode:'driving',dir_action:'navigate'
    });
  }
});

test('one shared pin for ICO Hanze and Toyota, distinct choices across operators',()=>{
  for(const name of ['ICO Toyota','ico hanze','HANZE','Toyota ICO','ICO Hanze & Toyota']){
    assert.deepEqual(ids(name),['ico-hanze-toyota'],name);
  }
  assert.deepEqual(ids('Toyota'),['ico-hanze-toyota','wwl-toyota']);
  assert.deepEqual(ids('Canada kaai'),['cldn-canadakaai','wwl-canadakaai']);
  assert.deepEqual(ids(' wwl  canada  kaai '),['wwl-canadakaai']);
  assert.deepEqual(ids('cldn canada'),['cldn-canadakaai']);
  assert.deepEqual(ids('WWL Toyota'),['wwl-toyota']);
});

test('find staff parking by operator, prefix, alternate spelling or purpose',()=>{
  assert.deepEqual(ids('ic'),['ico-bastenaken','ico-hanze-toyota','ico-cto']);
  assert.deepEqual(ids('WWL'),['wwl-canadakaai','wwl-toyota','wwl-orcelle']);
  assert.deepEqual(ids('CLdN'),['cldn-canadakaai','cldn-hermez','cldn-albert-ii-dok']);
  assert.deepEqual(ids('bas'),['ico-bastenaken']);
  assert.deepEqual(ids('personeelsparking cto'),['ico-cto']);
  assert.deepEqual(ids('wwl orc'),['wwl-orcelle']);
  assert.deepEqual(ids('CLdN Hermes'),['cldn-hermez']);
  assert.deepEqual(ids('CLdN Hermeskaai'),['cldn-hermez']);
  assert.equal(searchStaffParkings('CLdN Hermez')[0].name,'CLdN Hermeskaai');
  assert.deepEqual(ids('NDQ parking'),['ndq']);
  assert.deepEqual(ids('personeelsparking ndq'),['ndq']);
  assert.deepEqual(ids('PSA'),['psa']);
  for(const name of ['CSP','COSCO','cosco csp'])assert.deepEqual(ids(name),['csp-cosco'],name);
  for(const name of ['P&O','P and O','PO'])assert.deepEqual(ids(name),['po'],name);
  for(const name of ['Albert II','Albert 2','cldn albert 2 dok','Albert II-dok'])assert.deepEqual(ids(name),['cldn-albert-ii-dok'],name);
  for(const name of ['personeelsparking','staff parking'])assert.deepEqual(ids(name),Object.keys(expected));
});

test('no accidental staff directions for blank input or internal parking codes',()=>{
  const {maps}=JSON.parse(readFileSync(new URL('../public/data.json',import.meta.url)));
  const codes=new Set(maps.flatMap(m=>m.parkings.map(p=>p.code)));
  for(const code of codes){
    for(const name of ['Toyota','Hanze','Bastenaken']){
      assert.deepEqual(ids(name+' '+code),[],name+' '+code);
      assert.deepEqual(ids(code+' '+name),[],code+' '+name);
    }
  }
  for(const input of [...codes,'',null,'  ','!', 'Toyota B5','H61 line 15','Toyota 1','ICO 5','unlisted','x']){
    assert.deepEqual(ids(input),[],String(input));
  }
});
