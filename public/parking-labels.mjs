import {validPin} from './navigation.mjs';
import {displayPoint,savedKey} from './destinations.mjs';

const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const rectangle=(p,w,h)=>({left:p.x-w/2,right:p.x+w/2,top:p.y-h/2,bottom:p.y+h/2});
const svg=(name,attributes)=>{const element=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [key,value] of Object.entries(attributes))element.setAttribute(key,value);return element;};

function catalogueLabels(catalogue){
  const labels=new Map();
  for(const [key,pin] of Object.entries({...catalogue?.destinations,...catalogue?.labels})){
    const [mapId,part,extra]=key.split(':');if(!part||extra)continue;
    const [code,suffix]=part.split('@');
    // Keep distinct historical sites, e.g. BDR, while drawing just one
    // current label for a shared reference at the same entrance.
    const current=catalogue?.destinations?.['south:'+code];
    if(['bastenaken','hanze'].includes(mapId)&&current&&current.lat===pin?.lat&&current.lon===pin?.lon)continue;
    const add=(point,approach,name)=>{
      if(!validPin(point))return;
      const display=displayPoint(point),row=display===point.rowPosition,block=display===point.blockPosition;
      const id=savedKey({map:{id:mapId},parking:{code},approach},catalogue).replace(/:parking$/,'');
      labels.set(id,{mapId,code,approach,name,lat:display.lat,lon:display.lon,row,block});
    };
    if(pin?.chooseApproach){
      for(const option of pin.approaches||[])if(option.id)add(option,option.id,code+' · '+(option.name||option.id));
    }else add(pin,suffix||null,pin?.name||code);
  }
  return labels;
}

function makeMarker(item,onSelect){
  const root=document.createElement('div');
  const leader=svg('svg',{class:'parking-leader',width:'1',height:'1','aria-hidden':'true'});
  leader.style.cssText='position:absolute;overflow:visible;pointer-events:none';
  const line=svg('path',{fill:'none',stroke:'#214d49','stroke-width':'1.5'});
  leader.append(line,svg('circle',{r:'2.5',fill:'#214d49',stroke:'#fff','stroke-width':'1'}));
  const button=document.createElement('button');button.type='button';button.className='parking-code-button';
  button.style.cssText='position:absolute;inset:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:3px;padding:0;min-height:0;border:1px solid #aebfb9;border-radius:6px;color:#153f39;background:#fffffff5;box-shadow:0 1px 5px #112c3940;white-space:nowrap;pointer-events:auto;cursor:pointer;font:700 11px/1 system-ui';
  root.append(leader,button);
  // Let pointer and touch starts reach Leaflet so a pan can begin on a
  // label. Consume the final click only, and never select after a drag.
  let start=null;
  button.onpointerdown=event=>{start=[event.clientX,event.clientY];};
  button.onclick=event=>{
    event.stopPropagation();
    if(event.detail&&start&&Math.hypot(event.clientX-start[0],event.clientY-start[1])>6)return;
    const {mapId,code,approach}=item.pin;
    onSelect({mapId,code,approach});
  };
  item.marker=L.marker([item.pin.lat,item.pin.lon],{interactive:false,keyboard:false,zIndexOffset:-1000,
    icon:L.divIcon({className:'nearby-parking',html:root,iconSize:[1,1],iconAnchor:[0,0]})});
  Object.assign(item,{button,leader,line});
}

function render(item,layer,onSelect){
  if(!item.marker)makeMarker(item,onSelect);
  if(!layer.hasLayer(item.marker))item.marker.addTo(layer);
  const {pin,button,leader,line,dx,dy,width,height}=item,element=item.marker.getElement();
  if(item.element!==element||item.rendered!==pin){
    const detail=pin.shared?'shared entrance':pin.row?'estimated row':pin.block?'estimated block':pin.personal?'saved position':'';
    const title=pin.name+' · parking';
    Object.assign(element.dataset,{parking:pin.code,parkingName:pin.name,mapId:pin.mapId});
    element.title=title;element.style.pointerEvents='none';
    button.title=title+(detail?' · '+detail:'');
    button.setAttribute('aria-label','Show '+button.title);
    button.textContent=pin.code;
    button.style.borderStyle=pin.row||pin.block?'dashed':'solid';
    if(pin.shared){
      const link=svg('svg',{width:10,height:12,viewBox:'0 0 12 14','aria-hidden':'true'});
      link.append(svg('path',{d:'M6 13V6M2 4v2h8V4M2 1v1M10 1v1',stroke:'#287268','stroke-width':2,'stroke-linecap':'round',fill:'none'}));
      button.prepend(link);
    }
    item.element=element;item.rendered=pin;item.geometry='';
  }
  const geometry=[dx,dy,width,height].join();
  if(item.geometry===geometry)return;
  item.geometry=geometry;
  // Only the icon's pixel margins move. Its geographic position is immutable.
  Object.assign(element.style,{width:width+'px',height:height+'px',marginLeft:(dx-width/2)+'px',marginTop:(dy-height/2)+'px'});
  button.style.fontSize=height>=26?'12px':'11px';
  leader.style.display=dx||dy?'':'none';
  if(dx||dy){
    leader.style.left=(width/2-dx)+'px';leader.style.top=(height/2-dy)+'px';
    // Clip the line where its ray first enters the rectangular badge.
    const toEdge=1-1/Math.max(2*Math.abs(dx)/width,2*Math.abs(dy)/height);
    line.setAttribute('d',`M0 0L${dx*toEdge} ${dy*toEdge}`);
  }
}

/** Draw individual selectable codes, keeping the driver and route target clear. */
export function createParkingLabels(map,catalogue,onSelect=()=>{}){
  const layer=L.layerGroup().addTo(map),base=catalogueLabels(catalogue),markers=new Map(),attached=new Set();
  const emptySaved={};
  let savedReference,activeKey=null,position=null,target=null,revision=0,signature='',frame=null,timer=null,lastLayout=0,disposed=false;

  function sync(saved){
    if(saved===savedReference)return;
    savedReference=saved;
    const points=new Map(base),counts=new Map();
    for(const [key,pin] of Object.entries(saved)){
      const parts=key.split(':');if(parts.length!==3||parts[2]!=='parking'||!validPin(pin))continue;
      const id=parts[0]+':'+parts[1],known=base.get(id),[code,approach=null]=parts[1].split('@');
      points.set(id,{mapId:known?.mapId||parts[0],code,approach,lat:pin.lat,lon:pin.lon,
        name:known?.name||pin.name||code,personal:true});
    }
    const location=p=>p.lat.toFixed(7)+','+p.lon.toFixed(7);
    for(const pin of points.values())counts.set(location(pin),(counts.get(location(pin))||0)+1);
    for(const [key,item] of markers)if(!points.has(key)){
      if(attached.delete(item))layer.removeLayer(item.marker);
      markers.delete(key);
    }
    for(const [key,point] of points){
      const item=markers.get(key)||{key};
      const shared=!point.personal&&!point.row&&counts.get(location(point))>1;
      item.pin={...point,shared};
      item.anchor=L.latLng(point.lat,point.lon);
      if(item.marker&&!item.marker.getLatLng().equals(item.anchor))item.marker.setLatLng(item.anchor);
      markers.set(key,item);
    }
    revision++;
  }

  function layout(){
    frame=null;timer=null;if(disposed)return;
    const size=map.getSize(),center=map.getCenter(),zoom=map.getZoom();
    const next=[center.lat.toFixed(7),center.lng.toFixed(7),zoom,(map.getBearing?.()||0).toFixed(1),size.x,size.y,activeKey,position?.lat,position?.lon,target?.lat,target?.lon,revision].join('|');
    lastLayout=performance.now();if(next===signature)return;signature=next;
    const reserved=[],occupied=[],candidates=[],visible=new Set();
    const reserve=(pin,w,h)=>{if(pin)reserved.push(rectangle(map.latLngToContainerPoint([pin.lat,pin.lon]),w,h));};
    reserve(position,48,54);reserve(target,84,44);
    const origin=map.getContainer().getBoundingClientRect();
    for(const selector of ['#search-form','.map-top','.map-controls','#navigation-panel','#destination-card','.leaflet-control-attribution','.row-entry span','#shortcut-offer']){
      const box=document.querySelector(selector)?.getBoundingClientRect();
      if(box?.width&&box.height)reserved.push({left:box.left-origin.left-3,right:box.right-origin.left+3,top:box.top-origin.top-3,bottom:box.bottom-origin.top+3});
    }

    const detail=zoom>=18,font=detail?12:11,height=detail?26:24;
    const gap=detail?4:zoom>=16?12:30;
    const limit=Math.max(6,Math.floor(size.x*size.y/(detail?5400:zoom>=16?9500:18000)));
    for(const item of markers.values()){
      if(item.key===activeKey)continue;
      const p=map.latLngToContainerPoint(item.anchor);
      if(p.x<0||p.x>size.x||p.y<0||p.y>size.y)continue;
      item.point=p;
      item.width=Math.ceil(Math.max(30,item.pin.code.length*font*.72+11))+(item.pin.shared?13:0);
      item.height=height;
      candidates.push(item);
    }
    // Stable priority avoids shuffling adjacent labels as the camera moves.
    const priority=p=>p.personal?0:p.row?1:p.shared?3:2;
    candidates.sort((a,b)=>priority(a.pin)-priority(b.pin));
    function place(item,dx,dy){
      const p=item.point.add([dx,dy]);
      const rect=rectangle(p,item.width+4,item.height+4);
      if(rect.left<1||rect.right>size.x-1||rect.top<1||rect.bottom>size.y-1||
         reserved.some(r=>overlaps(r,rect))||occupied.some(r=>overlaps(r,rect)))return false;
      item.dx=dx;item.dy=dy;visible.add(item);
      occupied.push(rectangle(p,item.width+gap,item.height+gap));
      return true;
    }
    const crowded=[];
    for(const item of candidates){
      if(visible.size>=limit)break;
      // At street scale let paired labels point to the same visible dot.
      // At overview scale only retain a readable subset in place.
      if(item.pin.shared&&detail||!place(item,0,0))crowded.push(item);
    }
    if(zoom>=17){
      for(const item of crowded){
        if(visible.size>=limit)break;
        const {pin,point,width}=item;
        if(reserved.some(r=>overlaps(r,rectangle(point,4,4))))continue;
        if(pin.shared){
          const offset=Math.ceil(width/2)+7;
          if(!place(item,-offset,0)&&!place(item,offset,0)&&zoom>=19){
            if(!place(item,0,-height-5))place(item,0,height+5);
          }
        }else{
          const x=width+6,y=height+6;
          if(place(item,0,-y)||place(item,0,y)||place(item,-x,0)||place(item,x,0))continue;
          if(pin.row&&detail){
            const shift=Math.ceil(width/2)+8;
            for(const sign of [-1,1])if(place(item,shift,y*sign)||place(item,-shift,y*sign))break;
          }
        }
      }
    }
    for(const item of attached)if(!visible.has(item)){layer.removeLayer(item.marker);attached.delete(item);}
    for(const item of visible){render(item,layer,onSelect);attached.add(item);}
  }
  function schedule(force=false){
    if(disposed)return;
    if(frame!==null)return;
    if(timer!==null){if(!force)return;clearTimeout(timer);timer=null;}
    const delay=force?0:Math.max(0,80-(performance.now()-lastLayout));
    if(delay)timer=setTimeout(()=>{timer=null;frame=requestAnimationFrame(layout);},delay);else frame=requestAnimationFrame(layout);
  }
  const moving=()=>schedule(),settled=()=>schedule(true);
  // A following camera completes tiny pans every frame. Their moveend events
  // must keep the same cadence as movement instead of forcing full layouts.
  map.on('move moveend zoom rotate',moving);map.on('zoomend resize',settled);
  map.once('unload',()=>{disposed=true;if(frame!==null)cancelAnimationFrame(frame);if(timer!==null)clearTimeout(timer);map.off('move moveend zoom rotate',moving);map.off('zoomend resize',settled);});
  return {update({activeKey:nextActive=null,saved=emptySaved,gpsPosition=null,destination=null}={}){sync(saved);activeKey=nextActive;position=gpsPosition;target=destination;schedule(true);}};
}
