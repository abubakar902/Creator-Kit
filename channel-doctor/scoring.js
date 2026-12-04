export const RUBRICS = Object.freeze({
 readiness:[["Channel positioning clarity",25],["Audience definition",20],["Description and metadata",20],["Content pillar consistency",20],["Publishing plan clarity",15]],
 title:[["Topic relevance",30],["Clarity",25],["Specificity",20],["Accuracy",15],["Readability",10]],
 description:[["Opening clarity",25],["Topic relevance",25],["Useful information",20],["Natural keyword usage",15],["Readability and structure",15]],
 thumbnail:[["Subject visibility",25],["Mobile readability",25],["Contrast",20],["Visual hierarchy",15],["Title-thumbnail message match",15]],
 strategy:[["Niche consistency",25],["Audience relevance",25],["Content pillars",20],["Originality and differentiation",15],["Sustainable planning",15]]
});
export function scoreRubric(ratings, rubric){
 const criteria=RUBRICS[rubric]; if(!criteria) throw new Error("Unknown scoring rubric.");
 let earned=0,possible=0,assessed=0;
 const details=criteria.map(([name,weight],i)=>{const raw=ratings?.[i];if(raw===null||raw===undefined||raw===""||typeof raw==="boolean")return {name,weight,rating:null,assessed:false};const value=Number(raw);if(!Number.isFinite(value)||value<0||value>5)return {name,weight,rating:null,assessed:false};assessed++;possible+=weight;earned+=(value/5)*weight;return {name,weight,rating:value,assessed:true};});
 return {score:possible?Math.round(earned/(possible/100)):null,coverage:Math.round(criteria.reduce((n,x)=>n+x[1],0)?possible/criteria.reduce((n,x)=>n+x[1],0)*100:0),assessed,total:criteria.length,details,limitations:"This is a rubric-based content-quality assessment, not a YouTube algorithm score or a prediction of views, CTR, rankings or subscriber growth."};
}
export function localChecks(input){
 const title=String(input.title||"").trim(),description=String(input.description||"").trim();
 return {title:{length:title.length,hasQuestion:/\?/.test(title),hasDigits:/\d/.test(title),tooLong:title.length>70},description:{length:description.length,hasOpening:description.length>0,hasLinks:/https?:\/\//i.test(description),hasHashtags:/(^|\s)#[\p{L}\p{N}_]+/u.test(description)}};
}
