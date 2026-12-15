import {auth,authReady,workerRequest} from "../auth/auth-client.js";
const $=id=>document.getElementById(id),STORE="trivexaai-channel-doctor-v1";
let active=null,busy=false,files=[],activeChannelId=null,editingChannelId=null,eligibilityTimer=null;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const key=()=>STORE+":"+String(auth?.currentUser?.uid||"user");
const load=()=>{try{const x=JSON.parse(localStorage.getItem(key())||"[]");return Array.isArray(x)?x:[]}catch{return[]}};
const save=x=>{try{localStorage.setItem(key(),JSON.stringify(x.slice(0,25)));return true}catch{return false}};
function channelUrl(raw){if(!raw.trim())return {kind:"none"};let u;try{u=new URL(raw)}catch{throw Error("Enter a complete YouTube channel URL.")}if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash)throw Error("Use a secure https:// YouTube channel URL without extra parameters.");if(!["youtube.com","m.youtube.com","www.youtube.com"].includes(u.hostname.toLowerCase()))throw Error("Only YouTube channel URLs are supported.");let p=u.pathname.replace(/\/+$/,""),id=p.match(/^\/channel\/(UC[a-zA-Z0-9_-]{22})$/),h=p.match(/^\/@([\w.-]{3,50})$/);if(id)return{kind:"channel_id",channelId:id[1],url:"https://www.youtube.com/channel/"+id[1]};if(h)return{kind:"handle",handle:"@"+h[1],url:"https://www.youtube.com/@"+h[1]};throw Error("Use a /channel/UC… or /@handle URL, not a video URL.")}
function progress(t,d,n){$("progressTitle").textContent=t;$("progressText").textContent=d;$("progressBar").style.width=n+"%";}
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
  progress("Running channel checkup","Gemini 3.5 Flash-Lite primary; Gemini 3.1 Flash-Lite backup.",68);
  const controller=new AbortController(),requestTimeout=setTimeout(()=>controller.abort(),55000);let response;
  try{response=await workerRequest({action:"channel_doctor_audit",toolId:"channel-doctor",channelId:savedChannelId,input,evidence},{signal:controller.signal})}
  catch(error){if(error?.name==="AbortError")throw Error("The checkup took too long and was stopped after 55 seconds. Please try again later; no paid provider was used.");throw error}
  finally{clearTimeout(requestTimeout)}
  if(!response?.report||typeof response.report!=="object")throw Error("The audit service returned an incomplete report.");
  const r={id:response.checkup?.id||crypto.randomUUID(),caseId:response.checkup?.caseId||null,channelId:savedChannelId,channelName:ch.channelName,createdAt:Date.now(),input,evidence,scores:response.report.scores||{},overallScore:response.report.overallScore??null,scoreCoverage:response.report.scoreCoverage??0,diagnosis:response.report.diagnosis||{},sections:response.report.sections||{},provider:response.provider||"free-tier",checkupId:response.checkup?.id||null};
  const localCopySaved=save([r,...load().filter(x=>x.id!==r.id)]);savedList();
  progress("Checkup complete",localCopySaved?"Your cloud medical record and recent browser copy are ready.":"Your cloud medical record is saved. This browser could not keep a local report copy.",100);
  await openMedicalHistory(savedChannelId);await refreshCheckupEligibility(savedChannelId);await showReportPage(r);
 }catch(error){alert(error.message||"Checkup failed. No paid provider was used.");await refreshCheckupEligibility(savedChannelId)}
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
  const info=document.createElement("div"),title=document.createElement("h3"),meta=document.createElement("p"),url=document.createElement("a"),actions=document.createElement("div"),edit=document.createElement("button"),archive=document.createElement("button");
  title.textContent=ch.channelName;meta.textContent=ch.niche+" · "+(ch.format||"Format not set")+" · Added "+new Date(ch.createdAt*1000).toLocaleDateString();
  info.append(title,meta);
  if(ch.channelUrl){url.href=ch.channelUrl;url.target="_blank";url.rel="noopener noreferrer";url.textContent="Open YouTube channel";info.append(url)}
  actions.className="saved-channel-actions";edit.className="button secondary";edit.type="button";edit.textContent="Edit";edit.onclick=()=>openRegister(ch);
  archive.className="button quiet";archive.type="button";archive.textContent="Archive";archive.onclick=async()=>{if(!confirm("Archive "+ch.channelName+"? Its medical history will be preserved."))return;archive.disabled=true;try{await workerRequest({action:"channel_doctor_channel_archive",channelId:ch.id});await refreshChannels()}catch(e){alert(e.message||"Could not archive channel.");archive.disabled=false}};
  const start=document.createElement("button");start.className="button primary";start.type="button";start.textContent="Open Health Center";start.onclick=()=>openChannelWorkspace(ch);
  actions.append(start,edit,archive);card.append(info,actions);host.append(card);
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
 const panel=$("medicalHistoryPanel"),host=$("medicalHistoryContent");panel.hidden=false;host.textContent="Loading your channel records…";panel.scrollIntoView({behavior:"smooth"});
 try{
  const data=await workerRequest({action:"channel_doctor_medical_history",channelId});
  $("medicalHistoryTitle").textContent=(data.channel?.channelName||"Channel")+" · Medical History";
  const sections=[
   ["Cases",data.cases||[],x=>"Case "+x.case_number+" · "+x.status+" · Opened "+new Date(Number(x.opened_at)*1000).toLocaleDateString()],
   ["Checkups",data.checkups||[],x=>(x.overallScore==null?"Score pending":x.overallScore+"/100")+" · "+(x.severity||"Not rated")+" · "+new Date(Number(x.createdAt)*1000).toLocaleString()],
   ["Treatments",data.treatments||[],x=>x.title+" · "+x.status+" · Priority "+x.priority],
   ["Follow-ups",data.followups||[],x=>new Date(Number(x.due_at)*1000).toLocaleDateString()+" · "+x.status+" · "+(x.recommendation||"Follow-up review")],
   ["Doctor conversation",data.conversations||[],x=>x.role.toUpperCase()+": "+x.message]
  ];
  host.replaceChildren();
  const activeCases=(data.cases||[]).filter(x=>x.status==="active");
  const activeTreatments=(data.treatments||[]).filter(x=>["pending","in_progress","needs_improvement"].includes(x.status));
  const upcoming=(data.followups||[]).filter(x=>!["completed","cancelled"].includes(x.status)).sort((a,b)=>Number(a.due_at)-Number(b.due_at));
  const latestCheckup=(data.checkups||[]).slice().sort((a,b)=>Number(b.createdAt)-Number(a.createdAt))[0];
  const dashboard=document.createElement("section");dashboard.className="health-dashboard";
  const dashboardTitle=document.createElement("div");dashboardTitle.className="health-dashboard-heading";dashboardTitle.innerHTML='<span class="step-label">CHANNEL HEALTH OVERVIEW</span><h3>Care dashboard</h3><p>Your current case, latest checkup, active treatments and next due date — based only on saved records.</p>';
  const metrics=document.createElement("div");metrics.className="health-metrics";
  const metric=(label,value,detail)=>{const box=document.createElement("article");box.className="health-metric";const l=document.createElement("span"),v=document.createElement("strong"),d=document.createElement("small");l.textContent=label;v.textContent=value;d.textContent=detail;box.append(l,v,d);metrics.append(box)};
  metric("Latest health score",latestCheckup?.overallScore==null?"Not assessed":latestCheckup.overallScore+" / 100",latestCheckup?("Coverage "+(latestCheckup.scoreCoverage??"unknown")+"% · "+new Date(Number(latestCheckup.createdAt)*1000).toLocaleDateString()):"No completed checkup yet");
  metric("Active cases",String(activeCases.length),activeCases.length?"Care plan remains open":"No active case recorded");
  metric("Active treatments",String(activeTreatments.length),activeTreatments.length?"Track progress below":"No active treatment recorded");
  const daysUntil=upcoming.length?Math.ceil((Number(upcoming[0].due_at)*1000-Date.now())/86400000):null;
  const dueDetail=!upcoming.length?"No pending follow-up date":(daysUntil<0?Math.abs(daysUntil)+" day(s) overdue":daysUntil===0?"Due today": "Due in "+daysUntil+" day(s)")+" · "+upcoming[0].status;
  metric("Next follow-up",upcoming.length?new Date(Number(upcoming[0].due_at)*1000).toLocaleDateString():"Not scheduled",dueDetail);
  dashboard.append(dashboardTitle,metrics);host.append(dashboard);
  
  const latestCase=(data.cases||[]).slice().sort((a,b)=>Number(b.case_number)-Number(a.case_number))[0];
  if(latestCase?.status==="closed"&&!(data.cases||[]).some(x=>x.status==="active")){
   const reopen=document.createElement("button");reopen.type="button";reopen.className="button primary";reopen.textContent="Reopen a case and start a new checkup";
   reopen.onclick=async()=>{reopen.disabled=true;try{await workerRequest({action:"channel_doctor_case_reopen",channelId,caseId:latestCase.id});const selector=$("registeredChannelSelect");if(selector)selector.value=channelId;await refreshCheckupEligibility(channelId);alert("A new case has been opened. Your first checkup is now available.");$("channelWorkspace").scrollIntoView({behavior:"smooth",block:"start"})}catch(error){alert(error.message||"Could not reopen the case.");reopen.disabled=false}};
   host.append(reopen);
  }
  const checkups=data.checkups||[];
  if(checkups.length>=2){
   const current=checkups[0],previous=checkups[1],compare=document.createElement("section"),heading=document.createElement("h3"),note=document.createElement("p"),list=document.createElement("div");
   compare.className="history-section comparison-section";heading.textContent="Previous vs Current Checkup";note.textContent="Compare only categories with assessed scores. Evidence coverage and rubric versions can change, so score differences are not guarantees of channel performance.";
   list.className="history-record-list";
   const summary=document.createElement("article");summary.className="history-record";const delta=current.overallScore==null||previous.overallScore==null?"Overall score comparison unavailable":("Overall health: "+previous.overallScore+" → "+current.overallScore+" ("+(current.overallScore-previous.overallScore>=0?"+":"")+(current.overallScore-previous.overallScore)+") · Coverage "+previous.scoreCoverage+"% → "+current.scoreCoverage+"%");summary.textContent=delta;list.append(summary);
   for(const key of ["readiness","title","description","strategy"]){const a=previous.scores?.[key],b=current.scores?.[key];const row=document.createElement("article");row.className="history-record";const av=a?.score==null?"Not assessed":a.score+"/100",bv=b?.score==null?"Not assessed":b.score+"/100";const change=a?.score==null||b?.score==null?" · Change unavailable":" · Change "+(b.score-a.score>=0?"+":"")+(b.score-a.score);row.textContent=key.charAt(0).toUpperCase()+key.slice(1)+": "+av+" → "+bv+change;list.append(row)}
   compare.append(heading,note,list);host.append(compare);
  }
  const timelineEvents=[];
  for(const item of data.checkups||[])timelineEvents.push({at:Number(item.createdAt||0),label:"Checkup · "+(item.overallScore==null?"Score pending":item.overallScore+"/100")+" · "+(item.severity||"unknown")});
  for(const item of data.cases||[])timelineEvents.push({at:Number(item.updated_at||item.opened_at||0),label:"Case "+item.case_number+" · "+item.status});
  for(const item of data.treatments||[])timelineEvents.push({at:Number(item.updated_at||item.created_at||0),label:"Treatment · "+item.title+" · "+item.status});
  for(const item of data.followups||[])timelineEvents.push({at:Number(item.created_at||0),label:"Follow-up scheduled · "+new Date(Number(item.due_at)*1000).toLocaleDateString()+" · "+item.status});
  timelineEvents.sort((a,b)=>b.at-a.at);
  const timeline=document.createElement("section"),timelineTitle=document.createElement("h3"),timelineList=document.createElement("div");timeline.className="history-section";timelineTitle.textContent="Health Timeline";timelineList.className="history-record-list";
  if(!timelineEvents.length){const empty=document.createElement("p");empty.className="empty";empty.textContent="Your channel timeline will appear here.";timeline.append(timelineTitle,empty)}
  else{for(const event of timelineEvents.slice(0,40)){const row=document.createElement("article");row.className="history-record";row.textContent=new Date(event.at*1000).toLocaleString()+" · "+event.label;timelineList.append(row)}timeline.append(timelineTitle,timelineList)}
  host.append(timeline);
  for(const [title,items,format] of sections){
   const section=document.createElement("section"),heading=document.createElement("h3"),list=document.createElement("div");section.className="history-section";heading.textContent=title;section.append(heading);
   if(!items.length){const empty=document.createElement("p");empty.className="empty";empty.textContent="No "+title.toLowerCase()+" saved yet.";section.append(empty)}
   else{list.className="history-record-list";for(const item of items){const row=document.createElement("article");row.className="history-record";row.textContent=format(item);if(title==="Checkups"){const open=document.createElement("button");open.type="button";open.className="button secondary";open.textContent="Open full report";open.onclick=()=>showReportPage({id:item.id,checkupId:item.id,caseId:item.caseId,channelId:activeChannelId,channelName:data.channel?.channelName||"Channel",createdAt:Number(item.createdAt)*1000,scores:item.scores||{},overallScore:item.overallScore,scoreCoverage:item.scoreCoverage,diagnosis:item.diagnosisDetails||{summary:item.diagnosis,severity:item.severity,coverage:item.scoreCoverage},sections:item.sections||{},evidence:{},provider:"ai-provider"});row.append(open)}if(title==="Treatments"){const controls=document.createElement("div"),select=document.createElement("select"),save=document.createElement("button");controls.className="treatment-controls";for(const [value,label] of [["pending","Pending"],["in_progress","In Progress"],["completed","Completed"],["needs_improvement","Needs More Improvement"],["not_required","No Longer Required"]]){const option=document.createElement("option");option.value=value;option.textContent=label;select.append(option)}select.value=item.status;save.type="button";save.className="button secondary";save.textContent="Update status";save.onclick=async()=>{save.disabled=true;try{await workerRequest({action:"channel_doctor_treatment_update",treatmentId:item.id,status:select.value});await openMedicalHistory(activeChannelId)}catch(error){alert(error.message||"Treatment status could not be updated.");save.disabled=false}};controls.append(select,save);row.append(controls)}list.append(row)}section.append(list)}
   host.append(section);
  }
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
async function init(){try{await authReady;const access=await workerRequest({action:"channel_doctor_workspace_access"});if(access?.providerDiagnosticsAvailable) $("providerDiagnostics").hidden=false;$("loading").hidden=true;$("app").hidden=false;$("localReportsSection").hidden=false;savedList();await refreshChannels();$("showRegister").addEventListener("click",openRegister);$("cancelRegister").addEventListener("click",showChannelLibrary);$("backToChannels").addEventListener("click",showChannelLibrary)}catch(e){$("loading").hidden=true;$("blocked").hidden=false;$("blockedTitle").textContent=e.code==="ADVANCED_ACCESS_REQUIRED"?"Advanced Access Required":"Could Not Open AI Channel Doctor";$("blockedText").textContent=e.code==="ADVANCED_ACCESS_REQUIRED"?"Your account is signed in, but AI Channel Doctor requires Advanced Access approval. Open My Account to review your access status.":e.message||"Please sign in again."}}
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
