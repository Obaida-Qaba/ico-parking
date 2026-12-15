import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function googleConfig(siteOrigin='https://obaida-qaba.github.io'){
  const apiKey=(process.env.PORTWAY_GOOGLE_MAPS_BROWSER_KEY||'').trim();
  if(!/^AIza[\w-]{30,60}$/.test(apiKey))throw new Error('A restricted Google Maps browser key is required for this deployment.');
  return '// Website-restricted public browser configuration.\nexport const GOOGLE_MAPS=Object.freeze('+JSON.stringify({apiKey,siteOrigin})+');\n';
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  writeFileSync(new URL('../public/google-config.mjs',import.meta.url),googleConfig());
  console.log('Configured Google satellite for the production website.');
}
