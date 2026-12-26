/* Runs the test readers over every demo novel, checks each ending's route, and writes theme/assets/nv-example.json (the
   landing's 3D example). node tools/make_example.js demos.json   (demos.json = {title: Stories.clean_story(data)}) */
global.window=global; global.document={addEventListener(){},getElementById(){return 1}}; global.localStorage={getItem(){return null},setItem(){}};
const fs=require('fs'),W=__dirname+'/../theme/assets/';
global.UI={esc:x=>x,icon:()=>''}; const ev=(0,eval);
ev(fs.readFileSync(W+'nv-runtime.js','utf8')); if(!global.NV) global.NV=NovellaRuntime();
ev(fs.readFileSync(W+'nv-tools.js','utf8')); ev(fs.readFileSync(W+'nv-readers.js','utf8'));
const d=JSON.parse(fs.readFileSync(process.argv[2]));
(async()=>{ for(const k in d){const r=await NVR.run(d[k]);
 console.log(k,'sure',r.sure,Object.keys(r.endings).map(e=>d[k].scenes.find(s=>s.id===e).ending.title+':'+r.endings[e].pct.toFixed(1)+(r.endings[e].route?'':' NONE')).join(' | '),'never',r.never.length,'stuck',r.stuck.length);
 for(const e in r.endings) if(r.endings[e].route){const w=NVR.scenesOf(d[k],r.endings[e].route); if(w[w.length-1]!==e) console.log('  ROUTE BROKEN',e,w[w.length-1]);}
 if(/Lantern Night/.test(k)){ const g=NVR.graph(d[k],r); g.nodes.forEach(n=>{n.share=+n.share.toFixed(3);delete n.tested;if(!n.bad)delete n.bad;if(!n.lost)delete n.lost;}); g.links.forEach(l=>l.share=+l.share.toFixed(3));
  const o={title:k,readers:1000,graph:g,ways:{}}; Object.keys(r.endings).forEach(e=>o.ways[e]={pct:r.endings[e].pct,picks:r.endings[e].route.length,scenes:NVR.scenesOf(d[k],r.endings[e].route)});
  fs.writeFileSync(W+'nv-example.json',JSON.stringify(o)); console.log('  example',fs.statSync(W+'nv-example.json').size); } }})();
