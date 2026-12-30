const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
const color=(v,fallback)=>/^#[0-9a-f]{6}$/i.test(v||"")?v:fallback;
export function renderElementContent(el,node){
 const style=el.style||{},data=el.content||{};
 if(el.type==="text"){
  node.textContent=typeof data==="string"?data:data.text||"";
  Object.assign(node.style,{fontFamily:style.fontFamily||"Inter, sans-serif",fontSize:(style.fontSize||22)+"px",fontWeight:style.fontWeight||400,fontStyle:style.fontStyle||"normal",textDecoration:style.textDecoration||"none",color:color(style.color,"#251637"),lineHeight:style.lineHeight||1.3,textAlign:style.textAlign||"left",letterSpacing:(style.letterSpacing||0)+"px",padding:(style.padding||0)+"px",display:"flex",alignItems:style.verticalAlign==="middle"?"center":style.verticalAlign==="bottom"?"end":"start",background:style.highlight&&style.highlight!=="transparent"?style.highlight:"transparent",whiteSpace:"pre-wrap"});
 }else if(el.type==="shape"||el.type==="line"){
  const type=data.shapeType||"rectangle",fill=style.fill||style.background?.color||"#a968e7";
  Object.assign(node.style,{background:style.background?.enabled===false?"transparent":fill,border:style.strokeWidth?style.strokeWidth+"px "+(style.dash||"solid")+" "+(style.stroke||"transparent"):"0",borderRadius:type==="ellipse"?"50%":type==="rounded-rectangle"?(style.radius||16)+"px":type==="line"||type==="arrow"?"0":(style.radius||0)+"px",opacity:style.opacity??1});
  if(type==="triangle"||type==="chevron"){node.style.background="transparent";node.style.clipPath=type==="triangle"?"polygon(50% 0,0 100%,100% 100%)":"polygon(0 0,70% 0,100% 50%,70% 100%,0 100%,30% 50%)";node.style.backgroundColor=fill;}
  if(type==="diamond"){node.style.transform="rotate(45deg) scale(.72)";}
  if(type==="line"||type==="arrow"){node.style.background="transparent";node.style.borderTop=Math.max(2,style.strokeWidth||3)+"px solid "+(style.stroke||fill);node.style.height="0";if(type==="arrow"){const tip=make("span","shape-arrow-tip");node.append(tip);}}
 }else if(el.type==="chart"){
  const labels=Array.isArray(data.labels)?data.labels:["A","B","C"],values=Array.isArray(data.values)?data.values:[35,60,85],max=Math.max(1,...values),palette=style.palette||["#a968e7","#6e9ee8","#62c6aa"];
  node.style.background=style.background||"#211832";node.style.color="#fff";
  if(data.title){const title=make("strong","chart-title",data.title);node.append(title);}
  const plot=make("div","chart-plot");labels.forEach((label,i)=>{const group=make("div","chart-column");const bar=make("div","chart-column-bar");bar.style.height=Math.max(2,values[i]/max*100)+"%";bar.style.background=palette[i%palette.length];if(style.showValues!==false)bar.title=String(values[i]);group.append(bar,make("small","chart-label",label));plot.append(group);});node.append(plot);
 }else if(el.type==="table"){
  const table=make("table","slide-table"),thead=make("thead"),tr=make("tr");(data.headers||[]).forEach(v=>{const th=make("th","",v);th.style.background=style.headerFill||"#39264f";th.style.color=style.headerColor||"#fff";tr.append(th);});thead.append(tr);table.append(thead);const tbody=make("tbody");(data.rows||[]).forEach((row,i)=>{const line=make("tr");row.forEach(v=>{const td=make("td","",v);td.style.background=style.alternateRows&&i%2? "#f3eef8":style.cellFill||"#fff";td.style.color=style.cellColor||"#251b30";line.append(td);});tbody.append(line);});table.append(tbody);node.append(table);
 }else if(el.type==="image"){
  const src=data.src||"";if(src){const img=make("img","slide-image");img.src=src;img.alt=data.alt||"";img.draggable=false;img.style.objectFit=data.fit||"contain";node.append(img);}else{node.append(make("div","image-placeholder","＋ Add image"));}
 }else if(el.type==="diagram"){node.append(make("div","diagram-placeholder",data.label||"Diagram"));}
}
