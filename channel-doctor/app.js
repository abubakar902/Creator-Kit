import {auth,authReady,workerRequest} from "../auth/auth-client.js";
const $=id=>document.getElementById(id),STORE="trivexaai-channel-doctor-v1";
let active=null,busy=false,files=[],activeChannelId=null,editingChannelId=null,eligibilityTimer=null;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const key=()=>STORE+":"+String(auth?.currentUser?.uid||"user");
const load=()=>{try{const x=JSON.parse(localStorage.getItem(key())||"[]");return Array.isArray(x)?x:[]}catch{return[]}};
const save=x=>{try{localStorage.setItem(key(),JSON.stringify(x.slice(0,25)));return true}catch{return false}};
function channelUrl(raw){if(!raw.trim())return {kind:"none"};let u;try{u=new URL(raw)}catch{throw Error("Enter a complete YouTube channel URL.")}if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash)throw Error("Use a secure https:// YouTube channel URL without extra parameters.");if(!["youtube.com","m.youtube.com","www.youtube.com"].includes(u.hostname.toLowerCase()))throw Error("Only YouTube channel URLs are supported.");let p=u.pathname.replace(/\/+$/,""),id=p.match(/^\/channel\/(UC[a-zA-Z0-9_-]{22})$/),h=p.match(/^\/@([\w.-]{3,50})$/);if(id)return{kind:"channel_id",channelId:id[1],url:"https://www.youtube.com/channel/"+id[1]};if(h)return{kind:"handle",handle:"@"+h[1],url:"https://www.youtube.com/@"+h[1]};throw Error("Use a /channel/UC… or /@handle URL, not a video URL.")}
function progress(t,d,n){$("progressTitle").textContent=t;$("progressText").textContent=d;$("progressBar").style.width=n+"%";}
function neutralUserMessage(value,fallback="This feature is temporarily unavailable. Please try again."){const message=String(value||"").trim();return !message||/\b(?:gemini|openrouter|claude|openai|anthropic|gpt[-\s]?\d|flash[-\s]?lite|provider|model)\b/i.test(message)?fallback:message;}

async function refreshCheckupEligibility(channelId){
 const button=$("runAudit"),status=$("checkupScheduleStatus");
 if(!button||!channelId){if(button)button.disabled=true;if(status)status.textContent="Open a saved channel to view its checkup schedule.";return null}
 button.disabled=true;button.setAttribute("aria-busy","true");
 try{
  const data=await workerRequest({action:"channel_doctor_checkup_status",channelId});
  const date=data.dueDate||"the scheduled date";
  let message="Run Checkup is unavailable right now.";
  if(data.reason==="first_checkup"||data.reason==="new_case"){
   message=data.reason==="first_checkup"?"Your first checkup is ready. Future checkups will unlock only on their scheduled date.":"A new care case is ready for its first checkup.";
  }else if(data.reason==="due_today"){
   message="Your follow-up is due today ("+date+"). One checkup is available for this scheduled date.";
  }else if(data.reason==="not_due_yet"){
   message="Next checkup unlocks on "+date+". The Run Checkup button stays locked until that date.";
  }else if(data.reason==="due_date_passed"){
   message="The scheduled date ("+date+") has passed. Checkups are available only on the scheduled date.";
  }else if(data.reason==="case_reopen_required"){
   message="This care case is closed. Reopen a new case before starting another checkup.";
  }else if(data.reason==="no_followup_scheduled"){
   message="No follow-up is scheduled for this active case. Please contact TrivexaAI support.";
  }else if(data.reason==="checkup_in_progress"){
   message="A checkup is already in progress for this scheduled date.";
  }else if(data.reason==="channel_not_found"){
   message="This saved channel could not be verified. Refresh My Channels and try again.";
  }
  if(status){status.textContent=message;if(status.dataset)status.dataset.state=data.eligible?"available":data.reason||"locked"}
  button.disabled=!data.eligible;
  button.removeAttribute("aria-busy");
  button.title=data.eligible?"A checkup is available today.":message;
  return data;
 }catch(error){
  if(status){status.textContent=error.message||"The checkup schedule could not be verified. The button will remain locked.";status.dataset.state="error"}
  button.disabled=true;button.removeAttribute("aria-busy");return null;
 }
}
function source(s){const a={verified_public:["Verified public","verified"],user_provided:["User-provided","user-source"],estimated:["Estimated","estimated"],ai_interpretation:["AI interpretation","ai-source"]}[s]||["AI interpretation","ai-source"];return'<span class="source-tag '+a[1]+'">'+a[0]+"</span>"}
function card(title,value,src="ai_interpretation"){let body=Array.isArray(value)?"<ul>"+value.map(x=>"<li>"+esc(typeof x==="string"?x:x.text||JSON.stringify(x))+"</li>").join("")+"</ul>":typeof value==="object"&&value!==null?"<pre>"+esc(JSON.stringify(value,null,2))+"</pre>":"<p>"+esc(value||"Not assessed — insufficient information.")+"</p>";return'<article class="report-card">'+source(src)+"<h3>"+esc(title)+"</h3>"+body+"</article>"}
function score(label,s,provider){const tag=source(provider==="local-rules"?"estimated":"ai_interpretation");const details=Array.isArray(s?.criteria)?'<details><summary>Why this score?</summary><ul>'+s.criteria.map(x=>"<li>"+esc(x.name)+" ("+esc(x.weight)+"%): "+(x.rating===null?"Not assessed — see summary below":esc(x.rating)+"/5")+" — "+(x.rating===null?"":esc(x.reason))+"</li>").join("")+"</ul></details>":"";return'<article class="report-card">'+tag+'<span class="step-label">QUALITY RUBRIC</span><h3>'+label+"</h3>"+(s&&s.score!=null?'<div class="score">'+esc(s.score)+'<small> / 100</small></div><p class="score-note">Coverage: '+esc(s.coverage??0)+'%. '+esc(s.limitations||"Rubric-based review only.")+"</p>":"<p>Not assessed — insufficient information.</p>")+details+"</article>"}

function evidenceLedger(r,s,x){
 const labels={readiness:"Channel readiness",title:"Title quality",description:"Description quality",strategy:"Content strategy"};
 const groups=[];
 for(const [key,label] of Object.entries(labels)){
  const criteria=Array.isArray(s?.[key]?.criteria)?s[key].criteria:[];
  const unchecked=criteria.filter(c=>c.rating===null||c.rating===undefined).map(c=>c.name);
  if(unchecked.length)groups.push(label+": "+unchecked.join(", "));
 }
 const entries=[];
 if(!r.input){
  entries.push("Original input details are unavailable in this saved-history view, so evidence completeness cannot be fully confirmed.");
 }else{
  if(!(r.input.recentVideos||[]).length && !(x.publicUploads||[]).some(v=>typeof v==="string"&&!/no public rss/i.test(v)&&!/public feed title/i.test(v))){
   entries.push("Recent video titles: none could be verified from the supplied profile or public feed.");
  }
  if(!r.input.description)entries.push("Channel description: not supplied.");
  if(!r.input.audience)entries.push("Target audience: not supplied.");
 }
 if(groups.length)entries.unshift(...groups);
 return '<section class="evidence-ledger"><h3>Missing information summary</h3><p>Only the items below could not be assessed from the information available. They are not negative findings and were excluded from the relevant rubric scores.</p>'+(entries.length?'<ul>'+[...new Set(entries)].map(v=>'<li class="not-assessed">'+esc(v)+'</li>').join("")+'</ul>':'<p>No important missing evidence was detected for the assessed criteria. Optional competitor and thumbnail uploads are not required for this report.</p>')+'</section>';
}
function render(r){active=r;$("reportTitle").textContent=r.channelName;$("reportSubtitle").textContent=new Date(r.createdAt).toLocaleString()+" · "+(r.channelId?"Saved to your cloud medical record":"Local report preview");const s=r.scores||{},x=r.sections||{};$("reportContent").innerHTML='<section class="overall-diagnosis"><span class="step-label">OVERALL CHANNEL HEALTH</span><div class="overall-score">' +(r.overallScore==null?"Not enough evidence":esc(r.overallScore)+" / 100")+'</div><p>'+esc(r.diagnosis?.summary||"Evidence-based editorial assessment.")+'</p><p>Coverage: '+esc(r.scoreCoverage??r.diagnosis?.coverage??0)+'% · Severity: '+esc(r.diagnosis?.severity||"unknown")+' · Confidence: '+esc(r.diagnosis?.confidence||"limited")+'</p></section><div class="report-grid">'+score("Channel readiness",s.readiness,r.provider)+score("Title quality",s.title,r.provider)+score("Description quality",s.description,r.provider)+score("Content strategy",s.strategy,r.provider)+card("Doctor-prescribed treatments",(x.treatments||[]).map(t=>t.title+" — "+t.instructions+" Priority "+t.priority+" · Follow-up in "+t.followupDays+" days"),"ai_interpretation")+card("User-provided channel details",x.userProvidedFacts||[],x.userProvidedFactsSource||"user_provided")+card("Channel overview",x.overview||"Not enough information.",x.overviewSource||"ai_interpretation")+card("Recent public uploads",x.publicUploads||"No public feed data available.",x.publicUploadsSource||"verified_public")+card("Title & description review",x.seo,r.provider==="local-rules"?"estimated":"ai_interpretation")+card("Thumbnail visual review",String(x.thumbnail||"AI visual review is not available in this MVP.")+((r.evidence?.thumbnailMetadata||[]).length?"\n\nLocal technical checks (not AI visual analysis): "+r.evidence.thumbnailMetadata.map(t=>t.name+": "+t.width+"×"+t.height+", aspect "+t.aspectRatio+", sampled brightness range "+t.sampledLuminanceRange+"/255").join("; "):(!r.evidence?"\n\nThumbnail submission details are unavailable in this saved-history view; no claim is made about whether a file was submitted.":"\n\nNo thumbnail image was supplied in this checkup.")),x.thumbnailSource||"estimated")+card("Content strategy",x.strategy,r.provider==="local-rules"?"estimated":"ai_interpretation")+card("Video ideas",x.ideas,r.provider==="local-rules"?"estimated":"ai_interpretation")+card("Competitor comparison",x.competitors||(r.input?"No competitors provided in this checkup.":"Competitor comparison details are unavailable in this saved-history view."),x.competitorSource||"user_provided")+card("Competitor public uploads",x.competitorPublicUploads||"No competitor public feed data available.",x.competitorPublicUploadsSource||"verified_public")+'</div>'+evidenceLedger(r,s,x)+'<p class="score-note">Scores are rubric-based content assessments, not YouTube algorithm scores. Public feed facts are tied to the channel ID supplied by the user; channel ownership is not verified. No views, CTR, subscribers, rankings or growth are guaranteed.</p>';$("report").hidden=false;}
let returnHistoryVisible=true,returnWorkspaceVisible=true,returnLibraryVisible=false,returnLocalReportsVisible=false;
async function loadReportConversation(r){const host=$("reportConversationMessages");if(!host)return;host.replaceChildren();if(!r.channelId||!r.checkupId){const p=document.createElement("p");p.className="empty";p.textContent="Ask the Doctor about this report. Your conversation will be saved with this checkup.";host.append(p);return}host.textContent="Loading this report’s conversation…";try{const data=await workerRequest({action:"channel_doctor_medical_history",channelId:r.channelId});const rows=(data.conversations||[]).filter(x=>x.checkup_id===r.checkupId);host.replaceChildren();if(!rows.length){const p=document.createElement("p");p.className="empty";p.textContent="No questions yet. Ask the Doctor about any finding in this report.";host.append(p)}else for(const item of rows){const bubble=document.createElement("article");bubble.className="conversation-message "+(item.role==="assistant"?"doctor":"creator");const who=document.createElement("strong"),body=document.createElement("p");who.textContent=item.role==="assistant"?"AI Channel Doctor":"You";body.textContent=item.message;bubble.append(who,body);host.append(bubble)}}catch(error){host.textContent=error.message||"Could not load report conversation."}}
async function showReportPage(r,push=true){returnWorkspaceVisible=!$("channelWorkspace").hidden;returnLibraryVisible=!$("channelsPanel").hidden;returnLocalReportsVisible=!$("localReportsSection").hidden;returnHistoryVisible=!$("medicalHistoryPanel").hidden;active=r;render(r);$("channelsPanel").hidden=true;$("channelWorkspace").hidden=true;$("medicalHistoryPanel").hidden=true;$("localReportsSection").hidden=true;$("progress").hidden=true;$("reportPage").hidden=false;if(push&&typeof history!=="undefined")history.pushState({channelDoctorReport:true},"","#report");await loadReportConversation(r);if(window.scrollTo)window.scrollTo({top:0,behavior:"instant"})}
function closeReportPage(){if($("reportPage").hidden)return;$("reportPage").hidden=true;$("report").hidden=true;$("channelsPanel").hidden=!returnLibraryVisible;$("channelWorkspace").hidden=!returnWorkspaceVisible;$("medicalHistoryPanel").hidden=!returnHistoryVisible;$("localReportsSection").hidden=!returnLocalReportsVisible;if(window.scrollTo)window.scrollTo({top:0,behavior:"instant"});}
function savedList(){const host=$("savedReports");host.replaceChildren();for(const r of load()){const row=document.createElement("div"),info=document.createElement("div"),b=document.createElement("button"),t=document.createElement("strong"),m=document.createElement("small");row.className="saved-item";t.textContent=r.channelName;m.textContent=new Date(r.createdAt).toLocaleString();info.append(t,m);b.className="button secondary";b.textContent="Open report";b.onclick=()=>showReportPage(r);row.append(info,b);host.append(row);}if(!host.children.length){const p=document.createElement("p");p.className="empty";p.textContent="Your saved reports will appear here.";host.append(p)}}
function reportText(r){return"AI CHANNEL DOCTOR REPORT\n"+r.channelName+"\n"+new Date(r.createdAt).toLocaleString()+"\n\nSCORES\n"+JSON.stringify(r.scores,null,2)+"\n\nSECTIONS\n"+JSON.stringify(r.sections,null,2)+"\n\nEvidence\n"+JSON.stringify(r.evidence,null,2)+"\n\nNo performance outcomes are guaranteed."}
async function run(){
 if(busy)return;
 const savedChannelId=activeChannelId||$("registeredChannelSelect")?.value||"";
 if(!savedChannelId){alert("Open a saved channel first.");return}
 const eligibility=await refreshCheckupEligibility(savedChannelId);
 if(!eligibility?.eligible)return;
 if(!$("consent").checked){$("consent").focus();return}
 busy=true;$("runAudit").disabled=true;$("progress").hidden=false;$("report").hidden=true;
 try{
  progress("Loading saved channel profile","Using the details you saved when registering this channel.",20);
  const result=await workerRequest({action:"channel_doctor_channel_list"});
  const ch=(result.channels||[]).find(x=>x.id===savedChannelId);
  if(!ch)throw Error("This saved channel could not be found. Return to My Channels and refresh.");
  const details=ch.profileDetails||{},rawTitles=Array.isArray(details.recentVideos)?details.recentVideos:[],rawCompetitors=Array.isArray(details.competitors)?details.competitors:[];
  const parsed=channelUrl(String(ch.channelUrl||""));
  const input={channel:parsed,channelName:ch.channelName,niche:ch.niche,language:ch.language||"",format:ch.format||"",description:ch.description||"",audience:ch.audience||"",goal:ch.goal||"Build a consistent content strategy",subscribers:ch.subscribers??null,averageViews:ch.averageViews??null,recentVideos:rawTitles,competitors:rawCompetitors,totalVideos:details.totalVideos??null};
  const evidence={userProvided:input,profileSavedAt:ch.updatedAt||null,thumbnailMetadata:[],note:"The saved channel profile was reused. Public YouTube information is fetched fresh for this checkup."};
  progress("Preparing fresh public evidence","The Doctor is checking the latest available public channel feed.",45);
  progress("Running channel checkup","Analyzing channel health and available evidence…",68);
  const controller=new AbortController(),requestTimeout=setTimeout(()=>controller.abort(),55000);let response;
  try{response=await workerRequest({action:"channel_doctor_audit",toolId:"channel-doctor",channelId:savedChannelId,input,evidence},{signal:controller.signal})}
  catch(error){if(error?.name==="AbortError")throw Error("The checkup took too long and was stopped. Please try again later.");throw error}
  finally{clearTimeout(requestTimeout)}
  if(!response?.report||typeof response.report!=="object")throw Error("The audit service returned an incomplete report.");
  const r={id:response.checkup?.id||crypto.randomUUID(),caseId:response.checkup?.caseId||null,channelId:savedChannelId,channelName:ch.channelName,createdAt:Date.now(),input,evidence,scores:response.report.scores||{},overallScore:response.report.overallScore??null,scoreCoverage:response.report.scoreCoverage??0,diagnosis:response.report.diagnosis||{},sections:response.report.sections||{},provider:response.provider||"free-tier",checkupId:response.checkup?.id||null};
  const localCopySaved=save([r,...load().filter(x=>x.id!==r.id)]);savedList();
  progress("Checkup complete",localCopySaved?"Your cloud medical record and recent browser copy are ready.":"Your cloud medical record is saved. This browser could not keep a local report copy.",100);
  await openMedicalHistory(savedChannelId);await refreshCheckupEligibility(savedChannelId);await showReportPage(r);
 }catch(error){alert(neutralUserMessage(error.message,"The checkup could not be completed. Please try again."));await refreshCheckupEligibility(savedChannelId)}
 finally{busy=false;$("progress").hidden=true;await refreshCheckupEligibility(savedChannelId)}
}
function applyChannelProfile(ch){if(!ch)return;for(const [id,value] of [["channelName",ch.channelName],["niche",ch.niche],["channelUrl",ch.channelUrl],["language",ch.language],["format",ch.format],["description",ch.description],["audience",ch.audience],["goal",ch.goal],["subscribers",ch.subscribers],["averageViews",ch.averageViews]]){const field=$(id);if(field&&value!==null&&value!==undefined)field.value=value}}
async function refreshChannels(){
 const host=$("channelList");host.innerHTML='<p class="empty">Loading your saved channels…</p>';
 const result=await workerRequest({action:"channel_doctor_channel_list"});
 const channels=Array.isArray(result.channels)?result.channels:[];
 const selector=$("registeredChannelSelect");if(selector){selector.replaceChildren();const blank=document.createElement("option");blank.value="";blank.textContent="Choose a registered channel…";selector.append(blank);for(const ch of channels){const option=document.createElement("option");option.value=ch.id;option.textContent=ch.channelName+" — "+ch.niche;selector.append(option)}}
 host.replaceChildren();
 if(!channels.length){const empty=document.createElement("div");empty.className="empty-state";empty.innerHTML='<div class="large-icon">✦</div><h3>Your channel health journey starts here</h3><p>Register your first YouTube channel to create its private health record. Checkups, diagnoses and treatments will stay separate for every channel.</p><button type="button" class="button primary" id="emptyAddChannel">Register Your First Channel</button>';host.append(empty);$("emptyAddChannel").onclick=()=>openRegister();return}
 for(const ch of channels){
  const card=document.createElement("article");card.className="saved-channel-card";
  const info=document.createElement("div"),title=document.createElement("h3"),meta=document.createElement("p"),url=document.createElement("a"),actions=document.createElement("div"),edit=document.createElement("button"),archive=document.createElement("button"),remove=document.createElement("button");
  title.textContent=ch.channelName;meta.textContent=ch.niche+" · "+(ch.format||"Format not set")+" · Added "+new Date(ch.createdAt*1000).toLocaleDateString();
  info.append(title,meta);
  if(ch.channelUrl){url.href=ch.channelUrl;url.target="_blank";url.rel="noopener noreferrer";url.textContent="Open YouTube channel";info.append(url)}
  actions.className="saved-channel-actions";edit.className="button secondary";edit.type="button";edit.textContent="Edit";edit.onclick=()=>openRegister(ch);
  archive.className="button quiet";archive.type="button";archive.textContent="Archive";archive.onclick=async()=>{if(!confirm("Archive "+ch.channelName+"? Its medical history will be preserved and can be restored only through support."))return;archive.disabled=true;try{await workerRequest({action:"channel_doctor_channel_archive",channelId:ch.id});await refreshChannels()}catch(e){alert(e.message||"Could not archive channel.");archive.disabled=false}};
  remove.className="button danger";remove.type="button";remove.textContent="Delete";remove.setAttribute("aria-label","Permanently delete "+ch.channelName+" and its medical history");remove.onclick=()=>deleteChannel(ch,remove);
  const start=document.createElement("button");start.className="button primary";start.type="button";start.textContent="Open Health Center";start.onclick=()=>openChannelWorkspace(ch);
  actions.append(start,edit,archive,remove);card.append(info,actions);host.append(card);
 }
}
async function deleteChannel(ch,button){
 const warning="Permanently delete “"+ch.channelName+"” and ALL of its cloud medical history (checkups, reports, cases, treatments, follow-ups and Doctor conversations), plus report copies saved in this browser? This cannot be undone. Other channels will not be affected.";
 if(!confirm(warning))return;
 button.disabled=true;button.textContent="Deleting…";
 let cloudDeleted=false;
 try{
  await workerRequest({action:"channel_doctor_channel_delete",channelId:ch.id});cloudDeleted=true;
  const localSaved=save(load().filter(report=>report.channelId!==ch.id));
  if(active?.channelId===ch.id){active=null;$("reportPage").hidden=true;$("report").hidden=true}
  if(activeChannelId===ch.id){activeChannelId=null;if(eligibilityTimer){clearInterval(eligibilityTimer);eligibilityTimer=null}$("channelWorkspace").hidden=true;$("medicalHistoryPanel").hidden=true}
  const selector=$("registeredChannelSelect");if(selector&&selector.value===ch.id)selector.value="";
  $("channelLibraryStatus").textContent=localSaved?"Channel and its associated cloud and browser-local records were permanently deleted.":"Cloud channel deleted. This browser could not update its local report cache; clear this browser's Channel Doctor report cache if an old copy remains.";
  savedList();
  try{await refreshChannels()}catch(refreshError){$("channelLibraryStatus").textContent="Channel deleted successfully. Refresh My Channels to update the list."}
 }catch(error){
  alert(cloudDeleted?"The channel was deleted, but the page could not finish refreshing. Refresh My Channels.":(error.message||"The channel could not be deleted. No local copies were removed."));
  if(!cloudDeleted){button.disabled=false;button.textContent="Delete"}
 }
}
function openRegister(ch=null){
 const details=$("channelRegister"),form=$("channelRegisterForm");if(!details||!form)return;
 editingChannelId=ch?.id||null;form.reset();
 const fields={registerName:ch?.channelName,registerNiche:ch?.niche,registerUrl:ch?.channelUrl,registerLanguage:ch?.language,registerFormat:ch?.format,registerDescription:ch?.description,registerAudience:ch?.audience,registerGoal:ch?.goal,registerSubscribers:ch?.subscribers,registerViews:ch?.averageViews,registerRecentVideos:(ch?.profileDetails?.recentVideos||[]).join("\n"),registerCompetitors:(ch?.profileDetails?.competitors||[]).join("\n"),registerTotalVideos:ch?.profileDetails?.totalVideos};
 for(const [id,value] of Object.entries(fields)){const field=$(id);if(field&&value!==null&&value!==undefined)field.value=value}
 $("registerHeading").textContent=editingChannelId?"Edit channel profile":"Register a new channel";
 $("saveChannel").textContent=editingChannelId?"Save channel changes":"Save channel profile";
 $("registerUrl").disabled=!!editingChannelId;
 $("registerUrlHelp").textContent=editingChannelId?"The registered YouTube URL stays unchanged while you edit this profile.":"Use your channel’s public YouTube URL.";
 $("registerMessage").textContent="";
 details.open=true;details.classList.add("register-screen");details.scrollIntoView({behavior:"smooth",block:"start"});$("registerName").focus();
}
async function openChannelWorkspace(ch){
 if(eligibilityTimer){clearInterval(eligibilityTimer);eligibilityTimer=null;}
 $("channelRegister").open=false;$("channelRegister").classList.remove("register-screen");
 activeChannelId=ch.id;
 const selector=$("registeredChannelSelect");if(selector){selector.value=ch.id;applyChannelProfile(ch)}
 $("channelsPanel").hidden=true;$("channelWorkspace").hidden=false;$("workspaceChannelName").textContent=ch.channelName+" · Health Center";
 $("localReportsSection").hidden=true;
 await openMedicalHistory(ch.id);
 await refreshCheckupEligibility(ch.id);
 eligibilityTimer=setInterval(()=>{if(!$("channelWorkspace").hidden)refreshCheckupEligibility(ch.id)},60000);
 $("channelWorkspace").scrollIntoView({behavior:"smooth",block:"start"});
}
function showChannelLibrary(){
 if(eligibilityTimer){clearInterval(eligibilityTimer);eligibilityTimer=null;}
 editingChannelId=null;$("registerUrl").disabled=false;$("channelWorkspace").hidden=true;$("channelsPanel").hidden=false;$("localReportsSection").hidden=false;savedList();$("channelRegister").open=false;$("channelRegister").classList.remove("register-screen");$("medicalHistoryPanel").hidden=true;$("report").hidden=true;$("progress").hidden=true;
 $("channelsPanel").scrollIntoView({behavior:"smooth",block:"start"});
}

async function openMedicalHistory(channelId){
 activeChannelId=channelId;
 const panel=$("medicalHistoryPanel"),host=$("medicalHistoryContent");
 panel.hidden=false;host.textContent="Loading your channel records…";panel.scrollIntoView({behavior:"smooth"});
 try{
  const data=await workerRequest({action:"channel_doctor_medical_history",channelId});
  $("medicalHistoryTitle").textContent=(data.channel?.channelName||"Channel")+" · Medical History";
  host.replaceChildren();
  // Cloud medical history independently loads Cases, Checkups, Treatments, Follow-ups, and Doctor conversation records.
  const cases=data.cases||[],checkups=data.checkups||[],treatments=data.treatments||[],followups=data.followups||[],conversations=data.conversations||[];
  const activeCases=cases.filter(x=>x.status==="active");
  const activeTreatments=treatments.filter(x=>["pending","in_progress","needs_improvement"].includes(x.status));
  const upcoming=followups.filter(x=>!["completed","cancelled"].includes(x.status)).sort((a,b)=>Number(a.due_at)-Number(b.due_at));
  const latestCheckup=checkups.slice().sort((a,b)=>Number(b.createdAt)-Number(a.createdAt))[0];
  const dashboard=document.createElement("section");dashboard.className="health-dashboard";
  const dashboardTitle=document.createElement("div");dashboardTitle.className="health-dashboard-heading";
  const eyebrow=document.createElement("span");eyebrow.className="step-label";eyebrow.textContent="YOUR CHANNEL SUMMARY";
  const heading=document.createElement("h3");heading.textContent="Understand your channel at a glance";
  const intro=document.createElement("p");intro.textContent="Three simple answers: how your channel is doing, what still needs attention, and what happens next.";dashboardTitle.append(eyebrow,heading,intro);
  const metrics=document.createElement("div");metrics.className="health-metrics";
  const makeCard=(num,title,value,detail,kind)=>{const card=document.createElement("article");card.className="health-metric "+kind;const n=document.createElement("span"),h=document.createElement("h4"),v=document.createElement("strong"),p=document.createElement("p");n.className="summary-card-number";n.textContent=num;h.textContent=title;v.textContent=value;p.textContent=detail;card.append(n,h,v,p);metrics.append(card);return card};
  const latestDateText=latestCheckup?new Date(Number(latestCheckup.createdAt)*1000).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}):"No checkup yet";
  const finding=latestCheckup?(latestCheckup.diagnosis||latestCheckup.diagnosisDetails?.summary||latestCheckup.severity||"Open the report to read the findings."):"Run your first checkup to get a clear channel health summary.";
  const first=makeCard("01","Latest channel checkup",latestCheckup?.overallScore==null?"No score yet":latestCheckup.overallScore+" / 100",latestCheckup?"Report date: "+latestDateText+". Main finding: "+finding:finding,"summary-latest");
  const firstNote=document.createElement("span");firstNote.className="summary-card-note";firstNote.textContent=latestCheckup?"Your latest health score":"Waiting for your first report";first.append(firstNote);
  const second=makeCard("02","What needs attention",activeCases.length+" open case"+(activeCases.length===1?"":"s"),activeTreatments.length+" treatment task"+(activeTreatments.length===1?"":"s")+" still in progress.","summary-attention");
  const breakdown=document.createElement("div");breakdown.className="summary-breakdown";
  for(const pair of [["Open cases",activeCases.length],["Treatments in progress",activeTreatments.length]]){const row=document.createElement("div"),label=document.createElement("span"),value=document.createElement("strong");label.textContent=pair[0];value.textContent=String(pair[1]);row.append(label,value);breakdown.append(row)}
  const reassurance=document.createElement("p");reassurance.className="summary-reassurance";reassurance.textContent=activeCases.length||activeTreatments.length?"These are saved items that may still need your attention.":"Nothing is currently marked as open.";second.append(breakdown,reassurance);
  const nextDate=upcoming.length?new Date(Number(upcoming[0].due_at)*1000).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}):"Not scheduled";
  const daysUntil=upcoming.length?Math.ceil((Number(upcoming[0].due_at)*1000-Date.now())/86400000):null;
  const nextDetail=!upcoming.length?"No follow-up has been scheduled for this channel.":daysUntil<0?"This review is "+Math.abs(daysUntil)+" day(s) overdue.":daysUntil===0?"Due today — your review is due today.":"Your review is due in "+daysUntil+" day(s).";
  const third=makeCard("03","Your next step",nextDate,nextDetail,"summary-next");const thirdNote=document.createElement("span");thirdNote.className="summary-card-note";thirdNote.textContent=upcoming.length?"Next scheduled review":"No pending review";third.append(thirdNote);
  dashboard.append(dashboardTitle,metrics);host.append(dashboard);

  const latestCase=cases.slice().sort((a,b)=>Number(b.case_number)-Number(a.case_number))[0];
  if(latestCase?.status==="closed"&&!activeCases.length){
   const reopenCard=document.createElement("section");reopenCard.className="history-reopen-card";
   const copy=document.createElement("div"),eyebrow=document.createElement("span"),title=document.createElement("h3"),desc=document.createElement("p");
   eyebrow.className="step-label";eyebrow.textContent="CASE CLOSED";title.textContent="Your previous care case is complete";desc.textContent="If a new problem appears, reopen a new case. Your previous medical history will remain preserved.";
   copy.append(eyebrow,title,desc);
   const reopen=document.createElement("button");reopen.type="button";reopen.className="button primary";reopen.textContent="Reopen a case and start a new checkup";
   reopen.onclick=async()=>{reopen.disabled=true;try{await workerRequest({action:"channel_doctor_case_reopen",channelId,caseId:latestCase.id});const selector=$("registeredChannelSelect");if(selector)selector.value=channelId;await openMedicalHistory(channelId);await refreshCheckupEligibility(channelId);alert("A new case has been opened. Your first checkup is now available.")}catch(error){alert(error.message||"Could not reopen the case.");reopen.disabled=false}};
   reopenCard.append(copy,reopen);host.append(reopenCard);
  }

  const events=[];
  const addEvent=(kind,item,ts,label)=>{const at=Number(ts||0);if(!at)return;const dateKey=new Date(at*1000).toLocaleDateString("en-CA");events.push({kind,item,at,dateKey,label})};
  for(const item of checkups)addEvent("Checkup",item,item.createdAt,"Channel checkup");
  for(const item of cases)addEvent("Case",item,item.updated_at||item.opened_at,"Case #"+item.case_number);
  for(const item of treatments)addEvent("Treatment",item,item.updated_at||item.created_at,item.title||item.problem||"Treatment task");
  for(const item of followups)addEvent("Follow-up",item,item.created_at||item.due_at,"Follow-up review");
  for(const item of conversations)addEvent("Doctor conversation",item,item.created_at,item.role==="assistant"?"Doctor reply":"Your question");
  events.sort((a,b)=>b.at-a.at);
  const historyShell=document.createElement("section");historyShell.className="history-archive";
  const archiveHead=document.createElement("div");archiveHead.className="history-archive-heading";
  const archiveCopy=document.createElement("div"),archiveEyebrow=document.createElement("span"),archiveTitle=document.createElement("h3"),archiveNote=document.createElement("p");
  archiveEyebrow.className="step-label";archiveEyebrow.textContent="SAVED CHANNEL RECORDS";archiveTitle.textContent="Checkups and activity";archiveNote.textContent="The latest checkup is shown first with its result, task update and follow-up review. Select Show More to explore earlier history.";
  archiveCopy.append(archiveEyebrow,archiveTitle,archiveNote);
  const toggle=document.createElement("button");toggle.type="button";toggle.className="button secondary history-toggle";
  const latestCheckupEvent=latestCheckup?events.find(e=>e.kind==="Checkup"&&e.item.id===latestCheckup.id):null;
  const latestTreatment=latestCheckup?events.filter(e=>e.kind==="Treatment"&&e.item.checkup_id===latestCheckup.id).sort((a,b)=>b.at-a.at)[0]:null;
  const latestFollowup=latestCheckup?events.filter(e=>e.kind==="Follow-up"&&e.item.checkup_id===latestCheckup.id).sort((a,b)=>b.at-a.at)[0]:null;
  const featuredEvents=[latestCheckupEvent,latestTreatment,latestFollowup].filter(Boolean);
  const featuredKeys=new Set(featuredEvents.map(e=>e.kind+":"+e.item.id));
  const remainingEvents=events.filter(e=>!featuredKeys.has(e.kind+":"+e.item.id));
  const grouped=new Map();
  for(const event of remainingEvents){if(!grouped.has(event.dateKey))grouped.set(event.dateKey,[]);grouped.get(event.dateKey).push(event)}
  const latestWrap=document.createElement("div");latestWrap.className="history-date-group latest-date-group";
  const olderWrap=document.createElement("div");olderWrap.className="history-older-dates";olderWrap.hidden=true;
  const renderEvent=(event)=>{
   const row=document.createElement("article");row.className="history-record history-record-rich";
   const main=document.createElement("div"),badge=document.createElement("span"),title=document.createElement("strong"),detail=document.createElement("p");
   badge.className="history-kind";
   badge.textContent=({"Checkup":"Latest checkup result","Treatment":"Task update","Follow-up":"Follow-up review","Case":"Case update","Doctor conversation":event.item.role==="assistant"?"Doctor reply":"Your question"})[event.kind]||event.kind;
   title.textContent=event.label;
   if(event.kind==="Checkup")detail.textContent=(event.item.diagnosis||event.item.diagnosisDetails?.summary||"Checkup completed.")+" · Overall score: "+(event.item.overallScore==null?"Not available":event.item.overallScore+"/100");
   if(event.kind==="Treatment")detail.textContent="Task: "+(event.item.title||event.item.problem||"Channel improvement task")+" · Status: "+String(event.item.status||"pending").replace(/_/g," ");
   if(event.kind==="Follow-up")detail.textContent="Review date: "+new Date(Number(event.item.due_at)*1000).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"})+" · "+String(event.item.status||"scheduled").replace(/_/g," ");
   if(event.kind==="Doctor conversation")detail.textContent=(event.item.role==="assistant"?"Doctor's reply: ":"Your question: ")+(event.item.message||"Message saved");
   if(event.kind==="Case")detail.textContent="Case "+String(event.item.status||"unknown")+(event.item.close_reason?" · "+event.item.close_reason:"");
   main.append(badge,title,detail);row.append(main);
   if(event.kind==="Checkup"){
    const open=document.createElement("button");open.type="button";open.className="button secondary";open.textContent="Open full report";
    open.onclick=()=>showReportPage({id:event.item.id,checkupId:event.item.id,caseId:event.item.caseId,channelId,channelName:data.channel?.channelName||"Channel",createdAt:Number(event.item.createdAt)*1000,scores:event.item.scores||{},overallScore:event.item.overallScore,scoreCoverage:event.item.scoreCoverage,diagnosis:event.item.diagnosisDetails||{summary:event.item.diagnosis,severity:event.item.severity,coverage:event.item.scoreCoverage},sections:event.item.sections||{},evidence:{},provider:"ai-provider"});
    row.append(open);
   }
   if(event.kind==="Treatment"){
    const controls=document.createElement("div"),select=document.createElement("select"),saveButton=document.createElement("button");
    controls.className="treatment-controls";
    for(const [value,label] of [["pending","Pending"],["in_progress","In Progress"],["completed","Completed"],["needs_improvement","Needs More Improvement"],["not_required","No Longer Required"]]){const option=document.createElement("option");option.value=value;option.textContent=label;select.append(option)}
    select.value=event.item.status;saveButton.type="button";saveButton.className="button secondary";saveButton.textContent="Update task";
    saveButton.onclick=async()=>{saveButton.disabled=true;try{await workerRequest({action:"channel_doctor_treatment_update",treatmentId:event.item.id,status:select.value});await openMedicalHistory(channelId)}catch(error){alert(error.message||"Treatment status could not be updated.");saveButton.disabled=false}};
    controls.append(select,saveButton);row.append(controls);
   }
   return row;
  };
  if(latestCheckupEvent){
   const dateCard=document.createElement("section");dateCard.className="history-date-card is-latest";
   const dateHeader=document.createElement("div");dateHeader.className="history-date-heading history-featured-date";
   const dateLabel=document.createElement("span");dateLabel.className="history-date-kicker";dateLabel.textContent="LATEST CHECKUP";
   const date=document.createElement("strong");date.textContent=new Date(latestCheckupEvent.at*1000).toLocaleDateString(undefined,{weekday:"long",year:"numeric",month:"long",day:"numeric"});
   dateHeader.append(dateLabel,date);dateCard.append(dateHeader);
   const list=document.createElement("div");list.className="history-record-list";
   for(const event of featuredEvents)list.append(renderEvent(event));
   const addMissingFeatured=(kind,label,message)=>{const row=document.createElement("article");row.className="history-record history-record-rich history-empty-record";const main=document.createElement("div"),badge=document.createElement("span"),title=document.createElement("strong"),detail=document.createElement("p");badge.className="history-kind";badge.textContent=kind;title.textContent=label;detail.textContent=message;main.append(badge,title,detail);row.append(main);list.append(row)};
   if(!latestTreatment)addMissingFeatured("Task update","No task update recorded","There is no treatment task update linked to this checkup yet.");
   if(!latestFollowup)addMissingFeatured("Follow-up review","No follow-up review recorded","There is no follow-up review linked to this checkup yet.");
   dateCard.append(list);latestWrap.append(dateCard);
  }else{
   const empty=document.createElement("p");empty.className="empty";empty.textContent="No checkup has been saved for this channel yet.";latestWrap.append(empty);
  }
  const olderDates=[...grouped.keys()].sort((a,b)=>new Date(b)-new Date(a));
  toggle.textContent=olderDates.length?"Show More · "+olderDates.length+" earlier date(s)":"No earlier history";
  toggle.disabled=!olderDates.length;
  for(const dateKey of olderDates){
   const items=grouped.get(dateKey);
   const group=document.createElement("section");group.className="history-date-card";
   const heading=document.createElement("div");heading.className="history-date-heading history-archive-date";
   const date=document.createElement("strong");date.textContent=new Date(items[0].at*1000).toLocaleDateString(undefined,{weekday:"long",year:"numeric",month:"long",day:"numeric"});
   const count=document.createElement("span");count.textContent=items.length+(items.length===1?" saved item":" saved items");
   heading.append(date,count);group.append(heading);
   const list=document.createElement("div");list.className="history-record-list";
   for(const event of items)list.append(renderEvent(event));
   group.append(list);olderWrap.append(group);
  }
  const timelineHeading=document.createElement("h4");timelineHeading.className="history-timeline-label";timelineHeading.textContent="Latest checkup and its updates";
  historyShell.append(archiveHead,timelineHeading,latestWrap);
  if(olderDates.length){
   const controls=document.createElement("div");controls.className="history-archive-controls";
   const less=document.createElement("button");less.type="button";less.className="button quiet";less.textContent="Show Less";
   const change=(expanded)=>{olderWrap.hidden=!expanded;toggle.hidden=expanded;less.hidden=!expanded;historyShell.classList.toggle("archive-expanded",expanded)};
   toggle.onclick=()=>change(true);less.onclick=()=>change(false);less.hidden=true;
   controls.append(toggle,less);historyShell.append(olderWrap,controls);
  }else{const controls=document.createElement("div");controls.className="history-archive-controls";controls.append(toggle);historyShell.append(controls)}
  archiveHead.append(archiveCopy);
  host.append(historyShell);
 }catch(error){host.textContent=error.message||"Could not load medical history."}
}

async function registerChannel(e){
 e.preventDefault();const form=$("channelRegisterForm"),button=$("saveChannel"),message=$("registerMessage");if(button.disabled)return;
 const data=Object.fromEntries(new FormData(form).entries());
 data.recentVideos=String(data.recentVideos||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);data.competitors=String(data.competitors||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);data.totalVideos=data.totalVideos===""?null:Number(data.totalVideos);
 if(data.recentVideos.length>15||data.competitors.length>3){message.textContent="Add at most 15 recent titles and 3 competitors.";return}
 for(const key of ["subscribers","averageViews"])data[key]=data[key]===""?null:Number(data[key]);
 button.disabled=true;message.textContent=editingChannelId?"Updating your saved channel…":"Saving your channel securely…";
 try{
  if(editingChannelId)await workerRequest({action:"channel_doctor_channel_update",channelId:editingChannelId,...data});
  else await workerRequest({action:"channel_doctor_channel_create",...data});
  const success=editingChannelId?"Channel profile updated successfully.":"Channel profile saved successfully.";
  editingChannelId=null;form.reset();$("registerUrl").disabled=false;message.textContent=success;
  $("channelRegister").open=false;$("channelRegister").classList.remove("register-screen");
  $("channelLibraryStatus").textContent=success;await refreshChannels();
 }catch(error){message.textContent=error.message||"Channel could not be saved."}
 finally{button.disabled=false}
}
async function init(){try{await authReady;const access=await workerRequest({action:"channel_doctor_workspace_access"});if(access?.allowed===true&&access?.access==="approved"&&access?.providerDiagnosticsAvailable===true) $("providerDiagnostics").hidden=false;$("loading").hidden=true;$("app").hidden=false;$("localReportsSection").hidden=false;savedList();await refreshChannels();$("showRegister").addEventListener("click",openRegister);$("cancelRegister").addEventListener("click",showChannelLibrary);$("backToChannels").addEventListener("click",showChannelLibrary)}catch(e){$("loading").hidden=true;$("blocked").hidden=false;$("blockedTitle").textContent=e.code==="ADVANCED_ACCESS_REQUIRED"?"Advanced Access Required":"Could Not Open AI Channel Doctor";$("blockedText").textContent=e.code==="ADVANCED_ACCESS_REQUIRED"?"Your account is signed in, but AI Channel Doctor requires Advanced Access approval. Open My Account to review your access status.":e.message||"Please sign in again."}}
async function runProviderDiagnostic(){
 const button=$("runProviderDiagnostic"),output=$("providerDiagnosticResult");
 button.disabled=true;button.textContent="Testing Gemini 3.1 Flash-Lite…";
 output.textContent="Testing Gemini 3.1 Flash-Lite with a representative full-audit prompt. This uses one Gemini API request but no Channel Doctor audit slot.";
 try{
  const result=await workerRequest({action:"channel_doctor_provider_diagnostic"});
  const p=result.providers?.gemini;
  const lines=[
   "Gemini 3.1 Flash-Lite: "+(p?.ok?"PASSED":p?.configured===false?"NOT CONFIGURED":"FAILED")+(p?.httpStatus?" (HTTP "+p.httpStatus+")":"")+(p?.message?" — "+p.message:""),
   p?.model?"Model: "+p.model:"",
   p?.finishReason?"Finish reason: "+p.finishReason:"",
   Number.isFinite(p?.promptChars)?"Prompt size: "+p.promptChars+" characters":"",
   Number.isFinite(p?.outputChars)?"Output size: "+p.outputChars+" characters":"",
   p?.jsonValid?"Valid JSON: Yes":"",
   p?.auditStructureValid?"Full audit structure: Valid":"",
   "Gemini API requests used: "+(result.providerQuotaRequests??"unknown"),
   "Channel Doctor audit quota used: "+(result.auditQuotaUsed?"Yes":"No"),
   result.message||""
  ];
  output.textContent=lines.filter(Boolean).join("\n");
 }catch(error){output.textContent="Diagnostic request failed: "+String(error?.message||"Please check the Worker connection.").slice(0,220)}
 finally{button.disabled=false;button.textContent="Test Gemini 3.1 Flash-Lite"}
}
$("channelRegisterForm").addEventListener("submit",registerChannel);
$("registeredChannelSelect").addEventListener("change",async()=>{
 const selected=$("registeredChannelSelect").value;if(!selected)return;
 try{const result=await workerRequest({action:"channel_doctor_channel_list"});const ch=(result.channels||[]).find(x=>x.id===selected);if(!ch)return;applyChannelProfile(ch)}catch(error){alert(error.message||"Could not load saved channel details.")}
});

$("closeMedicalHistory").addEventListener("click",()=>{$("medicalHistoryPanel").hidden=true});
$("doctorConversationForm").addEventListener("submit",async e=>{
  e.preventDefault();if(!active?.channelId||!active?.checkupId)return;const button=$("sendDoctorMessage"),field=$("doctorMessage"),status=$("doctorConversationStatus"),message=field.value.trim();if(message.length<2)return;
  button.disabled=true;status.textContent="The Doctor is reviewing this report…";
  try{const result=await workerRequest({action:"channel_doctor_conversation",channelId:active.channelId,checkupId:active.checkupId,message});field.value="";status.textContent=result.answer||"Your answer has been saved.";await loadReportConversation(active)}
  catch(error){status.textContent=error.message||"The Doctor could not respond. Please try again."}
  finally{button.disabled=false}
 });
 $("backFromReport").addEventListener("click",()=>{if(typeof history!=="undefined"&&history.state?.channelDoctorReport)history.back();else closeReportPage()});
 if(window.addEventListener)window.addEventListener("popstate",()=>{if($("reportPage")&&!$("reportPage").hidden)closeReportPage()});
$("runAudit").addEventListener("click",run);
$("runProviderDiagnostic").addEventListener("click",runProviderDiagnostic);
function exportAsPdf(target){
 if(!target||target.hidden)return;
 document.body.classList.add("printing");target.classList.add("print-target");
 const cleanup=()=>{document.body.classList.remove("printing");target.classList.remove("print-target");window.removeEventListener("afterprint",cleanup)};
 window.addEventListener("afterprint",cleanup,{once:true});window.print();setTimeout(cleanup,1500);
}
$("exportPdf").addEventListener("click",()=>exportAsPdf($("report")));
$("exportMedicalPdf").addEventListener("click",()=>exportAsPdf($("medicalHistoryPanel")));
$("copyReport").onclick=async()=>{if(active)try{await navigator.clipboard.writeText(reportText(active));$("copyReport").textContent="Copied"}catch{$("copyReport").textContent="Unavailable"}};
$("downloadReport").onclick=()=>{if(!active)return;const u=URL.createObjectURL(new Blob([reportText(active)],{type:"text/plain"})),a=document.createElement("a");a.href=u;a.download="TrivexaAI-Channel-Doctor-Report.txt";a.click();URL.revokeObjectURL(u)};
$("deleteReport").onclick=()=>{if(!active)return;save(load().filter(x=>x.id!==active.id));active=null;savedList();closeReportPage()};
$("clearReports").onclick=()=>{if(confirm("Delete all reports saved in this browser?")){save([]);active=null;if(!$("reportPage").hidden)closeReportPage();else $("report").hidden=true;savedList()}};
init();
