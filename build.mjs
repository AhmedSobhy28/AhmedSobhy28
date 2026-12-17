import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import decode from './lib/jpeg-decoder.cjs';
import { sampleData, liveData, streaks, percentages } from './lib/github-data.mjs';

const root = new URL('./', import.meta.url);
const read = rel => readFile(new URL(rel, root));
const write = (rel, data) => writeFile(new URL(rel, root), data);
const cfg = JSON.parse(await read('profile/config.json'));
const logos = JSON.parse(await read('lib/icons.json'));
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && !['--sample','--live'].includes(args[0]))) throw new Error('Usage: node build.mjs [--sample | --live]');
if (!/^#[\dA-F]{6}$/i.test(cfg.accent) || !Array.isArray(cfg.stack) || cfg.stack.length > 16) throw new Error('Set a six-digit accent and at most 16 stack entries in profile/config.json.');
const isLive = args[0] === '--live';
const data = isLive ? await liveData(cfg.username, process.env.GITHUB_TOKEN) : sampleData();
const W = 840, L = 416;
const esc = x => String(x).replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const mix = (a,b,f) => '#' + [1,3,5].map(i => Math.round(parseInt(a.slice(i,i+2),16)*(1-f)+parseInt(b.slice(i,i+2),16)*f).toString(16).padStart(2,'0')).join('');
const palettes = {
  dark: {bg:'#101012', panel:'#17171b', grid:'#252529', border:'#303035', text:'#f9f4ee', mute:'#b1a9a2', accent:cfg.accent, label:mix(cfg.accent,'#ffffff',.37)},
  light:{bg:'#ffffff', panel:'#fcf9f6', grid:'#eee7e2', border:'#e8dfd9', text:'#221b18', mute:'#655853', accent:cfg.accent, label:mix(cfg.accent,'#000000',.30)},
};
const pixelType = {
  A:['01110','11011','10001','11111','10001','10001','10001'], H:['10001','10001','10001','11111','10001','10001','10001'], M:['10001','11011','10101','10101','10001','10001','10001'], E:['11111','10000','10000','11110','10000','10000','11111'], D:['11110','10001','10001','10001','10001','10001','11110'],
  B:['11110','10001','10001','11110','10001','10001','11110'], C:['01111','10000','10000','10000','10000','10000','01111'], F:['11111','10000','10000','11110','10000','10000','10000'], G:['01111','10000','10000','10111','10001','10001','01110'], I:['11111','00100','00100','00100','00100','00100','11111'], J:['00111','00010','00010','00010','00010','10010','01100'], K:['10001','10010','10100','11000','10100','10010','10001'], L:['10000','10000','10000','10000','10000','10000','11111'], N:['10001','10001','11001','10101','10011','10001','10001'], O:['01110','10001','10001','10001','10001','10001','01110'], P:['11110','10001','10001','11110','10000','10000','10000'], Q:['01110','10001','10001','10001','10101','10010','01101'], R:['11110','10001','10001','11110','10100','10010','10001'], S:['01111','10000','10000','01110','00001','00001','11110'], T:['11111','00100','00100','00100','00100','00100','00100'], U:['10001','10001','10001','10001','10001','10001','01110'], V:['10001','10001','10001','10001','10001','01010','00100'], W:['10001','10001','10001','10101','10101','11011','10001'], X:['10001','10001','01010','00100','01010','10001','10001'], Y:['10001','10001','01010','00100','00100','00100','00100'], Z:['11111','00001','00010','00100','01000','10000','11111'], ' ':Array(7).fill('00000'),
};
const style = `text{font-family:ui-monospace,SFMono-Regular,Consolas,'Liberation Mono',monospace} .anim{transform-box:fill-box;transform-origin:center;animation-duration:12s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:linear}.reveal{animation-name:reveal}.noise{animation-name:noise}.flip{animation-name:flip}.drop{animation-name:drop}.draw{animation-name:draw;transform-origin:top}.lightup{animation-name:reveal}@keyframes reveal{0%,var(--start){opacity:0}var(--end),91%{opacity:1}97%,100%{opacity:0}}`;
// Keyframe selectors cannot use custom properties. Stagger with per-element delay, and
// compensate for it by using same-cycle, explicitly generated timing buckets.
const animatedStyle = style.slice(0,style.indexOf('@keyframes')) + Array.from({length:30},(_,i)=>{
  const start = (1+i*.78).toFixed(2), end = (3.5+i*.78).toFixed(2);
  return `.reveal.s${i},.lightup.s${i}{animation-name:r${i}}@keyframes r${i}{0%,${start}%{opacity:0}${end}%,91%{opacity:1}96%,100%{opacity:0}}`+
  (i<16?`.flip.s${i}{animation-name:f${i}}@keyframes f${i}{0%,${start}%{opacity:0;transform:scaleX(.03)}${end}%,91%{opacity:1;transform:scaleX(1)}96%,100%{opacity:0;transform:scaleX(.03)}}`: '')+
  (i<20?`.drop.s${i}{animation-name:d${i}}@keyframes d${i}{0%,${start}%{opacity:0;transform:translateY(-18px)}${end}%,91%{opacity:1;transform:translateY(0)}96%,100%{opacity:0;transform:translateY(0)}}`: '');
}).join('') + `@keyframes noise{0%,5%{opacity:1}24%,100%{opacity:0}}@keyframes draw{0%{opacity:0;transform:scaleY(0)}22%,91%{opacity:1;transform:scaleY(1)}97%,100%{opacity:0;transform:scaleY(0)}}@media(prefers-reduced-motion:reduce){.anim{animation:none!important;opacity:1;transform:none}.noise{display:none}}`;
const rect = (x,y,w,h,fill,rx=0,attr='') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${attr?' '+attr:''}/>`;
const square = (x,y,n,fill,rx=2,attr='') => rect(x,y,n,n,fill,rx,attr);
const text = (x,y,s,size,fill,opt={}) => `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}"${opt.weight?` font-weight="${opt.weight}"`:''}${opt.anchor?` text-anchor="${opt.anchor}"`:''}${opt.spacing?` letter-spacing="${opt.spacing}"`:''}>${esc(s)}</text>`;
const fit = (x,y,s,size,fill,width,opt) => text(x,y,s,Math.min(size,Math.floor(width/(Math.max(1,Array.from(s).length)*.63))),fill,opt);
const step = (body, stage=0, how='reveal') => `<g class="anim ${how} s${Math.min(29,Math.max(0,stage|0))}">${body}</g>`;
const pill = (p,x,y,s) => { const w = s.length*7+20; return rect(x,y,w,22,p.panel,5,`stroke="${p.border}"`) + text(x+10,y+15,s,11,p.label,{weight:700,spacing:.35}); };
const label = (p,x,y,s) => text(x,y,s,12,p.label,{weight:700,spacing:1.25});
const rule = (p,x,y,w) => rect(x,y,w,1,p.border);
const shade = (p,level) => mix(p.grid,p.accent,level);
const path = (d,attrs) => `<path d="${d}" ${attrs}/>`;
const liveLabel = () => data.sample ? 'SAMPLE DATA' : 'GITHUB DATA';
const blockColors = [1,.75,.55,.37,.25,.15];
const figure = new Map();
function card(id,w,h,title,desc,draw,extraStyle='') { figure.set(id,{w,h,title,desc,draw,extraStyle}); }
function section(p, num, name, detail='') {
  return [square(28,25,12,p.accent,3),label(p,50,35,num),text(83,36,name,19,p.text,{weight:700}),detail ? pill(p,W-28-(detail.length*7+20),20,detail) : '',rule(p,28,50,W-56)].join('');
}
function icon(name,x,y,n,fill) {
  if (name === 'Java' && Array.isArray(logos.Java)) return `<g transform="translate(${x} ${y}) scale(${n/128})">${logos.Java.map(d=>path(d,`fill="${fill}"`)).join('')}</g>`;
  if (logos[name]) return `<g transform="translate(${x} ${y}) scale(${n/24})">${path(logos[name],`fill="${fill}"`)}</g>`;
  const commands = name==='Email'? 'M2 5h20v14H2z M2 6l10 7 10-7' : name==='Portfolio'? 'M2 7h20v13H2z M8 7V4h8v3 M2 12h20' : name==='SQL'? 'M4 5a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 5v14a8 3 0 0 0 16 0V5 M4 11a8 3 0 0 0 16 0 M4 15a8 3 0 0 0 16 0' : 'M4 4h16v16H4z M7 12h10 M12 7v10';
  return `<g transform="translate(${x} ${y}) scale(${n/24})">${path(commands,`fill="none" stroke="${fill}" stroke-width="1.65" stroke-linejoin="round"`)}</g>`;
}
function arrow(x,y,color) { return path(`M${x} ${y+10}l9-9m-7 0h7v7`,`fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`); }
function wrap(s,max) {
  const out=[''];
  for(const word of s.split(/\s+/)) {
    if(out.at(-1) && out.at(-1).length+word.length+1>max) out.push(word);
    else out[out.length-1] += `${out.at(-1)?' ':''}${word}`;
  }
  return out;
}

const img = decode(await read('profile/avatar.jpg'), {useTArray:true, formatAsRGBA:true, maxResolutionInMP:20});
const portrait = Array.from({length:40},(_,row)=>Array.from({length:40},(_,col)=>{
  const d = Math.min(img.width,img.height), ox = (img.width-d)/2, oy=(img.height-d)/2;
  let l=0;
  for(let a=0;a<5;a++) for(let b=0;b<5;b++) {
    const i=(Math.min(img.height-1,Math.floor(oy+(row+(a+.5)/5)*d/40))*img.width+Math.min(img.width-1,Math.floor(ox+(col+(b+.5)/5)*d/40)))*4;
    l += (img.data[i]*.2126+img.data[i+1]*.7152+img.data[i+2]*.0722)/25/255;
  }
  return l;
}));

card('header',W,298,`${cfg.fullName} | ${cfg.role}`,`${cfg.fullName}, ${cfg.role}, ${cfg.location}. Pixel portrait and animated name.`,p=>{
  const name = Array.from(cfg.shortName.toUpperCase());
  if (!name.length || name.length>12 || name.some(c=>!pixelType[c])) throw new Error('Use 1 to 12 Latin letters or spaces for shortName.');
  const w = name.length * 6-1, size = Math.min(16,Math.floor(512/w));
  let pic='', grid='', lit='', noise='';
  portrait.forEach((row,y)=>row.forEach((brightness,x)=> {
    const uplift = Math.round(Math.pow(Math.max(0, 1-brightness),.69)*14)/14;
    pic += step(square(32+x*5.5,29+y*5.5,4.65,shade(p,uplift),.65),(x+y)/4);
  }));
  for(let y=0;y<7;y++) for(let x=0;x<w;x++) {
    const cx=286+x*size, cy=85+y*size;
    grid += square(cx,cy,size-3,p.grid,2.2);
    const on = pixelType[name[Math.floor(x/6)]][y][x%6] === '1';
    const n = (x*37+y*19+x*y*11)%29;
    if (n>12) noise += square(cx,cy,size-3,shade(p,.16+(n%7)/10),2.2);
    if (on) lit += step(square(cx,cy,size-3,shade(p,.82+((x+y)%4)/20),2.2),8+(x/w)*15+y/2);
  }
  return rect(26,23,231,231,p.panel,10,`stroke="${p.border}"`)+pic+
    label(p,32,274,'40 × 40 / PORTRAIT')+label(p,286,47,`01 / @${cfg.username}`)+rule(p,286,62,526)+
    grid+`<g class="anim noise">${noise}</g>`+lit+
    step(fit(286,222,cfg.role,18,p.text,526,{weight:700}),20)+step(square(286,242,8,p.accent,2)+fit(305,251,cfg.location,15,p.mute,504),23)+
    rule(p,286,264,526)+fit(286,281,cfg.fullName,12,p.mute,526);
});

const aboutH=83+cfg.about.length*43;
card('about',W,aboutH,'About | Git log',cfg.about.join(' · '),p=>{
  let out=section(p,'02','About','GIT LOG');
  out+='<g class="anim draw">'+rect(43,75,2,Math.max(0,(cfg.about.length-1)*43),p.accent,1)+'</g>';
  const ids=['a4e90c1','b72d5a8','c18f4b2','d0d2e63'];
  cfg.about.forEach((line,i)=>{
    const y=62+i*43;
    out+=step(rect(64,y,748,34,p.panel,6,`stroke="${p.border}"`)+square(39,y+13,10,p.accent,2)+label(p,76,y+22,ids[i%4])+fit(149,y+22,line,15,p.text,651),3+i*5);
  });
  return out;
});

const stackH=74+Math.ceil(cfg.stack.length/4)*47;
card('stack',W,stackH,'Tech stack',cfg.stack.join(', '),p=>{
  let out=section(p,'03','Tech stack',`${String(cfg.stack.length).padStart(2,'0')} TOOLS`);
  cfg.stack.forEach((name,i)=>{
    const x=28+(i%4)*198,y=62+Math.floor(i/4)*47;
    out+=step(rect(x,y,190,38,p.panel,7,`stroke="${p.border}"`)+square(x+6,y+5,28,p.grid,5)+icon(name,x+10,y+9,20,p.label)+fit(x+43,y+24,name,14,p.text,140,{weight:700}),i,'flip');
  });
  return out;
});

const statNames=['Commits','PRs','Issues','Stars','Repos'];
card('stats',W,255,'GitHub stats',`${liveLabel()}. ${data.stats.map((n,i)=>`${n} ${statNames[i]}`).join(', ')}. ${data.scope}.`,p=>{
  let out=section(p,'04','GitHub stats',liveLabel());
  const max=Math.max(1,...data.stats);
  data.stats.forEach((n,i)=>{
    const x=29+i*158,y=60;
    out+=rect(x,y,149,160,p.panel,8,`stroke="${p.border}"`);
    out+=step(text(x+74,y+30,n.toLocaleString('en-US'),22,p.text,{anchor:'middle',weight:700}),11+i);
    const count=n?Math.max(1,Math.round(27*Math.log1p(n)/Math.log1p(max))):0;
    for(let j=0;j<27;j++) {
      const bx=x+48+19*(j%3), by=y+124-9*Math.floor(j/3);
      out+=square(bx,by,8,p.grid,1.4);
      if(j<count) out+=step(square(bx,by,8,shade(p,.35+.65*(j+1)/count),1.4),2+Math.floor(j/2)+i,'drop');
    }
    out+=text(x+74,y+149,statNames[i],13,p.mute,{anchor:'middle'});
  });
  return out+fit(28,241,data.scope,12,p.mute,784);
});

const languages=percentages(data.languages);
card('languages',W,232,'Languages | One square equals 1%',`${liveLabel()}. ${languages.map(v=>`${v.name} ${v.pct}%`).join(', ') || 'No language data'}.`,p=>{
  let out=section(p,'05','Languages',liveLabel());
  const blocks=languages.flatMap((v,i)=>Array(v.pct).fill(i));
  for(let i=0;i<100;i++) {
    const x=29+i%20*25,y=68+Math.floor(i/20)*25;
    out+=square(x,y,21,p.grid,3);
    if(blocks[i]!==undefined) out+=step(square(x,y,21,shade(p,blockColors[blocks[i]]),3),3+i*.22);
  }
  out+=label(p,557,79,'1 SQUARE = 1%');
  languages.forEach((row,i)=>{
    const y=100+i*18;
    out+=step(square(557,y-9,9,shade(p,blockColors[i]),2)+fit(574,y,row.name,13,p.text,182)+text(812,y,`${row.pct}%`,13,p.text,{anchor:'end',weight:700}),8+i*2);
  });
  if(!languages.length) out+=text(557,105,'No reported languages',13,p.mute);
  return out+text(28,217,'By bytes in public, non-fork repositories',12,p.mute);
});

const streak = streaks(data.days);
const utcMonth = new Intl.DateTimeFormat('en-US',{month:'short',timeZone:'UTC'});
const dayLabel = n => `${n} ${n===1?'day':'days'}`;
const startDow = new Date(data.days[0].date).getUTCDay();
const streakAnimation = Array.from({length:streak.length},(_,i)=>{
  const start=(8+18*i/Math.max(1,streak.length-1)).toFixed(3), end=(+start+2).toFixed(3);
  return `.day${i}{animation-name:day${i}}@keyframes day${i}{0%,${start}%{opacity:0}${end}%,91%{opacity:1}96%,100%{opacity:0}}`;
}).join('');
card('streak',W,237,'Contribution streak | Past 365 days',`${liveLabel()}. Longest streak ${dayLabel(streak.length)}. Current streak ${dayLabel(streak.current)}.`,p=>{
  let out=section(p,'06','Contribution streak',liveLabel());
  const gap=13.8, x0=65,y0=83;
  let lastLabel=-6;
  data.days.forEach((d,i)=>{
    const k=i+startDow,week=Math.floor(k/7),x=+(x0+week*gap).toFixed(1),y=y0+k%7*15;
    if(d.date.endsWith('-01') && week-lastLabel>=3){out+=text(x,72,utcMonth.format(new Date(d.date)),10,p.mute);lastLabel=week;}
    const intensity=d.count?Math.min(.78,.21+Math.log1p(d.count)*.19):0;
    out+=square(x,y,10.8,p.grid,2);
    if (d.count) out+=step(square(x,y,10.8,shade(p,intensity),2),2+week*.22);
    if (i>=streak.start && i<streak.start+streak.length) out+=`<g class="anim day${i-streak.start}">${square(x,y,10.8,p.accent,2,`stroke="${p.label}" stroke-width=".85"`)}</g>`;
  });
  for(const [y,t] of [[1,'Mon'],[3,'Wed'],[5,'Fri']]) out+=text(29,y0+y*15+8,t,10,p.mute);
  out+=rule(p,28,195,W-56)+square(29,208,11,p.accent,2,`stroke="${p.label}" stroke-width=".85"`)+fit(49,219,`Longest: ${dayLabel(streak.length)}`,14,p.text,260,{weight:700})+fit(334,219,`Current: ${dayLabel(streak.current)}`,14,p.text,253)+text(812,219,'PAST 365 DAYS',12,p.mute,{anchor:'end'});
  return out;
},streakAnimation);

cfg.projects.forEach((proj,i)=>{
  const desc=wrap(proj.description,86), h=94+Math.max(0,desc.length-1)*18;
  card(`project-${i+1}`,W,h,proj.name,proj.description,p=>{
    let tile='';
    for(let k=0;k<16;k++) tile+=step(square(25+k%4*9,32+Math.floor(k/4)*9,7.5,shade(p,[.18,.42,.76,1][(k*(i+2)+Math.floor(k/4)*3+i)%4]),1.5),k*.8);
    return tile+label(p,80,25,`07 / PROJECT ${String(i+1).padStart(2,'0')}`)+step(fit(80,50,proj.name,20,p.text,625,{weight:700}),8)+desc.map((d,j)=>step(fit(80,73+j*18,d,14,p.mute,721),10+j*2)).join('')+square(777,21,34,p.panel,6,`stroke="${p.border}"`)+arrow(789,32,p.label);
  });
});

cfg.links.forEach((link,i)=>{
  const dest=link.url.replace(/^https:\/\/(www\.)?/,'').replace(/^mailto:/,'').replace(/\/$/,'');
  card(`link-${i+1}`,L,78,link.name,`Open ${link.name}`,p=>{
    let grid='';
    for(let j=0;j<9;j++) grid+=step(square(14+(j%3)*13,19+Math.floor(j/3)*13,11,p.grid,2),j);
    return grid+step(icon(link.name,22,27,22,p.label),6)+fit(62,34,link.name,16,p.text,310,{weight:700})+step(fit(62,53,dest,12,p.mute,312),10)+arrow(387,31,p.label);
  });
});

card('footer',W,113,'git push origin main | Everything up-to-date','Terminal animation completes an orange square progress bar.',p=>{
  let out=square(29,24,14,p.accent,3)+label(p,53,35,'09 / TERMINAL')+text(249,35,'$ git push origin main',15,p.text,{weight:700})+rule(p,28,49,W-56);
  for(let i=0;i<30;i++) out+=square(29+i*26,61,19,p.grid,3)+step(square(29+i*26,61,19,shade(p,.65+(i%6)*.07),3),1+i*.75);
  return out+step(text(29,100,'Everything up-to-date',13,p.label,{weight:700}),24)+step(text(811,100,'100%',13,p.mute,{anchor:'end'}),24);
});

const expected=new Set();
await mkdir(new URL('cards/',root),{recursive:true});
for(const [id,f] of figure) for(const [theme,p] of Object.entries(palettes)){
  const file=`${id}-${theme}.svg`; expected.add(file);
  const payload=`<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}" viewBox="0 0 ${f.w} ${f.h}" role="img" aria-labelledby="title desc"><title id="title">${esc(f.title)}</title><desc id="desc">${esc(f.desc)}</desc><style>${animatedStyle}${f.extraStyle}</style>${rect(.5,.5,f.w-1,f.h-1,p.bg,13,`stroke="${p.border}"`)}${f.draw(p)}</svg>\n`;
  await write(`cards/${file}`,payload);
}
for(const file of await readdir(new URL('cards/',root))) if(/^(header|about|stack|stats|languages|streak|project-\d+|link-\d+|footer)-(dark|light)\.svg$/.test(file) && !expected.has(file)) await unlink(new URL(`cards/${file}`,root));

function picture(id,href) {
  const f = figure.get(id);
  if(href && !/^(https:\/\/|mailto:)/i.test(href)) throw new Error(`Unsupported URL for ${id}`);
  const html=`<picture><source media="(prefers-color-scheme: dark)" srcset="cards/${id}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="cards/${id}-light.svg"><img src="cards/${id}-light.svg" alt="${esc(f.title)}" width="${f.w}"></picture>`;
  return href? `<a href="${esc(href)}">${html}</a>` : html;
}
const sections = ['header','about','stack','stats','languages','streak'].map(id=>`<p align="center">${picture(id)}</p>`);
sections.push(...cfg.projects.map((item,i)=>`<p align="center">${picture(`project-${i+1}`,item.url)}</p>`));
for(let i=0;i<cfg.links.length;i+=2) sections.push(`<p align="center">${cfg.links.slice(i,i+2).map((item,j)=>picture(`link-${i+j+1}`,item.url)).join(' ')}</p>`);
sections.push(`<p align="center">${picture('footer')}</p>`);
await write('README.md',`<!-- Generated from profile/config.json by build.mjs. -->\n\n${sections.join('\n\n')}\n`);
console.log(`Wrote ${expected.size} cards and README.md in ${fileURLToPath(root)} (${data.sample?'SAMPLE DATA, offline':'live GitHub data'}).`);
