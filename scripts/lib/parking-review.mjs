// The ticket for a physical check must never prefill the measured coordinates
// with an estimated road arrival. Each source and each approach gets a row.
const csv=value=>'"'+String(Array.isArray(value)?value.join('; '):value??'').replaceAll('"','""')+'"';
export function parkingReview(report,{worksheet=false}={}){
 const fields=['map','code','approachName','precision','individualParkingVerified','routingScope','sourceIndexed','searchable','routeReady','withinTerminalReady','locationEvidenceConsistent','surveyedDestination','issues','approachLatitude','approachLongitude','locationLimitation','historicalPlan','sourceDate','reference'];
 if(worksheet)fields.push('confirmedParkingLatitude','confirmedParkingLongitude','permittedVehicleTypes','entryRoad','siteConfirmedOn','notes');
 const rows=report.rows.map(r=>({...r,approachLatitude:r.target?.lat.toFixed(7),approachLongitude:r.target?.lon.toFixed(7),
  locationLimitation:r.locationLimitation||(!r.routeReady?'Internal roads only. Gate connection unconfirmed.':r.precision==='area-entry-only'?'Shared entrance. Confirm the individual parking.':r.precision==='area-approach-only'||r.precision==='shared-area-approach'?'Shared approach. Confirm gate and individual parking.':r.historicalPlan?'Older drawing. Check current code and road.':'Road approach. Check final parking and line.')}));
 if(worksheet){
  const rank=r=>!r.target?0:!r.routeReady?1:r.historicalPlan?2:r.precision.startsWith('area-')?3:4;
  rows.sort((a,b)=>rank(a)-rank(b)||a.reference.localeCompare(b.reference,'en',{numeric:true}));
 }
 return [fields.join(','),...rows.map(row=>fields.map(k=>csv(row[k])).join(','))].join('\n')+'\n';
}
