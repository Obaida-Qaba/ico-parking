import { normalizeCode, parseDestination, searchParkings } from './core.mjs';
import { createGPS } from './gps.mjs';
import { createMapUI } from './map-ui.mjs';
import { detectTerminal,destinationOverview } from './location-context.mjs';
import { optimizeDrivingMap } from './map-performance.mjs';
import { destinationChoices,destinationEvidenceGap,isAreaEntry,isAreaApproach } from './destinations.mjs';
import { parkingKey } from './navigation.mjs';
import { createGoogleSatellite } from './google-satellite.mjs';
import { GOOGLE_MAPS } from './google-config.mjs';

const paths = {
  search:'m21 21-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  arrow:'M5 12h14 m-5-5 5 5-5 5', 'arrow-up':'M6 18 18 6 M6 6h12v12',
  layers:'m12 3 10 6-10 6L2 9 10 3 M2 14l10 6 10-6 M2 18l10 6 10-6',
  globe:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M2 12h20 M12 2c6 5 6 15 0 20-6-5-6-15 0-20',
  locate:'M12 2v3 m0 14v3 M2 12h3 m14 0h3 M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  plus:'M12 5v14 M5 12h14', minus:'M5 12h14', expand:'M8 3H3v5 M16 3h5v5 M3 16v5h5 M21 16v5h-5',
  external:'M14 3h7v7 M21 3 10 14 M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5',
  fit:'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M8 12h8 M12 8v8',
  info:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M12 11v6 M12 7h.01',
  route:'M5 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4 M19 17a2 2 0 1 1 0 4 2 2 0 0 1 0-4 M5 7v8a4 4 0 0 0 4 4h8 M19 17V9a4 4 0 0 0-4-4h-4',
  close:'m6 6 12 12 M6 18 18 6', check:'m5 12 4 4L19 6', clock:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M12 6v6l4 2', share:'M12 16V3 M7 8l5-5 5 5 M5 13v7h14v-7'
};
const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function icon(name) { return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] ?? paths.pin}"/></svg>`; }
function icons(root=document) { root.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon)); }
icons();
let atlas, catalogue, terminalData, nearbyTerminal=null, locationState='locating', current, map, mapBounds, nodes, selectedLayers, selected=null, street=true, currentImage, fitZoom=0;
let recents = [];
try { const saved=JSON.parse(localStorage.getItem('portway-recents') || '[]'); recents=Array.isArray(saved)?saved.filter(x=>x && typeof x.code==='string' && typeof x.map==='string' && (x.line===null || /^[1-9]\d{0,3}$/.test(x.line))).slice(0,5):[]; } catch {}
let toastTimer, debounce;
const resizeObserver=new ResizeObserver(()=>map?.invalidateSize());
resizeObserver.observe($('map'));
function toast(message) { $('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,6500); }
function dialog(html) { $('dialog-content').innerHTML=html; if (!$('info-dialog').open) $('info-dialog').showModal(); }
const gps=createGPS({getMap:()=>map,getSelected:()=>selected,getCatalogue:()=>catalogue,showStreet:()=>{if(!street){street=true;renderMap();}},toast,dialog,escape:esc,onPinChanged:()=>{if(selected)renderGPSActions();},onLocation:locationChanged,onLocationState:locationStateChanged,overview:hit=>destinationOverview(hit,terminalData),onUnmapped:hit=>{if(selected!==hit)choose(hit);viewMapArea(hit);}});
const mapUI=createMapUI({getMap:()=>map});
const satellite=createGoogleSatellite({element:$('google-map'),apiKey:location.origin===GOOGLE_MAPS.siteOrigin?GOOGLE_MAPS.apiKey:'',onState:state=>{
  document.body.classList.toggle('google-satellite-active',state==='ready');
  $('google-map').setAttribute('aria-hidden',String(state!=='ready'));
  const labels={ready:'Google satellite · parking labels · GPS',loading:'Loading Google satellite…',fallback:'Satellite unavailable · local road map',disabled:'Local road map',plan:'Parking code layout'};
  $('satellite-status').textContent=labels[state]||labels.fallback;
  $('retry-satellite').hidden=!['fallback'].includes(state);
}});
$('retry-satellite').onclick=()=>satellite.retry();
$('close-dialog').onclick=()=>$('info-dialog').close();
$('info-dialog').addEventListener('click',e=>{if(e.target===$('info-dialog')) {const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});

function toLatLng(point) {return [current.height-point.y, point.x];}
function updateLocationContext(){
  const filter=$('terminal-filter').value,automatic=filter==='auto';
  const manual=atlas?.maps.find(m=>m.id===filter);
  const context=automatic?(nearbyTerminal?`Near ${nearbyTerminal.name}`:locationState==='locating'?'Finding your location…':locationState==='live'?'All terminals':'Location off'):manual?.name||'All terminals';
  if($('location-context').textContent!==context)$('location-context').textContent=context;
  $('location-context').dataset.state=nearbyTerminal||locationState==='live'?'ready':locationState;
  const option=$('terminal-filter').querySelector('option[value="auto"]');
  if(option)option.textContent=nearbyTerminal?`Nearby · ${nearbyTerminal.name}`:'Nearby · automatic';
}
function markCurrentMap(){
  document.querySelectorAll('.map-card').forEach(b=>{b.classList.toggle('active',b.dataset.map===current.id);b.setAttribute('aria-pressed',String(b.dataset.map===current.id));});
}
function selectContextMap(id){
  const target=atlas?.maps.find(m=>m.id===(['bastenaken','hanze'].includes(id)?'south':id));
  if(!target||selected||target.id===current.id)return;
  if(!street)renderMap(target);else{current=target;markCurrentMap();}
}
function locationStateChanged(state){
  const previous=nearbyTerminal;locationState=state;
  if(state!=='locating')nearbyTerminal=null;
  updateLocationContext();
  if(previous&&!nearbyTerminal&&$('terminal-filter').value==='auto'&&document.body.classList.contains('searching')&&$('destination').value)showResults(false);
}
function parkingArea(hit){
  const names={bastenaken:'Bastenaken',hanze:'Hanze',toyota:'Toyota',north:'Noordelijke Insteek',nissan:'Nissan',south:'Zuidelijke Insteek'};
  const region=hit.parking.terminal;
  return (region&&region!==hit.map.id?(names[region]||region)+' · ':'')+hit.map.name;
}
function locationChanged(fix){
  const previous=nearbyTerminal;
  nearbyTerminal=detectTerminal(fix,terminalData,{previous});locationState='live';updateLocationContext();
  if($('terminal-filter').value!=='auto'||previous?.id===nearbyTerminal?.id)return;
  selectContextMap(nearbyTerminal?.mapId||nearbyTerminal?.id);
  if(document.body.classList.contains('searching')&&$('destination').value)showResults(false);
}
function closeSearch(){
  document.body.classList.remove('searching');$('search-results').hidden=true;$('welcome-content').hidden=true;
  $('destination-card').hidden=!selected;
  const settings=$('search-settings');if(settings)settings.open=false;
}
function viewSelectedPlan(){
  if(!selected)return;closeSearch();street=false;renderMap(selected.map,selectedPlanParking());mapUI.closeOptions();
}
function viewMapArea(hit=null){
  const filter=$('terminal-filter').value;
  hit??=selected||{map:current,parking:{terminal:filter==='auto'?nearbyTerminal?.id:filter}};
  closeSearch();mapUI.closeOptions();
  if(!street){street=true;renderMap(hit.map||current);}
  const area=destinationOverview(hit,terminalData);
  if(!area)return;
  map.fire('dragstart');map.stopHeadingUp?.();map.setBearing?.(0);
  map.fitBounds(area.bounds,{paddingTopLeft:[24,145],paddingBottomRight:[70,220],maxZoom:16,animate:false});
}
function selectedPlanParking(){
  if(!selected)return null;
  const indices=selected.approachSourceIndices;
  if(!Array.isArray(indices))return selected.parking;
  const points=indices.map(index=>selected.parking.points[index]).filter(Boolean);
  return points.length?{...selected.parking,points}:selected.parking;
}
function setViewButtons() {
  $('plan-view').classList.toggle('active',!street);$('street-view').classList.toggle('active',street);
  $('plan-view').setAttribute('aria-pressed',String(!street));$('street-view').setAttribute('aria-pressed',String(street));
  $('street-notice').hidden=!street;
  $('layout-return').hidden=street;
  $('all-parkings').removeAttribute('aria-pressed');
  $('all-parkings').querySelector('span').textContent='All parkings';
  $('all-parkings').title='Show parking areas on the live map';
}
function fit() {
  if(street) {map.fitBounds([[51.265,3.18],[51.33,3.265]],{padding:[35,100]});return;}
  const mobile=matchMedia('(max-width:680px)').matches;
  map.fitBounds(mapBounds,{paddingTopLeft:mobile?[15,90]:[25,125],paddingBottomRight:mobile?[55,130]:[65,185],animate:false});
  fitZoom=map.getZoom();updateNodes();
}
function renderMap(next=current, focus=null) {
  current=next; map?.remove();
  document.querySelector('.map-workspace').classList.toggle('street-mode',street);
  if (currentImage) {currentImage.onload=null;currentImage.onerror=null;}
  setViewButtons();
  $('map-title').textContent=street?'Port of Zeebrugge':current.name;
  document.querySelector('.live-pill').textContent=street?'GPS MAP':'CODE LAYOUT';
  $('map-subtitle').textContent=street?'GPS position · parking codes · route':`${current.parkings.length} parking references · ${current.historical?'older source plan':'terminal document'}`;
  $('map-date').textContent=street?'Routing data © OpenStreetMap contributors':`Plan: ${current.date}`;
  markCurrentMap();
  map=L.map('map',{crs:street?L.CRS.EPSG3857:L.CRS.Simple,zoomControl:false,minZoom:street?8:-5,maxZoom:street?19:2,zoomSnap:.25,zoomDelta:.5,attributionControl:street,rotate:street,rotateControl:false,dragRotate:false,touchRotate:false,shiftKeyRotate:false,preventPageGestures:false});
  if(street)optimizeDrivingMap(map);
  nodes=L.layerGroup().addTo(map);selectedLayers=L.layerGroup().addTo(map);
    $('map-loading').hidden=street;
  if(street) {
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('Routing data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>');
    for(const t of [{name:'Zuidelijke Insteek',pos:[51.2946906,3.2413519]},{name:'Noordelijke Insteek',pos:[51.3218156,3.2131578]}]) {
      L.marker(t.pos,{icon:L.divIcon({className:'terminal-dot',iconSize:[16,16]}),title:t.name+' · approximate terminal location'}).addTo(map).bindTooltip(t.name+' · approximate terminal location');
    }
    fit();
  } else {
    mapBounds=[[0,0],[current.height,current.width]];
    map.setMaxBounds([[-current.height,-current.width],[current.height*2,current.width*2]]);
    fit();
    const image=L.imageOverlay(current.image,mapBounds,{interactive:false,alt:`${current.name} independent code layout, ${current.date}`}).addTo(map);
    image.on('load',()=>{$('map-loading').hidden=true;});
    image.on('error',()=>{$('map-loading').textContent='Map could not load. Reconnect and reload to save it offline.';});
    currentImage=image.getElement();
    if(currentImage?.complete && currentImage.naturalWidth) $('map-loading').hidden=true;
    map.on('zoomend',updateNodes);fit();
    if(focus) highlight(focus);
  }
  gps.bind(map,street);
  satellite.bind(map,street);
}
function updateNodes() {
  if(street || !nodes) return;
  nodes.clearLayers();
  const all=map.getZoom()>fitZoom+.6;
  const popular=['H61','H26','HA1','CH1','H60','A01','VA'];
  const ranges=new Set();
  for(const parking of current.parkings) {
    if(parking.printedRange&&ranges.has(parking.printedRange))continue;
    if(parking.printedRange)ranges.add(parking.printedRange);
    if(!all && !popular.includes(parking.code))continue;
    for(const point of parking.points) {
      L.circleMarker(toLatLng(point),{radius:all?12:7,stroke:false,fillColor:'#244e47',fillOpacity:0,bubblingMouseEvents:false})
        .addTo(nodes).bindTooltip(parking.printedRange||parking.code,{className:'parking-tip',direction:'top',offset:[0,-4]})
        .on('click',()=>{
          if(!parking.printedRange)return choose({map:current,parking,line:null});
          const group=current.parkings.filter(p=>p.printedRange===parking.printedRange);
          renderSearchResults(group.map(p=>({map:current,parking:p,line:null})),parking.printedRange);
        });
    }
  }
}
function highlight(parking) {
  selectedLayers.clearLayers();
  const points=parking.points ?? [parking];
  for(const point of points) {
    L.circle(toLatLng(point),{radius:Math.max(18,current.width*.009),className:'destination-ring'}).addTo(selectedLayers);
    L.marker(toLatLng(point),{keyboard:false,interactive:false,icon:L.divIcon({className:'destination-marker',html:`<span class="destination-pin"><strong>${esc(parking.code)}</strong></span>`,iconSize:[0,0],iconAnchor:[0,0]})}).addTo(selectedLayers);
  }
  const view=map.getContainer().getBoundingClientRect();
  const back=$('layout-return').getBoundingClientRect(),card=$('destination-card').getBoundingClientRect();
  const sideCard=view.width>=600&&view.width>view.height;
  const left=sideCard?Math.min(view.width*.56,card.right-view.left+32):44;
  const top=Math.max(52,back.bottom-view.top+36),bottom=sideCard?42:Math.max(52,view.bottom-card.top+36);
  if(view.height-top-bottom<55||view.width-left<165){
    map.setView(toLatLng(points[0]),Math.max(0,fitZoom+2),{animate:false});
  }else{
    map.fitBounds(points.map(toLatLng),{animate:false,paddingTopLeft:[left,top],
      paddingBottomRight:[113,bottom],maxZoom:Math.max(0,Math.min(.5,fitZoom+3))});
  }
}
function renderRecents() {
  $('recents-section').hidden=!recents.length;
  $('recent-list').replaceChildren();
  recents.forEach(item=>{
    const m=atlas.maps.find(m=>m.id===item.map),p=m?.parkings.find(p=>p.code===item.code);if(!m||!p)return;
    const base={map:m,parking:p,line:item.line,approach:item.approach},choices=destinationChoices(base,catalogue),hit=choices.length===1?choices[0]:base;
    const b=document.createElement('button');b.className='recent-row';
    b.innerHTML=`<span class="result-icon">${icon('clock')}</span><span><strong>${esc(p.code)}${item.line?` · line ${esc(item.line)}`:''}</strong><small>${hit.approachName?esc(hit.approachName)+' · ':''}${esc(m.name)}</small></span>${icon('arrow')}`;
    b.onclick=()=>choose(hit);$('recent-list').append(b);
  });
}
function saveRecent(hit) {
  recents=[{map:hit.map.id,code:hit.parking.code,line:hit.line ?? null,...(hit.approach?{approach:hit.approach}:{})},...recents.filter(r=>!(r.map===hit.map.id&&r.code===hit.parking.code&&r.line===(hit.line??null)&&(r.approach||null)===(hit.approach||null)))].slice(0,5);
  try {localStorage.setItem('portway-recents',JSON.stringify(recents));} catch {}
  renderRecents();
}
function choose(hit, remember=true) {
  clearTimeout(debounce);
  const choices=destinationChoices(hit,catalogue);
  if(choices.length>1){
    $('destination').value=hit.parking.code+(hit.line?' line '+hit.line:'');$('line').value='';
    renderSearchResults(choices,hit.parking.code);return;
  }
  hit=choices[0]||hit;
  gps.clearRoute();
  document.body.classList.add('has-destination');
  selected=hit;closeSearch();$('destination').blur();
  $('search-results').hidden=true;$('welcome-content').hidden=true;
  $('destination').value=hit.parking.code+(hit.line?' line '+hit.line:'');$('line').value='';
  current=hit.map;markCurrentMap();
  if(!street){street=true;renderMap(hit.map);}else gps.draw();
  $('destination-card').hidden=false;
  $('destination-card').innerHTML=`<div class="destination-top"><div><div class="destination-kicker">YOUR DESTINATION</div><div class="destination-code">${esc(hit.parking.code)}</div>${hit.line?`<div class="destination-line">Line ${esc(hit.line)}</div>`:''}</div><button class="icon-button" id="clear-destination" aria-label="Clear destination">${icon('close')}</button></div>

    <div class="destination-meta">${hit.approachName?`<small>${esc(hit.approachName)} · </small>`:''}${esc(parkingArea(hit))}${hit.map.historical?' · Older plan':''}<span class="destination-routing-scope"></span></div>
    <div class="line-note"></div>
    <div class="destination-actions"><button class="primary" id="route-button">${icon('route')} Route coverage ${icon('arrow')}</button><button class="secondary" id="view-plan-button">Layout</button><button class="secondary" id="share-button" aria-label="Share destination">${icon('share')}</button></div>
    <div class="parking-safety">Use only while parked · No truck routing</div>`;
  $('clear-destination').onclick=clearDestination;
  $('route-button').onclick=()=>gps.navigate(selected);
  $('view-plan-button').onclick=viewSelectedPlan;
  $('share-button').onclick=shareDestination;
  renderGPSActions();
  if(remember)saveRecent(hit);
  const url=new URL(location.href);url.search='';url.searchParams.set('map',hit.map.id);url.searchParams.set('parking',hit.parking.code);if(hit.line)url.searchParams.set('line',hit.line);if(hit.approach)url.searchParams.set('approach',hit.approach);history.replaceState(null,'',url);
  if(!gps.pinFor(hit))viewMapArea(hit);else gps.preview(hit);
}
function renderGPSActions(){
  if(!selected)return;
  const pin=gps.pinFor(selected);
  const internal=pin?.automatic&&pin.routingScope==='terminal-internal';
  const areaEntry=isAreaEntry(pin),areaApproach=isAreaApproach(pin);
  const shared=pin?.automatic&&pin.scope==='parking-group-approach';
  const scopeText=!pin?'Location unverified':areaEntry?'Area entrance':areaApproach?'Area approach':internal?'Within Nissan only':shared?'Shared approach':pin.automatic?'Parking approach':'Saved on device';
  $('route-button').innerHTML=internal&&!areaEntry&&!areaApproach?'Route inside Nissan':`${icon(pin?'route':'globe')} ${areaEntry||areaApproach?'Route to area':pin?'Start route':'Show on map'} ${icon('arrow')}`;
  const scope=$('destination-card').querySelector('.destination-routing-scope');
  scope.textContent=scopeText;
  scope.dataset.limited=String(!pin||areaEntry||areaApproach||internal||shared);
  $('view-plan-button').hidden=!pin;
  let button=$('save-gps-button');
  if(!button){button=document.createElement('button');button.id='save-gps-button';button.className='secondary destination-options-button';$('destination-options').append(button);}
  $('destination-options').hidden=false;
  button.textContent=pin?.automatic?'Refine destination location':pin?'Manage saved GPS point':'Save this parking’s GPS location';button.onclick=()=>gps.setup(selected);
  const note=$('destination-card').querySelector('.line-note');
  const line=selected.line&&!pin?.exactLine?' Find line '+selected.line+' by the signs.':'';
  if(!pin){
    const archived=selected.map.historical&&destinationEvidenceGap(selected,catalogue);
    note.textContent=archived?.reason?archived.reason+(/dispatch/i.test(archived.reason)?'':' Check with dispatch.'):'Position unverified. Only the terminal area is shown. Check with dispatch.';
  }
  else if(!pin.automatic)note.textContent=(pin.method==='gps'?'Your GPS point (±'+Math.round(pin.accuracy)+' m).':'Your selected map point.')+line;
  else if(areaApproach||areaEntry){
    const limit=pin.areaAccessNote?.includes('railway-crossing')?'Stops before the railway crossing.':areaEntry?'Shared entrance only.':'Shared access road only.';
    const detail=selected.map.historical&&selected.parking.code==='BDR'?'Older BDR near Natie 3. Current BDR is elsewhere.':
      /railway|rail crossing/i.test(pin.areaAccessNote||'')?'Check railway access and signs.':limit;
    note.textContent=(internal?'Within Nissan only. ':'')+detail+' Exact parking unconfirmed.'+line;
  }else if(internal)note.textContent='Internal roads only. Gate connection unconfirmed.'+line;
  else note.textContent=(shared?'Shared access road. Check the parking signs.':'Route ends on the access road.')+line;
}
function clearDestination() {
  clearTimeout(debounce);
  gps.clearRoute();
  document.body.classList.remove('has-destination');
  selected=null;$('destination-card').hidden=true;$('welcome-content').hidden=false;$('search-results').hidden=true;$('destination').value='';$('line').value='';$('search-error').hidden=true;
  $('destination-options').hidden=true;
  history.replaceState(null,'',location.pathname);if(!street){street=true;renderMap();}
  closeSearch();gps.draw();
}
function query() {
  const parsed=parseDestination($('destination').value);
  const line=$('line').value.trim();
  if(line && !/^[1-9]\d{0,3}$/.test(line))return {error:'Enter a whole line number between 1 and 9999.'};
  if(parsed.error)return parsed;
  return {...parsed,line:parsed.line||line};
}
function showResults(submitted=false) {
  clearTimeout(debounce);
  const parsed=query();$('search-error').hidden=!parsed.error;
  if(parsed.error){$('search-error').textContent=parsed.error;$('search-results').hidden=true;return;}
  if(!parsed.parking){if(submitted){$('search-error').hidden=false;$('search-error').textContent='Enter a parking reference, for example H61.';$('destination').focus();}return;}
  const filter=$('terminal-filter').value;
  const expanded=searchParkings(atlas.maps,$('destination').value,filter,{preferredTerminal:filter==='auto'?nearbyTerminal?.id:null}).flatMap(h=>destinationChoices({...h,line:parsed.line},catalogue));
  // Some old codes refer to a different part of the port. Only merge
  // duplicates when both maps lead to the same actual endpoint.
  const keyOf=hit=>parkingKey({...hit,line:null});
  const currentHits=new Map(expanded.filter(h=>!h.map.historical).map(h=>[keyOf(h),h]));
  const results=expanded.filter(hit=>{
    if(!hit.map.historical)return true;
    const newer=currentHits.get(keyOf(hit));
    if(!newer)return true;
    const a=gps.pinFor(hit),b=gps.pinFor(newer);
    return a?.lat!==b?.lat||a?.lon!==b?.lon;
  });
  const exact=results.filter(r=>r.exactMatch);
  if(submitted && exact.length===1){choose(exact[0]);return;}
  if(submitted&&exact.length>1){renderSearchResults(exact,parsed.parking);return;}
  renderSearchResults(results,parsed.parking);
}
function renderSearchResults(results,parking){
  $('search-results').hidden=false;$('welcome-content').hidden=true;$('destination-card').hidden=true;
  document.body.classList.add('searching');
  $('result-count').textContent=(results.some(r=>r.preferred)&&nearbyTerminal?`${nearbyTerminal.name} first · `:'')+(results.length>40?`${results.length} matches · first 40`:`${results.length} found`);
  $('result-list').replaceChildren();
  if(!results.length){const p=document.createElement('p');p.className='result-list-note';p.textContent=`No indexed parking matches “${parking}”${$('terminal-filter').value!=='all'?' in this terminal':''}. Try another map or a shorter reference. You can also browse the code layouts.`;$('result-list').append(p);}
  for(const hit of results.slice(0,40)){
    const pin=gps.pinFor(hit),coverage=!pin?'Location unverified':isAreaEntry(pin)?'Area entrance route':isAreaApproach(pin)?'Area road approach':pin.automatic&&pin.routingScope==='terminal-internal'?'Within Nissan only':pin.scope==='parking-group-approach'?'Shared approach':'GPS route';
    const b=document.createElement('button');b.type='button';b.className='result-row';
    b.dataset.terminal=hit.matchedTerminal||hit.map.id;b.dataset.preferred=String(!!hit.preferred);
    b.innerHTML=`<span class="result-icon">${icon('pin')}</span><span><strong>${esc(hit.parking.code)}${hit.line?` · line ${esc(hit.line)}`:''}</strong><small>${hit.approachName?esc(hit.approachName)+' · ':''}${esc(parkingArea(hit))} · ${esc(coverage)}${hit.map.historical?' · older plan':''}</small></span>${icon('arrow')}`;
    b.onclick=()=>choose(hit);$('result-list').append(b);
  }
}
function showSource() {
  dialog(`<h2>${esc(current.name)}</h2><p>${esc(current.note)}</p><p><strong>Plan date:</strong> ${esc(current.date)}<br><strong>Source page:</strong> ${current.page}<br><strong>Indexed references:</strong> ${current.parkings.length}</p><h3>What the marker means</h3><p>Markers identify labels on the code layout. They do not establish the precise entrance, current availability, an exact line position or a verified driving route. Older plans may differ from the current terminal layout.</p><a class="primary" href="${esc(current.source)}#page=${current.page}" target="_blank" rel="noopener">Open original PDF ${icon('external')}</a>`);
}
function showAbout() {
  dialog(`<h2>QuayPin · Zeebrugge</h2><p>Independent parking finder for authorised terminal users. Check the route while parked in a designated place. Never use your phone while driving.</p><h3>Where the route ends</h3><p>Road approaches and shared entrances may serve several codes. Check signs and dispatch instructions for the final parking and line. No live vehicle tracking, gate status or truck-specific directions are available.</p><p>Code layouts show the relative positions of labels in source documents. Older layouts may have changed. The GPS map and routes use separate geographic data. Personal pins stay on this device.</p><h3>Source documents</h3><ul class="source-list">${atlas.maps.map(m=>`<li><a href="${esc(m.source)}#page=${m.page}" target="_blank" rel="noopener">${esc(m.name)} ${icon('external')}</a><br>${esc(m.date)} · page ${m.page}</li>`).join('')}</ul><p>Parking references from terminal publications and the Cewez brochure. Routing geometry © OpenStreetMap contributors.</p>`);
}
async function shareDestination() {
  const pin=gps.pinFor(selected);
  const scope=!pin?'Terminal overview only':!pin.automatic?'Personal pin excluded':isAreaEntry(pin)?'Area entrance':isAreaApproach(pin)?'Area approach':pin.routingScope==='terminal-internal'?'Inside terminal only':pin.scope==='parking-group-approach'?'Shared approach':'Parking approach';
  const text=`QuayPin · ${selected.map.name} · ${selected.parking.code}${selected.approachName?` · ${selected.approachName}`:''}${selected.line?` · line ${selected.line}`:''} · ${scope}${pin?.routingScope==='terminal-internal'&&isAreaApproach(pin)?' · Inside Nissan only':''}${selected.map.historical?' · Older plan':''}`;
  const url=location.href;
  if(navigator.share){try{await navigator.share({title:'QuayPin destination',text,url});return;}catch(e){if(e.name==='AbortError')return;}}
  try{await navigator.clipboard.writeText(url);toast('Destination link copied. It opens this parking and keeps the line reference.');}catch{dialog(`<h2>Share this destination</h2><p>${esc(text)}</p><p>Copy the link below. Other devices need access to the server hosting this app.</p><input aria-label="Destination link" readonly value="${esc(url)}" style="width:100%;padding:10px">`);}
}
async function offlineSetup() {
  if(!('serviceWorker' in navigator)){ $('offline-status').textContent='Offline maps not supported';return; }
  try {
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    $('offline-status').textContent=navigator.onLine?'Maps saved offline':'Offline · saved maps';
  } catch { $('offline-status').textContent='Offline download unavailable'; }
}
let installPrompt;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}};
window.addEventListener('online',()=>$('offline-status').textContent=navigator.serviceWorker?.controller?'Maps saved offline':'Online');
window.addEventListener('offline',()=>$('offline-status').textContent=navigator.serviceWorker?.controller?'Offline · saved maps':'Offline');

try {
  const responses=await Promise.all([fetch('./data.json'),fetch('./destinations.json'),fetch('./terminals.json')]);
  if(responses.some(r=>!r.ok))throw new Error('catalogue');
  [atlas,catalogue,terminalData]=await Promise.all(responses.map(r=>r.json()));
  current=atlas.maps[0];
  for(const m of atlas.maps){
    const option=document.createElement('option');option.value=m.id;option.textContent=m.name+(m.historical&&!['bastenaken','hanze'].includes(m.id)?' · older':'');$('terminal-filter').append(option);
    const b=document.createElement('button');b.className='map-card';b.dataset.map=m.id;b.title=m.name+' · '+m.date;
    b.innerHTML=`<img src="${esc(m.image)}" alt="" loading="lazy"><strong>${esc(m.name)}</strong><span>${m.historical?'Older layout':m.id==='south'?'September 2026':'Code layout'}</span>`;
    b.onclick=()=>{clearDestination();street=false;$('terminal-filter').value=m.id;updateLocationContext();renderMap(m);mapUI.closeOptions();};$('map-library').append(b);
  }
  $('catalogue-count').textContent=`6 plans · ${atlas.maps.reduce((n,m)=>n+m.parkings.length,0)} references`;
  renderMap();renderRecents();updateLocationContext();
  $('search-form').onsubmit=e=>{e.preventDefault();showResults(true);};
  $('destination').oninput=()=>{clearTimeout(debounce);if(!$('destination').value){clearDestination();return;}debounce=setTimeout(()=>showResults(false),180);};
  $('line').oninput=()=>{if($('destination').value)showResults(false);};
  $('terminal-filter').onchange=()=>{const filter=$('terminal-filter').value;selectContextMap(filter==='auto'?(nearbyTerminal?.mapId||nearbyTerminal?.id):filter);updateLocationContext();if($('destination').value)showResults(false);};
  $('destination').onfocus=()=>{if($('search-settings'))$('search-settings').open=false;document.body.classList.add('searching');if($('destination').value)showResults(false);else $('welcome-content').hidden=false;};
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('.sidebar')&&!e.target.closest('#destination-card'))closeSearch();});
  document.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{$('destination').value=b.dataset.quick;$('line').value='';$('terminal-filter').value='all';showResults(true);});
  $('clear-recents').onclick=()=>{recents=[];try{localStorage.removeItem('portway-recents');}catch{}renderRecents();};
  $('plan-view').onclick=()=>{if(street){street=false;renderMap(current,selectedPlanParking());}mapUI.closeOptions();};
  $('street-view').onclick=$('layout-return').onclick=()=>{if(!street){street=true;renderMap();if(selected)gps.preview(selected);}mapUI.closeOptions();};
  $('all-parkings').onclick=()=>viewMapArea();
  $('zoom-in').onclick=()=>map.zoomIn(undefined,{animate:satellite.state!=='ready'});$('zoom-out').onclick=()=>map.zoomOut(undefined,{animate:satellite.state!=='ready'});$('fit-map').onclick=()=>{if(!gps.fitRoute())fit();};$('locate').onclick=()=>gps.start();$('live-gps-start').onclick=()=>gps.start();
  $('source').onclick=showSource;$('about').onclick=showAbout;
  document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();$('destination').focus();}if(e.key==='Escape'&&!$('info-dialog').open){if(document.body.classList.contains('searching')){closeSearch();$('destination').blur();}else clearDestination();}});
  const params=new URL(location.href).searchParams, m=atlas.maps.find(m=>m.id===params.get('map'));
  const p=m?.parkings.find(p=>normalizeCode(p.code)===normalizeCode(params.get('parking')));
  if(m&&p){const line=params.get('line');choose({map:m,parking:p,line:/^[1-9]\d{0,3}$/.test(line??'')?line:null,approach:params.get('approach')},false);}
  gps.start({quiet:true});
  if(selected){if(gps.pinFor(selected))gps.preview(selected);else viewMapArea(selected);}
  offlineSetup();
} catch(e) {
  console.error(e);$('map-loading').hidden=false;$('map-loading').textContent='Could not load the map library. Reconnect and reload.';$('offline-status').textContent='Map library unavailable';
}
