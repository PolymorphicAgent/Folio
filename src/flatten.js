/* ===== Flatten pages to images (v1.8.1): every page of a download becomes one picture =====
   This file: the pure block (the choice, the options it joins, the page's drawing ops, the picture's samples, what a
   flattened file keeps). The stage in the writer, the dialog row and the save message join it in later steps.
   The decisions behind every rule are in the v1.8.1 progress note (D1 to D16) and docs/notes/pdf-output.md. */

/* ===== Flatten pages to images (pure, unit-tested) ===== */
const FL_DPIS=[72,150,300];
/* The choice {dpi,fmt,keep}, validated: anything unknown becomes 150 dpi, PNG, no recognized text */
function flChoice(f){
  f=f&&typeof f==='object'?f:{};
  return {dpi:FL_DPIS.includes(f.dpi)?f.dpi:150,fmt:f.fmt==='jpeg'?'jpeg':'png',keep:f.keep===true};
}
/* A download's options with the flatten choice added. Off (or none) returns the options as they are, null included;
   on with no options is Original plus flatten, so the writer's stages still run */
function dlWithFlat(o,f){
  if(!f||!f.on) return o;
  return {...(o||{preset:'original'}),flat:flChoice(f)};
}
/* The content of a flattened page: the picture across the page's visible box v=[x0,y0,x1,y1] (name with its slash) */
function flOps(v,name){
  return `q ${nf(v[2]-v[0])} 0 0 ${nf(v[3]-v[1])} ${nf(v[0])} ${nf(v[1])} cm ${name} Do Q\n`;
}
/* Samples of a canvas's RGBA bytes: one component when every pixel is gray, else three; alpha is dropped (the page is
   drawn on white). Returns {s,comps} */
function flSamples(rgba){
  const n=rgba.length>>2;
  let gray=true;
  for(let i=0,j=0;i<n;i++,j+=4) if(rgba[j]!==rgba[j+1]||rgba[j]!==rgba[j+2]){gray=false;break;}
  if(gray){const s=new Uint8Array(n);for(let i=0;i<n;i++) s[i]=rgba[i*4];return {s,comps:1};}
  const s=new Uint8Array(n*3);
  for(let i=0,j=0,k=0;i<n;i++,j+=4,k+=3){s[k]=rgba[j];s[k+1]=rgba[j+1];s[k+2]=rgba[j+2];}
  return {s,comps:3};
}
/* What a flattened file keeps (the names without their slash): a page's keys (Contents and Resources are made anew),
   the catalog's, and the Info dictionary's */
const FL_PAGE_KEEP=['Type','Parent','MediaBox','CropBox','Rotate','UserUnit'];
const FL_CAT_KEEP=['Type','Pages','Version'];
const FL_INFO_KEEP=['Producer','CreationDate','ModDate'];
/* ===== end of flatten ===== */
