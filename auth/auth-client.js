import {initializeApp} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signInWithRedirect,setPersistence,browserLocalPersistence,onAuthStateChanged,signOut,createUserWithEmailAndPassword,updateProfile,signInWithEmailAndPassword,sendEmailVerification,sendPasswordResetEmail,applyActionCode,reload,getAdditionalUserInfo,getRedirectResult} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import {firebaseConfig} from "./firebase-config.js";
export const WORKER_URL="https://creatorkit-ai.abubakar647648.workers.dev";
const workerOrigin=new URL(WORKER_URL).origin, nativeFetch=window.fetch.bind(window);
export const authConfigured=Boolean(firebaseConfig?.apiKey&&!firebaseConfig.apiKey.startsWith("PASTE_")&&firebaseConfig?.projectId&&!firebaseConfig.projectId.startsWith("YOUR_")&&firebaseConfig?.appId&&!firebaseConfig.appId.startsWith("PASTE_"));
export let auth=null;let firstUser=null;let initError=null;let resolveReady;
export const authReady=new Promise(resolve=>resolveReady=resolve);
let authReadyTimeout=null;
if(authConfigured){try{
 auth=getAuth(initializeApp(firebaseConfig));
 authReadyTimeout=window.setTimeout(()=>resolveReady(auth?.currentUser||firstUser||null),12000);
 onAuthStateChanged(auth,u=>{firstUser=u;if(authReadyTimeout!==null){clearTimeout(authReadyTimeout);authReadyTimeout=null;}resolveReady(u);window.dispatchEvent(new CustomEvent("trivexaai-auth-state",{detail:{signedIn:!!u}}));if(u)startActivityHeartbeat();else stopActivityHeartbeat();});
 setPersistence(auth,browserLocalPersistence).catch(e=>{initError=e;console.error("TrivexaAI Firebase persistence:",e);});
 }catch(e){initError=e;if(authReadyTimeout!==null){clearTimeout(authReadyTimeout);authReadyTimeout=null;}resolveReady(null);console.error("TrivexaAI Firebase init:",e);}}else resolveReady(null);
export const trialRedirectReady=authConfigured&&auth?authReady.then(async()=>{try{const credential=await getRedirectResult(auth);if(credential&&getAdditionalUserInfo(credential)?.isNewUser){await registerTrialSignup(credential.user,"google.com");await activatePendingTrial(credential.user);}}catch(error){console.warn("Google redirect trial check skipped; account access remains available:",error?.message||error);}}):Promise.resolve();
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:"select_account"});
function login(){const u=new URL("./login.html",import.meta.url);u.searchParams.set("next",location.href);location.assign(u.href);}
export function getSafeNextUrl(){const candidate=new URLSearchParams(location.search).get("next");const fallback=new URL("../",import.meta.url);try{const u=new URL(candidate||fallback.href,fallback);return u.origin===location.origin&&u.pathname.startsWith(fallback.pathname)?u.href:fallback.href;}catch{return fallback.href;}}
const TRIAL_DEVICE_KEY="trivexaai_trial_device_v1",TRIAL_INTENT_KEY="trivexaai_trial_signup_intent_v1";
function trialDevice(){
 let id="";try{id=localStorage.getItem(TRIAL_DEVICE_KEY)||"";}catch(error){}
 if(!/^[0-9a-f-]{36}$/i.test(id)){id=crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16);});try{localStorage.setItem(TRIAL_DEVICE_KEY,id);}catch(error){}}
 const ua=navigator.userAgent||"",browser=/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Other",os=/Windows/.test(ua)?"Windows":/Android/.test(ua)?"Android":/iPhone|iPad/.test(ua)?"iOS":/Mac OS/.test(ua)?"macOS":/Linux/.test(ua)?"Linux":"Other";
 return {deviceId:id,browser,os};
}
async function registerTrialSignup(user,provider){
 const info=trialDevice();
 try{localStorage.setItem(TRIAL_INTENT_KEY,JSON.stringify({uid:user.uid,provider,deviceId:info.deviceId,createdAt:Date.now()}));}catch(error){}
 try{return await workerRequest({action:"trial_register_signup_intent",provider,isNewSignup:true,...info});}
 catch(error){console.warn("Trial eligibility check deferred; signup continues:",error?.message||error);return {success:false,trial:{status:"pending",reason:"trial_verification_unavailable"}};}
}
async function activatePendingTrial(user){
 let pending=null;try{pending=JSON.parse(localStorage.getItem(TRIAL_INTENT_KEY)||"null");}catch(error){}
 if(!pending||pending.uid!==user.uid||pending.deviceId!==trialDevice().deviceId)return null;
 try{
  const eligibility=await registerTrialSignup(user,pending.provider||"password");
  if(eligibility?.trial?.status==="not_eligible"){
   try{localStorage.removeItem(TRIAL_INTENT_KEY);}catch(error){}
   return eligibility;
  }
  const result=await workerRequest({action:"trial_activate",...trialDevice()});
  if(["active","expired","not_eligible","cancelled"].includes(result.trial?.status)){try{localStorage.removeItem(TRIAL_INTENT_KEY);}catch(error){}}
  return result;
 }catch(error){
  console.warn("Trial activation deferred; account login continues:",error?.message||error);
  return {success:false,trial:{status:"not_eligible",reason:"trial_service_unavailable"}};
 }
}
async function json(r){let d={};try{d=await r.json();}catch{}if(!r.ok){const e=new Error(d.error||"Request failed ("+r.status+")");e.status=r.status;e.code=d.code||"REQUEST_FAILED";e.details=typeof d.details==="string"?d.details:"";throw e;}return d;}
export async function workerRequest(payload,options={}){if(!authConfigured||!auth)throw new Error("Sign-in is not configured yet.");await authReady;const u=auth.currentUser||firstUser;if(!u){login();throw new Error("Please sign in.");}const token=await u.getIdToken();const r=await nativeFetch(WORKER_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify(payload),cache:"no-store",signal:options?.signal});return json(r);}
export async function authenticatedFetch(input,init={}){if(!authConfigured||!auth)throw Object.assign(new Error("Sign-in is not configured yet."),{code:"AUTH_NOT_CONFIGURED"});await authReady;const u=auth.currentUser||firstUser;if(!u){login();throw Object.assign(new Error("Please sign in."),{code:"AUTH_REQUIRED"});}let token;try{token=await u.getIdToken();}catch(e){throw Object.assign(new Error("Your sign-in session could not be refreshed. Please sign in again."),{code:"AUTH_TOKEN_UNAVAILABLE"});}const headers=new Headers(input instanceof Request?input.headers:undefined);new Headers(init.headers||{}).forEach((v,k)=>headers.set(k,v));headers.set("Authorization","Bearer "+token);return nativeFetch(input,{...init,headers,cache:"no-store"});}
export async function signInWithGoogle(){
 if(!authConfigured||!auth)throw new Error("Firebase has not been configured yet.");
 try{
  let credential;
  try{credential=await signInWithPopup(auth,provider);}
  catch(e){if(e.code==="auth/popup-blocked"||e.code==="auth/operation-not-supported-in-this-environment"){await signInWithRedirect(auth,provider);return {redirecting:true};}throw e;}
  const additional=getAdditionalUserInfo(credential);
  if(additional?.isNewUser){await registerTrialSignup(credential.user,"google.com");await activatePendingTrial(credential.user);}
  return await workerRequest({action:"auth_me"});
 }catch(error){if(error.code==="SIGNUP_DOMAIN_NOT_ALLOWED")await signOut(auth);throw error;}
}
const approvedSignupDomains=new Set(["gmail.com","googlemail.com","yahoo.com","hotmail.com","outlook.com","live.com"]);
export function isApprovedSignupEmail(email){
 const value=String(email||"").trim().toLowerCase();
 const at=value.lastIndexOf("@");
 return at>0&&approvedSignupDomains.has(value.slice(at+1));
}
function emailVerificationSettings(){return {url:new URL("./login.html?verified=1",import.meta.url).href,handleCodeInApp:false};}
export async function applyEmailVerificationCode(code){if(!authConfigured||!auth)throw authError("Firebase sign-in is not configured yet.","AUTH_NOT_CONFIGURED");if(!code)throw authError("This verification link is incomplete. Request a new link.","INVALID_VERIFICATION_LINK");return applyActionCode(auth,code);}
function authError(message,code){const error=new Error(message);error.code=code;return error;}
export async function signUpWithEmail(email,password,name){
 if(!authConfigured||!auth)throw authError("Firebase sign-in is not configured yet.","AUTH_NOT_CONFIGURED");
 const value=String(email||"").trim().toLowerCase();
 const displayName=String(name||"").trim().replace(/\s+/g," ");
 if(!isApprovedSignupEmail(value))throw authError("Use a Gmail, Googlemail, Yahoo, Hotmail, Outlook, or Live email address to create an account.","SIGNUP_DOMAIN_NOT_ALLOWED");
 if(displayName.length<2||displayName.length>120)throw authError("Enter your name (2–120 characters).","INVALID_DISPLAY_NAME");
 const credential=await createUserWithEmailAndPassword(auth,value,password);
 await updateProfile(credential.user,{displayName});
 // Trial eligibility is best-effort and must never block account creation or verification email.
 await registerTrialSignup(credential.user,"password");
 await sendEmailVerification(credential.user,emailVerificationSettings());
 await signOut(auth);
 return {verificationSent:true,email:value,displayName};
}
export async function signInWithEmail(email,password){
 if(!authConfigured||!auth)throw authError("Firebase sign-in is not configured yet.","AUTH_NOT_CONFIGURED");
 const credential=await signInWithEmailAndPassword(auth,String(email||"").trim().toLowerCase(),password);
 await reload(credential.user);
 if(!credential.user.emailVerified){await signOut(auth);throw authError("Verify your email from the link we sent before signing in.","EMAIL_NOT_VERIFIED");}
 // Trial checks are isolated from authentication: a failed trial never signs the user out.
 await activatePendingTrial(credential.user);
 const profile=await getAccountProfile();
 return {credential,profile};
}
export async function resendEmailVerification(email,password){
 if(!authConfigured||!auth)throw authError("Firebase sign-in is not configured yet.","AUTH_NOT_CONFIGURED");
 const credential=await signInWithEmailAndPassword(auth,String(email||"").trim().toLowerCase(),password);
 await reload(credential.user);
 if(credential.user.emailVerified){await signOut(auth);return {alreadyVerified:true};}
 try{await sendEmailVerification(credential.user,emailVerificationSettings());}
 finally{await signOut(auth);}
 return {sent:true};
}
export async function sendPasswordReset(email){
 if(!authConfigured||!auth)throw authError("Firebase sign-in is not configured yet.","AUTH_NOT_CONFIGURED");
 return sendPasswordResetEmail(auth,String(email||"").trim().toLowerCase());
}
export async function getAccountProfile(){return workerRequest({action:"auth_me"});}
let activityHeartbeatTimer=null,activityHeartbeatBusy=false,activitySessionId="";
function getActivitySessionId(){
 if(activitySessionId)return activitySessionId;
 const key="trivexaai_activity_session_v1";
 try{
  const saved=sessionStorage.getItem(key);
  if(saved&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)){activitySessionId=saved;return saved;}
 }catch(error){}
 const value=crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16);});
 activitySessionId=value;
 try{sessionStorage.setItem(key,value);}catch(error){}
 return value;
}
function getActivityToolId(){
 const path=String(location.pathname||"").toLowerCase();
 if(path.includes("/channel-doctor/"))return "channel-doctor";
 if(path.includes("/photo-editor/"))return "photo-editor";
 if(path.includes("/video-studio/")&&/editor\.html$/.test(path))return "video-studio-editor";
 if(path.includes("/video-studio/"))return "video-studio";
 if(path.includes("/shorts-maker/"))return "shorts-maker";
 if(path.includes("/creator-intelligence/"))return "creator-intelligence";
 if(/\/auth\/admin\.html$/.test(path))return "admin-dashboard";
 if(/\/auth\/(?:account|login)\.html$/.test(path))return "account";
 if(/\/auth\/support\.html$/.test(path))return "support";
 if(path.endsWith("/")||path.endsWith("/index.html")){
  const active=document.querySelector(".tool.active[data-tool], .website-guide-nav-trigger.active[data-tool]");
  const slug=String(active?.dataset.tool||"").toLowerCase().replace(/[^a-z0-9-]/g,"").slice(0,42);
  return slug?"tool-"+slug:"homepage";
 }
 const page=path.split("/").pop()||"";
 if(page.endsWith(".html")){
  const slug=page.slice(0,-5).replace(/[^a-z0-9-]/g,"").slice(0,42);
  if(slug&&slug!=="editor"&&slug!=="index")return "tool-"+slug;
 }
 return "creator-tool";
}
async function sendActivityHeartbeat(){
 if(activityHeartbeatBusy||document.visibilityState==="hidden"||!auth?.currentUser)return;
 activityHeartbeatBusy=true;
 try{await workerRequest({action:"activity_heartbeat",sessionId:getActivitySessionId(),toolId:getActivityToolId()});}
 catch(error){/* Presence is best-effort and must never interrupt a creator workflow. */}
 finally{activityHeartbeatBusy=false;}
}
function stopActivityHeartbeat(){
 if(activityHeartbeatTimer!==null){clearInterval(activityHeartbeatTimer);activityHeartbeatTimer=null;}
 activityHeartbeatBusy=false;
}
function startActivityHeartbeat(){
 stopActivityHeartbeat();
 void sendActivityHeartbeat();
 activityHeartbeatTimer=setInterval(()=>void sendActivityHeartbeat(),30000);
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&auth?.currentUser)void sendActivityHeartbeat();});
window.addEventListener("trivexaai-activity-tool-change",()=>{if(auth?.currentUser)void sendActivityHeartbeat();});

export async function signOutTrivexaAI(){if(auth)await signOut(auth);}
export function getInitializationError(){return initError;}
if(authConfigured&&auth){
 window.fetch=async(input,init={})=>{let url="";try{url=typeof input==="string"?new URL(input,location.href).href:input instanceof URL?input.href:input?.url||"";}catch{return nativeFetch(input,init);}try{if(new URL(url,location.href).origin!==workerOrigin)return nativeFetch(input,init);}catch{return nativeFetch(input,init);}return authenticatedFetch(input,init);};
 
 // Public homepage, SEO landing pages and account pages remain readable.
 // Their protected actions require sign-in before execution.
 const currentPath=window.location.pathname.toLowerCase();
 const isMainHome=currentPath.endsWith("/")||currentPath.endsWith("/index.html");
 const isAuthPage=currentPath.includes("/auth/");
 const isStandaloneToolPage=!isMainHome&&!isAuthPage;
 const isShortsMakerPage=currentPath.includes("/shorts-maker/");
 const replayed=new WeakSet();
 document.addEventListener("click",async e=>{
   if(replayed.has(e)){replayed.delete(e);return;}
   const selector=isStandaloneToolPage?(isShortsMakerPage?"[data-requires-auth]":"button, input[type='submit'], [data-requires-auth]"):".tool[data-tool], [data-requires-auth]";
   const el=e.target instanceof Element?e.target.closest(selector):null;
   if(!el||auth.currentUser||firstUser)return;
   e.preventDefault();e.stopImmediatePropagation();
   await authReady;
   if(auth.currentUser||firstUser){
     const ev=new MouseEvent("click",{bubbles:true,cancelable:true,view:window});
     replayed.add(ev);el.dispatchEvent(ev);
   }else login();
 },true);
 let allowReplayedSubmit=false;
 document.addEventListener("submit",async e=>{
   if(allowReplayedSubmit){allowReplayedSubmit=false;return;}
   if(!isStandaloneToolPage||isShortsMakerPage||auth.currentUser||firstUser)return;
   e.preventDefault();e.stopImmediatePropagation();
   await authReady;
   if(auth.currentUser||firstUser){
     allowReplayedSubmit=true;
     e.target.requestSubmit(e.submitter||undefined);
   }else login();
 },true);
}
window.TrivexaAuth=Object.freeze({configured:authConfigured,auth,ready:authReady,signInWithGoogle,signInWithEmail,signUpWithEmail,resendEmailVerification,sendPasswordReset,signOut:signOutTrivexaAI,getProfile:getAccountProfile,workerRequest,getSafeNextUrl,getInitializationError});