import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync} from 'node:fs';

const svg=readFileSync('public/icon.svg','utf8');
const browser=await chromium.launch();
try {
  for(const size of [192,512]){
    const page=await browser.newPage({viewport:{width:size,height:size}});
    await page.setContent('<style>body{margin:0;background:#102e33}svg{display:block;width:100%}</style>'+svg);
    writeFileSync('public/icon-'+size+'.png',await page.screenshot());
    await page.close();
  }
}finally{await browser.close();}
