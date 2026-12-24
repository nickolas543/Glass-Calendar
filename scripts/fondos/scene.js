const W=1920,H=1200
const mix=(a,b,t)=>a+(b-a)*t, cl=(x,a=0,b=1)=>x<a?a:x>b?b:x, ss=(a,b,x)=>{x=cl((x-a)/(b-a));return x*x*(3-2*x)}
const hash=(x,y,s)=>{let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(s,2147483647-s*77);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967295}
const noise=(x,y,s)=>{const X=Math.floor(x),Y=Math.floor(y);let u=x-X,v=y-Y;u=u*u*u*(u*(u*6-15)+10);v=v*v*v*(v*(v*6-15)+10);return mix(mix(hash(X,Y,s),hash(X+1,Y,s),u),mix(hash(X,Y+1,s),hash(X+1,Y+1,s),u),v)}
const fbm=(x,y,s,o=5)=>{let a=.5,t=0,n=0;for(let i=0;i<o;i++){t+=a*noise(x,y,s+i);n+=a;a*=.5;x=x*2.03+11;y=y*2.03+7}return t/n}
const ridge=(x,y,s,o=5)=>{let a=.5,t=0,n=0;for(let i=0;i<o;i++){t+=a*(1-Math.abs(noise(x,y,s+i)*2-1));n+=a;a*=.5;x=x*2.03+5;y=y*2.03+3}return t/n}
const hex=h=>[1,3,5].map(i=>(parseInt(h.slice(i,i+2),16)/255)**2.2), lerp=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]
const S={
 lago:{lake:.66,seed:3,day:{sky:['#9cc3de','#e6f0f4'],fog:'#e2edf2',near:'#5b8199',mid:'#8fb2c6',sun:[.72,.3,'#fff6e6',.35]},night:{sky:['#1b3448','#587d92'],fog:'#466a7e',near:'#07151f',mid:'#1d3b4d',sun:[.72,.3,'#a9cfe0',.22]}},
 amanecer:{lake:.74,seed:21,day:{sky:['#8fa9c9','#f6d3b4'],fog:'#f3cfb4',near:'#8d6f88',mid:'#c39ba2',sun:[.62,.42,'#fff0cf',.9]},night:{sky:['#241f3a','#a5605a'],fog:'#7d4d58',near:'#120d1b',mid:'#3d2a42',sun:[.62,.44,'#ffb27a',.6]}},
 valle:{grass:.7,seed:47,day:{sky:['#8fb6c4','#e4ecdf'],fog:'#cfdfd3',near:'#4f7f58',mid:'#8bb294',sun:[.25,.22,'#fff7dc',.4]},night:{sky:['#16323c','#5b8380'],fog:'#3f6a63',near:'#07170f',mid:'#1c4234',sun:[.25,.24,'#bfe0cf',.22]}}
}
function render(name,mode){
 const sc=S[name],p=sc[mode],sky=p.sky.map(hex),fog=hex(p.fog),near=hex(p.near),mid=hex(p.mid),sun=hex(p.sun[2]),n=6,sd=sc.seed,hz=sc.lake??.86
 const buf=new Float32Array(W*H*3), base=[.36,.42,.48,.55,.62,.72], amp=[.2,.22,.2,.17,.15,.12], fr=[2.1,2.6,3,3.3,3.6,3], rows=[]
 for(let i=0;i<n;i++){const r=new Float32Array(W);for(let x=0;x<W;x++){const u=x/W*1.6*fr[i];r[x]=(base[i]-amp[i]*(ridge(u,i*9.1,sd+i*13,6)-.45)*1.5-(i<3?.05*Math.sin(x/W*5+i*2+sd):0))*(sc.lake?.9:1)}rows.push(r)}
 const layers=sc.lake?4:n
 const land=(x,y)=>{ // y en 0..1
  let c=lerp(sky[0],sky[1],ss(0,.55,y)); const cloud=ss(.42,.78,fbm(x/W*3.2,y*7,sd+90,5)); c=lerp(c,lerp(sky[1],[1,1,1],mode==='day'?.35:.03),cloud*.5)
  const dx=(x/W-p.sun[0])*1.6,dy=y-p.sun[1],g=Math.exp(-(dx*dx+dy*dy)*7); c=lerp(c,sun,g*p.sun[3])
  for(let i=0;i<layers;i++){const top=rows[i][x]; const e=.0012+(i>3?.004*(i-3):.0012*(3-i)); const a=ss(top-e,top+e,y); if(a<=0)continue
   const d=(i+1)/layers, u=x/W*1.6, k=6+i*2
   const wx=fbm(u*k,y*k,sd+i*31,3)*.12, t0=ridge(u*k+wx*3,(y-top)*k*.55+wx*2,sd+i*17,5), t1=ridge((u+.006)*k+wx*3,(y-top)*k*.55+wx*2,sd+i*17,5)
   const lit=cl(.5+(t0-t1)*9)-.5, tree=fbm(u*90,y*120,sd+i,3)-.5
   let m=lerp(mid,near,d); m=m.map((v,j)=>Math.max(0,v*(1+lit*.42+tree*.7*d)+sun[j]*Math.max(0,lit)*.06))
   const depth=(1-d)*.62, mist=ss(0,.17,y-top-.015)*(1-d*.62)*(.55+.75*fbm(u*3,y*5+i*3,sd+70+i,4)); m=lerp(m,fog,cl(depth+mist*.85)); m=lerp(m,sun,g*p.sun[3]*.35*(1-d)); c=lerp(c,m,a)}
  return c}
 for(let y=0;y<H;y++){const v=y/H;for(let x=0;x<W;x++){let c
  if(sc.lake&&v>hz){const q=(v-hz), wob=(fbm(x/W*10,v*90,5,3)-.5)*(.012+q*.12); const ry=cl(hz-q*1.05+wob*1.2,0,hz-.001), rx=cl(Math.round(x+wob*W*.12),0,W-1); c=lerp(land(rx,ry),lerp(near,sky[0],.35),.24+q*.7)
   const shore=1-ss(0,.012,q); c=lerp(c,fog,shore*.35)}
  else c=land(x,v)
  if(sc.lake){const f=Math.exp(-((v-hz)**2)/.0016)*(.35+.6*fbm(x/W*4,v*9,33,4)); c=lerp(c,fog,f*.6)}
  const i=(y*W+x)*3; buf[i]=c[0];buf[i+1]=c[1];buf[i+2]=c[2]}}
 const toCanvas=()=>{const cv=new OffscreenCanvas(W,H),cx=cv.getContext('2d'),im=cx.createImageData(W,H);for(let i=0,j=0;i<buf.length;i+=3,j+=4){const g=(hash(i,7,9)-.5)*2.2;for(let k=0;k<3;k++)im.data[j+k]=cl(buf[i+k])**(1/2.2)*255+g;im.data[j+3]=255}cx.putImageData(im,0,0);return cv}
 const src=toCanvas(),out=new OffscreenCanvas(W,H),cx=out.getContext('2d')
 cx.filter='blur(3px)';cx.drawImage(src,-10,-10,W+20,H+20);cx.filter='none'
 let r=sd*7919;const R=()=>(r=(r*16807)%2147483647)/2147483647
 if(sc.grass){ // hierba y flores fuera de foco en primer plano
  for(const [blur,cnt,y0] of [[9,900,.84],[18,420,.94]]){const g=new OffscreenCanvas(W,H),c=g.getContext('2d');for(let i=0;i<cnt;i++){const x=R()*W,h=(60+R()*150)*(blur>9?1.7:1),y=H*(y0+.17*R())+30;const l=mode==='day'?26+R()*28:7+R()*13;c.strokeStyle=`hsl(${95+R()*45} ${16+R()*16}% ${l}%)`;c.lineWidth=6+R()*11;c.beginPath();c.moveTo(x,y+80);c.quadraticCurveTo(x+(R()-.5)*30,y-h*.4,x+(R()-.5)*110,y-h);c.stroke()}
   for(let i=0;i<(blur>9?26:60);i++){const x=R()*W,y=H*(y0-.05+.2*R()),s=(blur>9?30:13)*(.6+R());c.fillStyle=`hsl(${[45,38,20,330][i%4]} ${mode==='day'?62:40}% ${mode==='day'?78:46}% / .85)`;c.beginPath();c.ellipse(x,y,s,s*.85,0,0,7);c.fill()}
   cx.filter=`blur(${blur}px)`;cx.drawImage(g,0,0);cx.filter='none'}}
 const vg=cx.createRadialGradient(W/2,H*.45,H*.4,W/2,H*.5,H*1.1);vg.addColorStop(0,'#0000');vg.addColorStop(1,mode==='day'?'#0b203022':'#00000066');cx.fillStyle=vg;cx.fillRect(0,0,W,H)
 return out.convertToBlob({type:'image/webp',quality:.8})}
onmessage=async e=>{const b=await render(...e.data);await fetch('/save?'+e.data.join('-'),{method:'POST',body:b});postMessage(1)}
