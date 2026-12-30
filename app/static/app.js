"use strict";
const $=id=>document.getElementById(id);
let current=null;
const safe=async url=>{const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("Request failed: "+r.status);return r.json()};
function node(tag,txt,cls){const el=document.createElement(tag);el.textContent=txt;if(cls)el.className=cls;return el}
function showError(message){$("error").hidden=!message;$("error").textContent=message}
function chart(data){
 const canvas=$("chart"), r=canvas.getBoundingClientRect();
 if(!r.width||!r.height)return;
 const dpr=window.devicePixelRatio||1;canvas.width=r.width*dpr;canvas.height=r.height*dpr;
 const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);const w=r.width,h=r.height;
 const pad={l:46,r:15,t:16,b:32};const obs=data.observations, pred=data.forecast, points=[...obs,...pred];
 const vals=[...points.map(p=>p.trend),...pred.map(p=>p.visual_low),...pred.map(p=>p.visual_high)];
 const lo=Math.min(...vals)-.15,hi=Math.max(...vals)+.15,maxX=points.at(-1).sample;
 const X=x=>pad.l+(x-1)/(maxX-1)*(w-pad.l-pad.r),Y=y=>h-pad.b-(y-lo)/(hi-lo)*(h-pad.t-pad.b);
 ctx.font="11px system-ui";ctx.fillStyle="#687c8d";ctx.strokeStyle="#dbe4eb";ctx.lineWidth=1;
 for(let t=0;t<=4;t++){const k=lo+(hi-lo)*t/4,y=Y(k);ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();ctx.textAlign="right";ctx.fillText(k.toFixed(2),pad.l-8,y+4)}
 ctx.textAlign="center";for(let s=1;s<=maxX;s+=(w<420?3:2))ctx.fillText("T"+s,X(s),h-10);
 ctx.fillStyle="#9869ca22";ctx.beginPath();pred.forEach((p,i)=>i?ctx.lineTo(X(p.sample),Y(p.visual_high)):ctx.moveTo(X(p.sample),Y(p.visual_high)));[...pred].reverse().forEach(p=>ctx.lineTo(X(p.sample),Y(p.visual_low)));ctx.closePath();ctx.fill();
 function line(arr,color,dash){ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.setLineDash(dash);ctx.beginPath();arr.forEach((p,i)=>i?ctx.lineTo(X(p.sample),Y(p.trend)):ctx.moveTo(X(p.sample),Y(p.trend)));ctx.stroke();ctx.setLineDash([])}
 line(obs,"#0d7788",[]);line([obs.at(-1),...pred],"#8254b5",[6,4]);ctx.fillStyle="#0d7788";obs.forEach(p=>{ctx.beginPath();ctx.arc(X(p.sample),Y(p.trend),3,0,2*Math.PI);ctx.fill()});
}
function render(data){
 current=data;$("specimen").textContent=data.name+" · "+data.component;$("samples").textContent=data.observations.length;$("ahead").textContent=data.forecast.length;
 $("workflow").replaceChildren(...data.workflow.map((a,i)=>{const li=node("li","");li.append(node("span",String(i+1),"step"));const content=node("div","");content.append(node("strong",a.step),node("small",a.status));li.append(content);return li}));
 const e=data.evaluation, names=[["Persistence baseline",e.persistence],["Linear trend (demo)",e.linear_trend]];
 $("models").replaceChildren(...names.map(([n,m])=>{const tr=node("tr","");[n,m.mae.toFixed(4),m.rmse.toFixed(4),"Synthetic holdout"].forEach(v=>tr.append(node("td",v)));return tr}));
 $("evaluation-note").textContent=e.training_samples+" synthetic training samples · "+e.holdout_samples+" holdout samples. These metrics are not evidence of real-world accuracy.";
 $("reviewed").checked=localStorage.getItem("rg-reviewed-"+$("scenario").value)==="true";
 chart(data);
}
async function run(){try{$("run").disabled=true;$("export").disabled=true;showError("");const data=await safe("/api/analysis/"+encodeURIComponent($("scenario").value)+"?horizon="+$("horizon").value);render(data);$("export").disabled=false}catch(e){showError("Analysis unavailable. Please reload or retry.")}finally{$("run").disabled=false}}
$("run").addEventListener("click",run);
$("reviewed").addEventListener("change",()=>localStorage.setItem("rg-reviewed-"+$("scenario").value,String($("reviewed").checked)));
$("scenario").addEventListener("change",run);
$("horizon").addEventListener("change",run);
$("export").addEventListener("click",()=>{if(!current)return;const blob=new Blob([JSON.stringify(current,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="railguard-synthetic-report.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),500)});
new ResizeObserver(()=>{if(current)chart(current)}).observe($("chart"));
(async()=>{try{$("run").disabled=true;$("export").disabled=true;await safe("/health");$("connection").className="state online";$("connection").replaceChildren(node("span",""),document.createTextNode("Demo API online"));const list=await safe("/api/scenarios");$("scenario").replaceChildren(...list.map(a=>{const o=node("option",a.name);o.value=a.id;return o}));$("count").textContent=list.length;await run()}catch(e){showError("Could not connect to the research demo API.")}})();
