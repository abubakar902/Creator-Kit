const CATEGORY_LABELS={account:"Account",support:"Helpdesk",cloud:"Cloud projects",tools:"Tools",calendar:"Content calendar"};
export function mountNotificationCenter({workerRequest}){
 if(typeof workerRequest!=="function"||document.getElementById("txNotificationCenter"))return;
 const nav=document.querySelector(".nav-right")||document.querySelector(".nav-actions");
 if(!nav)return;
 const style=document.createElement("style");
 style.textContent=`
 #txNotificationCenter{position:relative;display:inline-flex;align-items:center}
 #txNotificationBell{position:relative;min-height:38px;min-width:42px;padding:8px 11px;border:1px solid rgba(174,143,255,.5);border-radius:11px;background:linear-gradient(110deg,rgba(119,75,218,.24),rgba(43,116,166,.16));color:#fff;font:700 13px/1.2 Inter,system-ui,sans-serif;cursor:pointer}
 #txNotificationBell:focus-visible,#txNotificationPanel button:focus-visible{outline:2px solid #c6a6ff;outline-offset:3px}
 #txNotificationCount{position:absolute;right:-6px;top:-7px;min-width:18px;height:18px;padding:0 4px;border-radius:99px;background:#f05283;color:#fff;font-size:10px;font-weight:900;display:grid;place-items:center}
 #txNotificationCount[hidden]{display:none}
 #txNotificationPanel{display:none;position:fixed;z-index:100000;right:18px;top:78px;width:min(390px,calc(100vw - 24px));max-height:min(72vh,620px);overflow:hidden;border:1px solid #51416e;border-radius:16px;background:#171525;color:#f7f2ff;box-shadow:0 18px 55px #000b;font:13px/1.45 Inter,system-ui,sans-serif}
 #txNotificationPanel.open{display:flex;flex-direction:column}
 #txNotificationHeader{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 15px;border-bottom:1px solid #393149}
 #txNotificationHeader strong{font-size:15px}
 #txNotificationHeader button,#txNotificationPanel .tx-notification-action{border:1px solid #51436e;border-radius:8px;background:#29233d;color:#fff;padding:7px 9px;font:inherit;font-size:11px;font-weight:700;cursor:pointer}
 #txNotificationHeader button:disabled{opacity:.45;cursor:default}
 #txNotificationList{overflow:auto;padding:4px 13px 12px}
 .tx-notification-row{display:flex;align-items:stretch;gap:8px;border-bottom:1px solid #393149}
 .tx-notification-row:last-child{border-bottom:0}
 .tx-notification-item{display:block;flex:1;min-width:0;text-align:left;border:0;background:transparent;color:inherit;padding:12px 3px;cursor:pointer}
 .tx-notification-item.unread{background:linear-gradient(90deg,#30264b88,transparent);border-radius:8px}
 .tx-notification-mark-read{align-self:center;flex:0 0 auto;border:1px solid #51436e;border-radius:8px;background:#29233d;color:#fff;padding:6px 8px;font:inherit;font-size:10px;font-weight:700;cursor:pointer}
 .tx-notification-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#b8accd;font-size:10px}
 .tx-notification-category{color:#c5a7ff;font-weight:800;text-transform:uppercase;letter-spacing:.04em}
 .tx-notification-title{display:block;margin:4px 0 2px;font-size:13px;font-weight:800}
 .tx-notification-body{display:block;color:#c4bbd8;font-size:12px}
 .tx-notification-empty{padding:26px 10px;text-align:center;color:#b8accd}
 .tx-notification-error{padding:18px 10px;color:#ffb7c6}
 @media(max-width:580px){#txNotificationPanel{right:12px;top:72px;width:calc(100vw - 24px)}#txNotificationBell{min-width:38px;padding:8px}}
 `;
 document.head.append(style);
 const root=document.createElement("div");root.id="txNotificationCenter";
 const bell=document.createElement("button");bell.id="txNotificationBell";bell.type="button";bell.setAttribute("aria-label","Open notification center");bell.setAttribute("aria-expanded","false");bell.setAttribute("aria-haspopup","dialog");bell.setAttribute("aria-controls","txNotificationPanel");bell.innerHTML='🔔 <span id="txNotificationCount" hidden></span>';
 const panel=document.createElement("section");panel.id="txNotificationPanel";panel.setAttribute("role","dialog");panel.setAttribute("aria-label","Notification center");panel.setAttribute("aria-labelledby","txNotificationHeading");panel.setAttribute("aria-modal","false");
 const header=document.createElement("div");header.id="txNotificationHeader";
 const heading=document.createElement("strong");heading.id="txNotificationHeading";heading.textContent="Notification Center";
 const headerActions=document.createElement("div");
 const markAll=document.createElement("button");markAll.type="button";markAll.textContent="Mark all read";markAll.disabled=true;
 const close=document.createElement("button");close.type="button";close.textContent="Close";close.setAttribute("aria-label","Close notification center");
 headerActions.append(markAll,close);header.append(heading,headerActions);
 const list=document.createElement("div");list.id="txNotificationList";list.setAttribute("aria-live","polite");
 panel.append(header,list);root.append(bell);const profileLink=nav.querySelector('#navMyAccount');const signInLink=nav.querySelector('#navSignIn');nav.insertBefore(root,profileLink||signInLink||null);document.body.append(panel);
 const count=bell.querySelector("#txNotificationCount");
 let notifications=[],busy=false,unreadCount=0;
 function setCount(value){const n=Math.max(0,Number(value)||0);unreadCount=n;count.textContent=n>99?"99+":String(n);count.hidden=n===0;bell.setAttribute("aria-label",n?("Open notification center, "+n+" unread"):"Open notification center");markAll.disabled=n===0;}
 function closePanel(){panel.classList.remove("open");bell.setAttribute("aria-expanded","false");}
 function safeTarget(href){
  if(!href)return "";
  const base=location.pathname.startsWith("/Creator-Kit/")?"/Creator-Kit/":"/";
  const clean=String(href).trim().replace(/^\/+/, "");
  if(!clean||clean.includes("..")||clean.includes(":")||clean.includes("\\")||clean.startsWith("//"))return "";
  const url=new URL(base+clean,location.origin);
  return url.origin===location.origin&&url.pathname.startsWith(base)?url.href:"";
 }
 function render(){
  list.replaceChildren();
  if(!notifications.length){const empty=document.createElement("div");empty.className="tx-notification-empty";empty.textContent="You're all caught up. Important account and workspace updates will appear here.";list.append(empty);return;}
  for(const item of notifications){
   const row=document.createElement("div");row.className="tx-notification-row";
   const button=document.createElement("button");button.type="button";button.className="tx-notification-item"+(item.readAt?"":" unread");
   const meta=document.createElement("span");meta.className="tx-notification-meta";
   const category=document.createElement("span");category.className="tx-notification-category";category.textContent=CATEGORY_LABELS[item.category]||"Update";
   const date=document.createElement("time");const stamp=Number(item.createdAt||0),dateValue=Number.isFinite(stamp)&&stamp>0?new Date(stamp*1000):null;
   if(dateValue){date.dateTime=dateValue.toISOString();date.textContent=dateValue.toLocaleString();}else date.textContent="Date unavailable";
   meta.append(category,date);
   const title=document.createElement("span");title.className="tx-notification-title";title.textContent=item.title||"TrivexaAI update";
   const body=document.createElement("span");body.className="tx-notification-body";body.textContent=item.body||"An important update is available.";
   button.append(meta,title,body);
   button.addEventListener("click",async()=>{try{await workerRequest({action:"notification_mark_read",notificationId:item.id});const target=safeTarget(item.href);await refresh();if(target)location.assign(target);}catch(error){showError(error?.message||"Could not update this notification.");}});
   row.append(button);
   if(!item.readAt){
    const mark=document.createElement("button");mark.type="button";mark.className="tx-notification-mark-read";mark.textContent="Mark read";mark.setAttribute("aria-label","Mark "+String(item.title||"notification")+" as read");
    mark.addEventListener("click",async event=>{event.stopPropagation();mark.disabled=true;try{await workerRequest({action:"notification_mark_read",notificationId:item.id});await refresh();}catch(error){showError(error?.message||"Could not mark this notification as read.");}finally{mark.disabled=false;}});
    row.append(mark);
   }
   list.append(row);
  }
 }
 function showError(message){list.replaceChildren();const error=document.createElement("div");error.className="tx-notification-error";error.textContent=message;list.append(error);}
 async function refresh(){
  if(busy)return;busy=true;list.replaceChildren();const loading=document.createElement("div");loading.className="tx-notification-empty";loading.textContent="Loading notifications…";list.append(loading);
  try{const result=await workerRequest({action:"notification_list"});notifications=Array.isArray(result.notifications)?result.notifications:[];setCount(result.unreadCount);render();}
  catch(error){showError(error?.message||"Notifications could not be loaded. Please try again.");}
  finally{busy=false;}
 }
 bell.addEventListener("click",async()=>{const open=!panel.classList.contains("open");if(open){panel.classList.add("open");bell.setAttribute("aria-expanded","true");await refresh();}else closePanel();});
 close.addEventListener("click",()=>{closePanel();bell.focus();});
 markAll.addEventListener("click",async()=>{markAll.disabled=true;try{await workerRequest({action:"notification_mark_all_read"});await refresh();}catch(error){showError(error?.message||"Could not mark notifications as read.");}finally{markAll.disabled=unreadCount===0;}});
 document.addEventListener("keydown",event=>{if(event.key==="Escape"&&panel.classList.contains("open")){closePanel();bell.focus();}});
 window.setInterval(()=>{if(document.visibilityState==="visible")void refresh();},60000);
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void refresh();});
 refresh().catch(()=>{});
}
