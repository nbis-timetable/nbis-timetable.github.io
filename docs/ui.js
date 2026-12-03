import {icon} from './icons.js';
import {DAYS,CLASSES} from './model.js';
export const $=id=>document.getElementById(id);
/** Resolve a form field rendered by the active view. */
export const control=id=>/** @type {HTMLInputElement | HTMLSelectElement} */($(id));
export const dialog=()=>/** @type {HTMLDialogElement} */($('dialog'));
export const actionButtons=selector=>Array.from(document.querySelectorAll(selector)).filter(el=>el instanceof HTMLButtonElement);
export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let stored={};
try{stored=JSON.parse(localStorage.getItem('classframe.preferences')||'{}')||{}}catch{}
export const prefs={klass:'9A',lang:'en',theme:'system',view:matchMedia('(max-width:700px)').matches?'daily':'weekly',teacher:false,room:false,category:false,...stored};
if(!CLASSES.includes(prefs.klass))prefs.klass='9A';
export const savePrefs=()=>{try{localStorage.setItem('classframe.preferences',JSON.stringify(prefs))}catch{}document.documentElement.dataset.theme=prefs.theme;document.documentElement.lang=prefs.lang};
export const T=(en,mn)=>prefs.lang==='mn'?mn:en;
export const dayLabel=i=>prefs.lang==='mn'?['Даваа','Мягмар','Лхагва','Пүрэв','Баасан','Бямба','Ням'][i]:[...DAYS,'Saturday','Sunday'][i];
const translations={Health:'Эрүүл мэнд',Business:'Бизнес',Art:'Урлаг','Mongolian language':'Монгол хэл','History social science':'Түүх, нийгмийн ухаан','Geography':'Газар зүй','English language':'Англи хэл','Chinese language':'Хятад хэл','Japanese language':'Япон хэл','Art design':'Урлаг, дизайн','Physical education':'Биеийн тамир','Business studies':'Бизнес судлал','Music':'Хөгжим','ICT':'МХТ','Mathematics':'Математик','Chemistry':'Хими','Physics':'Физик','Biology':'Биологи'};
export const subject=s=>prefs.lang==='mn'?(translations[s]??s):s;
export const category=c=>({'ЭМ':T('Health','Эрүүл мэнд'),Standard:T('Mongolian Standard','Үндэсний хөтөлбөр'),CT:T('Class time','Ангийн цаг'),ASC:T('After-school club','Дугуйлан'),Mentoring:T('Mentoring','Зөвлөх цаг'),Meeting:T('Staff meeting','Багш нарын хурал'),'Needs verification':T('Needs verification','Нягтлах шаардлагатай')}[c]??c);
export const tone=c=>({'IGCSE':'blue','Checkpoint':'pink','AS & A Level':'sand','CT':'teal','ASC':'purple','Mentoring':'green','ЭМ':'lime','Needs verification':'amber'}[c]||'standard');
export const iconText=(name,label)=>icon(name)+'<span>'+esc(label)+'</span>';
export const btn=(id,label,name='',primary=false)=>'<button type="button" id="'+id+'" class="btn '+(primary?'primary':'')+'">'+(name?iconText(name,label):esc(label))+'</button>';
export const options=(values,selected,display=x=>x)=>values.map(v=>'<option value="'+esc(v)+'" '+(String(v)===String(selected)?'selected':'')+'>'+esc(display(v))+'</option>').join('');
export const label=(title,el)=>'<label class="field"><span>'+esc(title)+'</span>'+el+'</label>';
export function modal(title,html,wide=false) {
  const el=dialog();el.classList.toggle('wide',wide);$('modalTitle').textContent=title;$('modalContent').innerHTML=html;$('close').ariaLabel=T('Close','Хаах');if(!el.open)el.showModal();
}
export const close=()=>dialog().close();
let timer;
export function toast(message){clearTimeout(timer);const note=$('toast');(dialog().open?dialog():document.body).append(note);note.textContent=message;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,6500)}
export const run=fn=>async e=>{try{await fn(e)}catch(error){toast(error.message||String(error))}};
export const bind=(id,fn)=>{if($(id))$(id).onclick=run(fn)};
export function download(text,name,type) {
  const url=URL.createObjectURL(new Blob([text],{type})), a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export const unknown=T('Needs verification','Нягтлах шаардлагатай');

