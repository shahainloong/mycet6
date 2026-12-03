/* 跟读打分 (shadowing score), unchanged from the old lesson pages (mycet6/lessonNN.html).
 * The recording and the model clip are compared in the browser only: MFCC + DTW for how close the sounds are,
 * autocorrelation pitch for intonation, trimmed length for duration. Nothing is uploaded.
 * window.SHADOW = { resample, trim, mfcc, dtw, analyze, pitch, CAL } */
(function(root){
const SR=16000,NF=26,NFFT=512,NC=13;
function resample(x,from){if(from===SR)return Float32Array.from(x);const r=from/SR,n=Math.floor(x.length/r),o=new Float32Array(n);
  for(let i=0;i<n;i++){const a=Math.floor(i*r),b=Math.min(x.length,Math.max(a+1,Math.floor((i+1)*r)));let s=0;for(let j=a;j<b;j++)s+=x[j];o[i]=s/(b-a)}return o}
function trim(x){const F=400,H=160,n=Math.floor((x.length-F)/H)+1;if(n<3)return x;const e=[];let mx=0;
  for(let i=0;i<n;i++){let s=0;for(let j=0;j<F;j++){const v=x[i*H+j];s+=v*v}e.push(s);mx=Math.max(mx,s)}
  const th=mx*Math.pow(10,-3.2);let a=0,b=n-1;while(a<n-1&&e[a]<th)a++;while(b>a&&e[b]<th)b--;
  a=Math.max(0,a-2);b=Math.min(n-1,b+2);return x.slice(a*H,b*H+F)}
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let len=2;len<=n;len<<=1){const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);
    for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let k=0;k<len/2;k++){const u=i+k,v=u+len/2,tr=re[v]*cr-im[v]*ci,ti=re[v]*ci+im[v]*cr;
      re[v]=re[u]-tr;im[v]=im[u]-ti;re[u]+=tr;im[u]+=ti;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}}}
const mel=f=>2595*Math.log10(1+f/700),imel=m=>700*(Math.pow(10,m/2595)-1);
const FB=(()=>{const p=[];for(let i=0;i<NF+2;i++)p.push(Math.floor((NFFT+1)*imel(mel(60)+(mel(SR/2)-mel(60))*i/(NF+1))/SR));
  return Array.from({length:NF},(_,m)=>{const f=new Float32Array(NFFT/2+1);
    for(let k=p[m];k<p[m+1];k++)f[k]=(k-p[m])/((p[m+1]-p[m])||1);for(let k=p[m+1];k<p[m+2];k++)f[k]=(p[m+2]-k)/((p[m+2]-p[m+1])||1);return f})})();
const DCT=Array.from({length:NC},(_,c)=>Array.from({length:NF},(_,m)=>Math.cos(Math.PI*c*(m+.5)/NF)));
const HAM=Array.from({length:400},(_,i)=>.54-.46*Math.cos(2*Math.PI*i/399));
function mfcc(x){const fr=[];const re=new Float64Array(NFFT),im=new Float64Array(NFFT);
  for(let s=0;s+400<=x.length;s+=160){re.fill(0);im.fill(0);for(let i=0;i<400;i++)re[i]=(x[s+i]-(i?.97*x[s+i-1]:0))*HAM[i];fft(re,im);
    const P=new Float64Array(NFFT/2+1);for(let k=0;k<P.length;k++)P[k]=re[k]*re[k]+im[k]*im[k];
    const L=FB.map(f=>{let t=0;for(let k=0;k<f.length;k++)t+=f[k]*P[k];return Math.log(t+1e-8)});
    const c=new Float32Array(NC-1);for(let d=1;d<NC;d++){let t=0;for(let m=0;m<NF;m++)t+=DCT[d][m]*L[m];c[d-1]=t}fr.push(c)}
  const n=fr.length,D=NC-1;if(!n)return fr;
  for(let d=0;d<D;d++){let m=0,v=0;for(let i=0;i<n;i++)m+=fr[i][d];m/=n;for(let i=0;i<n;i++){fr[i][d]-=m;v+=fr[i][d]*fr[i][d]}const sd=Math.sqrt(v/n)||1;for(let i=0;i<n;i++)fr[i][d]/=sd}
  return fr}
function dtw(a,b){const n=a.length,m=b.length,W=m+1,D=new Float64Array((n+1)*W).fill(Infinity),P=new Int8Array((n+1)*W);D[0]=0;
  const dd=(i,j)=>{const u=a[i],v=b[j];let s=0;for(let k=0;k<u.length;k++){const t=u[k]-v[k];s+=t*t}return Math.sqrt(s)};
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){const c=dd(i-1,j-1);let best=D[(i-1)*W+j-1]+2*c,p=0;
    if(i>=2){const v=D[(i-2)*W+j-1]+2*dd(i-2,j-1)+c;if(v<best){best=v;p=1}}
    if(j>=2){const v=D[(i-1)*W+j-2]+2*dd(i-1,j-2)+c;if(v<best){best=v;p=2}}
    D[i*W+j]=best;P[i*W+j]=p}
  const path=[];let dist=D[n*W+m]/(n+m);
  if(!isFinite(dist)){dist=CAL.bad+1;for(let i=0;i<n;i++)path.push([i,Math.round(i*(m-1)/Math.max(1,n-1))])}
  else{let i=n,j=m;while(i>0&&j>0){path.push([i-1,j-1]);const p=P[i*W+j];if(p===0){i--;j--}else if(p===1){path.push([i-2,j-1]);i-=2;j--}else{path.push([i-1,j-2]);i--;j-=2}}path.reverse()}
  return{dist,path,local:dd}}
function pitch(x){const F=640,H=160,out=[];let mx=0;const rms=[];
  for(let s=0;s+F<=x.length;s+=H){let e=0;for(let i=0;i<F;i++)e+=x[s+i]*x[s+i];rms.push(Math.sqrt(e/F));mx=Math.max(mx,rms[rms.length-1])}
  let k=0;for(let s=0;s+F<=x.length;s+=H,k++){if(rms[k]<mx*.1){out.push(0);continue}let e0=0;for(let i=0;i<F;i++)e0+=x[s+i]*x[s+i];
    let best=0,bl=0;for(let lag=40;lag<=228;lag++){let c=0,e1=0;for(let i=0;i<F-lag;i++){c+=x[s+i]*x[s+i+lag];e1+=x[s+i+lag]*x[s+i+lag]}const r=c/Math.sqrt(e0*e1+1e-9);if(r>best){best=r;bl=lag}}
    out.push(best>.4?SR/bl:0)}
  return out.map((v,i)=>{const w=[out[i-1]||0,v,out[i+1]||0].filter(t=>t>0).sort((p,q)=>p-q);return v>0&&w.length>=2?w[Math.floor(w.length/2)]:(v>0&&w.length===1?0:0)})}
function semis(f0){const v=f0.filter(t=>t>0).sort((a,b)=>a-b);if(v.length<6)return null;const m=v[Math.floor(v.length/2)];return f0.map(t=>t>0?12*Math.log2(t/m):null)}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const CAL={good:2.3,bad:3.5};
function analyze(ref16,usr16){
  const r=trim(ref16),u=trim(usr16),A=mfcc(r).map(v=>v.slice(0,8)),B=mfcc(u).map(v=>v.slice(0,8));
  if(A.length<8||B.length<8)return null;
  const o=dtw(A,B),pron=Math.round(100*clamp((CAL.bad-o.dist)/(CAL.bad-CAL.good),0,1));
  const durRatio=u.length/r.length,dur=Math.round(100*clamp(1-Math.abs(Math.log(durRatio))/Math.log(2.2),0,1));
  const sr=semis(pitch(r)),su=semis(pitch(u));let inton=null;const refC=new Array(A.length).fill(null),usrC=new Array(A.length).fill(null);
  const cost=new Array(A.length).fill(0),cn=new Array(A.length).fill(0);
  o.path.forEach(([i,j])=>{cost[i]+=o.local(i,j);cn[i]++});for(let i=0;i<A.length;i++)cost[i]/=cn[i]||1;
  if(sr&&su){const xs=[],ys=[];const ua=new Array(A.length).fill(0),un=new Array(A.length).fill(0);
    o.path.forEach(([i,j])=>{const a=sr[i],b=su[j];if(b!=null){ua[i]+=b;un[i]++}if(a!=null&&b!=null){xs.push(a);ys.push(b)}});
    for(let i=0;i<A.length;i++){refC[i]=sr[i]!=null?sr[i]:null;usrC[i]=un[i]?ua[i]/un[i]:null}
    if(xs.length>=8){const mx=xs.reduce((p,q)=>p+q)/xs.length,my=ys.reduce((p,q)=>p+q)/ys.length;let sxy=0,sxx=0,syy=0;
      for(let k=0;k<xs.length;k++){sxy+=(xs[k]-mx)*(ys[k]-my);sxx+=(xs[k]-mx)**2;syy+=(ys[k]-my)**2}
      if(sxx>.5&&syy>.5)inton=Math.round(clamp(50+50*sxy/Math.sqrt(sxx*syy),0,100))}}
  const total=Math.round(inton==null?.8*pron+.2*dur:.6*pron+.25*inton+.15*dur);
  return{dist:o.dist,pron,inton,dur,total,durRatio,cost,refC,usrC,refLen:r.length/SR,usrLen:u.length/SR}}
const API={resample,trim,mfcc,dtw,analyze,pitch,CAL};
if(typeof module!=='undefined')module.exports=API;else root.SHADOW=API;
})(typeof window!=='undefined'?window:globalThis);
