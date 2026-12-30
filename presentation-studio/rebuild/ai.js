const clean=value=>String(value??"").replace(/\u0000/g,"").trim();
export function buildSlidePrompt({instruction,slideTitle="",slideText="",speakerNotes="",language="English"}={}){
 return ["You are helping author one presentation slide. Return ONLY a valid JSON object with string fields \"title\" and \"body\". Do not wrap it in markdown.","Language: "+clean(language||"English"),"User direction: "+clean(instruction||"Improve this slide with clear, useful content."),"Current slide title: "+clean(slideTitle),"Current slide text: "+clean(slideText),"Speaker notes/context: "+clean(speakerNotes),"Requirements: write a concise, presentation-ready title and body; preserve supplied facts; do not invent statistics, citations, quotes, or unsupported claims; make the body editable plain text; use short paragraphs or simple bullet lines where useful."].join("\n\n");
}
export function buildTextPrompt({action,text,slideTitle="",slideContext=""}={}){
 const tasks={rewrite:"Rewrite for clarity and natural flow while preserving meaning and all facts.",shorten:"Make this text more concise while preserving the key information.",expand:"Expand with useful explanation while staying within the supplied facts. Do not invent statistics or citations.",bullets:"Convert into concise presentation-ready bullet points. Use one bullet per line.",clarify:"Improve clarity, grammar and readability without changing the intended meaning."};
 return ["Improve the following editable presentation text. Return ONLY the revised text, without quotes or commentary.","Task: "+(tasks[action]||tasks.rewrite),"Slide title: "+clean(slideTitle),"Other slide context: "+clean(slideContext),"Text to improve:\n"+clean(text)].join("\n\n");
}
export function parseSlideDraft(raw){
 const source=clean(raw).replace(/^\u0060{3}(?:json)?\s*/i,"").replace(/\s*\u0060{3}$/,"");
 let value;try{value=JSON.parse(source);}catch{const match=source.match(/\{[\s\S]*\}/);if(!match)return null;try{value=JSON.parse(match[0]);}catch{return null;}}
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const title=clean(value.title),body=clean(value.body);
 if(!title||!body)return null;
 return {title:title.slice(0,180),body:body.slice(0,5000)};
}
export function extractAIText(result){
 if(typeof result==="string")return clean(result);
 return clean(result?.text??result?.output??result?.result?.text??result?.data?.text??"");
}
