import {authReady,getAccountProfile,authConfigured} from "../auth/auth-client.js";
const screen=document.getElementById("stateScreen");
const workspace=document.getElementById("workspace");
const shell=document.getElementById("appShell");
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
async function boot(){
 if(!authConfigured){showError("Sign-in unavailable","TrivexaAI authentication is not configured in this browser.");return;}
 try{
  await authReady;
  const profile=await getAccountProfile();
  if(profile?.access?.videoStudio!==true){
   showError("Premium Projects access required","This studio is available to approved Premium Projects accounts. Please contact the TrivexaAI administrator if you believe this is a mistake.");
   return;
  }
  screen.hidden=true;
  workspace.hidden=false;
  shell.setAttribute("aria-busy","false");
 }catch(error){
  showError("Unable to verify access",error?.message||"Please sign in and try again.");
 }
}
boot();