/* JTV Worship Hub: shared list, setlist and song-view engine for chords.html and lyrics.html.
   The Google Sheet loading code (API_URL, songs, syncFromGoogleSheets) lives in each page. */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sameId=(a,b)=>String(a)===String(b);
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch{return d}};

function applyStoredTheme(){document.documentElement.dataset.theme=localStorage.getItem('jtv_theme_preference')||'dark'}
function toggleThemeMode(){localStorage.setItem('jtv_theme_preference',document.documentElement.dataset.theme==='light'?'dark':'light');applyStoredTheme()}
let _tt;function toast(m){let t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';t.setAttribute('role','status');document.body.append(t)}t.textContent=m;t.classList.add('show');clearTimeout(_tt);_tt=setTimeout(()=>t.classList.remove('show'),2800)}

/* ---- music helpers ---- */
const NOTES=['C','C#','D','Eb','E','F','F#','G','G#','A','Bb','B'];
const ENH={Db:'C#',Gb:'F#',Ab:'G#','D#':'Eb','A#':'Bb',Fb:'E',Cb:'B','E#':'F','B#':'C'};
const CH=/^([A-G][#b]?)((?:maj|min|dim|aug|sus|add|m|M|\+|°|ø)?(?:\d{1,2})?(?:(?:sus|add|maj|b|#|\+)?\d{1,2})*(?:\([^)]*\))?)(?:\/([A-G][#b]?))?$/;
const HEAD=/^(verse|chorus|pre[ -]?chorus|bridge|instrumental|interlude|intro|outro|ending|coda|tag|refrain|turnaround)(\s*\d+)?(\s*\(.*\))?\s*:?$/i;
const noteIdx=n=>NOTES.indexOf(ENH[n]||n);
/* Standard spellings for transposed chords and keys: C#, F#, G# are sharps; Eb and Bb are flats. */
function keyName(k,semi){k=k||'C';if(!semi)return k;const m=/^([A-G][#b]?)(.*)$/.exec(k);if(!m)return k;return NOTES[(((noteIdx(m[1])+semi)%12)+12)%12]+m[2]}
function transposeTok(tok,semi){const m=CH.exec(tok);if(!m||!semi)return tok;const mv=n=>NOTES[(((noteIdx(n)+semi)%12)+12)%12];return mv(m[1])+m[2]+(m[3]?'/'+mv(m[3]):'')}
function headerText(t){const u=t.replace(/^\[|\]$/g,'').trim();return(/^\[.*\]$/.test(t)||HEAD.test(u))?u:null}
/* Chords portal is chords only. Rhythm marks stay as written: dash = whole note, comma = half note, period = quarter note. */
function chordsHTML(text,semi){return(text||'').split('\n').map(raw=>{const line=raw.replace(/\s+$/,''),t=line.trim();
 if(!t)return'<div class="gap"></div>';
 const h=headerText(t);if(h!==null)return`<div class="sec">${esc(h)}</div>`;
 return`<div class="cl">${line.split(/([\s\-,.|]+)/).map(p=>esc(CH.test(p)?transposeTok(p,semi):p)).join('')}</div>`}).join('')}
function lyricsHTML(text){if(!text)return'<p class="empty">No lyrics found for this song.</p>';
 return text.split('\n').map(raw=>{const line=raw.replace(/\s+$/,''),t=line.trim();if(!t)return'<div class="gap"></div>';const h=headerText(t);return h!==null?`<div class="sec">${esc(h)}</div>`:`<div class="ll">${esc(line)}</div>`}).join('')}

/* ---- state ---- */
let cfg,mode='songs',lang='All',query='',cur=null,fromSet=false,setIdx=null,fontSize=22,baseFont=22,keyOffset=0,playlists={},curSet='',notesDb={},wake=null;
const saveSets=()=>localStorage.setItem(cfg.setsKey,JSON.stringify(playlists));

const FOOT=x=>`<footer class="foot ${x}">JTV-WLT 2026<br>Jesus the True Vine Foursquare Gospel Church<br>@abgacs</footer>`;
const SHELL=c=>`
<div id="list" class="view">
 <div class="top">
  <header class="bar"><a class="ghost" href="index.html">‹ Home</a><h1>${c.title}</h1><div class="end"><button class="ghost" id="syncBtn">Sync</button><button class="ghost" data-theme-btn aria-label="Switch light or dark theme">◐</button></div></header>
  <input id="q" type="search" placeholder="Search title or artist" autocomplete="off" aria-label="Search songs">
  <div class="seg" id="modeSeg"><button data-m="songs">Songs</button><button data-m="sets">Setlists</button></div>
 </div>
 <div id="chips" class="chips">${['All','English','Tagalog'].map(l=>`<button data-l="${l}">${l}</button>`).join('')}</div>
 <div id="setBar" class="setbar" hidden><select id="setSel" aria-label="Choose setlist"></select><button class="pill" id="setNew">New</button><button class="pill" id="setRen">Rename</button><button class="pill danger" id="setDel">Delete</button></div>
 <div id="masterBar" class="masterbar" hidden><span>Master mode</span><button class="pill" id="newSong">+ New song</button><button class="pill" id="lockBtn">Lock</button></div>
 <ul id="rows" class="rows"></ul>
 ${FOOT('')}
</div>
<div id="view" class="view" hidden>
 <div class="top"><header class="bar"><button class="ghost" id="back">‹ Back</button><div class="ctx" id="ctx"><b id="vTitle"></b><span id="vSub"></span><select id="setPick" aria-label="Jump to a song in this setlist" hidden></select></div><button class="ghost" id="editBtn" hidden>Edit</button><button class="ghost" data-theme-btn aria-label="Switch light or dark theme">◐</button></header>
 <div class="seg" id="tabSeg"><button data-t="0">${c.tab}</button><button data-t="1">Notes</button></div></div>
 <main id="sheet" class="sheet ${c.kind==='lyrics'?'words':''}"></main>
 <textarea id="notes" hidden placeholder="Notes for this song. Saved on this device." aria-label="Song notes"></textarea>
 <nav class="dock" id="dock" aria-label="Song controls"></nav>
</div>
<dialog id="editDlg" class="editdlg"><h2 id="eTitleH">Song</h2>
 <label>Title<input id="eTitle" autocomplete="off"></label>
 <label>Artist<input id="eArtist" autocomplete="off"></label>
 <div class="two"><label>Language<input id="eLang" list="langList" autocomplete="off" placeholder="English"></label><label>Key<input id="eKey" autocomplete="off" placeholder="G"></label></div>
 <datalist id="langList"><option value="English"><option value="Tagalog"></datalist>
 <label>${c.kind==='chords'?'Chords':'Lyrics'}<textarea id="eBody" spellcheck="false"></textarea></label>
 <p id="eMsg" role="status"></p>
 <button type="button" id="eSave" class="solid">Save to sheet</button><button type="button" id="eCancel">Cancel</button><button type="button" id="eDel" class="danger" hidden>Delete song</button>
</dialog>`;

function initHub(c){
 cfg=c;baseFont=fontSize=+localStorage.getItem('jtv_font_'+c.kind)||c.font;
 playlists=load(c.setsKey,{[c.defaultSet]:[]});curSet=Object.keys(playlists)[0]||'';notesDb=load(c.notesKey,{});
 applyStoredTheme();$('#app').innerHTML=SHELL(c);
 $('#q').oninput=e=>{query=e.target.value;renderSongList()};
 $$('#modeSeg button').forEach(b=>b.onclick=()=>{mode=b.dataset.m;renderSongList()});
 $$('#chips button').forEach(b=>b.onclick=()=>{lang=b.dataset.l;renderSongList()});
 $('#syncBtn').onclick=syncFromGoogleSheets;
 $$('[data-theme-btn]').forEach(b=>b.onclick=toggleThemeMode);
 $('#setSel').onchange=e=>{curSet=e.target.value;renderSongList()};
 $('#setNew').onclick=()=>{if(newSet())renderSongList()};$('#setRen').onclick=renameSet;$('#setDel').onclick=deleteSet;
 $('#back').onclick=closeSong;
 $('#newSong').onclick=()=>openEditor(null);$('#lockBtn').onclick=()=>{sessionStorage.removeItem('jtv_master');renderSongList();toast('Master mode locked.')};
 $('#editBtn').onclick=()=>openEditor(cur);$('#eCancel').onclick=()=>$('#editDlg').close();$('#eSave').onclick=saveSong;$('#eDel').onclick=deleteSong;
 $('#setPick').onchange=e=>{const i=+e.target.value,it=playlists[curSet][i],t=it&&songs.find(x=>sameId(x.id,it.id));if(t)openSong(t,true,i)};
 $$('#tabSeg button').forEach(b=>b.onclick=()=>setTab(+b.dataset.t));
 $('#notes').oninput=e=>{if(!cur)return;notesDb[cur.id]=e.target.value;localStorage.setItem(cfg.notesKey,JSON.stringify(notesDb))};
 history.state||history.replaceState({view:'library'},'');
 renderSongList();
}

/* ---- list ---- */
function renderSongList(){
 const rows=$('#rows');if(!cfg||!rows)return;rows.innerHTML='';
 $$('#modeSeg button').forEach(b=>b.classList.toggle('on',b.dataset.m===mode));
 $$('#chips button').forEach(b=>b.classList.toggle('on',b.dataset.l===lang));
 $('#chips').hidden=$('#q').hidden=mode!=='songs';$('#setBar').hidden=mode!=='sets';$('#masterBar').hidden=!(isMaster()&&mode==='songs');
 if(mode==='sets')return renderSets(rows);
 const q=query.toLowerCase().trim();
 const list=songs.filter(s=>(lang==='All'||s.language===lang)&&((s.title||'').toLowerCase().includes(q)||(s.artist||'').toLowerCase().includes(q)));
 if(!list.length){rows.innerHTML=`<li class="empty">${songs.length?'No songs match your search.':'No songs yet. Tap Sync to load them from the sheet.'}</li>`;return}
 list.forEach(s=>rows.append(songRow(s)));
}
function songRow(s){
 const li=document.createElement('li');li.className='row';
 const b=document.createElement('button');b.className='open';
 b.innerHTML=`<strong>${esc(s.title)}</strong><span>${esc(s.artist||'')}${cfg.kind==='chords'&&s.key?`, key ${esc(s.key)}`:''}</span>`;
 b.onclick=()=>openSong(s,false,null);
 const add=document.createElement('label');add.className='add';add.innerHTML='<span aria-hidden="true">+</span>';
 const sel=document.createElement('select');sel.setAttribute('aria-label','Add '+(s.title||'song')+' to a setlist');
 sel.innerHTML='<option value="" disabled selected>Add to…</option>'+Object.keys(playlists).map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')+'<option value="__new">New setlist…</option>';
 sel.onchange=()=>{let t=sel.value;sel.value='';if(t==='__new'){t=newSet();if(!t)return}addToSet(s,t)};
 add.append(sel);li.append(b,add);return li;
}
function addToSet(s,t){const a=playlists[t];if(!a)return;
 if(a.some(i=>sameId(i.id,s.id)))toast(`Already in ${t}.`);else{a.push({id:s.id,customOffset:0});saveSets();toast(`Added to ${t}.`)}}
function renderSets(rows){
 const names=Object.keys(playlists);
 $('#setSel').innerHTML=names.map(n=>`<option value="${esc(n)}"${n===curSet?' selected':''}>${esc(n)}</option>`).join('');
 $('#setRen').disabled=$('#setDel').disabled=!curSet;
 if(!names.length){rows.innerHTML='<li class="empty">No setlists yet. Tap New to start one.</li>';return}
 const items=playlists[curSet]||[];
 if(!items.length){rows.innerHTML='<li class="empty">This setlist is empty. Tap + on any song to add it.</li>';return}
 items.forEach((it,i)=>{
  const s=songs.find(x=>sameId(x.id,it.id)),li=document.createElement('li');li.className='row';
  const open=document.createElement('button');open.className='open';
  open.innerHTML=s?`<strong><span class="n">${i+1}</span>${esc(s.title)}</strong><span>${esc(s.artist||'')}${cfg.kind==='chords'?`, key ${esc(keyName(s.key,it.customOffset||0))}`:''}</span>`:`<strong><span class="n">${i+1}</span>Song no longer in the sheet</strong><span>Remove it from this setlist</span>`;
  if(s)open.onclick=()=>openSong(s,true,i);else open.disabled=true;
  const ctl=document.createElement('div');ctl.className='ctl';
  ctl.innerHTML=`<button aria-label="Move up"${i?'':' disabled'}>▲</button><button aria-label="Move down"${i<items.length-1?'':' disabled'}>▼</button><button class="danger" aria-label="Remove from setlist">✕</button>`;
  const[up,dn,rm]=ctl.children;up.onclick=()=>moveTrack(i,-1);dn.onclick=()=>moveTrack(i,1);rm.onclick=()=>removeSong(i);
  li.append(open,ctl);rows.append(li)});
}
function newSet(){const n=(prompt('Name for the new setlist')||'').trim();if(!n)return null;if(playlists[n]){toast('That name is already used.');return null}playlists[n]=[];curSet=n;saveSets();return n}
function renameSet(){const n=(prompt('Rename setlist',curSet)||'').trim();if(!n||n===curSet)return;if(playlists[n]){toast('That name is already used.');return}playlists[n]=playlists[curSet];delete playlists[curSet];curSet=n;saveSets();renderSongList()}
function deleteSet(){if(!confirm(`Delete "${curSet}"?`))return;delete playlists[curSet];curSet=Object.keys(playlists)[0]||'';saveSets();renderSongList()}
function moveTrack(i,d){const a=playlists[curSet],j=i+d;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];saveSets();renderSongList()}
function removeSong(i){playlists[curSet].splice(i,1);saveSets();renderSongList()}

/* ---- song view ---- */
function openSong(s,fromSetlist,idx){
 cur=s;fromSet=fromSetlist;setIdx=idx;keyOffset=fromSet?(playlists[curSet][idx].customOffset||0):0;
 fontSize=(fromSet&&playlists[curSet][idx].customFont)||baseFont;
 $('#list').hidden=true;$('#view').hidden=false;window.scrollTo(0,0);renderView();setTab(0);
 if(history.state?.view!=='song')history.pushState({view:'song'},'');
 lockScreen();
}
function closeSong(){history.state?.view==='song'?history.back():showList()}
function showList(){cur=null;$('#view').hidden=true;$('#list').hidden=false;releaseScreen();renderSongList()}
window.addEventListener('popstate',()=>{const v=$('#view');if(v&&!v.hidden)showList()});
function renderView(){
 const s=cur,sh=$('#sheet');
 $('#vTitle').textContent=s.title||'';$('#vSub').textContent=(s.artist||'')+(fromSet?`${s.artist?', in ':'In '}${curSet}`:'');
 $('#ctx').classList.toggle('pick',fromSet);const pick=$('#setPick');pick.hidden=!fromSet;
 if(fromSet)pick.innerHTML=playlists[curSet].map((it,i)=>{const x=songs.find(y=>sameId(y.id,it.id));return x?`<option value="${i}"${i===setIdx?' selected':''}>${i+1}. ${esc(x.title)}</option>`:''}).join('');
 sh.style.setProperty('--fs',fontSize+'px');
 sh.innerHTML=cfg.kind==='chords'?chordsHTML(s.chords,keyOffset):lyricsHTML(s.lyrics||s.content);
 $('#notes').value=notesDb[s.id]??s.notes??'';$('#editBtn').hidden=!isMaster();
 renderDock();
}
function renderDock(){
 const d=$('#dock');let h='';
 if(fromSet){const n=playlists[curSet].length;h+=`<div class="grp"><button id="prev" aria-label="Previous song"${setIdx?'':' disabled'}>‹</button><span>${setIdx+1} of ${n}</span><button id="next" aria-label="Next song"${setIdx<n-1?'':' disabled'}>›</button></div>`}
 h+='<div class="grp"><button id="fdn" aria-label="Smaller text">A−</button><button id="fup" aria-label="Larger text">A+</button></div>';
 if(cfg.kind==='chords')h+=`<div class="grp"><button id="kdn" aria-label="Down a half step">♭</button><button id="krs" class="key" aria-label="Back to original key">${esc(keyName(cur.key||'C',keyOffset))}${keyOffset?`<small>${keyOffset>0?'+':''}${keyOffset}</small>`:''}</button><button id="kup" aria-label="Up a half step">♯</button></div>`;
 d.innerHTML=h;
 $('#fdn').onclick=()=>fontStep(-2);$('#fup').onclick=()=>fontStep(2);
 if(cfg.kind==='chords'){$('#kdn').onclick=()=>keyStep(-1);$('#kup').onclick=()=>keyStep(1);$('#krs').onclick=()=>keyStep(-keyOffset)}
 if(fromSet){$('#prev').onclick=()=>stepSet(-1);$('#next').onclick=()=>stepSet(1)}
}
function fontStep(d){fontSize=Math.max(14,Math.min(cfg.max,fontSize+d));
 if(fromSet&&setIdx!==null){playlists[curSet][setIdx].customFont=fontSize;saveSets()}else{baseFont=fontSize;localStorage.setItem('jtv_font_'+cfg.kind,fontSize)}
 $('#sheet').style.setProperty('--fs',fontSize+'px')}
function keyStep(d){let k=(((keyOffset+d)%12)+12)%12;if(k>6)k-=12;keyOffset=k;
 if(fromSet&&setIdx!==null){playlists[curSet][setIdx].customOffset=keyOffset;saveSets()}renderView()}
function stepSet(d){const a=playlists[curSet];for(let i=setIdx+d;i>=0&&i<a.length;i+=d){const s=songs.find(x=>sameId(x.id,a[i].id));if(s){openSong(s,true,i);return}}}
function setTab(t){$('#sheet').hidden=t===1;$('#notes').hidden=t===0;$$('#tabSeg button').forEach(b=>b.classList.toggle('on',+b.dataset.t===t))}
async function lockScreen(){try{if('wakeLock'in navigator&&!wake)wake=await navigator.wakeLock.request('screen')}catch{}}
function releaseScreen(){try{wake?.release()}catch{}wake=null}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cur){wake=null;lockScreen()}});

/* ---- master access: add, edit and delete songs in the Google Sheet ---- */
let editing=null;
const isMaster=()=>!!sessionStorage.getItem('jtv_master');
async function sheetPost(body){
 try{const r=await fetch(API_URL.split('?')[0],{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({mode:cfg.kind,pass:sessionStorage.getItem('jtv_master'),...body})});return await r.json()}
 catch(e){return{status:'error',message:'Could not reach the sheet. Check your connection.'}}
}
function sheetError(r){
 if(/password/i.test(r.message||'')){sessionStorage.removeItem('jtv_master');$('#editDlg').close();renderSongList();toast('Master password not accepted. Unlock again from the menu.')}
 else $('#eMsg').textContent=r.message||'Could not save to the sheet.';
}
function openEditor(s){
 editing=s;$('#eTitleH').textContent=s?'Edit song':'New song';
 $('#eTitle').value=s?.title||'';$('#eArtist').value=s?.artist||'';$('#eLang').value=s?.language||(lang!=='All'?lang:'');$('#eKey').value=s?.key||'';
 $('#eBody').value=s?((cfg.kind==='chords'?s.chords:(s.lyrics||s.content))||''):'';
 $('#eMsg').textContent='';$('#eDel').hidden=!s;$('#editDlg').showModal();
}
async function saveSong(){
 const title=$('#eTitle').value.trim();if(!title){$('#eMsg').textContent='Title is required.';return}
 const btn=$('#eSave');btn.disabled=true;btn.textContent='Saving…';
 const rec={id:editing?editing.id:String(Date.now()),title,artist:$('#eArtist').value.trim(),language:$('#eLang').value.trim(),key:$('#eKey').value.trim(),content:$('#eBody').value};
 const r=await sheetPost({action:'save',...rec});
 btn.disabled=false;btn.textContent='Save to sheet';
 if(r.status!=='success')return sheetError(r);
 const field=cfg.kind==='chords'?'chords':'lyrics',song={id:r.id||rec.id,title:rec.title,artist:rec.artist,language:rec.language,key:rec.key,[field]:rec.content};
 const i=songs.findIndex(x=>sameId(x.id,song.id));if(i>=0)songs[i]={...songs[i],...song};else songs.push(song);
 songs.sort((a,b)=>(a.title||'').localeCompare(b.title||''));
 localStorage.setItem(cfg.dbKey,JSON.stringify(songs));$('#editDlg').close();
 toast(editing?'Saved to the sheet.':'Song added to the sheet.');
 if(cur&&editing){cur=songs.find(x=>sameId(x.id,song.id));renderView()}else renderSongList();
}
async function deleteSong(){
 if(!editing||!confirm(`Delete "${editing.title}" from the sheet? You can only undo this from the sheet's version history.`))return;
 const r=await sheetPost({action:'delete',id:editing.id});if(r.status!=='success')return sheetError(r);
 const i=songs.findIndex(x=>sameId(x.id,editing.id));if(i>=0)songs.splice(i,1);
 localStorage.setItem(cfg.dbKey,JSON.stringify(songs));$('#editDlg').close();toast('Song deleted.');closeSong();
}
function initHome(verify){
 applyStoredTheme();
 $('#themeBtn').onclick=toggleThemeMode;$('#aboutBtn').onclick=()=>$('#aboutDlg').showModal();$('#verBtn').onclick=()=>$('#verDlg').showModal();
 const btn=$('#masterBtn'),dlg=$('#masterDlg'),paint=()=>{const on=isMaster();$('#mOff').hidden=on;$('#mOn').hidden=!on;btn.textContent=on?'Master’s access: on':'Master’s access';$('#mMsg').textContent=''};
 paint();btn.onclick=()=>{paint();dlg.showModal()};
 $('#mUnlock').onclick=async()=>{const p=$('#mPass').value;if(!p)return;const b=$('#mUnlock');b.disabled=true;b.textContent='Checking…';
  const r=await verify(p);b.disabled=false;b.textContent='Unlock';
  if(r.status==='success'){sessionStorage.setItem('jtv_master',p);$('#mPass').value='';paint();toast('Master mode is on.')}else $('#mMsg').textContent=r.message||'Could not unlock.'};
 $('#mLock').onclick=()=>{sessionStorage.removeItem('jtv_master');paint();toast('Master mode locked.')};
}
