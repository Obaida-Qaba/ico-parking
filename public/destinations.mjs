import {parkingKey,validPin} from './navigation.mjs';

export const isAreaEntry=pin=>!!pin?.automatic&&pin.precision==='area-entry-only';
export const isAreaApproach=pin=>!!pin?.automatic&&pin.precision==='area-approach-only';

// The visual position can be inside an area. Route calculations always use
// the road point returned by resolveDestination, or the user's saved pin.
export function displayPoint(pin){
  if(!pin||pin.automatic===false)return pin;
  return [pin.rowPosition,pin.blockPosition,pin.labelPosition].find(validPin)||pin;
}

export function destinationEvidenceGap(hit,catalogue={}) {
  if(!hit)return null;
  const code=hit.parking.code,canonical=['bastenaken','hanze'].includes(hit.map.id)?'south':hit.map.id;
  const gaps=catalogue.evidenceGaps||[];
  const find=id=>gaps.find(gap=>(gap.key||`${gap.sourceMap}:${gap.code}`)===`${id}:${code}`);
  return find(hit.map.id)||find(canonical)||null;
}

function builtIn(hit,catalogue) {
  const direct=catalogue?.destinations?.[`${hit.map.id}:${hit.parking.code}`];
  const point=validPin(direct)?direct:catalogue?.destinations?.[parkingKey({...hit,line:null,approach:null}).replace(/:parking$/,'')];
  if(point&&Object.hasOwn(point,'supportedMaps')&&(!Array.isArray(point.supportedMaps)||!point.supportedMaps.includes(hit.map.id)))return null;
  return point;
}

/** Repeated names in separate compounds need a stable, explicit area choice. */
export function destinationChoices(hit,catalogue={}) {
  if(!hit)return [];
  const point=builtIn(hit,catalogue);
  if(!point?.chooseApproach)return [hit];
  const options=(point.approaches||[]).filter(option=>validPin(option)&&option.id&&option.name);
  const selected=options.find(option=>option.id===hit.approach);
  return (selected?[selected]:options).map(option=>({...hit,approach:option.id,approachName:option.name,approachSourceIndices:option.sourceIndicesByMap?.[hit.map.id]||option.sourceIndices}));
}

// A historical drawing can reuse a current parking name for a different area.
// Only documented aliases can share a device pin. Keep restricted sources
// separate even when a newer catalogue adds a second, independent approach.
export function savedKey(hit,catalogue={}){
  const key=parkingKey(hit);
  if(!['bastenaken','hanze'].includes(hit.map.id))return key;
  const primary=catalogue.destinations?.['south:'+hit.parking.code];
  const own=catalogue.destinations?.[hit.map.id+':'+hit.parking.code];
  if(primary?.supportedMaps&&!primary.supportedMaps.includes(hit.map.id) ||
     own&&primary&&(own.lat!==primary.lat||own.lon!==primary.lon)){
    return hit.map.id+key.slice('south'.length);
  }
  return key;
}

/** Saved measurements can refine a built-in parking approach; PDF line labels are never treated as GPS fixes. */
export function resolveDestination(hit,saved={},catalogue={}) {
  if(!hit)return null;
  let point=builtIn(hit,catalogue);
  if(point?.chooseApproach){
    const option=point.approaches?.find(option=>option.id===hit.approach&&validPin(option));
    if(!option)return null;
    point={...point,...option,approachName:option.name};
  }
  const exactKey=savedKey(hit,catalogue),parkingKeyOnly=savedKey({...hit,line:null},catalogue);
  const exact=saved[exactKey];
  if(validPin(exact))return {...exact,automatic:false,exactLine:!!hit.line,scope:hit.line?'line':'parking'};
  const parking=saved[parkingKeyOnly];
  if(validPin(parking))return {...parking,automatic:false,exactLine:false,scope:'parking'};
  if(validPin(point))return {...point,automatic:true,exactLine:false,scope:point.scope==='parking-group-approach'?'parking-group-approach':'parking-approach'};
  return null;
}
