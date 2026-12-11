import {authReady,getAccountProfile,authConfigured} from "../auth/auth-client.js";

const screen=document.getElementById("stateScreen");
const workspace=document.getElementById("workspace");
const shell=document.getElementById("appShell");
const FONT_STACKS={
 serif:'Georgia,"Times New Roman",serif',
 book:'"Garamond","EB Garamond","Times New Roman",serif',
 baskerville:'"Baskerville","Baskerville Old Face","Times New Roman",serif',
 palatino:'"Palatino Linotype","Book Antiqua",Palatino,serif',
 elegant:'"Palatino Linotype","Book Antiqua",serif',
 sans:'Arial,Helvetica,sans-serif',
 humanist:'"Trebuchet MS","Gill Sans",Arial,sans-serif',
 rounded:'"Arial Rounded MT Bold","Trebuchet MS",Arial,sans-serif',
 condensed:'"Arial Narrow","Roboto Condensed","Helvetica Neue",Arial,sans-serif',
 slab:'Rockwell,"Roboto Slab","Courier New",serif',
 typewriter:'"Courier New",Courier,monospace',
 mono:'Consolas,"Liberation Mono",monospace',
 urdu:'"Noto Nastaliq Urdu","Jameel Noori Nastaleeq","Noto Naskh Arabic",serif',
 arabic:'"Noto Naskh Arabic","Amiri","Traditional Arabic",serif'
};
const fontStackFor=key=>FONT_STACKS[key]||FONT_STACKS.serif;

const templates=[
 {id:"vintage-gallop",name:"Vintage Gallop",category:"Cinematic",mood:"Historic · Dramatic",description:"A real moving gallop sequence from the public-domain Muybridge archive.",scene:"midnight",tags:"horse gallop cinematic vintage motion",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/1/18/Muybridge_race_horse.webm",footageSource:"Wikimedia Commons · Muybridge race horse.webm",footageCreator:"Eadweard Muybridge (original photographs); animation by Waugsberg; WebM version by The Nature Box",footageLicense:"Public Domain Mark 1.0",footageDetails:"23 seconds · 1920 × 1080 · 11.55 MB · VP8 WebM",preset:{fontKey:"urdu",fontSize:31,color:"#fff8ef",align:"center",lineSpacing:1.55,letterSpacing:0,opacity:100,fontWeight:700,outlineEnabled:true,outlineColor:"#080812",outlineWidth:2.5,shadowEnabled:true,shadowColor:"#000000",shadowBlur:22,shadowOffsetY:5,glowEnabled:true,glowColor:"#c8a9ff",glowIntensity:12,panel:false,panelColor:"#080812",panelOpacity:44,panelRadius:18,rotation:0,x:50,y:63,entrance:"fade",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:1.1,exitDuration:.9,delay:0,speed:1}},
 {id:"rainbow-falls",name:"Rainbow falls",category:"Nature",mood:"Vibrant · Cinematic",description:"A real moving rainbow above Murchison Falls, with rich tropical colour.",scene:"rainbow-falls",tags:"rainbow waterfall vibrant colorful cinematic nature africa",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/a/a7/V8.webm",footageSource:"Wikimedia Commons · V8.webm · Rainbow over Murchison Falls National Park",footageCreator:"BMKME",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"6.4 seconds · 1920 × 1080 · 3 MB · VP9 WebM",preset:{fontKey:"elegant",fontSize:31,color:"#fffdf4",align:"center",lineSpacing:1.5,letterSpacing:.2,opacity:100,fontWeight:700,outlineEnabled:true,outlineColor:"#12263b",outlineWidth:2.5,shadowEnabled:true,shadowColor:"#071522",shadowBlur:22,shadowOffsetY:5,glowEnabled:true,glowColor:"#78eaff",glowIntensity:17,panel:false,panelColor:"#10243a",panelOpacity:38,panelRadius:18,rotation:0,x:50,y:64,entrance:"fade",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:1,exitDuration:.9,delay:0,speed:1}},
 {id:"sunrise-beach",name:"Pink Horizon",category:"Nature",mood:"Warm · Colourful",description:"A portrait sunrise beach clip with a vivid pink-to-gold horizon.",scene:"sunrise-beach",tags:"pink horizon beach sunrise golden colorful portrait cinematic",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/e/ee/Sunrise_Glow_Over_Surf_Beach_with_Pink_Horizon_and_Vibrant_Sand_Tones.webm",footageSource:"Wikimedia Commons · Sunrise Glow Over Surf Beach with Pink Horizon and Vibrant Sand Tones.webm",footageCreator:"JaredMcKenzie",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"26 seconds · 1080 × 1920 · 6.77 MB · VP9 WebM",preset:{fontKey:"elegant",fontSize:30,color:"#fff5ec",align:"center",lineSpacing:1.5,letterSpacing:.3,opacity:100,fontWeight:700,outlineEnabled:true,outlineColor:"#63364a",outlineWidth:2,shadowEnabled:true,shadowColor:"#3b2031",shadowBlur:22,shadowOffsetY:5,glowEnabled:true,glowColor:"#ffd0a2",glowIntensity:16,panel:false,panelColor:"#3d2437",panelOpacity:36,panelRadius:20,rotation:0,x:50,y:67,entrance:"fade",exit:"fade",loop:"float",direction:"up",entranceDuration:1.1,exitDuration:.9,delay:0,speed:1}},
 {id:"sunset-gold",name:"Golden Horizon",category:"Romantic",mood:"Golden · Dreamy",description:"A real golden sunset over Mexico with a rich amber cinematic palette.",scene:"sunset-gold",tags:"golden sunset mexico amber orange cinematic warm",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/2/27/Golden_sunset_filmed_in_January.webm",footageSource:"Wikimedia Commons · Golden sunset filmed in January.webm",footageCreator:"Vicky Ponce",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"37 seconds · 1920 × 1080 · 16.24 MB · VP8 WebM",preset:{fontKey:"elegant",fontSize:31,color:"#fff4dc",align:"center",lineSpacing:1.48,letterSpacing:.2,opacity:100,fontWeight:700,outlineEnabled:true,outlineColor:"#4b2415",outlineWidth:2.5,shadowEnabled:true,shadowColor:"#30170d",shadowBlur:22,shadowOffsetY:5,glowEnabled:true,glowColor:"#ffc16d",glowIntensity:15,panel:false,panelColor:"#351b13",panelOpacity:38,panelRadius:18,rotation:0,x:50,y:64,entrance:"fade",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:1,exitDuration:.9,delay:0,speed:1}},
 {id:"after-rain",name:"After the rain",category:"Sad",mood:"Moody · Cinematic",description:"A quiet, rain-soaked mood for reflective poetry.",scene:"rain",tags:"rain emotional lonely reflection",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm",footageSource:"Wikimedia Commons · Raindrops against the window in the night city, Las Palmas.webm",footageCreator:"slavikfi (Vjatseslav Robtsenkov)",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"18.2 seconds · 1280 × 720 · 6.49 MB · VP8 WebM",preset:{fontKey:"urdu",fontSize:30,color:"#fff8f2",align:"center",lineSpacing:1.55,letterSpacing:0,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#171020",outlineWidth:2,shadowEnabled:true,shadowColor:"#05030a",shadowBlur:20,shadowOffsetY:5,glowEnabled:false,glowColor:"#b9a5ff",glowIntensity:16,panel:false,panelColor:"#090611",panelOpacity:48,panelRadius:16,rotation:0,x:50,y:62,entrance:"fade",exit:"fade",loop:"float",direction:"up",entranceDuration:1.1,exitDuration:.9,delay:0,speed:1}},
 {id:"midnight-window",name:"Midnight window",category:"Sad",mood:"Deep · Atmospheric",description:"A dark, intimate scene for words that stay unspoken.",scene:"midnight",tags:"night dark lonely",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Glacier_Bay_Entrance_Night_Sky_with_Aurora_and_Moon.webm",footageSource:"Wikimedia Commons · Glacier Bay Entrance Night Sky with Aurora and Moon.webm",footageCreator:"National Park Service",footageLicense:"Public domain · US federal government work",footageDetails:"46 seconds · 1920 × 1080 · 29.87 MB · VP9 WebM",preset:{fontKey:"urdu",fontSize:31,color:"#e9e2ff",align:"center",lineSpacing:1.6,letterSpacing:0,opacity:100,fontWeight:700,outlineEnabled:true,outlineColor:"#090812",outlineWidth:2.5,shadowEnabled:true,shadowColor:"#000000",shadowBlur:24,shadowOffsetY:5,glowEnabled:true,glowColor:"#9b86ff",glowIntensity:12,panel:false,panelColor:"#090611",panelOpacity:52,panelRadius:16,rotation:0,x:50,y:60,entrance:"fade",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:1.3,exitDuration:1,delay:0,speed:.9}},
 {id:"golden-hour",name:"Golden hour",category:"Romantic",mood:"Warm · Dreamy",description:"Soft sunset warmth for love, memories and gentle lines.",scene:"dusk",tags:"sunset love warm",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/After_Sunset_on_the_Sandbar_at_the_Mouth_of_Mission_Creek.webm",footageSource:"Wikimedia Commons · After Sunset on the Sandbar at the Mouth of Mission Creek.webm",footageCreator:"Extemporalist",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"30 seconds · 1280 × 720 · 57.63 MB · VP9 WebM",preset:{fontKey:"elegant",fontSize:30,color:"#fff0d8",align:"center",lineSpacing:1.45,letterSpacing:.3,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#4c2634",outlineWidth:1.5,shadowEnabled:true,shadowColor:"#401d2a",shadowBlur:18,shadowOffsetY:4,glowEnabled:true,glowColor:"#ffc58b",glowIntensity:10,panel:false,panelColor:"#291625",panelOpacity:38,panelRadius:18,rotation:0,x:50,y:65,entrance:"fade",exit:"fade",loop:"float",direction:"up",entranceDuration:1,exitDuration:.9,delay:0,speed:1}},
 {id:"rose-evening",name:"Petal Glow",category:"Romantic",mood:"Soft · Elegant",description:"A real close-up flower video with a soft romantic palette.",scene:"rose",tags:"pink romance evening",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Salvia-pratensis-staminal-lever-honeybee.webm",footageSource:"Wikimedia Commons · Salvia-pratensis-staminal-lever-honeybee.webm",footageCreator:"Falsifizierbar",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"18 seconds · 1080 × 1920 · 16.98 MB · VP9 WebM",preset:{fontKey:"elegant",fontSize:29,color:"#fff1f5",align:"center",lineSpacing:1.5,letterSpacing:.2,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#542d48",outlineWidth:1.5,shadowEnabled:true,shadowColor:"#281020",shadowBlur:16,shadowOffsetY:4,glowEnabled:true,glowColor:"#ffb9d8",glowIntensity:14,panel:false,panelColor:"#281525",panelOpacity:42,panelRadius:20,rotation:0,x:50,y:61,entrance:"zoom",exit:"fade",loop:"pulse",direction:"up",entranceDuration:.9,exitDuration:.8,delay:0,speed:1}},
 {id:"new-beginnings",name:"New beginnings",category:"Motivational",mood:"Epic · Inspiring",description:"A rising dawn atmosphere for hope and fresh starts.",scene:"dawn",tags:"sunrise hope success",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Sunset_timelapse_on_the_beach_in_Libreville%2C_Gabon.webm",footageSource:"Wikimedia Commons · Sunset timelapse on the beach in Libreville, Gabon.webm",footageCreator:"In Old News",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"15 seconds · 1920 × 1080 · 16.94 MB · VP9 WebM",preset:{fontKey:"sans",fontSize:28,color:"#ffffff",align:"center",lineSpacing:1.4,letterSpacing:.5,opacity:100,fontWeight:800,outlineEnabled:true,outlineColor:"#251b48",outlineWidth:2,shadowEnabled:true,shadowColor:"#17102d",shadowBlur:18,shadowOffsetY:5,glowEnabled:true,glowColor:"#ffbf91",glowIntensity:12,panel:false,panelColor:"#17102d",panelOpacity:40,panelRadius:12,rotation:0,x:50,y:58,entrance:"slide",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:.8,exitDuration:.8,delay:0,speed:1}},
 {id:"summit-light",name:"Summit light",category:"Motivational",mood:"Bold · Uplifting",description:"A bright horizon mood for courage and determination.",scene:"summit",tags:"mountain bold courage",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Federation_Hut_near_Mt_Feathertop.webm",footageSource:"Wikimedia Commons · Federation Hut near Mt Feathertop.webm",footageCreator:"Wikimedia Commons contributor; CC0 dedication",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"6.84 seconds · 1920 × 1080 · 4.41 MB · WebM",preset:{fontKey:"sans",fontSize:30,color:"#fffdf5",align:"center",lineSpacing:1.35,letterSpacing:.7,opacity:100,fontWeight:800,outlineEnabled:true,outlineColor:"#24203d",outlineWidth:2.5,shadowEnabled:true,shadowColor:"#15152c",shadowBlur:16,shadowOffsetY:4,glowEnabled:false,glowColor:"#ffe0a0",glowIntensity:12,panel:false,panelColor:"#16152a",panelOpacity:40,panelRadius:12,rotation:0,x:50,y:62,entrance:"zoom",exit:"fade",loop:"pulse",direction:"up",entranceDuration:.7,exitDuration:.8,delay:0,speed:1}},
 {id:"quiet-places",name:"Quiet places",category:"Nature",mood:"Calm · Atmospheric",description:"A peaceful forest palette for thoughtful, grounded words.",scene:"forest",tags:"forest trees calm",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Water_flowing_strem.webm",footageSource:"Wikimedia Commons · Water flowing strem.webm",footageCreator:"BhotaRohit",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"14 seconds · 478 × 850 · 5.72 MB · VP9 WebM",preset:{fontKey:"urdu",fontSize:29,color:"#f2fff1",align:"center",lineSpacing:1.55,letterSpacing:0,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#10231d",outlineWidth:2,shadowEnabled:true,shadowColor:"#07140f",shadowBlur:18,shadowOffsetY:4,glowEnabled:false,glowColor:"#b8e8c4",glowIntensity:10,panel:true,panelColor:"#07140f",panelOpacity:38,panelRadius:18,rotation:0,x:50,y:62,entrance:"fade",exit:"fade",loop:"float",direction:"up",entranceDuration:1.1,exitDuration:.9,delay:0,speed:1}},
 {id:"ocean-breath",name:"Azure Waves",category:"Nature",mood:"Fresh · Serene",description:"Real blue lake-shore waves from Pangong Tso, with a cool cinematic palette.",scene:"ocean",tags:"sea water waves",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Pangong_Tso_Waves.webm",footageSource:"Wikimedia Commons · Pangong Tso Waves.webm",footageCreator:"Satalah",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"3.8 seconds · 1920 × 1080 · 7.14 MB · VP9 WebM",preset:{fontKey:"elegant",fontSize:29,color:"#f0fcff",align:"center",lineSpacing:1.45,letterSpacing:.2,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#123747",outlineWidth:2,shadowEnabled:true,shadowColor:"#06202d",shadowBlur:18,shadowOffsetY:4,glowEnabled:true,glowColor:"#a6eaff",glowIntensity:10,panel:false,panelColor:"#092b3b",panelOpacity:42,panelRadius:18,rotation:0,x:50,y:64,entrance:"fade",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:1,exitDuration:1,delay:0,speed:1}},
 {id:"stardust",name:"Stardust",category:"Dreamy",mood:"Ethereal · Soft",description:"A floating, celestial mood for imaginative poetry.",scene:"dreamy",tags:"stars space fantasy",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Time_Lapse_-_Aurora_Borealis_close_to_Berlin_on_Oktober_01%2C_2025.webm",footageSource:"Wikimedia Commons · Time Lapse - Aurora Borealis close to Berlin on Oktober 01, 2025.webm",footageCreator:"Fritzchens Fritz",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"22 seconds · 1920 × 1080 · 5.37 MB · VP9 WebM",preset:{fontKey:"elegant",fontSize:30,color:"#fff7ff",align:"center",lineSpacing:1.5,letterSpacing:.4,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#30224c",outlineWidth:1.5,shadowEnabled:true,shadowColor:"#130c28",shadowBlur:20,shadowOffsetY:4,glowEnabled:true,glowColor:"#d9b8ff",glowIntensity:18,panel:false,panelColor:"#17112a",panelOpacity:36,panelRadius:18,rotation:0,x:50,y:58,entrance:"zoom",exit:"fade",loop:"float",direction:"up",entranceDuration:1.2,exitDuration:.8,delay:0,speed:.9}},
 {id:"lavender-dream",name:"Lavender dream",category:"Dreamy",mood:"Pastel · Hazy",description:"A gentle lavender atmosphere for delicate, dreamy lines.",scene:"lavender",tags:"purple pastel soft",footageUrl:"https://commons.wikimedia.org/wiki/Special:Redirect/file/Foggy_Aurora_DSC03334.webm",footageSource:"Wikimedia Commons · Foggy Aurora DSC03334.webm",footageCreator:"Fritzchens Fritz",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"26 seconds · 1920 × 1080 · 2.93 MB · AV1 WebM",preset:{fontKey:"serif",fontSize:29,color:"#fffaff",align:"center",lineSpacing:1.5,letterSpacing:.3,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#392b50",outlineWidth:1.5,shadowEnabled:true,shadowColor:"#241a39",shadowBlur:16,shadowOffsetY:4,glowEnabled:true,glowColor:"#edcaff",glowIntensity:14,panel:false,panelColor:"#241a39",panelOpacity:35,panelRadius:20,rotation:0,x:50,y:62,entrance:"fade",exit:"fade",loop:"float",direction:"up",entranceDuration:1,exitDuration:.9,delay:0,speed:1}},
 {id:"cloud-drift",name:"Cloud Drift",category:"Cinematic",mood:"Airy · Ethereal",description:"A portrait flight above the clouds for hopeful, weightless poetry.",scene:"dawn",tags:"clouds sky aerial flight portrait cinematic dreamy",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/2/2d/Flight_over_clouds.webm",footageSource:"Wikimedia Commons · Flight over clouds.webm",footageCreator:"L. Shyamal",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"12 seconds · 1080 × 1920 · 5.94 MB · VP9 WebM",preset:{fontKey:"elegant",fontSize:32,color:"#fffdf7",align:"center",lineSpacing:1.5,letterSpacing:.3,opacity:100,fontWeight:700,outlineEnabled:true,outlineColor:"#28344e",outlineWidth:2,shadowEnabled:true,shadowColor:"#18243c",shadowBlur:22,shadowOffsetY:5,glowEnabled:true,glowColor:"#c8e7ff",glowIntensity:15,panel:false,panelColor:"#17243c",panelOpacity:35,panelRadius:18,rotation:0,x:50,y:66,entrance:"fade",exit:"fade",loop:"float",direction:"up",entranceDuration:1.1,exitDuration:.9,delay:0,speed:1}},
 {id:"river-mirror",name:"River Mirror",category:"Romantic",mood:"Reflective · Luminous",description:"Soft moving reflections on a river in a portrait cinematic frame.",scene:"ocean",tags:"water reflection river portrait cinematic romantic",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/c/cd/Water_surface.webm",footageSource:"Wikimedia Commons · Water surface.webm",footageCreator:"17davidsons",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"22 seconds · 1080 × 1920 · 11.72 MB · VP9 WebM",preset:{fontKey:"book",fontSize:31,color:"#fffaf0",align:"center",lineSpacing:1.5,letterSpacing:.2,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#142b38",outlineWidth:2,shadowEnabled:true,shadowColor:"#061b28",shadowBlur:22,shadowOffsetY:5,glowEnabled:true,glowColor:"#a8e8ee",glowIntensity:13,panel:false,panelColor:"#0a2732",panelOpacity:38,panelRadius:18,rotation:0,x:50,y:65,entrance:"fade",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:1,exitDuration:.9,delay:0,speed:1}},
 {id:"misty-river",name:"Misty River",category:"Cinematic",mood:"Quiet · Atmospheric",description:"A mist-covered river with a calm, cinematic woodland atmosphere.",scene:"forest",tags:"mist river fog woodland nature cinematic",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/3/3d/Misty_river.webm",footageSource:"Wikimedia Commons · Misty river.webm",footageCreator:"Digitura",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"49 seconds · 1920 × 1080 · 44.64 MB · VP9 WebM",preset:{fontKey:"baskerville",fontSize:30,color:"#f6fff9",align:"center",lineSpacing:1.5,letterSpacing:.2,opacity:100,fontWeight:600,outlineEnabled:true,outlineColor:"#14251e",outlineWidth:2.5,shadowEnabled:true,shadowColor:"#08140f",shadowBlur:22,shadowOffsetY:5,glowEnabled:true,glowColor:"#b6e8cb",glowIntensity:12,panel:false,panelColor:"#0b1b15",panelOpacity:42,panelRadius:18,rotation:0,x:50,y:65,entrance:"fade",exit:"fade",loop:"float",direction:"up",entranceDuration:1.1,exitDuration:.9,delay:0,speed:1}},
 {id:"river-stories",name:"River Stories",category:"Motivational",mood:"Natural · Grounded",description:"A close-up of flowing river water over rocks, ideal for thoughtful words.",scene:"ocean",tags:"river rocks flowing water closeup nature cinematic",footageUrl:"https://upload.wikimedia.org/wikipedia/commons/7/7a/River_Bank-Closeup.webm",footageSource:"Wikimedia Commons · River Bank-Closeup.webm",footageCreator:"Chazzie1769",footageLicense:"CC0 1.0 Universal Public Domain Dedication",footageDetails:"11 seconds · 1920 × 1080 · 22.86 MB · VP9 WebM",preset:{fontKey:"slab",fontSize:30,color:"#ffffff",align:"center",lineSpacing:1.45,letterSpacing:.2,opacity:100,fontWeight:700,outlineEnabled:true,outlineColor:"#102733",outlineWidth:2.5,shadowEnabled:true,shadowColor:"#061820",shadowBlur:20,shadowOffsetY:5,glowEnabled:false,glowColor:"#a8e8ee",glowIntensity:12,panel:false,panelColor:"#0b2530",panelOpacity:42,panelRadius:16,rotation:0,x:50,y:64,entrance:"fade",exit:"fade",loop:"gentle-zoom",direction:"up",entranceDuration:1,exitDuration:.9,delay:0,speed:1}}
];

let activeCategory="All";
let activeTemplate=templates[0];
let uploadUrl=null;
let uploadFile=null;

function showError(title,message){
 screen.classList.add("error");
 screen.innerHTML="";
 const mark=document.createElement("div");mark.className="loader";mark.textContent="!";
 const heading=document.createElement("h1");heading.textContent=title;
 const detail=document.createElement("p");detail.textContent=message;
 const link=document.createElement("a");link.href="../index.html";link.className="back-link";link.textContent="Return to Creator Hub";
 screen.append(mark,heading,detail,link);
 shell.setAttribute("aria-busy","false");
}

function renderTemplates(){
 const grid=document.getElementById("templateGrid");
 const query=document.getElementById("templateSearch").value.trim().toLowerCase();
 const filtered=templates.filter(item=>{
  const categoryMatch=activeCategory==="All"||item.category===activeCategory;
  const textMatch=[item.name,item.category,item.mood,item.description,item.tags].join(" ").toLowerCase().includes(query);
  return categoryMatch&&textMatch;
 });
 grid.replaceChildren();
 document.getElementById("templateCount").textContent=filtered.length+" SCENES";
 if(!filtered.length){
  const empty=document.createElement("p");empty.className="empty-state";empty.textContent="No scenes match your search. Try another keyword or category.";grid.append(empty);return;
 }
 for(const item of filtered){
  const button=document.createElement("button");button.type="button";button.className="template-card"+(activeTemplate.id===item.id&&!uploadFile?" selected":"");button.dataset.templateId=item.id;button.setAttribute("aria-pressed",String(activeTemplate.id===item.id&&!uploadFile));
  const art=document.createElement("span");art.className="template-art "+item.scene;
  const number=document.createElement("span");number.textContent=String(templates.indexOf(item)+1).padStart(2,"0");
  const title=document.createElement("b");title.textContent=item.name;art.append(number,title);
  const meta=document.createElement("span");meta.className="template-meta";
  const category=document.createElement("strong");category.textContent=item.category;
  const mood=document.createElement("small");mood.textContent=item.mood;const preset=document.createElement("small");preset.className="template-preset-tag";preset.textContent="TYPE + MOTION PRESET";meta.append(category,mood,preset);if(item.footageUrl){const source=document.createElement("small");source.className="template-footage-tag";source.textContent="REAL VIDEO · LICENSED";meta.append(source);}
  button.append(art,meta);
  button.addEventListener("click",()=>selectTemplate(item));
  grid.append(button);
 }
}

function applyTemplateStylePreset(item){
 const layer=timelineLayers.find(entry=>entry.id===selectedLayerId);
 if(!layer||!item.preset)return;
 const {x,y,...style}=item.preset;
 Object.assign(layer,style,{x,y});
 loadSelectedLayer();
 document.getElementById("positionReadout").textContent="Horizontal "+Math.round(x)+"% · Vertical "+Math.round(y)+"%";
 document.getElementById("typeStatus").textContent=item.name+" style preset applied. You can customize every setting.";
}
function loadTemplateFootage(item){
 const video=document.getElementById("backgroundPreview"),status=document.getElementById("uploadStatus"),state=document.getElementById("previewState");
 if(!item.footageUrl)return;
 const requestId=String((Number(video.dataset.loadRequest)||0)+1);
 video.dataset.loadRequest=requestId;
 const isCurrent=()=>video.dataset.loadRequest===requestId&&activeTemplate?.id===item.id;
 let loadTimer=0,retriedWithoutCors=false,playAttempted=false;
 const clearLoadTimer=()=>{if(loadTimer)window.clearTimeout(loadTimer);loadTimer=0;};
 const playbackButton=document.getElementById("previewPlaybackToggle");
 const setPlaybackButton=mode=>{if(!playbackButton)return;playbackButton.disabled=mode==="loading"||mode==="failed";playbackButton.textContent=mode==="playing"?"Pause background":mode==="loading"?"Loading video…":mode==="failed"?"Video unavailable":"Play background";playbackButton.dataset.state=mode;};
 setPlaybackButton("loading");
 const showFailure=message=>{if(!isCurrent())return;clearLoadTimer();video.pause();video.hidden=true;setPlaybackButton("failed");state.textContent="SCENE PREVIEW";status.textContent=message;};
 const startPlayback=()=>{
  if(!isCurrent()||playAttempted||video.readyState<2)return;
  playAttempted=true;clearLoadTimer();
  video.play().then(()=>{
   if(!isCurrent())return;
   video.controls=false;setPlaybackButton("playing");
   status.textContent=video.dataset.canvasSafe==="true"
    ?"Licensed footage playing · "+item.footageDetails+" · preview and local export access verified."
    :"Preview is playing. This source blocks canvas export in this browser; you can still edit the poetry, but choose another video or upload your own to export.";
  }).catch(()=>{
   if(!isCurrent())return;
   video.controls=false;setPlaybackButton("ready");
   status.textContent="Video is ready. Press Play background if it has not started moving.";
  });
 };
 const armLoadTimer=()=>{clearLoadTimer();loadTimer=window.setTimeout(()=>{
  if(!isCurrent())return;
  if(video.readyState>=2)startPlayback();
  else if(!retriedWithoutCors)retryWithoutCors();
  else showFailure("This video is not responding in this browser. Try another template or upload your own MP4/WebM video.");
 },15000);};
 const retryWithoutCors=()=>{
  if(!isCurrent()||retriedWithoutCors)return;
  retriedWithoutCors=true;clearLoadTimer();playAttempted=false;
  video.pause();video.removeAttribute("src");video.removeAttribute("crossorigin");
  video.dataset.canvasSafe="false";video.load();
  status.textContent="Retrying this video in preview-only mode…";
  video.src=item.footageUrl;video.load();armLoadTimer();
 };
 video.pause();video.removeAttribute("src");video.load();
 video.crossOrigin="anonymous";video.preload="auto";video.muted=true;video.loop=true;video.playsInline=true;video.autoplay=true;video.controls=false;video.hidden=false;
 video.dataset.canvasSafe="pending";
 video.onloadedmetadata=()=>{if(!isCurrent())return;status.textContent="Video found · preparing moving preview…";};
 video.onloadeddata=()=>{
  if(!isCurrent())return;
  try{const probe=document.createElement("canvas");probe.width=2;probe.height=2;const probeContext=probe.getContext("2d");probeContext.drawImage(video,0,0,2,2);probeContext.getImageData(0,0,1,1);video.dataset.canvasSafe="true";}
  catch(error){video.dataset.canvasSafe="false";}
  startPlayback();
 };
 video.oncanplay=()=>startPlayback();
 video.onplaying=()=>{if(isCurrent()){clearLoadTimer();video.controls=false;setPlaybackButton("playing");}};
 video.onpause=()=>{if(isCurrent()&&video.readyState>=2)setPlaybackButton("ready");};
 video.onwaiting=()=>{if(isCurrent())status.textContent="Video buffering…";};
 video.onstalled=()=>{if(isCurrent())status.textContent="Video connection paused. Waiting for footage…";};
 video.onerror=()=>{
  if(!isCurrent())return;
  if(!retriedWithoutCors)retryWithoutCors();
  else showFailure("This video format or source is not supported here. Try another template or upload your own MP4/WebM video.");
 };
 video.src=item.footageUrl;video.load();status.textContent="Loading licensed footage…";armLoadTimer();
}
function selectTemplate(item){
 activeTemplate=item;clearUploadedVideo(false);
 document.getElementById("previewStage").dataset.scene=item.scene;
 document.getElementById("previewCaption").textContent=(item.footageUrl?"Real video · ":"Style preset applied · ")+item.name;
 document.getElementById("selectedTemplateName").textContent=item.name;
 document.getElementById("selectedTemplateDescription").textContent=item.description+" Typography and animation preset included."+(item.footageUrl?" Source: "+item.footageSource+" · Creator: "+(item.footageCreator||"See source page")+" · License: "+item.footageLicense+".":"");
 document.getElementById("previewState").textContent=item.footageUrl?"REAL FOOTAGE":"STYLE PRESET";
 applyTemplateStylePreset(item);const activeLayer=selectedTimelineLayer();if(activeLayer&&typeof setPlayhead==="function"){const entrance=Math.max(.2,Number(activeLayer.entranceDuration)||.8);setPlayhead(Math.min(activeLayer.start+entrance,activeLayer.end-.1));}if(item.footageUrl)loadTemplateFootage(item);else document.getElementById("uploadStatus").textContent="No custom video selected.";
 renderTemplates();
}

function setSourceTab(tab){
 const curated=tab==="curated";
 document.getElementById("curatedPanel").hidden=!curated;
 document.getElementById("uploadsPanel").hidden=curated;
 document.getElementById("curatedTab").classList.toggle("active",curated);
 document.getElementById("uploadsTab").classList.toggle("active",!curated);
 document.getElementById("curatedTab").setAttribute("aria-selected",String(curated));
 document.getElementById("uploadsTab").setAttribute("aria-selected",String(!curated));
}

function clearUploadedVideo(resetStatus=true){
 const video=document.getElementById("backgroundPreview");
 video.onloadedmetadata=null;video.onloadeddata=null;video.onerror=null;video.pause();video.removeAttribute("src");video.load();video.hidden=true;video.crossOrigin="anonymous";
 if(uploadUrl){URL.revokeObjectURL(uploadUrl);uploadUrl=null;}
 uploadFile=null;
 document.getElementById("removeUploadButton").hidden=true;
 if(resetStatus)document.getElementById("uploadStatus").textContent="No custom video selected.";
}

function handleVideoUpload(file){
 const status=document.getElementById("uploadStatus");
 if(!file){return;}
 const allowedTypes=["video/mp4","video/webm","video/quicktime","video/ogg"];
 const allowedExtensions=/\.(mp4|webm|mov|m4v|ogv)$/i;
 if(!(allowedTypes.includes(file.type)||allowedExtensions.test(file.name))){
  status.textContent="Unsupported file. Choose an MP4, WebM, MOV or OGV video.";return;
 }
 if(file.size>100*1024*1024){status.textContent="This video is larger than 100 MB. Choose a smaller file.";return;}
 if(file.size===0){status.textContent="The selected file is empty. Choose another video.";return;}
 clearUploadedVideo(false);
 const url=URL.createObjectURL(file);
 uploadUrl=url;uploadFile=file;
 const video=document.getElementById("backgroundPreview");
 video.crossOrigin="anonymous";
 video.src=url;video.hidden=false;video.dataset.pendingUrl=url;
 status.textContent="Checking video duration and browser playback…";
 video.onloadedmetadata=()=>{
  if(video.duration>120){
   URL.revokeObjectURL(url);video.pause();video.removeAttribute("src");video.load();video.hidden=true;uploadUrl=null;uploadFile=null;
   status.textContent="This video is longer than 2 minutes. Choose a shorter video.";return;
  }
  if(!Number.isFinite(video.duration)||video.duration<=0){
   URL.revokeObjectURL(url);video.pause();video.removeAttribute("src");video.load();video.hidden=true;uploadUrl=null;uploadFile=null;
   status.textContent="Could not read this video's duration. Try another supported video.";return;
  }
  document.getElementById("previewStage").dataset.scene="uploaded";
  document.getElementById("previewCaption").textContent="Your video · "+file.name;
  document.getElementById("selectedTemplateName").textContent="Custom background video";
  document.getElementById("selectedTemplateDescription").textContent="A local preview of your selected video. It has not been uploaded or saved.";
  document.getElementById("previewState").textContent="LOCAL VIDEO";
  document.getElementById("removeUploadButton").hidden=false;
  status.textContent=file.name+" · "+Math.round(video.duration)+" sec · "+(file.size/1024/1024).toFixed(1)+" MB · local only";
  video.play().catch(()=>{status.textContent+=" · Press play in the video preview controls if needed.";});
  renderTemplates();
 };
 video.onerror=()=>{
  URL.revokeObjectURL(url);video.removeAttribute("src");video.load();video.hidden=true;uploadUrl=null;uploadFile=null;
  status.textContent="This browser could not preview the video. Try an MP4 or WebM file.";
 };
}


function setupTypography(){
 const stage=document.getElementById("previewStage"),copy=document.getElementById("previewCopy"),title=document.getElementById("previewTitle");
 const controls=["poemText","fontFamily","fontSize","textColor","textAlign","lineSpacing","letterSpacing","textOpacity","fontWeight","outlineEnabled","outlineColor","outlineWidth","shadowEnabled","shadowColor","shadowBlur","shadowOffsetY","glowEnabled","glowColor","glowIntensity","textPanel","panelColor","panelOpacity","panelRadius","textRotation"];
 const el=id=>document.getElementById(id);
 const readStyle=()=>({
  fontKey:el("fontFamily").value,fontSize:Number(el("fontSize").value),color:el("textColor").value,align:el("textAlign").value,
  lineSpacing:Number(el("lineSpacing").value),letterSpacing:Number(el("letterSpacing").value),opacity:Number(el("textOpacity").value),
  fontWeight:Number(el("fontWeight").value),outlineEnabled:el("outlineEnabled").checked,outlineColor:el("outlineColor").value,outlineWidth:Number(el("outlineWidth").value),
  shadowEnabled:el("shadowEnabled").checked,shadowColor:el("shadowColor").value,shadowBlur:Number(el("shadowBlur").value),shadowOffsetY:Number(el("shadowOffsetY").value),
  glowEnabled:el("glowEnabled").checked,glowColor:el("glowColor").value,glowIntensity:Number(el("glowIntensity").value),
  panel:el("textPanel").checked,panelColor:el("panelColor").value,panelOpacity:Number(el("panelOpacity").value),panelRadius:Number(el("panelRadius").value),rotation:Number(el("textRotation").value)
 });
 const fontFamilies=FONT_STACKS;
 const update=()=>{
  const style=readStyle();title.textContent=el("poemText").value||"Your words appear here";
  title.style.fontFamily=fontFamilies[style.fontKey];title.style.fontWeight=String(style.fontWeight);title.style.fontSize=style.fontSize+"px";title.style.color=style.color;
  title.style.textAlign=style.align;title.style.lineHeight=String(style.lineSpacing);title.style.letterSpacing=style.letterSpacing+"px";title.style.opacity=String(style.opacity/100);
  title.style.webkitTextStroke=style.outlineEnabled&&style.outlineWidth>0?style.outlineWidth+"px "+style.outlineColor:"";
  const shadows=[];if(style.shadowEnabled)shadows.push(style.shadowOffsetY+"px "+style.shadowOffsetY+"px "+style.shadowBlur+"px "+style.shadowColor);
  if(style.glowEnabled&&style.glowIntensity>0)shadows.push("0 0 "+style.glowIntensity+"px "+style.glowColor);
  title.style.textShadow=shadows.join(",")||"none";copy.classList.toggle("has-text-panel",style.panel);
  copy.style.transform="translate(-50%,-50%) rotate("+style.rotation+"deg)";
  ["fontSize","lineSpacing","letterSpacing","textOpacity","outlineWidth","shadowBlur","shadowOffsetY","glowIntensity","panelOpacity","panelRadius","textRotation"].forEach(id=>{const out=el(id+"Value");if(out)out.textContent=el(id).value;});
  if(typeof selectedTimelineLayer==="function")applyTypographyToLayer();
 };
 controls.forEach(id=>el(id).addEventListener(id.endsWith("Enabled")||id==="textPanel"?"change":"input",update));
 el("resetTypography").addEventListener("click",()=>{
  const defaults={fontFamily:"serif",fontSize:"26",textColor:"#ffffff",textAlign:"center",lineSpacing:"1.35",letterSpacing:"0",textOpacity:"100",fontWeight:"700",outlineEnabled:true,outlineColor:"#171020",outlineWidth:"2",shadowEnabled:true,shadowColor:"#000000",shadowBlur:"12",shadowOffsetY:"4",glowEnabled:false,glowColor:"#e8b7ff",glowIntensity:"18",textPanel:false,panelColor:"#090611",panelOpacity:"55",panelRadius:"12",textRotation:"0"};
  Object.entries(defaults).forEach(([id,value])=>{if(el(id).type==="checkbox")el(id).checked=value;else el(id).value=value;});update();el("typeStatus").textContent="Typography style reset.";
 });
 let dragging=false;
 copy.addEventListener("pointerdown",event=>{dragging=true;copy.setPointerCapture(event.pointerId);event.preventDefault();});
 copy.addEventListener("pointermove",event=>{if(!dragging)return;const rect=stage.getBoundingClientRect(),x=Math.max(8,Math.min(92,((event.clientX-rect.left)/rect.width)*100)),y=Math.max(8,Math.min(92,((event.clientY-rect.top)/rect.height)*100));copy.style.left=x+"%";copy.style.top=y+"%";copy.style.transform="translate(-50%,-50%) rotate("+Number(el("textRotation").value)+"deg)";el("positionReadout").textContent="Horizontal "+Math.round(x)+"% · Vertical "+Math.round(y)+"%";if(typeof selectedTimelineLayer==="function"){const layer=selectedTimelineLayer();layer.x=x;layer.y=y;}});
 const stop=()=>{dragging=false;};copy.addEventListener("pointerup",stop);copy.addEventListener("pointercancel",stop);update();
}


let timelineLayers=[{id:1,name:"Text layer 1",text:"Some feelings\nneed no sound.",start:0,end:8,x:50,y:50,entrance:"none",exit:"none",loop:"none",direction:"up",entranceDuration:.8,exitDuration:.8,delay:0,speed:1}];
let selectedLayerId=1;
let projectDuration=30;
let timelinePlaying=false;
let timelineFrame=0;
let timelineLastTime=0;
let timelineDrag=null;

function selectedTimelineLayer(){return timelineLayers.find(layer=>layer.id===selectedLayerId)||timelineLayers[0];}
function formatTime(value){return Number(value).toFixed(1)+"s";}
function updateLayerTiming(layer){
 layer.start=Math.max(0,Math.min(projectDuration-.1,Number(layer.start)||0));
 layer.end=Math.max(layer.start+.1,Math.min(projectDuration,Number(layer.end)||layer.start+.1));
}
function renderTimelinePreview(){
 const stage=document.getElementById("previewStage");
 const existing=new Map([...stage.querySelectorAll(".timeline-layer")].map(node=>[Number(node.dataset.layerId),node]));
 timelineLayers.forEach(layer=>{
  let node=existing.get(layer.id);
  if(!node){
   node=document.createElement("div");node.className="preview-copy timeline-layer";
   const title=document.createElement("strong");node.append(title);stage.append(node);
   node.addEventListener("pointerdown",event=>{selectedLayerId=Number(node.dataset.layerId);loadSelectedLayer();node.setPointerCapture(event.pointerId);event.preventDefault();});
   node.addEventListener("pointermove",event=>{if(!node.hasPointerCapture(event.pointerId))return;const rect=stage.getBoundingClientRect();const layer=timelineLayers.find(item=>item.id===Number(node.dataset.layerId));layer.x=Math.max(8,Math.min(92,((event.clientX-rect.left)/rect.width)*100));layer.y=Math.max(8,Math.min(92,((event.clientY-rect.top)/rect.height)*100));node.style.left=layer.x+"%";node.style.top=layer.y+"%";document.getElementById("positionReadout").textContent="Horizontal "+Math.round(layer.x)+"% · Vertical "+Math.round(layer.y)+"%";});
   node.addEventListener("pointerup",event=>{if(node.hasPointerCapture(event.pointerId))node.releasePointerCapture(event.pointerId);});
   node.addEventListener("pointercancel",()=>{});
  }
  node.dataset.layerId=String(layer.id);
  node.style.position="absolute";node.style.zIndex="5";node.style.visibility="visible";
  node.setAttribute("aria-label","Poetry text layer "+layer.id);
  node.querySelector("strong").textContent=layer.text||"Your words appear here";
  node.style.left=layer.x+"%";node.style.top=layer.y+"%";
  node.style.transform="translate(-50%,-50%)";
  node.style.display=(timelinePlaying?timelineFrame: Number(document.getElementById("playhead").value))>=layer.start &&
   (timelinePlaying?timelineFrame: Number(document.getElementById("playhead").value))<layer.end?"block":"none";
  node.classList.toggle("has-text-panel",Boolean(layer.panel));
  const titleNode=node.querySelector("strong");
  titleNode.style.fontFamily=layer.fontFamily||'Georgia,"Times New Roman",serif';
  titleNode.style.fontSize=(layer.fontSize||26)+"px";
  titleNode.style.color=layer.color||"#ffffff";
  titleNode.style.textAlign=layer.align||"center";
  titleNode.style.lineHeight=layer.lineSpacing||1.35;
  titleNode.style.letterSpacing=(layer.letterSpacing||0)+"px";
  titleNode.style.opacity=String((layer.opacity??100)/100);titleNode.style.fontWeight=String(layer.fontWeight??700);
  titleNode.style.webkitTextStroke=layer.outlineEnabled!==false&&Number(layer.outlineWidth??2)>0?Number(layer.outlineWidth??2)+"px "+(layer.outlineColor||"#171020"):"";
  const shadowParts=[];if(layer.shadowEnabled!==false)shadowParts.push((layer.shadowOffsetY??4)+"px "+(layer.shadowOffsetY??4)+"px "+(layer.shadowBlur??12)+"px "+(layer.shadowColor||"#000000"));if(layer.glowEnabled&&Number(layer.glowIntensity)>0)shadowParts.push("0 0 "+layer.glowIntensity+"px "+(layer.glowColor||"#e8b7ff"));titleNode.style.textShadow=shadowParts.join(",")||"none";
  titleNode.style.transform="rotate("+(layer.rotation||0)+"deg)";
  node.style.background=layer.panel?"rgba("+parseInt((layer.panelColor||"#090611").slice(1,3),16)+","+parseInt((layer.panelColor||"#090611").slice(3,5),16)+","+parseInt((layer.panelColor||"#090611").slice(5,7),16)+","+((layer.panelOpacity??55)/100)+")":"transparent";
  node.style.borderRadius=(layer.panelRadius??12)+"px";node.style.padding=layer.panel?"18px 14px":"0";
  applyLayerAnimation(node,layer);
  existing.delete(layer.id);
 });
 existing.forEach(node=>node.remove());
}
function applyLayerAnimation(node,layer){
 const time=timelinePlaying?timelineFrame:Number(document.getElementById("playhead").value);
 const speed=Math.max(.5,Math.min(2,Number(layer.speed)||1));
 const entranceDuration=Math.max(.1,(Number(layer.entranceDuration)||.8)/speed);
 const exitDuration=Math.max(.1,(Number(layer.exitDuration)||.8)/speed);
 const delay=Math.max(0,Number(layer.delay)||0);
 const duration=layer.end-layer.start;
 const localTime=time-layer.start-delay;
 const activeDuration=Math.max(0,duration-delay);
 let opacity=Number(layer.opacity??100)/100,x=0,y=0,scale=1,clip="inset(0 0 0 0)";
 const direction=layer.direction||"up";
 const vector={up:[0,28],down:[0,-28],left:[28,0],right:[-28,0]}[direction]||[0,28];
 if(layer.entrance&&layer.entrance!=="none"&&localTime<entranceDuration){
  const p=Math.max(0,Math.min(1,localTime/entranceDuration)),eased=1-Math.pow(1-p,3);
  if(layer.entrance==="fade")opacity*=eased;
  if(layer.entrance==="slide"){x=vector[0]*(1-eased);y=vector[1]*(1-eased);}
  if(layer.entrance==="zoom")scale=.72+.28*eased;
  if(layer.entrance==="typewriter")clip="inset(0 "+(100-eased*100)+"% 0 0)";
 }
 const exitStart=activeDuration-exitDuration;
 if(layer.exit&&layer.exit!=="none"&&localTime>exitStart){
  const p=Math.max(0,Math.min(1,(localTime-exitStart)/exitDuration)),eased=p*p*(3-2*p);
  if(layer.exit==="fade")opacity*=1-eased;
  if(layer.exit==="slide"){x+=vector[0]*eased;y+=vector[1]*eased;}
  if(layer.exit==="zoom")scale*=1-.28*eased;
 }
 if(localTime<0)opacity=0;
 if(localTime>=0&&localTime<=duration){
  if(layer.loop==="float")y+=Math.sin(localTime*2.4)*5;
  if(layer.loop==="pulse")scale*=1+Math.sin(localTime*3.2)*.035;
  if(layer.loop==="gentle-zoom")scale*=1+Math.sin(localTime*.8)*.045;
 }
 node.style.opacity=String(Math.max(0,Math.min(1,opacity)));
 node.style.transform="translate(-50%,-50%) translate("+x+"px,"+y+"px) scale("+scale+")";
 node.style.clipPath=clip;
}
function applyTypographyToLayer(){
 const layer=selectedTimelineLayer();if(!layer)return;const el=id=>document.getElementById(id);
 layer.text=el("poemText").value;layer.fontKey=el("fontFamily").value;
 layer.fontFamily=fontStackFor(layer.fontKey);
 const values={fontSize:Number(el("fontSize").value),color:el("textColor").value,align:el("textAlign").value,lineSpacing:Number(el("lineSpacing").value),letterSpacing:Number(el("letterSpacing").value),opacity:Number(el("textOpacity").value),fontWeight:Number(el("fontWeight").value),outlineEnabled:el("outlineEnabled").checked,outlineColor:el("outlineColor").value,outlineWidth:Number(el("outlineWidth").value),shadowEnabled:el("shadowEnabled").checked,shadowColor:el("shadowColor").value,shadowBlur:Number(el("shadowBlur").value),shadowOffsetY:Number(el("shadowOffsetY").value),glowEnabled:el("glowEnabled").checked,glowColor:el("glowColor").value,glowIntensity:Number(el("glowIntensity").value),panel:el("textPanel").checked,panelColor:el("panelColor").value,panelOpacity:Number(el("panelOpacity").value),panelRadius:Number(el("panelRadius").value),rotation:Number(el("textRotation").value)};
 Object.assign(layer,values);renderTimelinePreview();
}
function loadSelectedLayer(){
 const layer=selectedTimelineLayer();if(!layer)return;
 document.getElementById("poemText").value=layer.text;
 const styleDefaults={fontFamily:layer.fontKey||"serif",fontSize:layer.fontSize??26,textColor:layer.color||"#ffffff",textAlign:layer.align||"center",lineSpacing:layer.lineSpacing??1.35,letterSpacing:layer.letterSpacing??0,textOpacity:layer.opacity??100,fontWeight:layer.fontWeight??700,outlineEnabled:layer.outlineEnabled??true,outlineColor:layer.outlineColor||"#171020",outlineWidth:layer.outlineWidth??2,shadowEnabled:layer.shadowEnabled??true,shadowColor:layer.shadowColor||"#000000",shadowBlur:layer.shadowBlur??12,shadowOffsetY:layer.shadowOffsetY??4,glowEnabled:layer.glowEnabled??false,glowColor:layer.glowColor||"#e8b7ff",glowIntensity:layer.glowIntensity??18,textPanel:layer.panel??false,panelColor:layer.panelColor||"#090611",panelOpacity:layer.panelOpacity??55,panelRadius:layer.panelRadius??12,textRotation:layer.rotation??0};
 Object.entries(styleDefaults).forEach(([id,value])=>{const input=document.getElementById(id);if(input.type==="checkbox")input.checked=Boolean(value);else input.value=String(value);const output=document.getElementById(id+"Value");if(output)output.textContent=String(value);});
 document.getElementById("activeLayerName").textContent=layer.name;
 document.getElementById("layerStart").value=layer.start.toFixed(1);
 document.getElementById("layerEnd").value=layer.end.toFixed(1);
 document.getElementById("layerDurationValue").textContent=formatTime(layer.end-layer.start);
 document.getElementById("deleteTextLayer").disabled=timelineLayers.length===1;
 const animationValues={entranceAnimation:layer.entrance||"none",exitAnimation:layer.exit||"none",loopAnimation:layer.loop||"none",animationDirection:layer.direction||"up",entranceDuration:layer.entranceDuration??.8,exitDuration:layer.exitDuration??.8,animationDelay:layer.delay??0,animationSpeed:layer.speed??1};
 Object.entries(animationValues).forEach(([id,value])=>{document.getElementById(id).value=String(value);});
 ["entranceDuration","exitDuration","animationDelay","animationSpeed"].forEach(id=>{const output=document.getElementById(id+"Value");if(output)output.textContent=Number(document.getElementById(id).value).toFixed(1);});
 document.getElementById("typeStatus").textContent="Editing "+layer.name+".";
 renderTimeline();
 applyTypographyToLayer();
}
function renderTimeline(){
 const lane=document.getElementById("textLane"),ruler=document.getElementById("timelineRuler");
 lane.replaceChildren();ruler.replaceChildren();
 for(let t=0;t<=projectDuration;t+=projectDuration<=30?5:10){
  const tick=document.createElement("span");tick.textContent=t+"s";tick.style.left=(t/projectDuration*100)+"%";ruler.append(tick);
 }
 timelineLayers.forEach(layer=>{
  const row=document.createElement("div");row.className="layer-row";
  const label=document.createElement("button");label.type="button";label.className="layer-name"+(layer.id===selectedLayerId?" selected":"");label.textContent=layer.name;label.addEventListener("click",()=>{selectedLayerId=layer.id;loadSelectedLayer();});row.append(label);
  const track=document.createElement("div");track.className="layer-track";
  const clip=document.createElement("button");clip.type="button";clip.className="layer-clip"+(layer.id===selectedLayerId?" selected":"");clip.textContent=layer.text.replace(/\s+/g," ").slice(0,28)||layer.name;const startEdge=document.createElement("span");startEdge.className="clip-edge start";const endEdge=document.createElement("span");endEdge.className="clip-edge end";clip.append(startEdge,endEdge);
  clip.style.left=(layer.start/projectDuration*100)+"%";clip.style.width=((layer.end-layer.start)/projectDuration*100)+"%";
  clip.setAttribute("aria-label",layer.name+" from "+formatTime(layer.start)+" to "+formatTime(layer.end));
  clip.addEventListener("click",()=>{selectedLayerId=layer.id;loadSelectedLayer();});
  clip.addEventListener("pointerdown",event=>{
   timelineDrag={id:layer.id,mode:event.target.classList.contains("start")?"start":event.target.classList.contains("end")?"end":"move",startX:event.clientX,originalStart:layer.start,originalEnd:layer.end,trackWidth:track.getBoundingClientRect().width};
   clip.setPointerCapture(event.pointerId);event.preventDefault();
  });
  clip.addEventListener("pointermove",event=>{
   if(!timelineDrag||timelineDrag.id!==layer.id)return;
   const delta=(event.clientX-timelineDrag.startX)/Math.max(1,timelineDrag.trackWidth)*projectDuration;
   const length=timelineDrag.originalEnd-timelineDrag.originalStart;
   if(timelineDrag.mode==="start"){layer.start=Math.max(0,Math.min(timelineDrag.originalEnd-.1,timelineDrag.originalStart+delta));}
   else if(timelineDrag.mode==="end"){layer.end=Math.max(timelineDrag.originalStart+.1,Math.min(projectDuration,timelineDrag.originalEnd+delta));}
   else{layer.start=Math.max(0,Math.min(projectDuration-length,timelineDrag.originalStart+delta));layer.end=layer.start+length;}
   clip.style.left=(layer.start/projectDuration*100)+"%";clip.style.width=((layer.end-layer.start)/projectDuration*100)+"%";
   if(layer.id===selectedLayerId){document.getElementById("layerStart").value=layer.start.toFixed(1);document.getElementById("layerEnd").value=layer.end.toFixed(1);document.getElementById("layerDurationValue").textContent=formatTime(layer.end-layer.start);}
   renderTimelinePreview();
  });
  const stop=()=>{if(timelineDrag?.id===layer.id){timelineDrag=null;renderTimeline();}};
  clip.addEventListener("pointerup",stop);clip.addEventListener("pointercancel",stop);
  track.append(clip);row.append(track);lane.append(row);
 });
 document.getElementById("playheadLine").style.left=(Number(document.getElementById("playhead").value)/projectDuration*100)+"%";
 document.getElementById("playhead").max=String(projectDuration);
 document.getElementById("projectDuration").value=String(projectDuration);
 document.getElementById("timelineStatus").textContent="Ready · "+timelineLayers.length+" text layer"+(timelineLayers.length===1?"":"s");
 renderTimelinePreview();
}
function setPlayhead(value){
 const time=Math.max(0,Math.min(projectDuration,Number(value)||0));
 document.getElementById("playhead").value=String(time);
 document.getElementById("playheadValue").textContent=formatTime(time);
 document.getElementById("playheadLine").style.left=(time/projectDuration*100)+"%";
 renderTimelinePreview();
}
function stopTimeline(){timelinePlaying=false;cancelAnimationFrame(timelineFrameHandle);document.getElementById("timelinePlay").textContent="▶ Play";document.getElementById("timelineStatus").textContent="Paused at "+formatTime(timelineFrame);renderTimelinePreview();}
let timelineFrameHandle=0;
function setupTimeline(){
 const el=id=>document.getElementById(id);
 // The timeline owns the live preview; keep the earlier single-text preview hidden to avoid duplicate text.
 timelineLayers[0].text=el("poemText").value;
 el("addTextLayer").addEventListener("click",()=>{
  if(timelineLayers.length>=12){el("timelineStatus").textContent="Maximum 12 text layers reached.";return;}
  const id=Math.max(...timelineLayers.map(item=>item.id))+1;
  const layer={id,name:"Text layer "+id,text:"Write your next line…",start:Math.min(projectDuration-1,selectedTimelineLayer().end),end:projectDuration,x:50,y:50,fontSize:24,color:"#ffffff",align:"center",lineSpacing:1.3,letterSpacing:0,opacity:100,effect:"shadow",panel:false,entrance:"fade",exit:"fade",loop:"none",direction:"up",entranceDuration:.8,exitDuration:.8,delay:0,speed:1};
  if(layer.end<=layer.start)layer.start=0;
  timelineLayers.push(layer);selectedLayerId=id;loadSelectedLayer();setPlayhead(layer.start);
 });
 el("deleteTextLayer").addEventListener("click",()=>{
  if(timelineLayers.length===1)return;
  timelineLayers=timelineLayers.filter(layer=>layer.id!==selectedLayerId);selectedLayerId=timelineLayers[0].id;loadSelectedLayer();
 });
 const animationControls={entranceAnimation:["entrance","change"],exitAnimation:["exit","change"],loopAnimation:["loop","change"],animationDirection:["direction","change"],entranceDuration:["entranceDuration","input"],exitDuration:["exitDuration","input"],animationDelay:["delay","input"],animationSpeed:["speed","input"]};
 Object.entries(animationControls).forEach(([id,[property,eventName]])=>{
  el(id).addEventListener(eventName,()=>{
   const layer=selectedTimelineLayer();layer[property]=el(id).type==="range"?Number(el(id).value):el(id).value;
   const output=el(id+"Value");if(output)output.textContent=Number(el(id).value).toFixed(1);
   renderTimelinePreview();
  });
 });
 const updateTiming=()=>{
  const layer=selectedTimelineLayer();layer.start=Number(el("layerStart").value);layer.end=Number(el("layerEnd").value);updateLayerTiming(layer);
  el("layerStart").value=layer.start.toFixed(1);el("layerEnd").value=layer.end.toFixed(1);el("layerDurationValue").textContent=formatTime(layer.end-layer.start);renderTimeline();
 };
 el("layerStart").addEventListener("change",updateTiming);el("layerEnd").addEventListener("change",updateTiming);
 el("projectDuration").addEventListener("change",()=>{
  projectDuration=Number(el("projectDuration").value)||30;
  timelineLayers.forEach(layer=>{layer.start=Math.min(layer.start,projectDuration-.1);layer.end=Math.min(Math.max(layer.end,layer.start+.1),projectDuration);});
  el("playhead").max=String(projectDuration);setPlayhead(Math.min(Number(el("playhead").value),projectDuration));loadSelectedLayer();
 });
 el("playhead").addEventListener("input",event=>{if(timelinePlaying)stopTimeline();setPlayhead(event.target.value);});
 el("timelinePlay").addEventListener("click",()=>{
  if(timelinePlaying){stopTimeline();return;}
  if(Number(el("playhead").value)>=projectDuration)setPlayhead(0);
  timelinePlaying=true;timelineLastTime=0;el("timelinePlay").textContent="Ⅱ Pause";
  const step=now=>{
   if(!timelinePlaying)return;
   if(!timelineLastTime)timelineLastTime=now;
   timelineFrame=Number(el("playhead").value)+(now-timelineLastTime)/1000;timelineLastTime=now;
   if(timelineFrame>=projectDuration){setPlayhead(projectDuration);stopTimeline();return;}
   setPlayhead(timelineFrame);timelineFrameHandle=requestAnimationFrame(step);
  };
  timelineFrame=Number(el("playhead").value);timelineFrameHandle=requestAnimationFrame(step);
 });
 el("timelineStop").addEventListener("click",()=>{stopTimeline();setPlayhead(0);});
 const legacyCopy=el("previewCopy");if(legacyCopy)legacyCopy.remove();
 loadSelectedLayer();
 el("animationNav").addEventListener("click",()=>{document.getElementById("animationHeading").scrollIntoView({behavior:"smooth",block:"center"});});
}

function setupLibrary(){
 document.getElementById("templateSearch").addEventListener("input",renderTemplates);
 document.getElementById("categoryFilters").addEventListener("click",event=>{
  const button=event.target.closest("button[data-category]");if(!button)return;
  activeCategory=button.dataset.category;
  document.querySelectorAll(".filter-chip").forEach(chip=>{const active=chip===button;chip.classList.toggle("active",active);chip.setAttribute("aria-pressed",String(active));});
  renderTemplates();
 });
 document.getElementById("curatedTab").addEventListener("click",()=>setSourceTab("curated"));
 document.getElementById("uploadsTab").addEventListener("click",()=>setSourceTab("uploads"));
 document.getElementById("backgroundVideoInput").addEventListener("change",event=>handleVideoUpload(event.target.files?.[0]));
 document.getElementById("removeUploadButton").addEventListener("click",()=>{clearUploadedVideo();selectTemplate(activeTemplate);});
 window.addEventListener("beforeunload",()=>{if(uploadUrl)URL.revokeObjectURL(uploadUrl);});
 renderTemplates();
}



function paintExportFrame(ctx,canvas,time,video){
 const w=canvas.width,h=canvas.height,stage=document.getElementById("previewStage");
 const palettes={rain:["#80658d","#40324e","#090711"],midnight:["#59617d","#17182c","#070812"],dusk:["#f1a77b","#98577b","#26233e"],dawn:["#392f68","#e38a75","#f7c68b"],summit:["#392f68","#e38a75","#f7c68b"],forest:["#91a78c","#254c43","#101e2a"],rose:["#f2b3c7","#8d547a","#241a39"],ocean:["#9ac9ce","#367d91","#102c45"],dreamy:["#e2c4ff","#5c4b87","#17152d"],lavender:["#d6b8eb","#76639b","#25203e"]};
 ctx.clearRect(0,0,w,h);
 if((uploadFile||activeTemplate?.footageUrl)&&video&&video.readyState>=2&&video.videoWidth){const scale=Math.max(w/video.videoWidth,h/video.videoHeight),dw=video.videoWidth*scale,dh=video.videoHeight*scale;ctx.drawImage(video,(w-dw)/2,(h-dh)/2,dw,dh);}
 else{const colors=palettes[stage.dataset.scene]||palettes.rain,g=ctx.createLinearGradient(w*.2,0,w*.8,h);g.addColorStop(0,colors[0]);g.addColorStop(.52,colors[1]);g.addColorStop(1,colors[2]);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);const glow=ctx.createRadialGradient(w*.52,h*.24,0,w*.52,h*.24,w*.7);glow.addColorStop(0,"#ffffff24");glow.addColorStop(1,"#ffffff00");ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);}
 const shade=ctx.createLinearGradient(0,0,0,h);shade.addColorStop(0,"#08061122");shade.addColorStop(.55,"#08061108");shade.addColorStop(1,"#080611a8");ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
 const unit=w/220;
 for(const layer of timelineLayers){
  if(time<layer.start||time>=layer.end)continue;
  const speed=Math.max(.5,Math.min(2,Number(layer.speed)||1)),inDur=Math.max(.1,(Number(layer.entranceDuration)||.8)/speed),outDur=Math.max(.1,(Number(layer.exitDuration)||.8)/speed),delay=Math.max(0,Number(layer.delay)||0),duration=layer.end-layer.start,local=time-layer.start-delay,active=Math.max(0,duration-delay);
  let alpha=(layer.opacity??100)/100,dx=0,dy=0,scale=1,reveal=1;
  const vector={up:[0,28],down:[0,-28],left:[28,0],right:[-28,0]}[layer.direction||"up"]||[0,28];
  if(layer.entrance&&layer.entrance!=="none"&&local<inDur){const p=Math.max(0,Math.min(1,local/inDur)),ease=1-Math.pow(1-p,3);if(layer.entrance==="fade")alpha*=ease;if(layer.entrance==="slide"){dx=vector[0]*(1-ease);dy=vector[1]*(1-ease);}if(layer.entrance==="zoom")scale=.72+.28*ease;if(layer.entrance==="typewriter")reveal=ease;}
  const exitStart=active-outDur;if(layer.exit&&layer.exit!=="none"&&local>exitStart){const p=Math.max(0,Math.min(1,(local-exitStart)/outDur)),ease=p*p*(3-2*p);if(layer.exit==="fade")alpha*=1-ease;if(layer.exit==="slide"){dx+=vector[0]*ease;dy+=vector[1]*ease;}if(layer.exit==="zoom")scale*=1-.28*ease;}
  if(local<0)alpha=0;if(local>=0&&local<=duration){if(layer.loop==="float")dy+=Math.sin(local*2.4)*5;if(layer.loop==="pulse")scale*=1+Math.sin(local*3.2)*.035;if(layer.loop==="gentle-zoom")scale*=1+Math.sin(local*.8)*.045;}
  if(alpha<=.001)continue;
  const font=layer.fontFamily||fontStackFor(layer.fontKey),size=(Number(layer.fontSize)||26)*unit;
  ctx.save();ctx.translate(layer.x/100*w+dx*unit,layer.y/100*h+dy*unit);ctx.scale(scale,scale);ctx.globalAlpha=Math.max(0,Math.min(1,alpha));ctx.font=(Number(layer.fontWeight??700))+" "+size+"px "+font;try{ctx.letterSpacing=(Number(layer.letterSpacing)||0)*unit+"px";}catch{}ctx.textAlign=layer.align||"center";ctx.textBaseline="middle";
  const maxWidth=w*.86,raw=String(layer.text||"").split("\n"),lines=[];
  raw.forEach(part=>{const words=part.split(/\s+/);let line="";words.forEach(word=>{const candidate=line?line+" "+word:word;if(line&&ctx.measureText(candidate).width>maxWidth){lines.push(line);line=word;}else line=candidate;});lines.push(line);});
  const lineHeight=size*(Number(layer.lineSpacing)||1.35),totalHeight=Math.max(lineHeight,lines.length*lineHeight),maxLine=Math.max(0,...lines.map(line=>ctx.measureText(line).width));
  ctx.rotate((Number(layer.rotation)||0)*Math.PI/180);
  if(layer.panel){const hex=layer.panelColor||"#090611",rgb=[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];ctx.fillStyle="rgba("+rgb.join(",")+","+((layer.panelOpacity??55)/100)+")";const pad=18*unit;ctx.beginPath();if(ctx.roundRect)ctx.roundRect(-maxLine/2-pad,-totalHeight/2-pad,maxLine+pad*2,totalHeight+pad*2,(layer.panelRadius??12)*unit);else ctx.rect(-maxLine/2-pad,-totalHeight/2-pad,maxLine+pad*2,totalHeight+pad*2);ctx.fill();}
  ctx.shadowColor=layer.shadowEnabled!==false?(layer.shadowColor||"#000000"):"transparent";ctx.shadowBlur=layer.shadowEnabled!==false?(Number(layer.shadowBlur??12)*unit):0;ctx.shadowOffsetY=layer.shadowEnabled!==false?(Number(layer.shadowOffsetY??4)*unit):0;
  if(layer.glowEnabled&&Number(layer.glowIntensity)>0){ctx.shadowColor=layer.glowColor||"#e8b7ff";ctx.shadowBlur=Number(layer.glowIntensity)*unit;}
  ctx.fillStyle=layer.color||"#fff";
  if(layer.outlineEnabled!==false&&Number(layer.outlineWidth??2)>0){ctx.lineWidth=Number(layer.outlineWidth??2)*unit;ctx.strokeStyle=layer.outlineColor||"#171020";ctx.lineJoin="round";lines.forEach((line,i)=>ctx.strokeText(line,0,(i-(lines.length-1)/2)*lineHeight,maxWidth));}
  ctx.save();ctx.beginPath();ctx.rect(-maxWidth/2,-totalHeight/2,maxWidth*reveal,totalHeight);ctx.clip();lines.forEach((line,i)=>ctx.fillText(line,0,(i-(lines.length-1)/2)*lineHeight,maxWidth));ctx.restore();ctx.restore();
 }
 ctx.save();ctx.globalAlpha=.58;ctx.fillStyle="#fff";ctx.font=(10*unit)+"px Arial";ctx.textAlign="center";ctx.textBaseline="bottom";ctx.fillText("TRIVEXAAI",w/2,h-24*unit);ctx.restore();
}
async function renderAndDownload(audioPreview,audioUrl){
 const button=document.getElementById("startVideoExport"),status=document.getElementById("projectSaveStatus"),formatChoice=document.getElementById("exportFormat").value;
 const supported=type=>{try{return MediaRecorder.isTypeSupported(type);}catch{return false;}};
 const mime=formatChoice==="auto"?(supported("video/mp4")?"video/mp4":"video/webm"):formatChoice;
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){status.textContent="This browser does not support local video recording. Try an up-to-date desktop Chrome or Edge.";return;}
 if(!supported(mime)){status.textContent=(mime==="video/mp4"?"MP4":"Selected format")+" is not supported by this browser. Choose Best supported format or WebM.";return;}
 const width=Number(document.getElementById("exportResolution").value)||1080,fps=Number(document.getElementById("exportFps").value)||30,height=Math.round(width*16/9),canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext("2d",{alpha:false});if(!ctx){status.textContent="Could not create the video rendering canvas.";return;}
 const stream=canvas.captureStream(fps);let audioContext=null,audioDestination=null;
 if(audioUrl&&audioPreview&&!audioPreview.hidden){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC){status.textContent="This browser cannot render audio. Remove the audio track or use a newer browser.";stream.getTracks().forEach(t=>t.stop());return;}
  try{
   audioContext=renderAndDownload.audioContext||(renderAndDownload.audioContext=new AC());
   const source=renderAndDownload.audioSource||(renderAndDownload.audioSource=audioContext.createMediaElementSource(audioPreview));
   const gain=renderAndDownload.audioGain||(renderAndDownload.audioGain=audioContext.createGain());
   if(!renderAndDownload.audioConnected){source.connect(gain);gain.connect(audioContext.destination);renderAndDownload.audioConnected=true;}
   audioDestination=audioContext.createMediaStreamDestination();gain.gain.value=Number(document.getElementById("poetAudioVolume").value)/100;gain.connect(audioDestination);
   audioDestination.stream.getAudioTracks().forEach(t=>stream.addTrack(t));await audioContext.resume();audioPreview.volume=1;audioPreview.currentTime=0;await audioPreview.play();
  }catch(error){status.textContent="Audio could not be prepared: "+(error?.message||"unsupported format");stream.getTracks().forEach(t=>t.stop());return;}
 }
 let recorder;const chunks=[];
 try{recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:width>=1080?8000000:width>=720?5000000:2500000});}
 catch(error){stream.getTracks().forEach(t=>t.stop());status.textContent="Browser could not start recording: "+(error?.message||"unsupported settings");return;}
 const duration=projectDuration,video=document.getElementById("backgroundPreview");button.disabled=true;button.textContent="Rendering…";
 document.getElementById("exportNotice").querySelector("b").textContent="Rendering your video locally…";
 document.getElementById("exportNotice").querySelector("p").textContent="Rendering runs in real time. Keep this tab open until your download starts.";
 status.textContent="Preparing "+width+" × "+height+" · "+fps+" FPS · "+mime.split("/")[1].toUpperCase();
 if(uploadFile||activeTemplate?.footageUrl){
  if(video.readyState<2||!video.videoWidth){status.textContent="Background footage is not ready yet. Wait for it to load, then render again.";stream.getTracks().forEach(t=>t.stop());return;}
  try{const probe=document.createElement("canvas");probe.width=2;probe.height=2;const pctx=probe.getContext("2d");pctx.drawImage(video,0,0,2,2);pctx.getImageData(0,0,1,1);}
  catch(error){status.textContent="The background video cannot be safely rendered by this browser due to cross-origin restrictions. Choose another template or upload your own video.";stream.getTracks().forEach(t=>t.stop());return;}
  try{video.currentTime=0;if(video.paused)await video.play();}catch(error){status.textContent="Background footage could not start. Press play in the preview, then try again.";stream.getTracks().forEach(t=>t.stop());return;}
 }
 let startedAt=0,frameHandle=0,finished=false;
 const finish=()=>{if(finished)return;finished=true;cancelAnimationFrame(frameHandle);if(recorder.state!=="inactive")recorder.stop();};
 recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
 recorder.onerror=e=>{status.textContent="Rendering failed: "+(e.error?.message||"media recorder error");finish();};
 recorder.onstop=()=>{
  if(audioPreview&&!audioPreview.hidden){audioPreview.pause();audioPreview.volume=Number(document.getElementById("poetAudioVolume").value)/100;}stream.getTracks().forEach(t=>t.stop());if(audioDestination)audioDestination.stream.getTracks().forEach(t=>t.stop());
  button.disabled=false;button.textContent="Render & download video";
  if(!chunks.length){status.textContent="No video data was produced. Try a lower resolution or another browser.";return;}
  const blob=new Blob(chunks,{type:mime});if(!blob.size){status.textContent="The rendered video file is empty. Please try again.";return;}
  const url=URL.createObjectURL(blob),a=document.createElement("a"),ext=mime==="video/mp4"?"mp4":"webm";a.href=url;a.download="trivexaai-poetry-video."+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  status.textContent="Video ready · "+(blob.size/1024/1024).toFixed(1)+" MB · "+ext.toUpperCase()+" · downloaded to your device.";
  document.getElementById("exportNotice").querySelector("b").textContent="Your video has been rendered.";
  document.getElementById("exportNotice").querySelector("p").textContent="The file was rendered locally with your selected background, text layers, timing, animations and optional audio.";
 };
 recorder.start(1000);
 const draw=now=>{if(finished)return;if(!startedAt)startedAt=now;const elapsed=Math.min(duration,(now-startedAt)/1000);paintExportFrame(ctx,canvas,elapsed,video);status.textContent="Rendering · "+Math.floor(elapsed/duration*100)+"% · "+elapsed.toFixed(1)+" / "+duration+" sec";if(elapsed>=duration){finish();return;}frameHandle=requestAnimationFrame(draw);};
 frameHandle=requestAnimationFrame(draw);
}

function setupWizard(){
 const workspace=document.getElementById("workspace");
 workspace.classList.add("wizard-workspace");
 const main=workspace.querySelector(".main-area");
 const grid=main.querySelector(".studio-grid");
 const template=grid.querySelector(".template-column");
 const preview=grid.querySelector(".preview-column");
 const typography=document.getElementById("typographyEditor");
 const timeline=document.getElementById("timelineEditor");
 const side=workspace.querySelector(".side-panel");
 const inspector=workspace.querySelector(".inspector-panel");
 const welcome=main.querySelector(".welcome-row");
 side.hidden=true;inspector.hidden=true;welcome.hidden=true;
 const shell=document.createElement("section");shell.className="wizard-shell";
 const heading=document.createElement("div");heading.className="wizard-heading";
 heading.innerHTML='<div><span class="eyebrow">POET VIDEO MAKER</span><h1>Create your poetry video</h1><p>Complete each step. Your preview stays beside you and updates as you edit.</p></div><span class="wizard-save-state" id="wizardSaveState">LOCAL PROJECT</span>';
 const progress=document.createElement("div");progress.className="wizard-progress";
 const steps=[["Template","Choose a background"],["Typography","Write and style"],["Audio","Add music (optional)"],["Timeline","Set timing"],["Save & Download","Export your video"]];
 const progressItems=document.createElement("div");progressItems.className="wizard-progress-items";
 steps.forEach((item,index)=>{const button=document.createElement("button");button.type="button";button.className="wizard-step";button.dataset.step=String(index);button.innerHTML='<span class="wizard-step-number">'+(index+1)+'</span><span><b>'+item[0]+'</b><small>'+item[1]+'</small></span>';button.disabled=true;progressItems.append(button);});
 progress.append(progressItems);
 const layout=document.createElement("div");layout.className="wizard-layout";
 const editor=document.createElement("div");editor.className="wizard-editor";
 const previewPane=document.createElement("div");previewPane.className="wizard-preview";
 previewPane.append(preview);
 const audio=document.createElement("section");audio.className="wizard-panel audio-step";audio.hidden=true;
 audio.innerHTML='<div class="section-head"><div><span class="eyebrow">STEP 3 · OPTIONAL AUDIO</span><h2>Add background audio</h2><p>Upload a music or audio file from your device. You can also skip this step.</p></div><span class="count-pill">OPTIONAL</span></div><div class="audio-upload-card"><label class="control-label" for="poetAudioInput">Choose audio file<input id="poetAudioInput" type="file" accept="audio/*"></label><audio id="poetAudioPreview" controls hidden></audio><label class="control-label" for="poetAudioVolume">Audio volume <output id="poetAudioVolumeValue">80%</output><input id="poetAudioVolume" type="range" min="0" max="100" value="80"></label><p id="poetAudioStatus" role="status">No audio selected. This step is optional.</p><button class="secondary-button" id="removePoetAudio" type="button" hidden>Remove audio</button></div>';
 const finish=document.createElement("section");finish.className="wizard-panel export-step";finish.hidden=true;
 finish.innerHTML='<div class="section-head"><div><span class="eyebrow">STEP 5 · FINAL OUTPUT</span><h2>Save & download</h2><p>Review your project and choose export settings.</p></div><span class="count-pill">FINAL STEP</span></div><div class="export-settings"><label class="control-label" for="exportFormat">Format<select id="exportFormat"><option value="auto">Best supported format</option><option value="video/mp4">MP4 (if supported by this browser)</option><option value="video/webm">WebM</option></select></label><label class="control-label" for="exportResolution">Resolution<select id="exportResolution"><option value="1080">1080 × 1920 (Full HD)</option><option value="720">720 × 1280 (HD)</option><option value="480">480 × 854 (SD)</option></select></label><label class="control-label" for="exportFps">Frame rate<select id="exportFps"><option value="30">30 FPS</option><option value="24">24 FPS</option><option value="60">60 FPS</option></select></label></div><div class="export-notice" id="exportNotice" role="status"><b>Browser-native video renderer · local processing</b><p>Choose your format, resolution and frame rate, then render the finished video on this device.</p></div><div class="export-actions"><button class="secondary-button" id="saveProjectSettings" type="button">Save project settings</button><button class="primary-button" id="startVideoExport" type="button">Render & download video</button></div><p id="projectSaveStatus" role="status">Project settings can be saved as a local project file. Uploaded media remains on this device.</p>';
 const footer=document.createElement("div");footer.className="wizard-footer";
 const back=document.createElement("button");back.type="button";back.className="secondary-button";back.id="wizardBack";back.textContent="← Back";
 const stepLabel=document.createElement("span");stepLabel.id="wizardStepLabel";stepLabel.textContent="Step 1 of 5";
 const next=document.createElement("button");next.type="button";next.className="primary-button";next.id="wizardNext";next.textContent="Continue →";
 footer.append(back,stepLabel,next);
 const top=document.createElement("div");top.className="wizard-top";top.append(heading,progress);
 editor.append(template,typography,audio,timeline,finish,footer);
 layout.append(editor,previewPane);
 shell.append(top,layout);
 main.append(shell);
 grid.remove();
 let current=0,audioUrl=null;
 const panels=[template,typography,audio,timeline,finish];
 const setStep=index=>{
  current=Math.max(0,Math.min(4,index));
  panels.forEach((panel,i)=>panel.hidden=i!==current);
  progressItems.querySelectorAll("button").forEach((button,i)=>{button.disabled=i>current;button.classList.toggle("current",i===current);button.classList.toggle("complete",i<current);button.setAttribute("aria-current",i===current?"step":"false");});
  back.disabled=current===0;
  next.hidden=current===4;
  next.textContent=current===3?"Review & Save →":"Continue →";
  stepLabel.textContent="Step "+(current+1)+" of 5";
  preview.querySelector(".preview-disclaimer").textContent=current<4?"Live preview · Changes update as you edit":"Final preview · Review before export";
  if(current===1)typography.scrollIntoView({block:"nearest"});
  if(current===3)renderTimelinePreview();
  shell.dataset.activeStep=String(current+1);
 };
 back.addEventListener("click",()=>setStep(current-1));
 next.addEventListener("click",()=>setStep(current+1));
 progressItems.addEventListener("click",event=>{const button=event.target.closest("button[data-step]");if(button&&!button.disabled)setStep(Number(button.dataset.step));});
 const playbackToggle=document.getElementById("previewPlaybackToggle"),backgroundVideo=document.getElementById("backgroundPreview");
 playbackToggle?.addEventListener("click",async()=>{if(backgroundVideo.paused){try{await backgroundVideo.play();playbackToggle.textContent="Pause background";playbackToggle.dataset.state="playing";}catch(error){playbackToggle.textContent="Play background";playbackToggle.dataset.state="ready";document.getElementById("uploadStatus").textContent="Browser could not start playback. Try selecting the template again or use your own video.";}}else{backgroundVideo.pause();playbackToggle.textContent="Play background";playbackToggle.dataset.state="ready";}});
 const audioInput=audio.querySelector("#poetAudioInput"),audioPreview=audio.querySelector("#poetAudioPreview");
 audioPreview.volume=.8;
 audioInput.addEventListener("change",()=>{
  const file=audioInput.files?.[0];if(!file)return;
  if(!file.type.startsWith("audio/")){audio.querySelector("#poetAudioStatus").textContent="Please choose a supported audio file.";audioInput.value="";return;}
  if(file.size>100*1024*1024){audio.querySelector("#poetAudioStatus").textContent="Audio file is larger than 100 MB.";audioInput.value="";return;}
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  audioUrl=URL.createObjectURL(file);audioPreview.src=audioUrl;audioPreview.hidden=false;
  audio.querySelector("#poetAudioStatus").textContent=file.name+" · "+(file.size/1024/1024).toFixed(1)+" MB · local only";
  audio.querySelector("#removePoetAudio").hidden=false;
 });
 audio.querySelector("#poetAudioVolume").addEventListener("input",event=>{audioPreview.volume=Number(event.target.value)/100;audio.querySelector("#poetAudioVolumeValue").textContent=event.target.value+"%";});
 audio.querySelector("#removePoetAudio").addEventListener("click",()=>{audioPreview.pause();audioPreview.removeAttribute("src");audioPreview.load();audioPreview.hidden=true;if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;audioInput.value="";audio.querySelector("#poetAudioStatus").textContent="No audio selected. This step is optional.";audio.querySelector("#removePoetAudio").hidden=true;});
 document.getElementById("startVideoExport").addEventListener("click",()=>renderAndDownload(audioPreview,audioUrl));
 document.getElementById("saveProjectSettings").addEventListener("click",()=>{
  const project={formatVersion:1,product:"TrivexaAI Poet Video Maker",savedAt:new Date().toISOString(),template:activeTemplate,typography:{text:document.getElementById("poemText").value,font:document.getElementById("fontFamily").value,fontSize:document.getElementById("fontSize").value,color:document.getElementById("textColor").value,alignment:document.getElementById("textAlign").value},timeline:{duration:projectDuration,layers:timelineLayers},audio:{filename:audioInput.files?.[0]?.name||null,volume:audioPreview.volume}};
  const blob=new Blob([JSON.stringify(project,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="poet-video-project.json";a.click();URL.revokeObjectURL(url);
  document.getElementById("projectSaveStatus").textContent="Project settings file saved. Re-select local media when reopening; media files are not embedded.";
 });
 window.addEventListener("beforeunload",()=>{if(audioUrl)URL.revokeObjectURL(audioUrl);});
 setStep(0);
}

async function boot(){
 if(!authConfigured){showError("Sign-in unavailable","TrivexaAI authentication is not configured in this browser.");return;}
 try{
  await authReady;
  const profile=await Promise.race([getAccountProfile(),new Promise((_,reject)=>window.setTimeout(()=>reject(new Error("Access verification timed out. Check your connection and reload the studio.")),15000))]);
  if(profile?.access?.videoStudio!==true){
   showError("Premium Projects access required","This studio is available to approved Premium Projects accounts. Please contact the TrivexaAI administrator if you believe this is a mistake.");
   return;
  }
  setupLibrary();
  setupTypography();
  setupTimeline();
  selectTemplate(activeTemplate);
  setupWizard();
  screen.hidden=true;
  workspace.hidden=false;
  shell.setAttribute("aria-busy","false");
 }catch(error){
  showError("Unable to verify access",error?.message||"Please sign in and try again.");
 }
}
boot();