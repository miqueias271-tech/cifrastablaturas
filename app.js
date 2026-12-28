"use strict";
const $=id=>document.getElementById(id);
const NOTES=["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"];
const NOTE_PC={"C":0,"B#":0,"C#":1,"Db":1,"D":2,"D#":3,"Eb":3,"E":4,"Fb":4,"F":5,"E#":5,"F#":6,"Gb":6,"G":7,"G#":8,"Ab":8,"A":9,"A#":10,"Bb":10,"B":11,"Cb":11};
const QUAL={ "":[0,4,7],"maj":[0,4,7],"m":[0,3,7],"min":[0,3,7],"7":[0,4,7,10],"maj7":[0,4,7,11],"7M":[0,4,7,11],"m7":[0,3,7,10],"m7b5":[0,3,6,10],"dim":[0,3,6],"°":[0,3,6],"aug":[0,4,8],"sus4":[0,5,7],"sus2":[0,2,7],"6":[0,4,7,9],"m6":[0,3,7,9],"9":[0,4,7,10,14],"add9":[0,4,7,14],"m9":[0,3,7,10,14],"11":[0,4,7,10,14,17],"13":[0,4,7,10,14,21],"maj9":[0,4,7,11,14],"m11":[0,3,7,10,14,17],"sus":[0,5,7],"5":[0,7],"dim7":[0,3,6,9],"mmaj7":[0,3,7,11]};
function parseChord(s){
  if(!s)return null; s=String(s).trim().replace(/\s+/g,"");
  const m=s.match(/^([A-G](?:#|b)?)([^/]*)(?:\/([A-G](?:#|b)?))?$/);
  if(!m||!(m[1]in NOTE_PC))return null;
  let q=m[2]||""; q=q.replace(/^7\+$/,"maj7").replace(/^M7$/,"maj7").replace(/^-/,"m");
  if(!(q in QUAL))return null; // qualidade fora da lista não é acorde (e nunca vira HTML)
  if(m[3]&&!(m[3] in NOTE_PC))return null;
  return {root:NOTE_PC[m[1]],quality:q,bass:m[3]?NOTE_PC[m[3]]:null,raw:s};
}
function chordName(root,quality,bass){
  let n=NOTES[((root%12)+12)%12]+(quality||"");
  if(bass!=null&&bass!==root)n+="/"+NOTES[((bass%12)+12)%12];
  return n;
}
function transposeChord(name,semi){
  const p=parseChord(name); if(!p)return name;
  return chordName(p.root+semi,p.quality,p.bass==null?null:p.bass+semi);
}
function simplifyChord(name,level){
  const p=parseChord(name); if(!p)return name;
  let q=p.quality;
  if(level>=2){ q=/^m(?!aj)/.test(q)||q==="min"?"m":""; }
  else if(level>=1){ q=q.replace(/^(maj)?(9|11|13)$/,(m0,g1)=>g1?"maj7":"7").replace(/^m9$/,"m7").replace(/^add9$/,"").replace(/^6$/,"").replace(/^m6$/,"m"); }
  return chordName(p.root,q,level>=2?null:p.bass);
}
function displayChord(name){
  let n=transposeChord(name,S.transpose);
  n=simplifyChord(n,S.simplify);
  if(S.capo>0)n=transposeChord(n,-S.capo);
  return n;
}
function soundingChord(name){ return simplifyChord(transposeChord(name,S.transpose),S.simplify); }
function chordNotes(name){
  const p=parseChord(name); if(!p)return [];
  const iv=QUAL[p.quality]||QUAL[""];
  return iv.map(i=>NOTES[(p.root+i)%12]);
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=t=>{t=Math.max(0,t||0);const m=Math.floor(t/60),s=Math.floor(t%60);return m+":"+String(s).padStart(2,"0")};
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.remove("hidden");clearTimeout(t._h);t._h=setTimeout(()=>t.classList.add("hidden"),3600)}
function setStatus(msg){$("status").textContent=msg}

const S={
  title:"",artist:"",source:"",videoId:"",duration:0,bpm:120,offset:0,meter:4,
  segments:[],keyPc:null,keyMinor:false,capo:0,transpose:0,simplify:0,level:"base",
  playing:false,startedAt:0,startPos:0,pos:0,follow:"auto",audioUrl:"",refOptions:[],refSource:"",
  rawFrames:null,manual:{},beatWidth:92,id:null,favorite:false,motorUsed:"clássico",cremaSegments:null,classicSegments:null
};
let ytPlayer=null,ytReady=false,ytTimer=null,audioCtx=null,loadGen=0,playlistMode=false,endGuard=0;
const audioEl=$("audioEl");

function beatDur(){return 60/S.bpm}
function segAt(t){
  let cur=null,next=null;
  for(const sg of S.segments){ if(sg.start<=t+0.001)cur=sg; else {next=sg;break;} }
  return {cur,next};
}
function stopAllSources(){
  S.playing=false;S.pos=0;S.startPos=0;S.startedAt=performance.now();
  $("playBtn").textContent="▶ Tocar";
  if(ytPlayer){try{ytPlayer.pauseVideo()}catch(e){}try{ytPlayer.destroy()}catch(e){}ytPlayer=null;ytReady=false}
  if(!audioEl.paused)audioEl.pause();
}
function resetSongState(){
  loadGen++; playlistMode=false; playlistIdx=-1; playlistQueue=[];
  stopAllSources();
  S.rawFrames=null;S.refOptions=[];S.refSource="";S.refChords=null;S.manual={};S.detectedSegments=null;S.detectConfidence=null;S.hybridInfo=null;S.cremaSegments=null;S.classicSegments=null;S.motorUsed="clássico";
  S.capo=0;S.transpose=0;S.offset=0;S.bpmManual=false;S.id=null;S.favorite=false;
  $("refChips").innerHTML="";$("videoResults").innerHTML="";
}
function currentPos(){
  if(S.playing){
    const src=followSource();
    if(src==="video"&&S.videoId){
      if(ytPlayer&&ytReady&&ytPlayer.getCurrentTime){try{return ytPlayer.getCurrentTime()||0}catch(e){}}
      return S.pos;
    }
    if(src==="audio"&&audioEl.src)return audioEl.currentTime;
    return S.startPos+(performance.now()-S.startedAt)/1000;
  }
  return S.pos;
}
function followSource(){
  if(S.follow!=="auto")return S.follow;
  if(S.videoId)return "video";
  if(audioEl.src)return "audio";
  return "timer";
}
function renderGrid(){
  const g=$("grid"); g.innerHTML="";
  const bd=beatDur(), total=S.duration|| (S.segments.length?S.segments[S.segments.length-1].start+bd*S.meter:0);
  const beats=Math.min(4000,Math.max(S.meter,Math.ceil((total-S.offset)/bd)+S.meter));
  const frag=document.createDocumentFragment();
  let lastChord=null;
  for(let b=0;b<beats;b++){
    const t=S.offset+b*bd;
    const {cur}=segAt(t+bd*0.25);
    const name=cur?displayChord(cur.chord):"";
    const d=document.createElement("div");
    d.className="beat"+(b%S.meter===0?" bar":"");
    d.style.width=S.beatWidth+"px";
    d.dataset.beat=b; d.dataset.time=t;
    d.textContent=(name&&name!==lastChord)?name:"";
    if(name){d.title="Toque para corrigir este acorde";d.tabIndex=0;d.setAttribute("role","button");
      d.setAttribute("aria-label","Corrigir acorde "+name);
      d.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openFix(t,cur)}});}
    d.addEventListener("click",()=>openFix(t,cur));
    frag.appendChild(d);
    if(name)lastChord=name;
  }
  g.appendChild(frag);
  updateStage(true);
}
function updateStage(force){
  const t=currentPos(); S.pos=t;
  const bd=beatDur();
  const beatFloat=(t-S.offset)/bd;
  const beat=Math.floor(beatFloat);
  const markerX=Math.min(160,Math.max(70,$("gridWrap").clientWidth*0.16));
  $("marker").style.left=markerX+"px";
  $("grid").style.transform=`translateX(${markerX-(beatFloat+0.0)*S.beatWidth}px)`;
  const cells=$("grid").children;
  if(updateStage._beat!==beat){
    if(cells[updateStage._beat])cells[updateStage._beat].classList.remove("cur");
    if(cells[beat])cells[beat].classList.add("cur");
    updateStage._beat=beat;
  }
  if(S.playing&&S.duration>0&&t>=S.duration+0.3&&followSource()==="timer"){pauseClock();playlistNext()}
  const {cur,next}=segAt(t);
  if(cur){
    const disp=displayChord(cur.chord), sound=soundingChord(cur.chord);
    $("nowChord").textContent=disp;
    $("nowChord").classList.toggle("long",disp.length>3);
    $("nowNotes").textContent="notas: "+chordNotes(sound).join(" · ")+(S.capo>0?` · soa ${sound} · capo ${S.capo}`:"");
    if(updateStage._diagramFor!==disp){updateStage._diagramFor=disp;$("miniDiagram").innerHTML=guitarDiagram(disp,true)}
  }else{$("nowChord").textContent="—";$("nowChord").classList.remove("long");$("nowNotes").textContent="";if(updateStage._diagramFor!==""){updateStage._diagramFor="";$("miniDiagram").innerHTML=""}}
  if(next){
    $("nextChord").textContent=displayChord(next.chord);
    const beatsLeft=Math.max(0,Math.ceil((next.start-t)/bd));
    $("changeIn").textContent=(cur?"muda em ":"entra em ")+beatsLeft+(beatsLeft===1?" tempo":" tempos");
  }else if(cur){
    $("nextChord").textContent="— fim —";
    $("changeIn").textContent=S.duration&&t<S.duration-2?"último acorde (segurado até o fim)":"último acorde";
  }else{$("nextChord").textContent="—";$("changeIn").textContent=""}
  const inBar=((beat%S.meter)+S.meter)%S.meter;
  const dots=$("countDots");
  if(dots.children.length!==S.meter){dots.innerHTML="";for(let i=0;i<S.meter;i++)dots.appendChild(document.createElement("span"))}
  for(let i=0;i<S.meter;i++)dots.children[i].className=i===inBar?"on":"";
  $("barInfo").textContent=S.segments.length?`compasso ${Math.floor(beat/S.meter)+1} · tempo ${inBar+1} de ${S.meter}`:"";
  $("clock").textContent=fmt(Math.min(t,S.duration||t))+" / "+fmt(S.duration);
  $("songInfo").textContent=[S.title,S.artist,S.source?("fonte: "+S.source):"",S.keyPc!=null?("tom: "+NOTES[S.keyPc]+(S.keyMinor?" menor":" maior")):"",Math.round(S.bpm)+" BPM"].filter(Boolean).join(" · ");
  $("capoVal").textContent=S.capo>0?S.capo:"—";
  $("trVal").textContent=(S.transpose>0?"+":"")+S.transpose;
  $("favBtn").textContent=S.favorite?"♥":"♡";
  $("favBtn").classList.toggle("on",!!S.favorite);
  renderInstrument();
}
setInterval(()=>{if(S.playing)updateStage()},90);

function setSong(patch,keepPos){
  Object.assign(S,patch);
  if(!keepPos){S.pos=0;S.startPos=0}
  $("bpmInput").value=Math.round(S.bpm);
  $("offsetInput").value=S.offset.toFixed(1);
  $("meterSel").value=String(S.meter);
  suggestCapo();
  renderGrid();
}
function suggestCapo(){
  const el=$("capoInfo");
  if(S.keyPc==null){el.textContent="";return}
  // Formas abertas primeiro (C/G/D/A/E), pestana (F/Bm) por último.
  const easyMajor=[0,7,2,9,4,5], easyMinor=[9,4,2,11];
  const easy=S.keyMinor?easyMinor:easyMajor;
  let best=null;
  for(let capo=0;capo<=7;capo++){
    const shape=((S.keyPc-capo)%12+12)%12;
    const rank=easy.indexOf(shape);
    if(rank<0)continue;
    const score=rank*10+capo;
    if(!best||score<best.score)best={capo,shape,score};
  }
  if(best&&best.capo>0)el.textContent=`Capotraste sugerido: ${best.capo}ª casa, tocando formas de ${NOTES[best.shape]}${S.keyMinor?" menor":""} (soa ${NOTES[S.keyPc]}${S.keyMinor?" menor":""}). Pelo som sozinho não dá para provar o capo original.`;
  else el.textContent="Tom já cai em formas fáceis sem capotraste.";
  S.suggestedCapo=best?best.capo:0;
}

// ---- Diagramas ----
const OPEN_SHAPES={ // E A D G B e ; -1 = não toca
 "C":[-1,3,2,0,1,0],"Cm":[-1,3,5,5,4,3],"C7":[-1,3,2,3,1,0],
 "D":[-1,-1,0,2,3,2],"Dm":[-1,-1,0,2,3,1],"D7":[-1,-1,0,2,1,2],
 "E":[0,2,2,1,0,0],"Em":[0,2,2,0,0,0],"E7":[0,2,0,1,0,0],
 "F":[1,3,3,2,1,1],"Fm":[1,3,3,1,1,1],"F7":[1,3,1,2,1,1],
 "G":[3,2,0,0,0,3],"Gm":[3,5,5,3,3,3],"G7":[3,2,0,0,0,1],
 "A":[-1,0,2,2,2,0],"Am":[-1,0,2,2,1,0],"A7":[-1,0,2,0,2,0],
 "B":[-1,2,4,4,4,2],"Bm":[-1,2,4,4,3,2],"B7":[-1,2,1,2,0,2],
 "Bb":[-1,1,3,3,3,1],"Eb":[-1,-1,1,3,4,3],"Ab":[-1,-1,1,1,1,4]
};
function guitarShape(name){
  const p=parseChord(name); if(!p)return null;
  const base=chordName(p.root,/^m(?!aj)/.test(p.quality)?"m":(p.quality==="7"?"7":""));
  if(OPEN_SHAPES[base])return OPEN_SHAPES[base];
  // pestana forma de E (maior/menor/7)
  const fret=((p.root-4)%12+12)%12;
  if(/^m(?!aj)/.test(p.quality))return [fret,fret+2,fret+2,fret,fret,fret];
  if(p.quality==="7")return [fret,fret+2,fret,fret+1,fret,fret];
  return [fret,fret+2,fret+2,fret+1,fret,fret];
}
const STRING_PC=[4,9,2,7,11,4], STRING_N=["E","A","D","G","B","e"];
function guitarDiagram(name,mini){
  const shape=guitarShape(name); if(!shape)return "";
  const frets=shape.filter(f=>f>0);
  const minF=frets.length?Math.min(...frets):1;
  // Forma aberta (tem corda solta) ou pestana na 1ª casa: desenho começa na
  // casa 1. Pestana mais acima: começa na casa da pestana.
  const startF=(shape.includes(0)||minF<=1)?1:minF;
  const rows=5, w=mini?132:180, h=mini?150:200;
  // Faixas verticais separadas: nome do acorde no topo, marcadores de corda
  // solta/muda logo abaixo, grade depois — nada sobreposto.
  const nameY=mini?16:19, markerY=mini?31:37, y0=mini?43:51;
  const gridBottom=h-(mini?22:26), dy=(gridBottom-y0)/rows;
  // Respiro lateral: pontos das cordas 6 e 1 cabem inteiros dentro do desenho.
  const x0=mini?31:40, dx=mini?14.5:20, xEnd=x0+5*dx;
  const r=Math.min(mini?7:9.5,dx/2.05);
  let s=`<svg width="${w}" height="${h}" role="img" aria-label="Diagrama de ${esc(name)} no violão" style="background:var(--panel2);border-radius:12px">`;
  s+=`<text x="${w/2}" y="${nameY}" text-anchor="middle" font-weight="800" font-size="${mini?15:17}" fill="var(--ink)">${esc(name)}</text>`;
  for(let rr=0;rr<=rows;rr++){const y=y0+rr*dy;s+=`<line x1="${x0}" y1="${y}" x2="${xEnd}" y2="${y}" stroke="var(--muted)" stroke-width="${rr===0&&startF===1?4:1}"/>`;
    if(rr<rows)s+=`<text x="${mini?12:16}" y="${y+dy/2+4}" text-anchor="middle" font-size="11" fill="var(--muted)">${startF+rr}</text>`;}
  for(let i=0;i<6;i++){const x=x0+i*dx;s+=`<line x1="${x}" y1="${y0}" x2="${x}" y2="${gridBottom}" stroke="var(--muted)"/>`;}
  // Pestana: barra atrás dos pontos quando 3+ cordas estão na casa inicial.
  const barreIdx=shape.map((f,i)=>f===startF&&f>0?i:-1).filter(i=>i>=0);
  if(barreIdx.length>=3){
    const bx1=x0+barreIdx[0]*dx, bx2=x0+barreIdx[barreIdx.length-1]*dx;
    s+=`<rect x="${bx1-r}" y="${y0+dy/2-r}" width="${bx2-bx1+2*r}" height="${2*r}" rx="${r}" fill="var(--accent)" opacity="0.55"/>`;
  }
  for(let i=0;i<6;i++){const x=x0+i*dx;
    s+=`<text x="${x}" y="${h-6}" text-anchor="middle" font-size="11" fill="var(--muted)">${STRING_N[i]}</text>`;
    const f=shape[i];
    if(f<0)s+=`<text x="${x}" y="${markerY+5}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--bad)">×</text>`;
    else if(f===0)s+=`<circle cx="${x}" cy="${markerY}" r="5" fill="none" stroke="var(--accent)" stroke-width="2"/>`;
    else{const y=y0+(f-startF)*dy+dy/2;
      s+=`<circle cx="${x}" cy="${y}" r="${r}" fill="var(--accent)"/>`;
      s+=`<text x="${x}" y="${y+3.5}" text-anchor="middle" font-size="${mini?9:10}" font-weight="700" fill="var(--on-accent)">${NOTES[(STRING_PC[i]+f)%12]}</text>`;}
  }
  return s+"</svg>";
}
function keyboardDiagram(name){
  const p=parseChord(name); if(!p)return "";
  const iv=QUAL[p.quality]||QUAL[""];
  const active=new Set(iv.map(i=>(p.root+i)%12));
  const whites=[0,2,4,5,7,9,11], blacks={1:0,3:1,6:3,8:4,10:5};
  const w=340,h=130,ww=w/14;
  let s=`<svg width="100%" viewBox="0 0 ${w} ${h}" role="img" aria-label="Teclado ${esc(name)}" style="max-width:520px;background:var(--panel2);border-radius:12px">`;
  for(let oct=0;oct<2;oct++)whites.forEach((pc,i)=>{
    const x=(oct*7+i)*ww, on=active.has(pc);
    s+=`<rect x="${x+1}" y="8" width="${ww-2}" height="${h-30}" rx="4" fill="${on?"var(--accent)":"#fff"}" stroke="var(--muted)"/>`;
    s+=`<text x="${x+ww/2}" y="${h-8}" text-anchor="middle" font-size="11" fill="var(--ink)">${NOTES[pc]}</text>`;
  });
  for(let oct=0;oct<2;oct++)Object.entries(blacks).forEach(([pc,wi])=>{
    const x=(oct*7+ +wi)*ww+ww*0.68, on=active.has(+pc);
    s+=`<rect x="${x}" y="8" width="${ww*0.64}" height="${(h-30)*0.62}" rx="3" fill="${on?"var(--accent2)":"#3a3a3a"}" stroke="var(--muted)"/>`;
  });
  return s+"</svg>";
}
let instrument="violao";
function renderInstrument(){
  const box=$("instBox"); if(!box||$("tab-instrumentos").classList.contains("hidden"))return;
  const {cur}=segAt(currentPos());
  const disp=cur?displayChord(cur.chord):"C", sound=cur?soundingChord(cur.chord):"C";
  const seq=[...new Set(S.segments.map(sg=>displayChord(sg.chord)))].slice(0,8);
  const cacheKey=[instrument,disp,sound,S.capo,seq.join(","),S.meter,Math.round(S.bpm)].join("|");
  if(renderInstrument._key===cacheKey)return;
  renderInstrument._key=cacheKey;
  if(instrument==="violao"){
    const shape=guitarShape(disp)||[0,0,0,0,0,0];
    const tab=STRING_N.map((n,i)=>{const f=shape[5-i];return n+"|--"+(f<0?"x":f)+"----"+(f<0?"x":f)+"----"+(f<0?"x":f)+"--|"}).join("\n");
    box.innerHTML=`<div class="diagram">${guitarDiagram(disp,false)}<div><h3>${esc(disp)}${S.capo>0?` (soa ${esc(sound)}, capo ${S.capo})`:""}</h3><p class="muted">Formas da música: ${esc(seq.join(" · "))||"—"}</p><pre class="tab">${tab}</pre><p class="muted small">Tablatura gerada do acorde (dedilhado simples), não transcrição da gravação.</p></div></div>`;
  }else if(instrument==="teclado"){
    box.innerHTML=`<h3>${esc(sound)}</h3>${keyboardDiagram(sound)}<p class="muted">Notas: ${chordNotes(sound).join(" · ")}</p>`;
  }else if(instrument==="baixo"){
    const p=parseChord(sound); const root=p?p.root:0;
    const strings=[["G",7],["D",2],["A",9],["E",4]];
    const line=(pc,label)=>strings.map(([n,open])=>{
      let f=((pc-open)%12+12)%12; if(f>12)f-=12;
      return n+"|--"+f+"--------|--";
    }).join("\n");
    box.innerHTML=`<h3>${esc(sound)} — fundamental, quinta e oitava</h3><pre class="tab">Fundamental ${NOTES[root]}\n${line(root)}\nQuinta ${NOTES[(root+7)%12]}\n${line((root+7)%12)}\nOitava ${NOTES[root]}\n${line(root)}</pre><p class="muted small">Linha gerada a partir do acorde.</p>`;
  }else{
    const steps=S.meter===6?12:S.meter*2, sig=S.meter===6?"6/8":S.meter+"/4";
    const row=fn=>Array.from({length:steps},(_,i)=>fn(i)?"x":"-").join(" ");
    box.innerHTML=`<h3>Padrão sugerido ${sig} · ${Math.round(S.bpm)} BPM</h3><pre class="tab">Chimbal | ${row(()=>true)} |\nCaixa   | ${row(i=>i%4===2)} |\nBumbo   | ${row(i=>i%4===0)} |</pre><p class="muted small">Padrão gerado para acompanhar, não é a bateria da gravação.</p>`;
  }
}
document.querySelectorAll(".inst").forEach(b=>b.addEventListener("click",()=>{
  document.querySelectorAll(".inst").forEach(x=>{x.classList.remove("on");x.setAttribute("aria-pressed","false")});
  b.classList.add("on");b.setAttribute("aria-pressed","true"); instrument=b.dataset.inst; renderInstrument();
}));

// ---- Detecção de harmonia principal no navegador ----
function fft(re,im){
  const n=re.length;
  for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
    if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
  for(let len=2;len<=n;len<<=1){
    const ang=-2*Math.PI/len, wr=Math.cos(ang), wi=Math.sin(ang);
    for(let i=0;i<n;i+=len){let cwr=1,cwi=0;
      for(let j=0;j<len/2;j++){
        const ur=re[i+j],ui=im[i+j];
        const vr=re[i+j+len/2]*cwr-im[i+j+len/2]*cwi;
        const vi=re[i+j+len/2]*cwi+im[i+j+len/2]*cwr;
        re[i+j]=ur+vr;im[i+j]=ui+vi;re[i+j+len/2]=ur-vr;im[i+j+len/2]=ui-vi;
        const nwr=cwr*wr-cwi*wi;cwi=cwr*wi+cwi*wr;cwr=nwr;
      }}}
}
async function analyzeAudioBuffer(buf,onProgress){
  const sr=buf.sampleRate, ch=buf.numberOfChannels;
  const len=buf.length, mono=new Float32Array(len);
  for(let c=0;c<ch;c++){const d=buf.getChannelData(c);for(let i=0;i<len;i++)mono[i]+=d[i]/ch}
  const hop=Math.floor(sr*0.25), N=8192;
  const frames=[];
  const win=new Float32Array(N);
  for(let i=0;i<N;i++)win[i]=0.5-0.5*Math.cos(2*Math.PI*i/(N-1));
  let prevMag=null;
  for(let start=0;start+N<len;start+=hop){
    const re=new Float64Array(N), im=new Float64Array(N);
    let energy=0;
    for(let i=0;i<N;i++){const v=mono[start+i]*win[i];re[i]=v;energy+=v*v}
    fft(re,im);
    const chroma=new Float64Array(12), bass=new Float64Array(12);
    let flux=0;
    for(let k=2;k<N/2;k++){
      const f=k*sr/N; if(f<45||f>4200)continue;
      const mag=Math.hypot(re[k],im[k]);
      if(prevMag&&mag>prevMag[k])flux+=mag-prevMag[k];
      const midi=69+12*Math.log2(f/440);
      const pc=((Math.round(midi)%12)+12)%12;
      const w=mag/(1+f/420); // agudo (voz/melodia) pesa menos que a base
      chroma[pc]+=w;
      if(f>=65&&f<260)bass[pc]+=mag/(1+f/300); // sem o bumbo (~55 Hz) no baixo
    }
    prevMag=new Float64Array(N/2);
    for(let k=0;k<N/2;k++)prevMag[k]=Math.hypot(re[k],im[k]);
    // Desconto de harmônicos estilo NNLS: a quinta e a terça acima de uma
    // fundamental forte não devem virar acorde falso.
    const norm=a=>{const m=Math.max(...a,1e-9);return Array.from(a,v=>v/m)};
    const comp=a=>norm(a).map(v=>Math.log1p(9*v)/Math.log(10)); // compressão: terça/quinta não somem atrás da fundamental
    const bassN=comp(bass), chromaN=comp(chroma);
    const corr=new Float64Array(12);
    for(let pc=0;pc<12;pc++){
      // quinta e terça maior são harmônicos naturais da fundamental:
      // desconta pelo cromagrama e pelo baixo, senão Am vira A, Bm vira B.
      corr[pc]=Math.max(0,chromaN[pc]-0.12*chromaN[(pc+5)%12]-0.20*chromaN[(pc+8)%12]
        -0.20*bassN[(pc+8)%12]);
    }
    frames.push({t:start/sr,chroma:norm(corr),bass:bassN,flux,energy:Math.sqrt(energy/N)});
    if(onProgress&&frames.length%40===0){onProgress(start/len);await new Promise(r=>setTimeout(r,0))}
  }
  for(let i=1;i<frames.length-1;i++){
    for(const k of ["chroma","bass"]){
      const a=frames[i-1][k],b=frames[i][k],c=frames[i+1][k];
      frames[i][k]=b.map((v,j)=>[a[j],v,c[j]].sort((x,y)=>x-y)[1]);
    }
  }
  return {frames,duration:len/sr};
}
const KRUM_MAJOR=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const KRUM_MINOR=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
function estimateKey(frames){
  const avg=new Array(12).fill(0);
  frames.forEach(f=>f.chroma.forEach((v,i)=>avg[i]+=v));
  let best={score:-1e9,pc:0,minor:false};
  for(let pc=0;pc<12;pc++)for(const minor of [false,true]){
    const prof=minor?KRUM_MINOR:KRUM_MAJOR; let sc=0;
    for(let i=0;i<12;i++)sc+=avg[(pc+i)%12]*prof[i];
    if(sc>best.score)best={score:sc,pc,minor};
  }
  return best;
}
function estimateBpm(frames){
  const env=frames.map(f=>Math.sqrt(Math.max(0,f.flux))); // comprime bumbo x caixa
  const mean=env.reduce((a,b)=>a+b,0)/Math.max(1,env.length);
  let best={bpm:120,score:-1}; const scores={};
  for(let bpm=55;bpm<=180;bpm++){
    const lagF=(60/bpm)/0.25; if(lagF<1)continue;
    const lag=Math.floor(lagF), frac=lagF-lag;
    let sc=0,n=0;
    for(let i=lag+1;i<env.length;i++){
      const prev=env[i-lag]*(1-frac)+env[i-lag-1]*frac; // lag fracionário: 68 não finge ser 60
      sc+=env[i]*prev;n++}
    sc/=Math.max(1,n);
    sc*=Math.exp(-Math.pow(Math.log2(bpm/108)/0.45,2)); // prior em oitavas: evita metade do andamento
    scores[bpm]=sc;
    if(sc>best.score)best={bpm,score:sc};
  }
  // andamento pela metade é o erro clássico: se o dobro pontua perto, é o dobro
  if(best.bpm<85&&scores[best.bpm*2]>0.45*best.score)return best.bpm*2;
  return best.bpm;
}
function chordVocabulary(level){
  const quals=level==="detalhado"?["","m","7","maj7","m7","sus4","dim"]:level==="equilibrado"?["","m","7","m7"]:["","m"];
  const out=[];
  for(let r=0;r<12;r++)for(const q of quals)out.push({root:r,quality:q,name:chordName(r,q)});
  return out;
}
function keyAt(frames,i,forced){
  if(forced)return forced;
  const W=8; // ~3,5 s para cada lado: tom por trecho, acompanha modulação (ex.: G -> A)
  const a=Math.max(0,i-W),b=Math.min(frames.length,i+W);
  return estimateKey(frames.slice(a,b));
}
const DEGREE_QUALITY={ // grau -> qualidade esperada na base
  major:{0:"",2:"m",4:"m",5:"",7:"",9:"m",11:"m"},
  minor:{0:"m",2:"m",3:"",5:"m",7:"",8:"",10:""}};
function decodeChords(frames,level,forcedKey,bpm,offset,meter){
  if(!frames.length)return{segments:[],key:estimateKey(frames),confidence:0};
  const key=forcedKey||estimateKey(frames);
  const vocab=chordVocabulary(level);
  const transPenalty=level==="base"?2.4:level==="equilibrado"?1.6:1.0;
  // Decisão por tempo (beat), não por frame solto: média do cromagrama
  // dentro de cada tempo, troca preferindo início de compasso.
  const bd=bpm?60/bpm:0.5, off=offset||0, mt=meter||4;
  const lastT=frames[frames.length-1].t+0.25;
  const nBeats=Math.max(1,Math.ceil((lastT-off)/bd));
  const beats=[];
  for(let b=0;b<nBeats;b++){
    const t0=off+b*bd,t1=t0+bd;
    const inBeat=frames.filter(f=>f.t>=t0-0.13&&f.t<t1-0.13);
    const use=inBeat.length?inBeat:[frames[Math.min(frames.length-1,Math.max(0,Math.round((t0)/0.25)))]];
    const chroma=new Array(12).fill(0),bass=new Array(12).fill(0);
    use.forEach(f=>{f.chroma.forEach((v,i)=>chroma[i]+=v/use.length);f.bass.forEach((v,i)=>bass[i]+=v/use.length)});
    beats.push({t:Math.max(0,t0),chroma,bass,bar:b%mt===0,strong:b%2===0});
  }
  const emit=beats.map((bt,bi)=>{
    const lk=keyAt(frames,Math.min(frames.length-1,Math.round(bt.t/0.25)),forcedKey);
    const scale=lk.minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
    const diatonic=new Set(scale.map(i=>(lk.pc+i)%12));
    const mainRoots=new Set([0,5,7,9,2].map(i=>(lk.pc+i)%12));
    const degQ=lk.minor?DEGREE_QUALITY.minor:DEGREE_QUALITY.major;
    return vocab.map(v=>{
      const iv=QUAL[v.quality]||QUAL[""];
      let sc=0;
      iv.forEach((i,idx)=>{sc+=bt.chroma[(v.root+i)%12]*(idx===0?1.3:idx===1?1.35:1)}); // terça decide maior/menor
      for(let pc=0;pc<12;pc++)if(!iv.some(i=>(v.root+i)%12===pc))sc-=0.30*bt.chroma[pc];
      sc+=2.4*bt.bass[v.root];                       // baixo manda na fundamental
      const deg=((v.root-lk.pc)%12+12)%12;
      if(mainRoots.has(v.root))sc+=0.5;
      else if(diatonic.has(v.root))sc-=0.4;
      else sc-=0.85;
      // Qualidade esperada do grau: em G, Am/Bm são menores; em A, Bm é ii.
      if(deg in degQ){
        const wantMinor=degQ[deg]==="m", isMinor=/^m(?!aj)/.test(v.quality);
        sc+=wantMinor===isMinor?(level==="base"?0.85:0.45):(level==="base"?-0.85:-0.4);
      }
      if(v.quality&&level==="base")sc-=2;
      return sc;
    });
  });
  // Viterbi por tempo: contexto nos dois sentidos; mudar no meio do
  // compasso custa mais que mudar no tempo 1.
  const T=beats.length,V=vocab.length;
  let dp=emit[0].slice(); const back=[];
  for(let t=1;t<T;t++){
    const ndp=new Array(V), bk=new Array(V);
    let bestPrev=0; for(let v=1;v<V;v++)if(dp[v]>dp[bestPrev])bestPrev=v;
    const pen=transPenalty*(beats[t].bar?0.75:beats[t].strong?1.15:1.7);
    for(let v=0;v<V;v++){
      const stay=dp[v], change=dp[bestPrev]-pen;
      if(stay>=change){ndp[v]=stay+emit[t][v];bk[v]=v}
      else{ndp[v]=change+emit[t][v];bk[v]=bestPrev}
    }
    back.push(bk); dp=ndp;
  }
  let last=0; for(let v=1;v<V;v++)if(dp[v]>dp[last])last=v;
  const path=[last];
  for(let t=T-1;t>=1;t--){last=back[t-1][last];path.unshift(last)}
  // Confiança: margem média entre o acorde escolhido e o melhor rival.
  let margin=0;
  path.forEach((v,t)=>{const sorted=emit[t].slice().sort((a,b)=>b-a);margin+=sorted[0]-sorted[1]});
  const confidence=T?Math.max(0,Math.min(1,(margin/T)/1.6)):0;
  const raw=[];
  path.forEach((v,i)=>{
    const name=vocab[v].name;
    if(raw.length&&raw[raw.length-1].chord===name)raw[raw.length-1].end=beats[i].t+bd;
    else raw.push({start:beats[i].t,end:beats[i].t+bd,chord:name});
  });
  const minDur=level==="base"?bd*1.5:bd*0.9;
  let segs=raw;
  for(let pass=0;pass<3;pass++){
    const out=[];
    for(const sg of segs){
      if(sg.end-sg.start<minDur&&out.length&&pass<2){out[out.length-1].end=sg.end;continue}
      if(out.length&&out[out.length-1].chord===sg.chord)out[out.length-1].end=sg.end;
      else out.push({...sg});
    }
    segs=out;
  }
  if(segs.length)segs[0].start=0;
  return {segments:segs.map(sg=>({start:sg.start,chord:sg.chord})),key,confidence};
}
function estimateOffset(frames,bpm,meter){
  // Fase do tempo 1 do compasso: ataques (fluxo) concentram nos tempos e
  // mais ainda no tempo 1; a troca de baixo também marca o compasso.
  // Testa a fase dentro do tempo E qual tempo é o 1 (0..meter-1).
  const bd=60/bpm, mt=meter||4;
  let best={off:0,score:-1e9};
  for(let phase=0;phase<bd;phase+=0.05){
    for(let barShift=0;barShift<mt;barShift++){
      const off=phase+barShift*bd; let sc=0;
      for(let i=0;i<frames.length;i++){
        const f=frames[i];
        const beatIdx=Math.round((f.t-off)/bd);
        const ph=Math.abs(f.t-(off+beatIdx*bd));
        if(ph>0.13)continue;
        const inBar=((beatIdx%mt)+mt)%mt;
        sc+=f.flux*(inBar===0?2.2:inBar%2===0?1.2:0.7);
        if(inBar===0&&i>0){
          // baixo trocou no tempo 1: sinal forte de compasso novo
          let d=0;for(let pc=0;pc<12;pc++)d+=Math.abs(f.bass[pc]-frames[i-1].bass[pc]);
          sc+=d*0.35*Math.sqrt(Math.max(0,f.flux));
        }
      }
      if(sc>best.score)best={off,score:sc};
    }
  }
  // offset pode passar de um compasso; normaliza para dentro do 1º compasso
  let off=best.off%(bd*mt);
  return Math.round(off*20)/20;
}
// Arquitetura pronta para um modelo neural (BTC) no navegador:
// um futuro reconhecedor recebe {frames} e devolve o mesmo formato de
// decodeChords ({segments,key,confidence}). Não entrou ainda porque os
// pesos publicados do BTC têm licença restrita a uso não comercial e
// baixar código/pesos de terceiros sem revisão não é aceitável aqui.
const CHORD_ENGINE={name:"base+referência",decode:decodeChords};
function snapToBeats(segments,bpm,offset,meter){
  const bd=60/bpm;
  const out=[];
  for(const sg of segments){
    let beat=Math.round((sg.start-offset)/bd);
    // Troca de acorde base prefere tempo 1, depois tempo forte (3 em 4/4):
    // em tempo fraco, encosta no tempo forte mais perto (sem pular compasso).
    if(beat>0){
      const inBar=((beat%meter)+meter)%meter;
      if(inBar!==0&&inBar%2!==0){
        const down=beat-inBar, up=down+meter;
        beat=(beat-down<=up-beat)?down:up;
        if(meter===4&&beat-down===2)beat=down+2; // meio compasso é troca comum
      }
    }
    const start=Math.max(0,offset+beat*bd);
    if(out.length&&out[out.length-1].chord===sg.chord)continue;
    if(out.length&&start<=out[out.length-1].start)continue;
    out.push({start,chord:sg.chord});
  }
  if(out.length)out[0].start=0;
  return out;
}
async function analyzeAndShow(buf,title,source){
  if(buf.duration>900)throw new Error("áudio longo demais (máx. 15 min)");
  $("analysisBox").classList.remove("hidden");
  $("analysisText").textContent="Ouvindo a harmonia principal…";
  try{
  const {frames,duration}=await analyzeAudioBuffer(buf,p=>{
    $("analysisBar").style.transform="scaleX("+p+")";
  });
  const rms=frames.length?frames.reduce((a,f)=>a+f.energy,0)/frames.length:0;
  if(frames.length<8||rms<0.004)throw new Error("áudio curto ou silencioso demais para cifrar");
  S.rawFrames=frames;
  const bpm=S.bpmManual?S.bpm:estimateBpm(frames);
  const offset=S.bpmManual?S.offset:estimateOffset(frames,bpm,S.meter);
  const forced=$("keySel").value?{pc:+$("keySel").value.split(":")[0],minor:$("keySel").value.endsWith("m")}:null;
  const classic=CHORD_ENGINE.decode(frames,S.level,forced,bpm,offset,S.meter);
  let segments=classic.segments,key=classic.key,confidence=classic.confidence;
  S.classicSegments=snapToBeats(classic.segments,bpm,offset,S.meter);
  S.cremaSegments=null;S.motorUsed="clássico";
  if(cremaMotor()==="crema"){
    try{
      const cr=await cremaAnalyze(buf,msg=>{$("analysisText").textContent=msg});
      if(cr.segments.length){
        S.cremaSegments=fuseMotors(classic.segments,cr.segments,frames,bpm,offset,S.meter,key);
        segments=S.cremaSegments;confidence=cr.confidence;S.motorUsed="CREMA (neural) + clássico";
      }
    }catch(e){
      toast("CREMA não rodou nesta música; usei o clássico só nela");
      setStatus("O CREMA continua selecionado, mas não rodou nesta música ("+(e&&e.message||e)+"); a cifra abaixo é do detector clássico, só nesta análise.");
    }
  }
  const snapped=snapToBeats(segments,bpm,offset,S.meter);
  S.detectedSegments=snapped; S.detectConfidence=confidence;
  setSong({title:title||S.title||"Música analisada",source,duration,bpm,offset,
    segments:snapped,keyPc:key.pc,keyMinor:key.minor,refSource:""});
  const confTxt=confidence>=0.55?"confiança boa":confidence>=0.3?"confiança média — confira as trocas":"confiança baixa — banda cheia confunde a detecção; a referência ajuda";
  setStatus("Cifra detectada ("+S.motorUsed+", "+confTxt+"). Buscando a cifra de referência para comparar e ajustar…");
  toast("Análise pronta");
  // Híbrido: nome do arquivo/título -> referência -> alinhar aos tempos.
  const query=cleanSongQuery(title||S.title||"");
  if(query)hybridReference(query).catch(()=>{});
  else setStatus("Cifra detectada da harmonia principal ("+confTxt+"). Toque num acorde da grade para corrigir.");
  }finally{$("analysisBox").classList.add("hidden");$("analysisBar").style.transform="scaleX(0)"}
}
function cleanSongQuery(name){
  const q=String(name).replace(/\.[a-z0-9]{2,4}$/i,"")
    .replace(/^\s*\d{1,3}\s*[-._)]\s*/,"").replace(/[_]+/g," ")
    .replace(/\((official|video|clipe|áudio|audio|lyric|ao vivo|live)[^)]*\)/gi,"")
    .replace(/\b(ac[úu]stico|acstico|ao vivo|live|official|video|clipe|lyric|remaster(ed)?)\b/gi,"")
    .replace(/\s+/g," ").trim();
  return q.length>=4&&/[a-zà-ÿ]/i.test(q)?q:"";
}
function reapplyLevel(){
  if(cremaMotor()==="crema"&&S.cremaSegments){
    S.detectedSegments=S.cremaSegments;S.motorUsed="CREMA (neural) + clássico";
    setSong({segments:S.cremaSegments,refSource:""},true);renderRefChips();
    setStatus("Motor neural (CREMA) fundido com o clássico, só a base. Troque para Clássico no menu para comparar.");
    return;
  }
  if(cremaMotor()!=="crema"&&S.classicSegments&&S.motorUsed!=="clássico"){
    S.detectedSegments=S.classicSegments;S.motorUsed="clássico";
    setSong({segments:S.classicSegments,refSource:""},true);renderRefChips();
    setStatus("Detector clássico. O CREMA fica no menu lateral / Palco para comparar.");
    return;
  }
  if(!S.rawFrames)return;
  const forced=$("keySel").value?{pc:+$("keySel").value.split(":")[0],minor:$("keySel").value.endsWith("m")}:null;
  const {segments,key,confidence}=CHORD_ENGINE.decode(S.rawFrames,S.level,forced,S.bpm,S.offset,S.meter);
  S.detectedSegments=snapToBeats(segments,S.bpm,S.offset,S.meter);S.detectConfidence=confidence;
  setSong({segments:S.detectedSegments,keyPc:key.pc,keyMinor:key.minor,refSource:""},true);renderRefChips();
}


// ---- Motor neural CREMA (opcional, desligado por padrão) ----
// Modelo oficial bmcfee/crema (BSD 2-Clause), pesos convertidos por nós
// para ONNX; runtime ONNX Runtime Web (MIT). Baixa uma vez (~13 MB),
// fica guardado no aparelho e a análise roda aqui, sem enviar o áudio.
const CREMA_VOCAB=["A#:7", "A#:aug", "A#:dim", "A#:dim7", "A#:hdim7", "A#:maj", "A#:maj6", "A#:maj7", "A#:min", "A#:min6", "A#:min7", "A#:minmaj7", "A#:sus2", "A#:sus4", "A:7", "A:aug", "A:dim", "A:dim7", "A:hdim7", "A:maj", "A:maj6", "A:maj7", "A:min", "A:min6", "A:min7", "A:minmaj7", "A:sus2", "A:sus4", "B:7", "B:aug", "B:dim", "B:dim7", "B:hdim7", "B:maj", "B:maj6", "B:maj7", "B:min", "B:min6", "B:min7", "B:minmaj7", "B:sus2", "B:sus4", "C#:7", "C#:aug", "C#:dim", "C#:dim7", "C#:hdim7", "C#:maj", "C#:maj6", "C#:maj7", "C#:min", "C#:min6", "C#:min7", "C#:minmaj7", "C#:sus2", "C#:sus4", "C:7", "C:aug", "C:dim", "C:dim7", "C:hdim7", "C:maj", "C:maj6", "C:maj7", "C:min", "C:min6", "C:min7", "C:minmaj7", "C:sus2", "C:sus4", "D#:7", "D#:aug", "D#:dim", "D#:dim7", "D#:hdim7", "D#:maj", "D#:maj6", "D#:maj7", "D#:min", "D#:min6", "D#:min7", "D#:minmaj7", "D#:sus2", "D#:sus4", "D:7", "D:aug", "D:dim", "D:dim7", "D:hdim7", "D:maj", "D:maj6", "D:maj7", "D:min", "D:min6", "D:min7", "D:minmaj7", "D:sus2", "D:sus4", "E:7", "E:aug", "E:dim", "E:dim7", "E:hdim7", "E:maj", "E:maj6", "E:maj7", "E:min", "E:min6", "E:min7", "E:minmaj7", "E:sus2", "E:sus4", "F#:7", "F#:aug", "F#:dim", "F#:dim7", "F#:hdim7", "F#:maj", "F#:maj6", "F#:maj7", "F#:min", "F#:min6", "F#:min7", "F#:minmaj7", "F#:sus2", "F#:sus4", "F:7", "F:aug", "F:dim", "F:dim7", "F:hdim7", "F:maj", "F:maj6", "F:maj7", "F:min", "F:min6", "F:min7", "F:minmaj7", "F:sus2", "F:sus4", "G#:7", "G#:aug", "G#:dim", "G#:dim7", "G#:hdim7", "G#:maj", "G#:maj6", "G#:maj7", "G#:min", "G#:min6", "G#:min7", "G#:minmaj7", "G#:sus2", "G#:sus4", "G:7", "G:aug", "G:dim", "G:dim7", "G:hdim7", "G:maj", "G:maj6", "G:maj7", "G:min", "G:min6", "G:min7", "G:minmaj7", "G:sus2", "G:sus4", "N", "X"];
let cremaSession=null,cremaLoading=null;
let motorPref=null;
function cremaMotor(){
  if(motorPref)return motorPref;
  try{motorPref=localStorage.getItem("cifras-motor")==="crema"?"crema":"classico"}catch(e){motorPref="classico"}
  return motorPref;
}
async function cremaFetchCached(url,onProgress){
  const cache=await caches.open("crema-v1");
  let resp=await cache.match(url);
  if(!resp){
    resp=await fetch(url);
    if(!resp.ok)throw new Error("download falhou ("+resp.status+")");
    const total=+resp.headers.get("content-length")||0;
    const reader=resp.body.getReader();const chunks=[];let got=0;
    for(;;){const{done,value}=await reader.read();if(done)break;chunks.push(value);got+=value.length;
      if(onProgress&&total)onProgress(got/total);}
    const buf=new Uint8Array(got);let off=0;for(const c of chunks){buf.set(c,off);off+=c.length}
    resp=new Response(buf,{headers:{"Content-Type":resp.headers.get("content-type")||"application/octet-stream"}});
    await cache.put(url,resp.clone());
  }
  return resp;
}
async function loadCrema(onStatus){
  if(cremaSession)return cremaSession;
  if(cremaLoading)return cremaLoading;
  cremaLoading=(async()=>{
    const CDN="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
    const files=[[CDN+"ort.wasm.min.js","runtime"],[CDN+"ort-wasm-simd-threaded.mjs","runtime"],[CDN+"ort-wasm-simd-threaded.wasm","runtime"],["crema/crema.onnx","modelo CREMA"]];
    const bufs={};
    for(let i=0;i<files.length;i++){
      const[url,label]=files[i];
      if(onStatus)onStatus("Baixando "+label+" ("+(i+1)+"/"+files.length+")…");
      const resp=await cremaFetchCached(url,p=>{if(onStatus)onStatus("Baixando "+label+": "+Math.round(p*100)+"%")});
      bufs[url]=await resp.arrayBuffer();
    }
    if(!window.ort){
      const blob=new Blob([bufs[CDN+"ort.wasm.min.js"]],{type:"text/javascript"});
      await new Promise((res,rej)=>{const sc=document.createElement("script");
        sc.src=URL.createObjectURL(blob);sc.onload=res;sc.onerror=()=>rej(new Error("runtime não carregou"));
        document.head.appendChild(sc)});
    }
    ort.env.wasm.numThreads=1; // sem WebGPU/threads: seguro no Poco e afins
    ort.env.wasm.wasmPaths={wasm:URL.createObjectURL(new Blob([bufs[CDN+"ort-wasm-simd-threaded.wasm"]],{type:"application/wasm"})),mjs:URL.createObjectURL(new Blob([bufs[CDN+"ort-wasm-simd-threaded.mjs"]],{type:"text/javascript"}))};
    cremaSession=await ort.InferenceSession.create(bufs["crema/crema.onnx"],{executionProviders:["wasm"]});
    return cremaSession;
  })();
  try{return await cremaLoading}catch(e){cremaLoading=null;throw e}
}
async function hcqtFeatures(buf,onProgress){
  // HCQT igual ao do CREMA: 44100 Hz, hop 4096, 216 bins (36/oitava, C1),
  // harmônicos 1 e 2, magnitude em dB com referência no máximo de cada canal.
  const sr0=buf.sampleRate,ch=buf.numberOfChannels,len=buf.length;
  const mono=new Float32Array(len);
  for(let c=0;c<ch;c++){const d=buf.getChannelData(c);for(let i=0;i<len;i++)mono[i]+=d[i]/ch}
  const SR=44100,ratio=sr0/SR,nOut=Math.floor(len/ratio),y=new Float32Array(nOut);
  for(let i=0;i<nOut;i++){const p=i*ratio,j=Math.floor(p),f=p-j;
    y[i]=mono[j]*(1-f)+(mono[Math.min(len-1,j+1)]||0)*f}
  const HOP=4096,N=16384,nFrames=Math.max(1,Math.round(nOut/HOP));
  const win=new Float32Array(N);
  for(let i=0;i<N;i++)win[i]=0.5-0.5*Math.cos(2*Math.PI*i/(N-1));
  const FMIN=32.70319566257483,binF=[];
  for(let j=0;j<216;j++)binF.push(FMIN*Math.pow(2,j/36));
  const ranges=binF.map(f0=>[0,0]); // preenchido por harmônico abaixo
  const mags=[new Float32Array(nFrames*216),new Float32Array(nFrames*216)];
  const re=new Float64Array(N),im=new Float64Array(N);
  for(let i=0;i<nFrames;i++){
    const c=i*HOP;re.fill(0);im.fill(0);
    const a=Math.max(0,c-N/2),b=Math.min(nOut,c+N/2);
    for(let k=a;k<b;k++)re[k-(c-N/2)]=y[k]*win[k-(c-N/2)];
    fft(re,im);
    for(let h=0;h<2;h++){
      const mult=h+1;
      for(let j=0;j<216;j++){
        const f0=binF[j]*mult;
        let k0=Math.floor(f0*Math.pow(2,-1/72)*N/SR),k1=Math.ceil(f0*Math.pow(2,1/72)*N/SR);
        k0=Math.max(1,k0);k1=Math.min(N/2,Math.max(k1,k0+1));
        let mx=0;
        for(let k=k0;k<k1;k++){const m=Math.hypot(re[k],im[k]);if(m>mx)mx=m}
        mags[h][i*216+j]=mx;
      }
    }
    if(onProgress&&i%60===0){onProgress(i/nFrames);await new Promise(r=>setTimeout(r,0))}
  }
  const out=new Float32Array(nFrames*216*2);
  for(let h=0;h<2;h++){
    let ref=0;for(const v of mags[h])if(v>ref)ref=v;ref=ref||1;
    for(let i=0;i<nFrames*216;i++){
      const db=20*Math.log10(Math.max(mags[h][i],1e-10)/ref);
      const fr=Math.floor(i/216),bn=i%216;
      out[(fr*216+bn)*2+h]=Math.max(db,-80);
    }
  }
  return {data:out,nFrames};
}
function triadOf(name){
  // Regra do Seik, também no neural: "Só a base" — tríade maior/menor,
  // sem 7ª/extensão virando acorde da grade (F#m7 vira F#m, C9 vira C).
  const p=parseChord(name); if(!p)return name;
  if(S.level==="detalhado")return name;
  const minor=/^m(?!aj)/.test(p.quality)||p.quality==="dim"||p.quality==="dim7"||p.quality==="m7b5";
  if(S.level==="equilibrado"&&(p.quality==="7"||p.quality==="m7"))return chordName(p.root,p.quality);
  return chordName(p.root,minor?"m":"");
}
function fuseMotors(classicSegs,cremaSegs,frames,bpm,offset,meter,key){
  // Fusão CREMA × clássico por tempo: voto ponderado dos dois motores,
  // com o baixo e o tom do trecho desempatando. A melodia (F#m7/Em7 sobre
  // base G–C) não sequestra a raiz porque o clássico ouve o baixo e o
  // CREMA entra já colapsado para tríade.
  const bd=60/bpm, mt=meter||4, off=offset||0;
  const dur=frames.length?frames[frames.length-1].t+0.25:0;
  const nBeats=Math.max(1,Math.ceil((dur-off)/bd));
  const at=(segs,t)=>{let cur=null;for(const sg of segs){if(sg.start<=t+0.01)cur=sg;else break}return cur?cur.chord:null};
  const vocab=[];for(let r=0;r<12;r++){vocab.push(chordName(r,""));vocab.push(chordName(r,"m"))}
  const emit=[];
  for(let b=0;b<nBeats;b++){
    const t=off+b*bd;
    const cl=at(classicSegs,t), cr=at(cremaSegs,t);
    const fi=Math.min(frames.length-1,Math.max(0,Math.round(t/0.25)));
    const bass=frames[fi]?frames[fi].bass:[];
    const lk=keyAt(frames,fi,null);
    const scale=lk.minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
    const diatonic=new Set(scale.map(i=>(lk.pc+i)%12));
    emit.push(vocab.map(name=>{
      const p=parseChord(name); let sc=0;
      if(cl&&triadOf(cl)===name)sc+=2.0;          // clássico: baixo manda
      if(cr&&triadOf(cr)===name)sc+=1.7;          // CREMA colapsado
      if(cl&&cr&&triadOf(cl)===triadOf(cr)&&triadOf(cl)===name)sc+=0.8; // concordância
      sc+=1.5*(bass[p.root]||0);
      if(diatonic.has(p.root))sc+=0.35; else sc-=0.7;
      return sc;
    }));
  }
  const V=vocab.length; let dp=emit[0].slice(); const back=[];
  for(let t=1;t<nBeats;t++){
    const ndp=new Array(V),bk=new Array(V);
    let bestPrev=0;for(let v=1;v<V;v++)if(dp[v]>dp[bestPrev])bestPrev=v;
    const inBar=t%mt;
    const pen=2.6*(inBar===0?0.7:inBar%2===0?1.1:1.8); // troca prefere tempo 1
    for(let v=0;v<V;v++){
      if(dp[v]>=dp[bestPrev]-pen){ndp[v]=dp[v]+emit[t][v];bk[v]=v}
      else{ndp[v]=dp[bestPrev]-pen+emit[t][v];bk[v]=bestPrev}
    }
    back.push(bk);dp=ndp;
  }
  let last=0;for(let v=1;v<V;v++)if(dp[v]>dp[last])last=v;
  const path=[last];
  for(let t=nBeats-1;t>=1;t--){last=back[t-1][last];path.unshift(last)}
  const segs=[];
  path.forEach((v,i)=>{
    const name=vocab[v],start=Math.max(0,off+i*bd);
    if(segs.length&&segs[segs.length-1].chord===name)return;
    segs.push({start:i===0?0:start,chord:name});
  });
  return segs;
}
function cremaChordName(tag){
  if(tag==="N"||tag==="X")return null;
  const[root,qual]=tag.split(":");
  const pc=NOTE_PC[root];if(pc==null)return null;
  const q={"maj":"","min":"m","7":"7","maj7":"maj7","min7":"m7","hdim7":"m7b5",
    "dim":"dim","dim7":"dim7","aug":"aug","sus2":"sus2","sus4":"sus4",
    "maj6":"6","min6":"m6","minmaj7":"mmaj7"}[qual];
  return q==null?null:chordName(pc,q);
}
async function cremaAnalyze(buf,onProgress){
  const sess=await loadCrema(onProgress);
  if(onProgress)onProgress("Ouvindo com o CREMA…");
  const{data,nFrames}=await hcqtFeatures(buf,p=>{if(onProgress)onProgress("Ouvindo com o CREMA: "+Math.round(p*100)+"%")});
  const tensor=new ort.Tensor("float32",data,[1,nFrames,216,2]);
  const out=await sess.run({hcqt:tensor});
  const tag=out.tag.data,V=170,frameDur=4096/44100;
  // Viterbi leve: probabilidade do modelo + custo de troca (suaviza piscadas)
  const logp=new Float64Array(nFrames*V);
  for(let i=0;i<nFrames*V;i++)logp[i]=Math.log(Math.max(tag[i],1e-6));
  const PEN=1.6;let dp=new Float64Array(V),back=[];
  for(let v=0;v<V;v++)dp[v]=logp[v];
  for(let t=1;t<nFrames;t++){
    let best=0;for(let v=1;v<V;v++)if(dp[v]>dp[best])best=v;
    const ndp=new Float64Array(V),bk=new Int16Array(V);
    for(let v=0;v<V;v++){
      if(dp[v]>=dp[best]-PEN){ndp[v]=dp[v]+logp[t*V+v];bk[v]=v}
      else{ndp[v]=dp[best]-PEN+logp[t*V+v];bk[v]=best}
    }
    back.push(bk);dp=ndp;
  }
  let last=0;for(let v=1;v<V;v++)if(dp[v]>dp[last])last=v;
  const path=[last];
  for(let t=nFrames-1;t>=1;t--){last=back[t-1][last];path.unshift(last)}
  let conf=0;path.forEach((v,t)=>conf+=tag[t*V+v]);conf/=Math.max(1,nFrames);
  const raw=[];let prev=null;
  path.forEach((v,t)=>{
    const name=cremaChordName(CREMA_VOCAB[v])||prev;
    if(!name)return;
    if(raw.length&&raw[raw.length-1].chord===name)raw[raw.length-1].end=(t+1)*frameDur;
    else raw.push({start:t*frameDur,end:(t+1)*frameDur,chord:name});
    prev=name;
  });
  const segs=[];
  for(const sg of raw){
    if(sg.end-sg.start<0.35&&segs.length){segs[segs.length-1].end=sg.end;continue}
    if(segs.length&&segs[segs.length-1].chord===sg.chord)segs[segs.length-1].end=sg.end;
    else segs.push({...sg});
  }
  if(segs.length)segs[0].start=0;
  const triads=[];
  for(const sg of segs){
    const name=triadOf(sg.chord);
    if(triads.length&&triads[triads.length-1].chord===name)triads[triads.length-1].end=sg.end;
    else triads.push({start:sg.start,end:sg.end,chord:name});
  }
  return {segments:triads.map(sg=>({start:sg.start,chord:sg.chord})),confidence:conf};
}

// ---- YouTube + referência ----
function ytId(url){
  const m=String(url).match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return m?m[1]:null;
}
let ytApiPromise=null;
function loadYtApi(){
  if(window.YT&&window.YT.Player)return Promise.resolve();
  if(ytApiPromise)return ytApiPromise;
  ytApiPromise=new Promise((res,rej)=>{
    const prev=window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady=()=>{if(prev)prev();res()};
    const s=document.createElement("script");s.src="https://www.youtube.com/iframe_api";
    s.onerror=()=>{ytApiPromise=null;rej(new Error("api"))};
    document.head.appendChild(s);
    setTimeout(()=>{if(!(window.YT&&window.YT.Player)){ytApiPromise=null;rej(new Error("timeout"))}},6000);
  });
  return ytApiPromise;
}
async function showVideo(id,title){
  if(!/^[A-Za-z0-9_-]{6,20}$/.test(id||""))return;
  S.videoId=id;
  $("openYt").href="https://www.youtube.com/watch?v="+id;
  $("openYt").classList.remove("hidden");
  $("videoTitle").textContent=title||"";
  const box=$("videoBox");
  box.innerHTML=`<img alt="Miniatura do vídeo" src="https://i.ytimg.com/vi/${id}/hqdefault.jpg">
    <button class="playbig" id="ytPlay" type="button"><span class="circ">▶</span><span>Tocar o vídeo</span></button>`;
  $("ytPlay").addEventListener("click",async()=>{
    box.innerHTML=`<div id="ytFrame" style="width:100%;height:100%"></div>`;
    ytReady=false;
    await loadYtApi();
    let failed=false;
    const watchdog=setTimeout(()=>{
      if(!ytReady&&!failed){failed=true;
        box.innerHTML=`<img alt="Miniatura do vídeo" src="https://i.ytimg.com/vi/${id}/hqdefault.jpg">
        <div class="playbig"><span>Aqui dentro o YouTube não tocou.</span>
        <span class="row"><a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener"><button type="button">Abrir em nova guia</button></a>
        <button type="button" id="capRetry">Ouvir e cifrar</button></span></div>`;
        const b=$("capRetry"); if(b)b.addEventListener("click",()=>captureTab());
      }
    },8000);
    try{
      ytPlayer=new YT.Player("ytFrame",{
        videoId:id,host:"https://www.youtube-nocookie.com",
        playerVars:{enablejsapi:1,playsinline:1,rel:0,autoplay:1},
        events:{
          onReady:e=>{ytReady=true;clearTimeout(watchdog);
            const d=e.target.getDuration();
            if(d>0&&Math.abs(d-S.duration)>1){S.duration=d;
              if(S.refChords&&S.refChords.length)S.segments=distributeReference(S.refChords,d,S.bpm);
              renderGrid()}
            e.target.playVideo(); startClock();},
          onStateChange:e=>{
            if(e.data===YT.PlayerState.PLAYING)startClock();
            if(e.data===YT.PlayerState.PAUSED)pauseClock();
            if(e.data===YT.PlayerState.ENDED){pauseClock();playlistNext()}
          },
          onError:()=>{clearTimeout(watchdog);ytReady=false;
            setStatus("Este vídeo não permite tocar fora do YouTube. Abra em nova guia ou use Ouvir e cifrar / enviar arquivo.");}
        }});
    }catch(e){clearTimeout(watchdog);setStatus("Não consegui abrir o player aqui. Abra o vídeo em nova guia.")}
  });
}
async function api(path){
  const r=await fetch(path,{headers:{"Accept":"application/json"},signal:AbortSignal.timeout(20000)});
  if(!(r.headers.get("content-type")||"").includes("json"))
    throw new Error("servidor de busca fora do ar (respondeu página em vez de dados)");
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(data.error||("Erro "+r.status));
  return data;
}
function distributeReference(chords,duration,bpm){
  const clean=chords.map(c=>String(c).trim()).filter(c=>parseChord(c));
  if(!clean.length)return[];
  const dur=duration>20?duration:Math.max(60,clean.length*(60/bpm)*2);
  const each=dur/clean.length;
  const segs=[];
  clean.forEach((c,i)=>{
    if(segs.length&&segs[segs.length-1].chord===c)return;
    segs.push({start:i*each,chord:c});
  });
  return segs;
}
function chordRootMinor(name){
  const p=parseChord(name); if(!p)return null;
  return {root:p.root,minor:/^m(?!aj)/.test(p.quality)};
}
function alignReference(refChords,detected,duration,bpm,offset,meter){
  // Alinha a progressão de referência aos compassos do áudio detectado:
  // cada acorde da referência ocupa 1+ compassos (ou meio compasso se a
  // referência for mais densa que a grade), preferindo compassos onde a
  // detecção ouviu a mesma fundamental. Devolve também a concordância.
  const clean=[];
  for(const c of refChords||[]){
    const name=simplifyChord(String(c).trim(),2);
    if(!parseChord(name))continue;
    if(clean.length&&clean[clean.length-1]===name)continue;
    clean.push(name);
  }
  if(!clean.length||!detected||!detected.length)return null;
  const bd=60/(bpm||120), barDur=bd*(meter||4), off=offset||0;
  const nBars=Math.max(1,Math.floor(((duration||0)-off)/barDur));
  const slotsPerBar=clean.length>nBars?2:1;
  const nSlots=nBars*slotsPerBar, slotDur=barDur/slotsPerBar;
  if(clean.length>nSlots*2)return null;
  const detAt=t=>{let cur=null;for(const sg of detected){if(sg.start<=t+0.01)cur=sg;else break}return cur?chordRootMinor(cur.chord):null};
  const slotDet=[];for(let j=0;j<nSlots;j++)slotDet.push(detAt(off+(j+0.5)*slotDur));
  const match=(ref,det)=>{
    if(!det)return 0;
    if(ref.root===det.root)return ref.minor===det.minor?2:1.2;
    if((ref.root+3)%12===det.root||(det.root+3)%12===ref.root)return 0.4; // relativa maior/menor
    return -1;
  };
  // DP: acorde i da referência -> slots [j, j+len)
  const R=clean.length, refs=clean.map(chordRootMinor);
  const NEG=-1e9;
  let dp=new Array(nSlots+1).fill(NEG); dp[0]=0;
  const backs=[];
  for(let i=0;i<R;i++){
    const ndp=new Array(nSlots+1).fill(NEG), bk=new Array(nSlots+1).fill(-1);
    const remaining=R-i-1;
    for(let j=0;j<=nSlots;j++){
      if(dp[j]===NEG)continue;
      const maxLen=Math.min(nSlots-j-remaining,slotsPerBar*8);
      for(let len=1;len<=maxLen;len++){
        let sc=dp[j]-0.12*Math.abs(len-slotsPerBar); // prefere 1 compasso por acorde
        for(let k=j;k<j+len;k++)sc+=match(refs[i],slotDet[k]);
        if(sc>ndp[j+len]){ndp[j+len]=sc;bk[j+len]=j}
      }
    }
    backs.push(bk); dp=ndp;
  }
  if(dp[nSlots]===NEG)return null;
  const starts=[]; let j=nSlots;
  for(let i=R-1;i>=0;i--){const prev=backs[i][j];starts.unshift(prev);j=prev}
  const segs=[]; let agree=0,total=0;
  starts.forEach((slot,i)=>{
    const endSlot=i+1<R?starts[i+1]:nSlots;
    for(let k=slot;k<endSlot;k++){total++;if(slotDet[k]&&refs[i].root===slotDet[k].root)agree++}
    const start=Math.max(0,off+slot*slotDur);
    if(segs.length&&segs[segs.length-1].chord===clean[i])return;
    segs.push({start:i===0?0:start,chord:clean[i]});
  });
  return {segments:segs,agreement:total?agree/total:0};
}
async function hybridReference(query){
  // Arquivo enviado: busca a referência pelo nome, compara com a detecção
  // e, se concordar o bastante, alinha a referência aos tempos do áudio.
  const gen=loadGen;
  let opts=[];
  try{opts=await searchReference(query,false)}catch(e){}
  if(gen!==loadGen)return;
  if(!opts.length){
    setStatus("Cifra detectada da harmonia principal. Não achei referência para “"+query+"” — vale a detecção pura; toque num acorde para corrigir.");
    return;
  }
  const tried=new Set(),blocked=[];
  for(let i=0;i<S.refOptions.length;i++){
    const site=S.refOptions[i].site;
    if(tried.has(site))continue; tried.add(site);
    if(await applyReference(i,true)){return}
    blocked.push(site);
    if(gen!==loadGen)return;
  }
  if(gen===loadGen)setStatus("Cifra detectada vale por enquanto: "+blocked.join(", ")+" bloquearam a leitura automática. Abra pelo chip e cole os acordes, ou corrija tocando na grade.");
}
function renderRefChips(){
  const box=$("refChips"); box.innerHTML="";
  if(S.detectedSegments&&S.detectedSegments.length){
    const b=document.createElement("button");
    b.type="button"; b.className="chip"+(!S.refSource?" on":"");
    b.textContent="Detecção pura"+(!S.refSource?" ✓":"");
    b.setAttribute("aria-pressed",!S.refSource?"true":"false");
    b.title="Voltar aos acordes detectados do áudio, sem a referência";
    b.addEventListener("click",()=>{
      S.refOptions.forEach(o=>o.applied=false);
      setSong({segments:S.detectedSegments,refSource:"",source:"detecção"},true);
      renderRefChips();
      setStatus("Detecção pura do áudio. Toque num chip de referência para comparar de novo.");
    });
    box.appendChild(b);
  }
  S.refOptions.forEach((opt,i)=>{
    const b=document.createElement("button");
    b.type="button"; b.className="chip"+(opt.applied?" on":"");
    b.textContent=opt.site+(opt.applied?" ✓":"")+(opt.confirmed===false?" · provável":"")+(opt.key?(" · "+opt.key):"")+(opt.capo?(" · capo "+opt.capo):"");
    b.setAttribute("aria-pressed",opt.applied?"true":"false");
    b.title=opt.title||opt.site;
    b.addEventListener("click",()=>applyReference(i));
    box.appendChild(b);
    const a=document.createElement("a");
    a.href=opt.url;a.target="_blank";a.rel="noopener";a.textContent="Abrir ↗";
    a.className="small"; box.appendChild(a);
  });
  const old=$("refDetails"); if(old)old.remove();
  if(S.refOptions.length){
    const d=document.createElement("details"); d.id="refDetails";
    d.innerHTML=`<summary class="small muted">detalhes da referência</summary>
      <p class="muted small">Cifra de referência alinhada aos tempos detectados do áudio (ou distribuída pela duração do vídeo). Endereço marcado como provável ainda não foi confirmado; se um site bloquear a leitura, abra a página e cole os acordes em Nova música.</p>`;
    box.after(d);
  }
}
function refCacheGet(url){try{const c=JSON.parse(localStorage.getItem("refCache")||"{}");const e=c[url];return e&&Date.now()-e.t<2592000000?e.data:null}catch(e){return null}}
function refCacheSet(url,data){try{const c=JSON.parse(localStorage.getItem("refCache")||"{}");c[url]={t:Date.now(),data};const ks=Object.keys(c);if(ks.length>60)delete c[ks[0]];localStorage.setItem("refCache",JSON.stringify(c))}catch(e){}}
const refFails={};
function refFailRecent(url){return refFails[url]&&Date.now()-refFails[url]<600000}
function refFailSet(url){refFails[url]=Date.now()}
async function applyReference(i,hybrid){
  const opt=S.refOptions[i]; if(!opt)return false;
  const gen=loadGen;
  try{
    setStatus("Lendo a cifra de "+opt.site+" (só acordes, tom e capo)…");
    let data=opt.data||refCacheGet(opt.url);
    if(!data){
      if(refFailRecent(opt.url))throw new Error("bloqueio recente");
      try{data=await api("/api/referencia?url="+encodeURIComponent(opt.url));refCacheSet(opt.url,data)}
      catch(e){refFailSet(opt.url);throw e}
    }
    if(gen!==loadGen)return false;
    opt.data=data; S.refChords=data.chords;
    const bpm=S.detectedSegments?S.bpm:(data.bpm||S.bpm||100);
    let segs=null,agreement=null;
    if(S.detectedSegments&&S.detectedSegments.length){
      const aligned=alignReference(data.chords,S.detectedSegments,S.duration,S.bpm,S.offset,S.meter);
      if(aligned){segs=aligned.segments;agreement=aligned.agreement}
      if(hybrid&&agreement!=null&&agreement<0.35){
        // referência discorda demais da detecção: não força, tenta a próxima
        if(gen===loadGen)setStatus("A referência do "+opt.site+" não bateu com o áudio detectado ("+Math.round(agreement*100)+"% de concordância). Tentando outra fonte…");
        return false;
      }
    }
    if(!segs)segs=distributeReference(data.chords,S.duration,bpm);
    if(!segs.length)throw new Error("sem acordes");
    S.refOptions.forEach(o=>o.applied=false); opt.applied=true;
    S.hybridInfo=agreement!=null?{site:opt.site,agreement}:null;
    const keyP=data.key?parseChord(data.key):null;
    setSong({segments:segs,bpm,source:opt.site,refSource:opt.site,
      keyPc:keyP?keyP.root:S.keyPc,keyMinor:/m/.test(data.key||""),
      capo:data.capo!=null?data.capo:S.capo},true);
    renderRefChips();
    setStatus(agreement!=null
      ?"Referência do "+opt.site+" alinhada aos tempos do áudio ("+Math.round(agreement*100)+"% de concordância com a detecção). Chip “Detecção pura” volta ao detectado."
      :"Cifra de referência do "+opt.site+" aplicada na grade. Dê play no vídeo para tocar junto.");
    return true;
  }catch(e){
    if(gen===loadGen){setStatus(opt.site+" bloqueou a leitura automática. Abra a página pelo link e cole os acordes em Nova música, ou envie o arquivo de áudio.");renderRefChips()}
    return false;
  }
}
async function searchReference(query,autoApply){
  const gen=loadGen;
  const data=await api("/api/buscar?q="+encodeURIComponent(query));
  if(gen!==loadGen)return [];
  S.refOptions=data.results||[];
  renderRefChips();
  if(autoApply){const tried=new Set(),blocked=[];
    for(let i=0;i<S.refOptions.length;i++){const site=S.refOptions[i].site;
      if(tried.has(site))continue;tried.add(site);
      if(await applyReference(i)){blocked.length=0;break}blocked.push(site)}
    if(blocked.length&&gen===loadGen)setStatus(blocked.join(", ")+" bloquearam a leitura automática agora. Abra a página pelo chip e cole os acordes em Nova música, ou envie o arquivo/use o microfone.")}
  return S.refOptions;
}
async function loadYouTube(url){
  const id=ytId(url);
  if(!id){toast("Link do YouTube não reconhecido");return}
  const myGen=++loadGen;
  setStatus("Lendo o nome do vídeo e buscando a cifra sozinho…");
  let title="",artist="";
  try{
    const info=await api("/api/video?id="+encodeURIComponent(id));
    title=info.title||""; artist=info.author||"";
  }catch(e){}
  if(myGen!==loadGen)return;
  const cleanTitle=title.replace(/\s*\(.*?(official|video|clipe|áudio|audio|lyric).*?\)\s*/gi,"").trim();
  resetSongState();
  setSong({title:cleanTitle||"Vídeo do YouTube",artist,videoId:id,segments:[],duration:0,source:"",id:null,favorite:false});
  showVideo(id,cleanTitle);
  const query=(cleanTitle||queryFromUrl(url))+(artist&&!cleanTitle.includes(" - ")&&!cleanTitle.toLowerCase().includes(artist.toLowerCase())?" "+artist:"");
  try{
    const opts=await searchReference(query,true);
    if(!opts.length)setStatus("Não achei cifra de referência para este vídeo. Use Ouvir pelo microfone, enviar o arquivo de áudio ou colar a cifra em Nova música.");
  }catch(e){
    setStatus("A busca de cifra falhou agora. Use Ouvir pelo microfone, enviar o arquivo ou colar a cifra em Nova música.");
  }
}
function queryFromUrl(){return ""}
$("ytGo").addEventListener("click",()=>loadYouTube($("ytUrl").value));
$("ytUrl").addEventListener("keydown",e=>{if(e.key==="Enter")loadYouTube($("ytUrl").value)});
$("ytUrl").addEventListener("paste",()=>setTimeout(()=>{if(ytId($("ytUrl").value))loadYouTube($("ytUrl").value)},60));
async function searchSongs(){
  const q=$("songSearch").value.trim();
  const box=$("videoResults");
  if(!q){toast("Digite o nome da música");return}
  const btn=$("songSearchBtn"); btn.disabled=true; btn.textContent="Buscando…";
  box.innerHTML="";
  try{
    const data=await api("/api/youtube?q="+encodeURIComponent(q));
    const list=data.results||[];
    if(!list.length)throw new Error("sem resultados");
    list.forEach(v=>{
      const b=document.createElement("button");
      b.type="button"; b.className="vresult";
      const img=document.createElement("img");
      img.src=v.thumb||("https://i.ytimg.com/vi/"+v.id+"/hqdefault.jpg");
      img.alt=""; img.loading="lazy";
      const txt=document.createElement("span"); txt.className="grow";
      const t=document.createElement("span"); t.className="vt"; t.textContent=v.title||"Vídeo";
      const m=document.createElement("span"); m.className="vm";
      m.textContent=[v.channel,v.duration].filter(Boolean).join(" · ");
      txt.append(t,m); b.append(img,txt);
      b.addEventListener("click",()=>{
        box.innerHTML="";
        $("ytUrl").value=v.url||("https://www.youtube.com/watch?v="+v.id);
        loadYouTube($("ytUrl").value);
      });
      box.appendChild(b);
    });
    setStatus("Toque num vídeo para carregar e cifrar.");
  }catch(e){
    box.innerHTML="";
    setStatus("A busca não respondeu agora. Cole o link do vídeo no campo acima que funciona igual.");
  }finally{
    btn.disabled=false; btn.textContent="Buscar música";
  }
}
$("songSearchBtn").addEventListener("click",searchSongs);
$("songSearch").addEventListener("keydown",e=>{if(e.key==="Enter")searchSongs()});
$("searchBtn").addEventListener("click",async()=>{
  const q=$("searchTitle").value.trim(); if(!q)return;
  $("searchResults").innerHTML="<p class='muted'>Buscando…</p>";
  try{
    const opts=await searchReference(q,false);
    $("searchResults").innerHTML=opts.length?"<p class='muted'>Escolha uma fonte nos chips acima do palco.</p>":"<p class='muted'>Nada encontrado. Cole os acordes abaixo.</p>";
    showTab("palco");
  }catch(e){$("searchResults").innerHTML="<p class='muted'>Busca indisponível agora. Cole os acordes abaixo.</p>"}
});
$("pasteGo").addEventListener("click",()=>{
  const text=$("pasteChords").value;
  const tokens=text.split(/[\s|,]+/).filter(t=>parseChord(t));
  const capoM=text.match(/capo(?:traste)?[^0-9]{0,12}(\d)/i);
  if(!tokens.length){toast("Não achei acordes no texto colado");return}
  const segs=distributeReference(tokens,S.duration||tokens.length*2,S.bpm);
  S.refChords=tokens;S.rawFrames=null;
  setSong({segments:segs,source:"cifra colada",capo:capoM?+capoM[1]:0,
    duration:S.duration||tokens.length*2},true);
  showTab("palco"); setStatus("Cifra colada aplicada na grade.");
});

// ---- Captura: microfone e guia ----
let recorder=null,recordChunks=[],recordStream=null,levelTimer=null,capturing=false,captureTimeout=null;
async function startCapture(kind){
  if(capturing)return; capturing=true;
  let stream=null;
  try{
    if(kind==="mic"){
      if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error("sem microfone neste navegador");
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false}});
    }else{
      if(!navigator.mediaDevices||!navigator.mediaDevices.getDisplayMedia)throw new Error("captura de guia só no computador (Chrome/Edge)");
      stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
      if(!stream.getAudioTracks().length){stream.getTracks().forEach(t=>t.stop());
        throw new Error("você compartilhou sem o áudio da guia — marque “Compartilhar áudio da guia”");}
    }
    stream.getVideoTracks().forEach(t=>t.stop());
    const audioOnly=new MediaStream(stream.getAudioTracks());
    recordStream=stream; recordChunks=[];
    recorder=new MediaRecorder(audioOnly);
    stream.getAudioTracks().forEach(t=>t.addEventListener("ended",()=>{
      if(recorder&&recorder.state==="recording")recorder.stop();
    }));
    recorder.ondataavailable=e=>{if(e.data.size)recordChunks.push(e.data)};
    recorder.onstop=async()=>{
      clearInterval(levelTimer);clearTimeout(captureTimeout);capturing=false;
      stream.getTracks().forEach(t=>t.stop());
      $("micBtn").textContent="Ouvir pelo microfone";
      $("tabBtn").textContent="Ouvir e cifrar (guia, PC)";
      const blob=new Blob(recordChunks,{type:recorder.mimeType||"audio/webm"});recordChunks=[];
      try{
        audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
        const buf=await audioCtx.decodeAudioData(await blob.arrayBuffer());
        resetSongState();
        await analyzeAndShow(buf,S.title||"Música ouvida",kind==="mic"?"microfone":"guia do vídeo");
      }catch(e){setStatus("Não consegui analisar o áudio capturado. Tente de novo ou envie o arquivo.")}
    };
    recorder.start(500);
    captureTimeout=setTimeout(()=>{if(recorder&&recorder.state==="recording"){recorder.stop();toast("Captura encerrada no limite de 15 minutos")}},15*60*1000);
    const t0=Date.now();
    const btn=kind==="mic"?$("micBtn"):$("tabBtn");
    btn.textContent="⏹ Terminar e gerar cifra";
    levelTimer=setInterval(()=>{
      $("captureInfo").textContent=(kind==="mic"?"Ouvindo pelo microfone — toque a música perto do aparelho. ":"Ouvindo a guia — dê play no vídeo desde o início. ")+fmt((Date.now()-t0)/1000);
    },500);
    setStatus(kind==="mic"?"Ouvindo… quando a música terminar, toque em Terminar e gerar cifra.":"Ouvindo a guia… dê play desde o início e termine ao fim da música.");
  }catch(e){
    capturing=false;
    if(stream)stream.getTracks().forEach(t=>t.stop());
    setStatus(kind==="mic"
      ?"Microfone não liberado. Permita o microfone no navegador, ou envie o arquivo de áudio / busque a cifra."
      :"Captura de guia não funcionou: "+e.message+". No celular use o microfone ou envie o arquivo.");
  }
}
function toggleCapture(kind){
  if(recorder&&recorder.state==="recording"){recorder.stop();return}
  startCapture(kind);
}
$("micBtn").addEventListener("click",()=>toggleCapture("mic"));
$("tabBtn").addEventListener("click",()=>toggleCapture("tab"));
async function captureTab(){toggleCapture("tab")}

// ---- Reprodução ----
function startClock(){
  if(S.playing)return;
  S.playing=true; S.startedAt=performance.now(); S.startPos=S.pos;
  $("playBtn").textContent="⏸ Pausar"; updateStage();
}
function pauseClock(){
  if(!S.playing)return;
  S.pos=currentPos(); S.playing=false;
  $("playBtn").textContent="▶ Tocar"; updateStage();
}
$("playBtn").addEventListener("click",async()=>{
  if(S.playing){
    pauseClock();
    if(ytPlayer&&ytReady)try{ytPlayer.pauseVideo()}catch(e){}
    if(!audioEl.paused)audioEl.pause();
    return;
  }
  if(S.duration>0&&S.pos>=S.duration-0.2){S.pos=0;S.startPos=0;
    if(ytPlayer&&ytReady)try{ytPlayer.seekTo(0,true)}catch(e){}
    if(audioEl.src)audioEl.currentTime=0;}
  const src=followSource();
  if(src==="video"&&S.videoId){
    if(ytPlayer&&ytReady){try{ytPlayer.playVideo()}catch(e){} startClock()}
    else{const b=$("ytPlay"); if(b)b.click(); else setStatus("Toque no play do vídeo para começar.")}
  }else if(src==="audio"&&audioEl.src){
    audioEl.currentTime=S.pos; await audioEl.play().catch(()=>{});
    startClock();
  }else startClock();
});
$("restartBtn").addEventListener("click",()=>{
  S.pos=0;S.startPos=0;S.startedAt=performance.now();
  if(ytPlayer&&ytReady)try{ytPlayer.seekTo(0,true)}catch(e){}
  if(audioEl.src)audioEl.currentTime=0;
  updateStage();
});
audioEl.addEventListener("ended",()=>{pauseClock();playlistNext()});
$("followSel").addEventListener("change",e=>S.follow=e.target.value);
$("fileBtn").addEventListener("click",()=>$("fileInput").click());
$("fileInput").addEventListener("change",async e=>{
  const file=e.target.files[0]; e.target.value=""; if(!file)return;
  if(file.size>100*1024*1024){toast("Arquivo grande demais (máx. 100 MB)");return}
  try{
    setStatus("Analisando "+file.name+" aqui no aparelho…");
    if(S.audioUrl)URL.revokeObjectURL(S.audioUrl);
    S.audioUrl=URL.createObjectURL(file);
    audioEl.src=S.audioUrl;
    audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
    const buf=await audioCtx.decodeAudioData(await file.arrayBuffer());
    resetSongState();
    setSong({title:file.name.replace(/\.[^.]+$/,""),videoId:"",id:null,favorite:false},true);
    await analyzeAndShow(buf,file.name.replace(/\.[^.]+$/,""),"arquivo enviado");
  }catch(err){setStatus("Não consegui ler esse arquivo. Tente mp3, wav, ogg ou m4a.")}
});
$("exampleBtn").addEventListener("click",()=>{
  const bpm=120,bd=60/bpm,prog=["C","Am","F","G"];
  const segs=[]; for(let r=0;r<2;r++)prog.forEach((c,i)=>segs.push({start:(r*4+i)*4*bd,chord:c}));
  resetSongState();
  setSong({title:"Exemplo — C Am F G",artist:"",source:"exemplo",videoId:"",duration:16,bpm,offset:0,
    segments:segs,keyPc:9,keyMinor:true,capo:0,transpose:0,id:null,favorite:false});
  setStatus("Exemplo tocando para você ver a grade andar. Cole um link ou envie uma música para cifrar de verdade.");
  S.pos=0; startClock();
});

// ---- Correção manual ----
let fixTarget=null,fixTime=0;
function openFix(t,seg){
  if(!seg)return;
  fixTarget=seg; fixTime=t;
  $("fixInfo").textContent="Acorde em "+fmt(t)+" — a forma na grade é "+displayChord(seg.chord)+(S.capo>0||S.transpose?" (digite a forma que você toca)":"")+".";
  $("fixInput").value=displayChord(seg.chord);
  const d=$("fixDialog");
  if(d.showModal)d.showModal();
}
$("fixApply").addEventListener("click",e=>{
  const v=$("fixInput").value.trim();
  if(!parseChord(v)){e.preventDefault();toast("Acorde não reconhecido — confira e tente de novo");return}
  if(!fixTarget)return;
  const sound=transposeChord(v,S.capo-S.transpose); // forma digitada -> som real
  const idx=S.segments.indexOf(fixTarget);
  if(idx>=0&&fixTime>fixTarget.start+0.05){
    S.segments.splice(idx+1,0,{start:fixTime,chord:sound});
  }else fixTarget.chord=sound;
  S.segments.sort((a,b)=>a.start-b.start);
  renderGrid();toast("Acorde corrigido para "+v);
});

// ---- Biblioteca e playlist (localStorage) ----
const LS_KEY="cifras-tablaturas-v1";
function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function lsSet(k,v){try{localStorage.setItem(k,v);return true}catch(e){toast("Armazenamento do aparelho cheio ou bloqueado");return false}}
function loadLib(){
  try{const d=JSON.parse(lsGet(LS_KEY));
    if(d&&Array.isArray(d.songs)&&Array.isArray(d.playlist))return d;
  }catch(e){}
  return{songs:[],playlist:[]};
}
function saveLib(lib){return lsSet(LS_KEY,JSON.stringify(lib))}
function songSnapshot(){
  return {id:S.id||("s"+Date.now()),title:S.title||"Sem título",artist:S.artist||"",
    videoId:S.videoId,duration:S.duration,bpm:S.bpm,offset:S.offset,meter:S.meter,
    segments:S.segments,keyPc:S.keyPc,keyMinor:S.keyMinor,capo:S.capo,transpose:S.transpose,
    simplify:S.simplify,source:S.source,favorite:!!S.favorite,savedAt:Date.now()};
}
function saveCurrent(favorite){
  if(!S.segments.length){toast("Ainda não há cifra para salvar");return null}
  const lib=loadLib(); const snap=songSnapshot();
  if(favorite!=null)snap.favorite=favorite;
  const i=lib.songs.findIndex(x=>x.id===snap.id);
  if(i>=0)lib.songs[i]=snap; else lib.songs.unshift(snap);
  S.id=snap.id; S.favorite=snap.favorite;
  if(snap.favorite&&!lib.playlist.includes(snap.id))lib.playlist.push(snap.id);
  if(!snap.favorite)lib.playlist=lib.playlist.filter(id=>id!==snap.id);
  saveLib(lib); renderLib(); renderPlaylist(); updateStage();
  return snap;
}
$("saveBtn").addEventListener("click",()=>{if(saveCurrent())toast("Música salva na biblioteca deste aparelho")});
$("favBtn").addEventListener("click",()=>{
  const snap=saveCurrent(!S.favorite);
  if(snap)toast(snap.favorite?"Curtida e entrou na Playlist ♥":"Removida das curtidas");
});
function loadSong(song,autoplay,fromPlaylist){
  if(!fromPlaylist){playlistMode=false;playlistIdx=-1;playlistQueue=[]}
  const keepQueue=playlistQueue,keepIdx=playlistIdx;
  resetSongState();
  if(fromPlaylist){playlistMode=true;playlistQueue=keepQueue;playlistIdx=keepIdx}
  const segs=(Array.isArray(song.segments)?song.segments:[])
    .filter(sg=>sg&&isFinite(sg.start)&&parseChord(sg.chord))
    .map(sg=>({start:Math.max(0,+sg.start),chord:sg.chord})).sort((a,b)=>a.start-b.start);
  setSong({title:String(song.title||"Sem título"),artist:String(song.artist||""),
    videoId:/^[A-Za-z0-9_-]{6,20}$/.test(song.videoId||"")?song.videoId:"",
    duration:isFinite(song.duration)?Math.max(0,+song.duration):0,
    bpm:Math.min(240,Math.max(40,+song.bpm||120)),
    offset:Math.min(30,Math.max(-30,+song.offset||0)),
    meter:[2,3,4,6].includes(+song.meter)?+song.meter:4,
    segments:segs,keyPc:isFinite(song.keyPc)?+song.keyPc:null,keyMinor:!!song.keyMinor,
    capo:Math.min(9,Math.max(0,+song.capo||0)),transpose:Math.min(11,Math.max(-11,+song.transpose||0)),
    simplify:[0,1,2].includes(+song.simplify)?+song.simplify:0,
    source:String(song.source||""),id:song.id||null,favorite:!!song.favorite});
  $("simplifySel").value=String(S.simplify);$("simplifyQuick").value=String(S.simplify);
  if(S.videoId)showVideo(S.videoId,S.title);
  showTab("palco");
  if(autoplay)setTimeout(()=>{if(!S.playing)$("playBtn").click()},350);
}
function renderLib(){
  const lib=loadLib(), q=($("libSearch").value||"").toLowerCase();
  const list=lib.songs.filter(s=>(s.title+" "+s.artist).toLowerCase().includes(q));
  $("libList").innerHTML=list.length?"":"<p class='muted'>Nenhuma música salva ainda. Salve a atual ou curta com o coração.</p>";
  list.forEach(song=>{
    const d=document.createElement("div");d.className="libitem";
    d.innerHTML=`<div class="grow"><b></b><div class="muted small"></div></div>`;
    d.querySelector("b").textContent=song.title;
    d.querySelector(".muted").textContent=[song.artist,song.source,fmt(song.duration)].filter(Boolean).join(" · ");
    const heart=document.createElement("button");heart.type="button";heart.className="heart"+(song.favorite?" on":"");
    heart.textContent=song.favorite?"♥":"♡";heart.setAttribute("aria-label","Curtir");
    heart.addEventListener("click",()=>{
      const l=loadLib();const s=l.songs.find(x=>x.id===song.id);if(!s)return;
      s.favorite=!s.favorite;
      if(s.favorite&&!l.playlist.includes(s.id))l.playlist.push(s.id);
      if(!s.favorite)l.playlist=l.playlist.filter(id=>id!==s.id);
      saveLib(l);renderLib();renderPlaylist();
    });
    const play=document.createElement("button");play.type="button";play.className="primary";play.textContent="▶ Tocar";
    play.addEventListener("click",()=>loadSong(song,true));
    const del=document.createElement("button");del.type="button";del.textContent="Excluir";
    del.addEventListener("click",()=>{
      const l=loadLib();l.songs=l.songs.filter(x=>x.id!==song.id);
      l.playlist=l.playlist.filter(id=>id!==song.id);saveLib(l);renderLib();renderPlaylist();
    });
    d.append(heart,play,del);$("libList").appendChild(d);
  });
}
$("libSearch").addEventListener("input",renderLib);
$("wipeLibBtn").addEventListener("click",()=>{
  if(!confirm("Apagar todas as músicas salvas e a playlist deste aparelho?"))return;
  saveLib({songs:[],playlist:[]});renderLib();renderPlaylist();toast("Biblioteca apagada deste aparelho");
});
// ---- Exportar / importar biblioteca (levar entre endereços e aparelhos) ----
// As correções manuais já vivem nos acordes salvos (segments) de cada música.
function exportLibrary(){
  const lib=loadLib();
  if(!lib.songs.length){toast("Biblioteca vazia — salve uma música antes de exportar");return}
  const data={app:"cifras-e-tablaturas",kind:"biblioteca",version:1,
    exportedAt:new Date().toISOString(),songs:lib.songs,playlist:lib.playlist};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download="cifras-biblioteca-"+new Date().toISOString().slice(0,10)+".json";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  toast("Biblioteca exportada: "+lib.songs.length+" música(s), playlist com "+lib.playlist.length);
}
function sanitizeSong(raw){
  if(!raw||typeof raw!=="object")return null;
  const segs=(Array.isArray(raw.segments)?raw.segments:[]).slice(0,5000)
    .filter(sg=>sg&&isFinite(sg.start)&&parseChord(sg.chord))
    .map(sg=>({start:Math.max(0,+sg.start),chord:String(sg.chord)}))
    .sort((a,b)=>a.start-b.start);
  if(!segs.length)return null;
  const str=(v,max)=>String(v==null?"":v).slice(0,max);
  return {id:str(raw.id,80)||("s"+Date.now()+Math.random().toString(36).slice(2,8)),
    title:str(raw.title,200)||"Sem título",artist:str(raw.artist,200),
    videoId:/^[A-Za-z0-9_-]{6,20}$/.test(raw.videoId||"")?raw.videoId:"",
    duration:isFinite(raw.duration)?Math.max(0,+raw.duration):0,
    bpm:Math.min(240,Math.max(40,+raw.bpm||120)),
    offset:Math.min(30,Math.max(-30,+raw.offset||0)),
    meter:[2,3,4,6].includes(+raw.meter)?+raw.meter:4,
    segments:segs,keyPc:isFinite(raw.keyPc)?((+raw.keyPc%12)+12)%12:null,
    keyMinor:!!raw.keyMinor,capo:Math.min(9,Math.max(0,+raw.capo||0)),
    transpose:Math.min(11,Math.max(-11,+raw.transpose||0)),
    simplify:[0,1,2].includes(+raw.simplify)?+raw.simplify:0,
    source:str(raw.source,200),favorite:!!raw.favorite,
    savedAt:isFinite(raw.savedAt)?+raw.savedAt:Date.now()};
}
function songKey(s){
  const norm=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
  return s.videoId?("v:"+s.videoId+"|"+norm(s.title)):("t:"+norm(s.title)+"|"+norm(s.artist));
}
function mergeLibrary(data){
  if(!data||typeof data!=="object"||!Array.isArray(data.songs))return null;
  const lib=loadLib();
  const byId=new Map(lib.songs.map(s=>[s.id,s]));
  const byKey=new Map(lib.songs.map(s=>[songKey(s),s]));
  const idMap=new Map(); let added=0,skipped=0;
  data.songs.slice(0,2000).forEach(raw=>{
    const song=sanitizeSong(raw);
    if(!song){skipped++;return}
    const existing=byId.get(song.id)||byKey.get(songKey(song));
    if(existing){
      idMap.set(song.id,existing.id); skipped++;
      if(song.favorite)existing.favorite=true;
      return;
    }
    lib.songs.push(song); byId.set(song.id,song); byKey.set(songKey(song),song);
    idMap.set(song.id,song.id); added++;
  });
  let playlistAdded=0;
  (Array.isArray(data.playlist)?data.playlist:[]).slice(0,2000).forEach(id=>{
    const mapped=idMap.get(String(id));
    if(!mapped||lib.playlist.includes(mapped))return;
    lib.playlist.push(mapped); playlistAdded++;
    const s=byId.get(mapped); if(s)s.favorite=true;
  });
  if(!saveLib(lib))return null;
  renderLib(); renderPlaylist();
  return {added,skipped,playlistAdded,total:lib.songs.length};
}
$("exportLibBtn").addEventListener("click",exportLibrary);
$("importLibBtn").addEventListener("click",()=>$("importLibFile").click());
$("importLibFile").addEventListener("change",async ev=>{
  const file=ev.currentTarget.files&&ev.currentTarget.files[0];
  ev.currentTarget.value="";
  if(!file)return;
  if(file.size>10*1024*1024){toast("Arquivo grande demais para ser uma biblioteca");return}
  let data=null;
  try{data=JSON.parse(await file.text())}catch(e){}
  const r=data?mergeLibrary(data):null;
  if(!r){toast("Não reconheci esse arquivo como biblioteca do Cifras");return}
  toast(r.added?("Importado: "+r.added+" música(s) nova(s)"+
    (r.playlistAdded?", "+r.playlistAdded+" na playlist":"")+
    (r.skipped?" ("+r.skipped+" já existia(m))":""))
    :"Nada novo: as músicas do arquivo já estavam aqui");
});
let playlistQueue=[],playlistIdx=-1;
function renderPlaylist(){
  const lib=loadLib();
  const songs=lib.playlist.map(id=>lib.songs.find(s=>s.id===id)).filter(Boolean);
  $("playlistInfo").textContent=songs.length?songs.length+" música(s) curtida(s)":"Curta músicas com o coração para montar sua playlist.";
  $("playlistList").innerHTML="";
  songs.forEach((song,i)=>{
    const d=document.createElement("div");d.className="libitem";
    d.innerHTML=`<div class="grow"><b>${i+1}. </b><span></span><div class="muted small"></div></div>`;
    d.querySelector("span").textContent=song.title;
    d.querySelector(".muted").textContent=song.artist||song.source||"";
    const mk=(label,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",fn);return b};
    d.append(
      mk("▶",()=>{playlistQueue=songs.map(s=>s.id);playlistIdx=i;playlistMode=true;loadSong(song,true,true)}),
      mk("↑",()=>movePlaylist(i,-1)),
      mk("↓",()=>movePlaylist(i,1)),
      mk("Remover",()=>{
        const l=loadLib();l.playlist=l.playlist.filter(id=>id!==song.id);
        const s=l.songs.find(x=>x.id===song.id);if(s)s.favorite=false;
        saveLib(l);renderPlaylist();renderLib();
      }));
    $("playlistList").appendChild(d);
  });
}
function movePlaylist(i,dir){
  const lib=loadLib();const j=i+dir;
  if(j<0||j>=lib.playlist.length)return;
  [lib.playlist[i],lib.playlist[j]]=[lib.playlist[j],lib.playlist[i]];
  saveLib(lib);renderPlaylist();
}
$("playAllBtn").addEventListener("click",()=>{
  const lib=loadLib();
  playlistQueue=lib.playlist.slice(); playlistIdx=0; playlistMode=true;
  const first=lib.songs.find(s=>s.id===playlistQueue[0]);
  if(first)loadSong(first,true,true); else toast("Playlist vazia — curta uma música primeiro");
});
function playlistNext(){
  if(!playlistMode||playlistIdx<0||!playlistQueue.length)return;
  if(Date.now()-endGuard<1500)return; endGuard=Date.now();
  const lib=loadLib();
  let next=null;
  while(++playlistIdx<playlistQueue.length){
    next=lib.songs.find(s=>s.id===playlistQueue[playlistIdx]);
    if(next)break;
  }
  if(next)loadSong(next,true,true);
  else{playlistIdx=-1;playlistMode=false;toast("Playlist terminou.")}
}
$("exportBtn").addEventListener("click",()=>{
  if(!S.segments.length){toast("Ainda não há cifra para exportar");return}
  const lines=[S.title+(S.artist?" — "+S.artist:""),"Tom: "+(S.keyPc!=null?NOTES[S.keyPc]+(S.keyMinor?" menor":" maior"):"—")+" · "+Math.round(S.bpm)+" BPM"+(S.capo?" · capo "+S.capo:""),""];
  S.segments.forEach(sg=>lines.push(fmt(sg.start)+"  "+displayChord(sg.chord)));
  const blob=new Blob([lines.join("\n")],{type:"text/plain;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download=(S.title||"cifra").replace(/[^\wÀ-ÿ -]/g,"")+".txt";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
});

// ---- Interface ----
function showTab(name){
  document.querySelectorAll(".tabs button").forEach(b=>b.setAttribute("aria-selected",b.dataset.tab===name?"true":"false"));
  ["palco","nova","instrumentos","biblioteca","playlist","ajustes","ajuda"].forEach(t=>{
    $("tab-"+t).classList.toggle("hidden",t!==name);
  });
  if(name==="instrumentos")renderInstrument();
  if(name==="biblioteca")renderLib();
  if(name==="playlist")renderPlaylist();
  updateStage();
}
function setMenu(open){
  $("shell").classList.toggle("open",open);
  $("menuBtn").setAttribute("aria-expanded",open?"true":"false");
}
$("menuBtn").addEventListener("click",()=>setMenu(!$("shell").classList.contains("open")));
$("backdrop").addEventListener("click",()=>setMenu(false));
$("collapseBtn").addEventListener("click",()=>{
  const c=$("shell").classList.toggle("collapsed");
  $("collapseBtn").setAttribute("aria-expanded",c?"false":"true");
  try{localStorage.setItem("cifras-menu-recolhido",c?"1":"")}catch(e){}
  setTimeout(updateStage,60);
});
try{if(localStorage.getItem("cifras-menu-recolhido")==="1")$("shell").classList.add("collapsed")}catch(e){}
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&$("shell").classList.contains("open")){setMenu(false);$("menuBtn").focus()}
});
document.querySelectorAll(".tabs button").forEach(b=>b.addEventListener("click",()=>{showTab(b.dataset.tab);setMenu(false)}));
const THEMES=["dark","light","auto"],THEME_LABEL={dark:"Escuro",light:"Claro",auto:"Automático"};
function applyTheme(mode){
  const dark=mode==="dark"||(mode==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme=dark?"dark":"light";
  const tsp=$("themeBtn").querySelector("span");if(tsp)tsp.textContent="Tema: "+THEME_LABEL[mode];
  lsSet("cifras-tema",mode);
  $("themeColor").content=dark?"#14110d":"#f3efe4";
}
let themeMode=lsGet("cifras-tema")||"dark";
applyTheme(themeMode);
$("themeBtn").addEventListener("click",()=>{
  themeMode=THEMES[(THEMES.indexOf(themeMode)+1)%THEMES.length];applyTheme(themeMode);
});
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change",()=>{if(themeMode==="auto")applyTheme("auto")});
$("fsBtn").addEventListener("click",()=>{
  try{
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>toast("Tela cheia não liberada aqui"));
  }catch(e){toast("Tela cheia não liberada aqui")}
});
$("trUp").addEventListener("click",()=>{S.transpose=Math.min(11,S.transpose+1);renderGrid()});
$("trDown").addEventListener("click",()=>{S.transpose=Math.max(-11,S.transpose-1);renderGrid()});
$("capoUp").addEventListener("click",()=>{S.capo=Math.min(9,S.capo+1);renderGrid()});
$("capoDown").addEventListener("click",()=>{S.capo=Math.max(0,S.capo-1);renderGrid()});
$("levelSel").addEventListener("change",e=>{S.level=e.target.value;reapplyLevel()});
function syncMotorUI(){
  const v=cremaMotor();
  document.querySelectorAll(".motorBtn").forEach(b=>{
    const on=b.dataset.motor===v;
    b.classList.toggle("on",on);b.setAttribute("aria-pressed",on?"true":"false");
  });
  $("motorSel").value=v;
  const info=v==="crema"?"CREMA ativo (baixa ~13 MB uma vez, fica no aparelho).":"Clássico ativo.";
  const a=$("motorSideInfo"),b=$("motorStageInfo");
  if(a)a.textContent=info+" Vale para arquivo, microfone e guia.";
  if(b)b.textContent=info;
}
let motorSeq=0;
async function setMotor(v){
  v=v==="crema"?"crema":"classico";
  motorPref=v; // a escolha do Seik fica, mesmo se o CREMA falhar
  try{localStorage.setItem("cifras-motor",v)}catch(err){}
  syncMotorUI();
  const seq=++motorSeq;
  if(v==="crema"&&!cremaSession){
    $("motorInfo").textContent="Preparando o CREMA (baixa uma vez, ~13 MB, e fica no aparelho)…";
    try{await loadCrema(msg=>{if(seq===motorSeq)$("motorInfo").textContent=msg});
      if(seq!==motorSeq)return;
      $("motorInfo").textContent="CREMA pronto neste aparelho. Envie uma música para ouvir com ele.";
      toast("CREMA pronto");
    }catch(err){
      if(seq!==motorSeq)return;
      // Falha NÃO troca a preferência: CREMA segue selecionado, o clássico
      // cobre só a análise em que ele não rodar, e tenta de novo na próxima.
      $("motorInfo").textContent="CREMA continua selecionado, mas não consegui baixar/rodar ele aqui ("+(err&&err.message||err)+"). Nesta música vale o detector clássico; na próxima análise tento o CREMA de novo.";
      toast("CREMA não rodou; clássico só nesta análise");
      syncMotorUI();
    }
  }else{
    $("motorInfo").textContent=v==="crema"?"CREMA ativo: a próxima análise usa o motor neural fundido com o clássico, só a base.":"Detector clássico ativo.";
  }
  reapplyLevel();
}
document.querySelectorAll(".motorBtn").forEach(b=>b.addEventListener("click",()=>setMotor(b.dataset.motor)));
syncMotorUI();
$("motorSel").addEventListener("change",e=>setMotor(e.target.value));
function setSimplify(v){S.simplify=+v;$("simplifySel").value=String(S.simplify);$("simplifyQuick").value=String(S.simplify);$("simplifyQuick").value=String(S.simplify);renderGrid()}
$("simplifySel").addEventListener("change",e=>setSimplify(e.target.value));
$("simplifyQuick").addEventListener("change",e=>setSimplify(e.target.value));
$("keySel").addEventListener("change",()=>reapplyLevel());
$("bpmInput").addEventListener("change",e=>{S.bpm=Math.min(240,Math.max(40,+e.target.value||120));S.bpmManual=true;renderGrid()});
$("bpmUp").addEventListener("click",()=>{S.bpm=Math.min(240,S.bpm+1);S.bpmManual=true;$("bpmInput").value=S.bpm;renderGrid()});
$("bpmDown").addEventListener("click",()=>{S.bpm=Math.max(40,S.bpm-1);S.bpmManual=true;$("bpmInput").value=S.bpm;renderGrid()});
$("offsetInput").addEventListener("change",e=>{S.offset=Math.min(30,Math.max(-30,+e.target.value||0));e.target.value=S.offset;renderGrid()});
$("offUp").addEventListener("click",()=>{S.offset=Math.min(30,+(S.offset+0.1).toFixed(2));$("offsetInput").value=S.offset;renderGrid()});
$("offDown").addEventListener("click",()=>{S.offset=Math.max(-30,+(S.offset-0.1).toFixed(2));$("offsetInput").value=S.offset;renderGrid()});
$("meterSel").addEventListener("change",e=>{S.meter=+e.target.value;renderGrid()});
let bwTimer=null;$("beatWidth").addEventListener("input",e=>{S.beatWidth=+e.target.value;clearTimeout(bwTimer);bwTimer=setTimeout(renderGrid,120)});
window.addEventListener("resize",()=>updateStage());
(function init(){
  const keySel=$("keySel");
  NOTES.forEach((n,i)=>{
    const o=document.createElement("option");o.value=i+":";o.textContent=n+" maior";keySel.appendChild(o);
    const o2=document.createElement("option");o2.value=i+":m";o2.textContent=n+" menor";keySel.appendChild(o2);
  });
  $("bpmInput").value=S.bpm;$("offsetInput").value=S.offset;
  renderGrid();renderLib();renderPlaylist();
  if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
})();
