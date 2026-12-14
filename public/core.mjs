export function normalizeCode(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function numericCodeKey(code) {
  const parts=code.match(/^([A-Z]+)(\d+)$/);
  return parts?parts[1]+parts[2].replace(/^0+(?=\d)/,''):null;
}

const terminalNames = [
  { id:'bastenaken', pattern:/\bbastenaken(?:\s+terminal)?\b/gi },
  { id:'hanze', pattern:/\bhanze(?:\s+terminal)?\b/gi },
  { id:'north', pattern:/\b(?:noord(?:elijke?\s+insteek(?:terminal|dok)?)?|north(?:ern)?(?:\s+inlet)?|nit)(?:\s+terminal)?\b/gi },
  { id:'south', pattern:/\b(?:zuid(?:elijke?\s+insteek(?:terminal|dok)?)?|south(?:ern)?(?:\s+inlet)?|sit)(?:\s+terminal)?\b/gi },
  { id:'nissan', pattern:/\bnissan(?:\s+terminal)?\b/gi },
  { id:'toyota', pattern:/\btoyota(?:\s+terminal)?\b/gi }
];

export function terminalFromInput(input) {
  for(const terminal of terminalNames) {
    terminal.pattern.lastIndex=0;
    if(terminal.pattern.test(String(input ?? ''))) return terminal.id;
  }
  return null;
}

function stripTerminalNames(input) {
  let result=String(input ?? '');
  for(const terminal of terminalNames) result=result.replace(terminal.pattern,' ');
  return result.replace(/\s+/g,' ').trim();
}

export function parseDestination(input) {
  let raw = stripTerminalNames(input).replace(/^(?:parking|park|parkeerplaats)\s+/i, '');
  let line = null;
  const explicit = raw.match(/\s*(?:\b(?:line|lijn|rij)\b|[/,;])\s*(.*)$/i);
  if (explicit) {
    if (!/^[1-9]\d{0,3}$/.test(explicit[1].trim())) {
      return { parking: normalizeCode(raw.slice(0, explicit.index)), line: null, error: 'Enter a whole line number greater than zero, for example H61 line 15.' };
    }
    line = String(Number(explicit[1].trim()));
    raw = raw.slice(0, explicit.index);
  }
  return { parking: normalizeCode(raw), line, error: null };
}

export function searchParkings(maps, input, mapId = 'all', {preferredTerminal=null} = {}) {
  const filter=terminalFromInput(input) || (['all','auto'].includes(mapId) ? null : mapId);
  return findParkings(maps,input,{filter,local:filter?null:preferredTerminal});
}

/** Place names and GPS rank the results without hiding other terminals. */
export function searchAllParkings(maps, input, {preferredTerminal=null} = {}) {
  return findParkings(maps,input,{universal:true,named:terminalFromInput(input),local:preferredTerminal});
}

function inTerminal(map,parking,terminal) {
  return !!terminal && (map.id===terminal ||
    (map.id==='south' && (terminal==='bastenaken'||terminal==='hanze') && parking.terminal===terminal));
}

const codeOrder=new Intl.Collator(undefined,{numeric:true});

function findParkings(maps,input,{filter=null,local,named=null,universal=false}) {
  const parsed = parseDestination(input);
  if (parsed.error || !parsed.parking) return [];
  const found = [];
  const numericQuery=numericCodeKey(parsed.parking);
  // An explicitly named place may have a differently padded code (Toyota
  // A01 vs North A1). Keep the literal elsewhere and its local equivalent.
  const hasLiteralIn=terminal=>maps.some(map=>map.parkings.some(parking=>
    (!terminal||inTerminal(map,parking,terminal))&&normalizeCode(parking.code)===parsed.parking));
  const hasLiteral=!!numericQuery&&hasLiteralIn(filter);
  const allowNamedAlias=!!named&&hasLiteral&&!hasLiteralIn(named);
  for (const map of maps) {
    for (const parking of map.parkings) {
      if(filter&&!inTerminal(map,parking,filter)) continue;
      const code = normalizeCode(parking.code);
      const literal=code===parsed.parking;
      const typedTerminal=inTerminal(map,parking,named);
      const numericMatch=!!numericQuery&&(!hasLiteral||(allowNamedAlias&&typedTerminal))&&numericCodeKey(code)===numericQuery;
      if (!code.startsWith(parsed.parking)&&!numericMatch) continue;
      const preferred=inTerminal(map,parking,local);
      const matchedTerminal=filter || (typedTerminal ? named : preferred ? local : map.id);
      found.push({ map, parking, line: parsed.line, matchedTerminal, preferred, exactMatch:literal||numericMatch,
        ...(universal?{typedTerminal}:{}),
        rank: (literal ? 0 : numericMatch ? 2 : 10) + (map.historical ? 1 : 0) });
    }
  }
  // Single letters can name a whole series at one terminal and a standalone
  // parking at another. While browsing, put the chosen or nearby series first.
  const browsing=universal&&/^[A-Z]$/.test(parsed.parking);
  return found.sort((a,b)=>
    (browsing&&(Number(b.typedTerminal)-Number(a.typedTerminal)||Number(b.preferred)-Number(a.preferred)))||
    (universal&&(Number(b.exactMatch)-Number(a.exactMatch)||Number(b.typedTerminal)-Number(a.typedTerminal)))||
    Number(b.preferred)-Number(a.preferred) || a.rank-b.rank ||
    codeOrder.compare(a.parking.code,b.parking.code) || (a.map.name??a.map.id).localeCompare(b.map.name??b.map.id));
}

export function routeStatus(parking, line) {
  return {
    available: false,
    title: parking ? 'Internal road guidance is not available yet' : 'Choose a parking first',
    message: line
      ? `The plan locates ${parking?.code ?? 'the parking'}, but does not locate line ${line}. Verified line positions and internal road routes are needed before navigation can guide you there.`
      : 'This plan shows parking locations. Its internal roads, allowed turns and GPS alignment have not been verified for navigation.'
  };
}
