import {normalizeCode} from './core.mjs';

// Staff parking pins provided by the operator of PortWay, in degrees north/east.
// Keep these independent of the internal vehicle-storage codes and road graph.
const dms=(degrees,minutes,seconds)=>Number((degrees+minutes/60+seconds/3600).toFixed(8));
export const staffParkings=[
  {id:'ico-bastenaken',name:'ICO Bastenaken',lat:dms(51,18,5.1),lon:dms(3,13,21.4)},
  {id:'ico-hanze-toyota',name:'ICO Hanze & Toyota',lat:dms(51,17,35.5),lon:dms(3,14,44.2),aliases:['Hanze','Toyota']},
  {id:'ico-cto',name:'ICO CTO',lat:dms(51,19,45.3),lon:dms(3,13,3.3)},
  {id:'cldn-canadakaai',name:'CLdN Canadakaai',lat:dms(51,18,28.1),lon:dms(3,14,20.1)},
  {id:'wwl-canadakaai',name:'WWL Canadakaai',lat:dms(51,18,55.5),lon:dms(3,14,12.1)},
  {id:'wwl-toyota',name:'WWL Toyota',lat:dms(51,18,16.3),lon:dms(3,14,38.5)},
  {id:'wwl-orcelle',name:'WWL Orcelle',lat:dms(51,18,26.8),lon:dms(3,12,47.7)},
  {id:'cldn-hermez',name:'CLdN Hermeskaai',lat:dms(51,20,23.1),lon:dms(3,13,34.2),aliases:['Hermes','Hermez']}
];

export function searchStaffParkings(input){
  const key=normalizeCode(input);
  if(!key||/\d/.test(key))return [];
  const query=key.replace(/PERSONEELSPARKING|PERSONEEL|STAFFPARKING|STAFF|PARKING/g,'');
  if(!query&&/^(PERSONEEL(SPARKING)?|STAFF(PARKING)?)$/.test(key))return staffParkings.slice();
  // BA and CA are existing terminal codes, even though they start place names.
  if(query.length<2||query==='BA'||query==='CA')return [];
  return staffParkings.filter(({name,aliases=[]})=>{
    const [company,...place]=name.split(' ');
    const operator=normalizeCode(company);
    // Allow 'Toyota ICO', but 'Toyota I' is already an internal parking search.
    return [place.join(' '),...aliases].map(normalizeCode).some(term=>
      term.startsWith(query)||(operator+term).startsWith(query)||term+operator===query);
  });
}

export function directionsURL({lat,lon}){
  const params=new URLSearchParams({api:'1',destination:`${lat},${lon}`,travelmode:'driving',dir_action:'navigate'});
  return 'https://www.google.com/maps/dir/?'+params;
}
