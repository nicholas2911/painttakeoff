import { chromium } from 'playwright-core'; import fs from 'node:fs';
const EXE=(await import('./chrome.mjs')).chromePath(); const [D,OUT]=process.argv.slice(2);
const b=await chromium.launch({executablePath:EXE}); const p=await b.newPage();
// file, crop in css px of the 1400x875 page (pictures are 1.5x), output
const jobs=[['s1','step-1-open.webp',0,0,1400,875],['s2','step-2-measure.webp',0,0,1400,875],['s4','step-3-price.webp',290,60,820,755],['s5','flooring-price.webp',290,20,820,755]];
for(const [f,o,x,y,w,h] of jobs){
 const src='data:image/png;base64,'+fs.readFileSync(`${D}/${f}.png`,'base64');
 const url=await p.evaluate(async([src,x,y,w,h])=>{const i=new Image();i.src=src;await i.decode();const c=document.createElement('canvas');c.width=w*1.5;c.height=h*1.5;c.getContext('2d').drawImage(i,x*1.5,y*1.5,w*1.5,h*1.5,0,0,w*1.5,h*1.5);return c.toDataURL('image/webp',.86)},[src,x,y,w,h]);
 fs.writeFileSync(`${OUT}/${o}`,Buffer.from(url.split(',')[1],'base64')); console.log(o,w*1.5,h*1.5,fs.statSync(`${OUT}/${o}`).size);
}
await b.close();
