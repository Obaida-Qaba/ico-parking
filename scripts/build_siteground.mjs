import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {googleConfig} from './configure_google.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://portway.be';
const output=new URL('../test-results/portway-siteground.zip',import.meta.url);
const htaccess=String.raw`DirectoryIndex index.html
AddType text/javascript .mjs .js
AddType application/manifest+json .webmanifest
AddType application/json .json
AddType image/svg+xml .svg

<IfModule mod_headers.c>
  # Names stay the same between releases, including sw.js and google-config.mjs.
  <FilesMatch "\.(html|mjs|js|css|json|webmanifest)$">
    Header set Cache-Control "no-cache, must-revalidate"
  </FilesMatch>
</IfModule>

RewriteEngine On
# Keep certificate validation reachable for both names before HTTPS is ready.
RewriteRule ^\.well-known/acme-challenge/ - [L]
RewriteCond %{HTTP_HOST} !^portway\.be(:443)?$ [NC]
RewriteRule ^ ${origin}%{REQUEST_URI} [R=301,L,NE]

# The HTTPS request may have been terminated at SiteGround's proxy.
RewriteCond %{HTTPS} !=on
RewriteCond %{HTTP:X-Forwarded-Proto} !^https(,|$) [NC]
RewriteCond %{HTTP:X-Forwarded-SSL} !^on$ [NC]
RewriteRule ^ ${origin}%{REQUEST_URI} [R=301,L,NE]
`;

// Keep the generated files in memory. The Pages checkout stays untouched.
const overrides={'google-config.mjs':googleConfig(origin),'.htaccess':htaccess};
const tracked=execFileSync('git',['ls-files','-z','--','public/'],{cwd:root,encoding:'utf8'})
  .split('\0').filter(Boolean).map(path=>path.slice('public/'.length));
for(const name of ['index.html','google-config.mjs','sw.js','app.mjs','manifest.webmanifest']){
  if(!tracked.includes(name))throw new Error('Missing tracked app file: '+name);
}

// Python 3 is already used by the catalogue builders. ZipInfo fixes timestamps
// and permissions so identical inputs yield the same archive on each build.
const zip=execFileSync(process.platform==='win32'?'python':'python3',['-c',`
import io, json, pathlib, sys, zipfile
files, overrides = json.load(sys.stdin.buffer)
root = pathlib.Path('public').resolve()
out = io.BytesIO()
with zipfile.ZipFile(out, 'w') as archive:
    for name in sorted(set(files) | set(overrides)):
        if name in overrides:
            data = overrides[name].encode('utf-8')
        else:
            path = root / name
            if not path.is_file() or path.resolve() != path or not path.is_relative_to(root):
                raise ValueError('Unsafe or missing public file: ' + name)
            data = path.read_bytes()
        entry = zipfile.ZipInfo(name)
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
sys.stdout.buffer.write(out.getvalue())
`],{cwd:root,input:JSON.stringify([tracked,overrides]),maxBuffer:32*1024*1024});
mkdirSync(new URL('./',output),{recursive:true});
writeFileSync(output,zip);
console.log('Built '+fileURLToPath(output)+' for '+origin);
