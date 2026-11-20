const $=s=>document.querySelector(s);
const store={get(k,d){try{const v=localStorage.getItem(LESSON_KEY+":"+k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(LESSON_KEY+":"+k,JSON.stringify(v))}catch(e){}}};
const S=Object.assign({mode:"all",repeat:2,gap:1.5,rate:1,hardOnly:false,blind:false,cur:0},store.get("s",{}));
const best=store.get("best",{}),names=store.get("names",{}), hard=new Set(store.get("hard",[])), removed=new Set(store.get("removed",[]));
let ctx=null,buf=null,src=null,timer=null,token=0,playing=false,count=0,editing=false,revealed=false;
const save=()=>{store.set("s",S);store.set("names",names);store.set("hard",[...hard]);store.set("removed",[...removed]);store.set("best",best)};
const label=x=>names[x.id]||x.w;
const live=()=>WORDS.filter(x=>!removed.has(x.id));
function pool(){const l=live();if(S.hardOnly){const h=l.filter(x=>hard.has(x.id));if(h.length)return h}return l}
function curWord(){return WORDS[S.cur]&&!removed.has(WORDS[S.cur].id)?WORDS[S.cur]:live()[0]}
function stopSrc(){token++;clearTimeout(timer);if(src){try{src.onended=null;src.stop()}catch(e){}src=null}}
function playCur(){
  const x=curWord();if(!x||!buf)return;stopSrc();const my=token;
  S.cur=x.id;src=ctx.createBufferSource();src.buffer=buf;src.playbackRate.value=S.rate;src.connect(ctx.destination);
  src.start(0,x.s,x.e-x.s);
  src.onended=()=>{if(my!==token)return;timer=setTimeout(after,S.gap*1000)};
  revealed=false;render();
}
function after(){
  count++;
  if(S.mode==="one"||count<S.repeat){playCur();return}
  count=0;step(1);playCur();
}
function step(d){
  const p=pool();if(!p.length)return;
  if(S.mode==="rand"&&d>0&&p.length>1){let n;do{n=p[Math.floor(Math.random()*p.length)]}while(n.id===S.cur);S.cur=n.id;return}
  if(d>0){const n=p.find(x=>x.id>S.cur);S.cur=(n||p[0]).id}
  else{const b=p.filter(x=>x.id<S.cur);S.cur=(b.length?b[b.length-1]:p[p.length-1]).id}
}
async function toggle(){
  if(!buf)return;
  if(playing){playing=false;stopSrc();render();return}
  if(ctx.state==="suspended")await ctx.resume();
  playing=true;count=0;playCur();
}
function jump(d){count=0;step(d);if(playing)playCur();else{revealed=false;render()}}
function render(){
  const x=curWord(),l=live();
  $("#word").textContent=!x?"没有单词":(S.blind&&!revealed?"？？？":label(x));
  const pos=x?l.findIndex(y=>y.id===x.id)+1:0;
  $("#meta").textContent=!buf?"音频加载中":`第 ${pos} / ${l.length} 个`+(playing&&S.mode!=="one"?`，第 ${count+1} / ${S.repeat} 遍`:"");
  $("#play").innerHTML=playing?"&#9208;":"&#9654;";$("#play").setAttribute("aria-label",playing?"暂停":"播放");
  document.querySelectorAll("#modes button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.m===S.mode));
  $("#count").textContent=`词表（${l.length} 个，星标 ${l.filter(y=>hard.has(y.id)).length} 个）`;
  $("#edit").textContent=editing?"完成":"校对词表";
  const ul=$("#list");ul.textContent="";
  l.forEach(y=>{
    const li=document.createElement("li");if(x&&y.id===x.id)li.className="cur";
    if(editing){
      const inp=document.createElement("input");inp.value=label(y);inp.setAttribute("aria-label","单词拼写");
      inp.onchange=()=>{names[y.id]=inp.value.trim()||y.w;save()};li.append(inp);
      const del=document.createElement("button");del.className="s";del.textContent="删除";del.onclick=()=>{removed.add(y.id);save();render()};li.append(del);
    }else{
      const b=document.createElement("button");b.className="w"+(S.blind?" blur":"");b.textContent=label(y);
      b.onclick=()=>{S.cur=y.id;count=0;revealed=true;if(buf){playing=true;if(ctx.state==="suspended")ctx.resume();playCur()}};li.append(b);
      if(best[y.id]){const bb=document.createElement("span");bb.className="b";bb.textContent="最高 "+best[y.id];li.append(bb)}
      const st=document.createElement("button");st.className="s"+(hard.has(y.id)?" on":"");st.textContent=hard.has(y.id)?"★":"☆";st.setAttribute("aria-label","标记为难词");
      st.onclick=()=>{hard.has(y.id)?hard.delete(y.id):hard.add(y.id);save();render()};li.append(st);
    }
    ul.append(li);
  });
  save();
}
document.querySelectorAll("#modes button").forEach(b=>b.onclick=()=>{S.mode=b.dataset.m;count=0;render()});
$("#rep").onchange=e=>{S.repeat=+e.target.value;render()};
$("#gap").onchange=e=>{S.gap=+e.target.value;save()};
$("#rate").onchange=e=>{S.rate=+e.target.value;if(src)src.playbackRate.value=S.rate;save()};
$("#hardOnly").onchange=e=>{S.hardOnly=e.target.checked;render()};
$("#blind").onchange=e=>{S.blind=e.target.checked;revealed=false;render()};
$("#edit").onclick=()=>{editing=!editing;render()};
$("#play").onclick=toggle;$("#prev").onclick=()=>jump(-1);$("#next").onclick=()=>jump(1);
$("#word").onclick=()=>{revealed=!revealed;render()};
document.addEventListener("keydown",e=>{
  if(/INPUT|SELECT/.test(e.target.tagName))return;
  if(e.code==="Space"){e.preventDefault();toggle()}
  else if(e.key==="ArrowRight")jump(1);else if(e.key==="ArrowLeft")jump(-1);
});

let stream=null,userBuf=null,recording=false,stopRec=null,lastX=null;
function playBuf(b,off,dur){return new Promise(res=>{const s=ctx.createBufferSource();s.buffer=b;s.connect(ctx.destination);s.onended=res;if(off==null)s.start();else s.start(0,off,dur)})}
function refPCM(x){const sr=buf.sampleRate;return SHADOW.resample(buf.getChannelData(0).subarray(Math.floor(x.s*sr),Math.floor(x.e*sr)),sr)}
const rmsg=t=>{$("#rmsg").textContent=t};
async function shadow(){
  const x=curWord();if(!buf||!x||recording)return;
  if(typeof MediaRecorder==="undefined"||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){rmsg("当前浏览器不支持录音，请换用最新版 Chrome、Safari 或 Edge。");return}
  playing=false;stopSrc();render();recording=true;lastX=x;$("#rec").disabled=true;
  try{if(!stream)stream=await navigator.mediaDevices.getUserMedia({audio:true})}
  catch(e){rmsg("无法使用麦克风：请允许浏览器的麦克风权限；如果仍然不行，请用新窗口直接打开这个页面再试。");recording=false;$("#rec").disabled=false;return}
  if(ctx.state==="suspended")await ctx.resume();
  rmsg("先听示范…");await playBuf(buf,x.s,x.e-x.s);await new Promise(r=>setTimeout(r,200));
  const chunks=[],mr=new MediaRecorder(stream);mr.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  const done=new Promise(r=>{mr.onstop=r});mr.start();
  $("#rec").disabled=false;$("#rec").textContent="⏹ 读完了，点这里结束";rmsg("请跟读…");
  const t=setTimeout(()=>{if(mr.state!=="inactive")mr.stop()},Math.max(2.5,(x.e-x.s)*2.5+1)*1000);
  stopRec=()=>{clearTimeout(t);if(mr.state!=="inactive")mr.stop()};
  await done;stopRec=null;$("#rec").disabled=true;$("#rec").textContent="🎤 跟读本词";rmsg("分析中…");
  try{
    userBuf=await ctx.decodeAudioData(await new Blob(chunks,{type:mr.mimeType}).arrayBuffer());
    const r=SHADOW.analyze(refPCM(x),SHADOW.resample(userBuf.getChannelData(0),userBuf.sampleRate));
    if(r){showResult(x,r);rmsg("")}else rmsg("没有录到清晰的声音，请靠近麦克风再试一次。");
  }catch(e){rmsg("录音分析失败，请再试一次。")}
  recording=false;$("#rec").disabled=false;
}
function showResult(x,r){
  $("#res").hidden=false;$("#sT").textContent=r.total;$("#sP").textContent=r.pron;$("#sI").textContent=r.inton==null?"-":r.inton;$("#sD").textContent=r.dur;
  const n=r.cost.length,w=Math.max(3,Math.round(n*.25));let bi=0,bv=-1;
  for(let i=0;i+w<=n;i++){let s=0;for(let k=0;k<w;k++)s+=r.cost[i+k];if(s>bv){bv=s;bi=i}}
  const f=(bi+w/2)/n,part=f<.34?"前段":f<.67?"中段":"后段";
  const tips=[r.total>=85?"非常接近示范。":r.total>=70?`不错，最不像的是单词的${part}。`:`差别比较大，建议先多听几遍示范，重点练单词的${part}。`];
  if(r.durRatio>1.3)tips.push("你读得比示范慢。");else if(r.durRatio<.77)tips.push("你读得比示范快。");
  if(r.inton!=null&&r.inton<60)tips.push("语调起伏和示范不同，注意重音位置和升降调。");
  $("#tip").textContent=tips.join("");
  if(r.total>(best[x.id]||0)){best[x.id]=r.total;save();render()}
  draw(r);
}
function draw(r){
  const c=$("#cv"),g=c.getContext("2d"),W=c.width,H=c.height,cs=getComputedStyle(document.documentElement),col=v=>cs.getPropertyValue(v).trim();
  g.clearRect(0,0,W,H);g.font="13px system-ui,sans-serif";g.fillStyle=col("--mute");g.fillText("音高曲线：实线为示范，虚线为你",4,14);
  const n=r.cost.length,vals=[...r.refC,...r.usrC].filter(v=>v!=null),lo=Math.min(-3,...vals),hi=Math.max(3,...vals),top=24,bot=118;
  const X=i=>6+(W-12)*i/Math.max(1,n-1),Y=v=>bot-(bot-top)*(v-lo)/(hi-lo);
  const line=(arr,color,dash)=>{g.strokeStyle=color;g.lineWidth=3;g.setLineDash(dash);g.beginPath();let on=false;arr.forEach((v,i)=>{if(v==null){on=false;return}on?g.lineTo(X(i),Y(v)):g.moveTo(X(i),Y(v));on=true});g.stroke();g.setLineDash([])};
  line(r.refC,col("--acc"),[]);line(r.usrC,col("--ink"),[7,5]);
  g.fillStyle=col("--mute");g.fillText("各部分相似度：绿色接近，红色差别大",4,H-34);
  for(let i=0;i<n;i++){const q=Math.max(0,Math.min(1,(r.cost[i]-1.5)/2.5));g.fillStyle=`hsl(${Math.round(120*(1-q))},60%,45%)`;g.fillRect(6+(W-12)*i/n,H-26,Math.ceil((W-12)/n)+1,18)}
}
$("#rec").onclick=()=>{if(stopRec)stopRec();else shadow()};
$("#hRef").onclick=()=>{if(buf&&lastX)playBuf(buf,lastX.s,lastX.e-lastX.s)};
$("#hMe").onclick=()=>{if(userBuf)playBuf(userBuf)};
$("#hBoth").onclick=async()=>{if(buf&&lastX&&userBuf){await playBuf(buf,lastX.s,lastX.e-lastX.s);await new Promise(r=>setTimeout(r,300));await playBuf(userBuf)}};
$("#hAgain").onclick=()=>shadow();
$("#rep").value=S.repeat;$("#gap").value=S.gap;$("#rate").value=S.rate;$("#hardOnly").checked=S.hardOnly;$("#blind").checked=S.blind;
render();
(async()=>{
  try{
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    const bin=atob(AUDIO),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    buf=await ctx.decodeAudioData(u.buffer);render();
  }catch(e){$("#meta").textContent="音频加载失败，请刷新页面重试"}
})();

(function(){let last=null;const o=render;render=function(){o.apply(this,arguments);try{const u=document.querySelector("#list"),c=u&&u.querySelector("li.cur");if(!c)return;const id=c.textContent;if(id===last)return;last=id;u.scrollTop=c.offsetTop-u.clientHeight/2+c.offsetHeight/2}catch(e){}}})();
