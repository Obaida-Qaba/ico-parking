import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';

const read=file=>readFileSync(new URL('../public/'+file,import.meta.url));
const manifest=JSON.parse(read('manifest.webmanifest'));

test('PortWay keeps its existing install identity and launch scope',()=>{
  assert.equal(manifest.name,'PortWay · Zeebrugge Parking');
  assert.equal(manifest.short_name,'PortWay');
  assert.deepEqual([manifest.id,manifest.start_url,manifest.scope],['./','./','./']);
  assert.equal(manifest.display,'standalone');
});

test('PortWay includes a lime P favicon and full-bleed home screen icons',()=>{
  const svg=read('icon.svg').toString();
  assert.match(svg,/rect[^>]+fill="#d8f16e"/);
  assert.match(svg,/path d="M61 151V53h43[^"]+"[^>]+stroke="#102e33"/);
  assert.match(svg,/circle cx="104" cy="90"/);
  for(const size of [192,512]){
    const icon=manifest.icons.find(icon=>icon.sizes===size+'x'+size);
    assert.equal(icon.type,'image/png');
    assert.ok(icon.purpose.split(' ').includes('any'));
    if(size===512)assert.ok(icon.purpose.split(' ').includes('maskable'));
    const png=read(icon.src);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[size,size]);
    // The top left pixel is the tile background, including under a mask.
    const chunks=[];
    for(let i=8;i<png.length;i+=12+png.readUInt32BE(i)){
      if(png.toString('ascii',i+4,i+8)==='IDAT')chunks.push(png.subarray(i+8,i+8+png.readUInt32BE(i)));
    }
    const firstRow=inflateSync(Buffer.concat(chunks));
    assert.equal(firstRow.subarray(1,4).toString('hex'),'d8f16e');
  }
});
