// Remakes the download page pictures from our own sample house. Needs the preview on 5199.
//   node site-1-plan.mjs DIR; node site-2-pictures.mjs DIR; node site-3-crops.mjs DIR ../download-page
import { chromium } from './browser.mjs';
const EXE = (await import('./chrome.mjs')).chromePath();
const E=.5,I=.36; const o=[];
// walls: segments [x1,y1,x2,y2,thick] with gaps cut for doors/windows
const wall=(x1,y1,x2,y2,t)=>{const h=y1===y2; o.push(h?`<rect x="${x1}" y="${y1-t/2}" width="${x2-x1}" height="${t}"/>`:`<rect x="${x1-t/2}" y="${y1}" width="${t}" height="${y2-y1}"/>`)};
const run=(dir,c,a,b,t,gaps)=>{let p=a;for(const [g1,g2] of [...gaps].sort((m,n)=>m[0]-n[0])){dir==='h'?wall(p,c,g1,c,t):wall(c,p,c,g1,t);p=g2}dir==='h'?wall(p,c,b,c,t):wall(c,p,c,b,t)};
const L=7,R=51,T=7,B=35,e=E/2;
run('h',T,L-e,R+e,E,[[13,19],[31,35],[43,47]]);
run('h',B,L-e,R+e,E,[[10,14],[20,23],[30.5,32.5],[41,46]]);
run('v',L,T-e,B+e,E,[[9.5,13.5],[17,20],[26,30]]);
run('v',R,T-e,B+e,E,[[11,15],[27,31]]);
run('v',27,T,B,I,[[19.8,22.8]]);
run('h',23.2,L,R,I,[[15,18],[29,31.5],[38,40.67]]);
run('h',19.2,27,R,I,[[35,37.67],[40,42.67]]);
run('v',38.8,T,19.2,I,[]);
run('v',36.2,23.2,B,I,[]);
const thin=[];
const win=(d,c,a,b)=>{for(const k of [-.25,0,.25]) thin.push(d==='h'?`M${a} ${c+k}H${b}`:`M${c+k} ${a}V${b}`); thin.push(d==='h'?`M${a} ${c-.25}V${c+.25}M${b} ${c-.25}V${c+.25}`:`M${c-.25} ${a}H${c+.25}M${c-.25} ${b}H${c+.25}`)};
win('h',T,13,19);win('h',T,31,35);win('h',T,43,47);win('h',B,10,14);win('h',B,30.5,32.5);win('h',B,41,46);win('v',L,9.5,13.5);win('v',L,26,30);win('v',R,11,15);win('v',R,27,31);
// doors: leaf + swing
const door=(hx,hy,lx,ly,sx,sy,sw)=>{const r=Math.hypot(lx-hx,ly-hy);thin.push(`M${hx} ${hy}L${lx} ${ly}A${r} ${r} 0 0 ${sw} ${sx} ${sy}`)};
door(15,23.2,15,26.2,18,23.2,0);door(27,19.8,24,19.8,27,22.8,0);door(35,19.2,35,16.53,37.67,19.2,1);door(42.67,19.2,42.67,16.53,40,19.2,0);door(29,23.2,29,25.7,31.5,23.2,0);door(38,23.2,38,25.87,40.67,23.2,0);door(7,20,10,20,7,17,0);door(20,35,20,32,23,35,1);
// fixtures
const fx=`<path d="M7.25 32.75H19.2V34.75M9.25 32.75V31M7.25 31H9.25"/><rect x="10.6" y="33.1" width="2.8" height="1.4" rx=".2"/><rect x="16" y="32.75" width="2.6" height="2"/><circle cx="16.7" cy="33.3" r=".3"/><circle cx="17.9" cy="33.3" r=".3"/><circle cx="16.7" cy="34.2" r=".3"/><circle cx="17.9" cy="34.2" r=".3"/><rect x="33.4" y="27.5" width="2.6" height="5"/><rect x="33.7" y="27.8" width="2" height="4.4" rx=".7"/><rect x="27.2" y="27" width="1.9" height="3"/><ellipse cx="28.1" cy="28.5" rx=".55" ry=".75"/><rect x="27.2" y="31.6" width=".8" height="1.7"/><ellipse cx="28.9" cy="32.45" rx=".9" ry=".65"/>`;
// outlets: something to count
const outlets=[[10,8.2],[23,8.2],[25.8,13],[8.2,15.2],[25.9,26.5],[24.5,24.4],[25.9,33.2],[29,8.2],[37.6,8.2],[28.2,14],[41,8.2],[49,8.2],[49.8,17.6],[33.3,20.4],[48.6,20.4],[35.2,24.4],[37.4,27.6],[37.4,33],[44,24.4],[49.8,25]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r=".42"/><path d="M${x-.15} ${y-.66}V${y+.66}M${x+.15} ${y-.66}V${y+.66}"/>`).join('');
const ft=(v)=>{const i=Math.round(v*12);return `${Math.floor(i/12)}'-${i%12}"`};
const dim=[];const dh=(y,xs)=>{dim.push(`<path d="M${xs[0]} ${y}H${xs.at(-1)}"/>`);xs.forEach(x=>dim.push(`<path d="M${x} ${y-.6}V${y+.6}M${x-.25} ${y+.25}L${x+.25} ${y-.25}"/>`));for(let i=1;i<xs.length;i++)dim.push(`<text x="${(xs[i]+xs[i-1])/2}" y="${y-.3}">${ft(xs[i]-xs[i-1])}</text>`)};
const dv=(x,ys)=>{dim.push(`<path d="M${x} ${ys[0]}V${ys.at(-1)}"/>`);ys.forEach(y=>dim.push(`<path d="M${x-.6} ${y}H${x+.6}M${x-.25} ${y+.25}L${x+.25} ${y-.25}"/>`));for(let i=1;i<ys.length;i++){const m=(ys[i]+ys[i-1])/2;dim.push(`<text transform="translate(${x-.3} ${m}) rotate(-90)">${ft(ys[i]-ys[i-1])}</text>`)}};
dh(4.6,[7,27,38.8,51]);dh(2.6,[7,51]);dv(4.6,[7,23.2,35]);dv(2.6,[7,35]);
const names=[[17,15,'LIVING ROOM'],[17,28,'KITCHEN'],[32.9,12.5,'BEDROOM 1'],[44.9,12.5,'BEDROOM 2'],[45.6,21.4,'HALL'],[31.4,26.9,'BATH'],[44.5,29,'PRIMARY BEDROOM']];
const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 44" width="17in" height="11in" font-family="Arial">
<rect x=".8" y=".8" width="66.4" height="42.4" fill="none" stroke="#000" stroke-width=".12"/>
<g fill="#222">${o.join('')}</g><g fill="none" stroke="#222" stroke-width=".05"><path d="${thin.join('')}"/>${fx}</g><g fill="none" stroke="#222" stroke-width=".07">${outlets}</g>
<g fill="none" stroke="#444" stroke-width=".04" font-size=".8" text-anchor="middle">${dim.join('').replaceAll('<text ','<text fill="#222" stroke="none" ')}</g>
<g font-size=".85" text-anchor="middle" fill="#111">${names.map(([x,y,t])=>`<text x="${x}" y="${y}">${t}</text>`).join('')}</g>
<g stroke="#000" stroke-width=".08" fill="none"><path d="M54.5 .8V43.2M54.5 33H67.2M54.5 37H67.2M54.5 40H67.2"/></g>
<g fill="#111"><text x="55.4" y="34.6" font-size=".8">SAMPLE HOUSE</text><text x="55.4" y="36" font-size=".7">Example drawing, not a real job</text><text x="55.4" y="38.8" font-size=".9">MAIN FLOOR PLAN</text><text x="55.4" y="41.2" font-size=".7">SCALE: 1/4" = 1'-0"</text><text x="62.8" y="42.4" font-size="1.4">A1</text>
<text x="7" y="39" font-size="1.1">MAIN FLOOR PLAN</text><text x="7" y="40.3" font-size=".75">SCALE: 1/4" = 1'-0"</text></g></svg>`;
const b=await chromium.launch({executablePath:EXE});const p=await b.newPage({viewport:{width:1632,height:1056}});
await p.setContent(`<style>@page{size:17in 11in;margin:0}body{margin:0}svg{display:block}</style>${svg}`);
await p.pdf({path:process.argv[2]+'/Sample house.pdf',width:'17in',height:'11in',pageRanges:'1',printBackground:true});
await p.screenshot({path:process.argv[2]+'/plan.png'});await b.close();
