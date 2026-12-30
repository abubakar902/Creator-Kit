const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const safeColor=(value,fallback="#202020")=>/^#[0-9a-f]{6}$/i.test(String(value||""))?value:fallback;
const n=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const wrap=(text,maxChars)=>{const out=[];for(const paragraph of String(text??"").split(/\r?\n/)){let line="";for(const word of paragraph.split(/\s+/)){if(line&&line.length+word.length+1>maxChars){out.push(line);line=word;}else line+=(line?" ":"")+word;}out.push(line);}return out;};
const textSvg=(text,x,y,w,h,style={})=>{const font=Math.max(8,n(style.fontSize,22)),maxChars=Math.max(4,Math.floor(w/(font*.56))),lines=wrap(text,maxChars),lineHeight=font*n(style.lineHeight,1.3),align=style.textAlign||"left",anchor=align==="center"?"middle":align==="right"?"end":"start",start=align==="center"?x+w/2:align==="right"?x+w:x;return '<text x="'+start+'" y="'+(y+font)+'" fill="'+safeColor(style.color)+'" font-family="'+esc(style.fontFamily||"Arial, sans-serif")+'" font-size="'+font+'" font-weight="'+n(style.fontWeight,400)+'" font-style="'+(style.fontStyle==="italic"?"italic":"normal")+'" text-anchor="'+anchor+'">'+lines.map((line,i)=>'<tspan x="'+start+'" dy="'+(i?lineHeight:0)+'">'+esc(line)+'</tspan>').join("")+'</text>';};
function slideSvg(doc,index,width=1920,height=1080){
 const slide=doc.slides[index],ratio=doc.aspectRatio==="9:16"?height/width:doc.aspectRatio==="4:3"?4/3:9/16; if(doc.aspectRatio==="9:16"){width=1080;height=1920}else if(doc.aspectRatio==="4:3"){width=1440;height=1080}else{width=1920;height=1080;}
 const bg=slide.background||{},background=bg.type==="gradient"?'<defs><linearGradient id="bg"><stop offset="0%" stop-color="'+safeColor(bg.color,"#ffffff")+'"/><stop offset="100%" stop-color="'+safeColor(bg.secondary,"#dddddd")+'"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#bg)"/>':'<rect width="100%" height="100%" fill="'+safeColor(bg.color,"#ffffff")+'"/>',parts=[background];
 for(const el of [...(slide.elements||[])].filter(item=>item.visible!==false).sort((a,b)=>n(a.zIndex)-n(b.zIndex))){
  const g=el.geometry||{},x=n(g.x)*width,y=n(g.y)*height,w=n(g.width,.3)*width,h=n(g.height,.15)*height,transform=g.rotation?' transform="rotate('+n(g.rotation)+' '+(x+w/2)+' '+(y+h/2)+')"':"",s=el.style||{},c=el.content||{};
  if(el.type==="text"){parts.push('<g'+transform+'>'+textSvg(typeof c==="string"?c:c.text||"",x,y,w,h,s)+'</g>');}
  else if(el.type==="shape"||el.type==="line"){
   const type=c.shapeType||"rectangle",fill=s.background?.enabled===false?"none":safeColor(s.fill||s.background?.color,"#a968e7"),stroke=s.stroke?safeColor(s.stroke):"none",sw=Math.max(0,n(s.strokeWidth,1));
   if(type==="ellipse")parts.push('<ellipse cx="'+(x+w/2)+'" cy="'+(y+h/2)+'" rx="'+w/2+'" ry="'+h/2+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"'+transform+'/>');
   else if(type==="triangle")parts.push('<polygon points="'+(x+w/2)+","+y+" "+(x+w)+","+(y+h)+" "+x+","+(y+h)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"'+transform+'/>');
   else if(type==="diamond")parts.push('<polygon points="'+(x+w/2)+","+y+" "+(x+w)+","+(y+h/2)+" "+(x+w/2)+","+(y+h)+" "+x+","+(y+h/2)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"'+transform+'/>');
   else if(type==="line"||type==="arrow")parts.push('<line x1="'+x+'" y1="'+(y+h/2)+'" x2="'+(x+w)+'" y2="'+(y+h/2)+'" stroke="'+safeColor(s.stroke||s.fill,"#a968e7")+'" stroke-width="'+Math.max(2,sw)+'"'+(s.dash==="dashed"?' stroke-dasharray="10 7"':"")+'/>');
   else parts.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+(type==="rounded-rectangle"?n(s.radius,12):0)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" opacity="'+n(s.opacity,1)+'"'+transform+'/>');
  }else if(el.type==="image"&&c.src){const fit=c.fit||"contain";parts.push('<svg x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" viewBox="0 0 100 100" preserveAspectRatio="'+(fit==="cover"?"xMidYMid slice":fit==="fill"?"none":"xMidYMid meet")+'"><image href="'+esc(c.src)+'" x="0" y="0" width="100" height="100" preserveAspectRatio="none"/></svg>');}
  else if(el.type==="table"){
   const rows=[c.headers||[],...(c.rows||[])],cols=Math.max(1,c.columns||Math.max(1,...rows.map(r=>r.length))),cellW=w/cols,cellH=h/Math.max(1,rows.length);
   rows.forEach((row,ri)=>Array.from({length:cols},(_,ci)=>{const cx=x+ci*cellW,cy=y+ri*cellH,fill=ri===0?s.headerFill||"#39264f":s.cellFill||"#ffffff",color=ri===0?s.headerColor||"#ffffff":s.cellColor||"#202020";parts.push('<rect x="'+cx+'" y="'+cy+'" width="'+cellW+'" height="'+cellH+'" fill="'+safeColor(fill)+'" stroke="'+safeColor(s.borderColor,"#d8cce4")+'" stroke-width="1"/>');parts.push(textSvg(row[ci]??"",cx+8,cy+2,cellW-16,cellH-4,{fontSize:Math.min(22,cellH*.32),color,fontWeight:ri===0?700:400}));}));
  }else if(el.type==="chart"){
   const vals=(c.values||[]).slice(0,30),labels=c.labels||[],max=Math.max(1,...vals),gap=w/Math.max(1,vals.length);
   vals.forEach((value,i)=>{const bh=Math.max(2,(h*.7)*n(value)/max),bx=x+i*gap+gap*.18;parts.push('<rect x="'+bx+'" y="'+(y+h*.78-bh)+'" width="'+gap*.64+'" height="'+bh+'" rx="4" fill="'+safeColor(s.palette?.[i%s.palette.length]||"#9b6cff")+'"/>');parts.push(textSvg(String(labels[i]||i+1),bx-4,y+h*.8,gap*.72,h*.18,{fontSize:Math.min(18,h*.1),color:s.labelColor||"#ffffff",textAlign:"center"}));});
   if(c.title)parts.push(textSvg(c.title,x,y,w,h*.15,{fontSize:Math.min(26,h*.12),color:s.titleColor||"#ffffff",fontWeight:700}));
  }else if(el.type==="diagram"){parts.push(textSvg(c.label||"Diagram",x,y,w,h,s));}
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'+parts.join("")+'</svg>';
}
export function buildPresentationPrintHtml(doc){
 const slides=(doc.slides||[]).map((slide,index)=>'<section class="page">'+slideSvg({...doc,slides:[slide]},0)+'</section>').join("");
 const ratio=doc.aspectRatio==="9:16"?"9in 16in":doc.aspectRatio==="4:3"?"12in 9in":"16in 9in";
 return '<!doctype html><html><head><meta charset="utf-8"><title>'+esc(doc.name||"Presentation")+'</title><style>@page{size:'+ratio+';margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}.page{width:100%;height:100vh;page-break-after:always;break-after:page;display:grid;place-items:center}.page:last-child{page-break-after:auto;break-after:auto}.page svg{width:100%;height:100%;object-fit:contain}@media print{.page{height:100vh}}</style></head><body>'+slides+'<script>window.addEventListener("load",()=>setTimeout(()=>window.print(),350));</script></body></html>';
}
export async function renderSlidePng(doc,index){
 const svg=slideSvg(doc,index),blob=new Blob([svg],{type:"image/svg+xml"}),url=URL.createObjectURL(blob);
 try{const image=new Image();image.src=url;await image.decode();const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const context=canvas.getContext("2d");if(!context)throw new Error("PNG export is unavailable in this browser.");context.drawImage(image,0,0);return await new Promise((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(new Error("The PNG image could not be created.")),"image/png"));}finally{URL.revokeObjectURL(url);}
}
export async function exportPngBundle(doc){
 const entries=[];for(let i=0;i<doc.slides.length;i++){const blob=await renderSlidePng(doc,i);entries.push(["slide-"+String(i+1).padStart(3,"0")+".png",new Uint8Array(await blob.arrayBuffer())]);}
 const {makeZip}=await import("./pptx.js");return makeZip(entries,"application/zip");
}
