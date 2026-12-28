/* Native preferences only; never fetch or send religious preferences to external services. */
(() => {
 // Copy only a clean, explicitly public route, never a personal or subscription token.
 const publicPath = /^(?:\/|\/(?:calendar(?:\/subscribe|\/api)?|explore|liturgy|holidays|churches|leaders|live|rezar|about|pilgrimages|faq|privacy|terms|copyright|advertising|corrections)|\/(?:day\/\d{4}-\d{2}-\d{2}|date\/\d{2}-\d{2}|saint\/[a-z0-9-]+)|\/(?:pt|en|es|it)\/(?:faq|calendar\/subscribe|guides(?:\/[a-z0-9-]+)?|(?:saint|santo)\/[a-z0-9-]+))$/;
 document.documentElement.classList.add('sdd-copy-ready');
 document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-sdd-copy-public]');if(!button)return;
  const panel=button.closest('.browser-favorites');if(!panel)return;
  const path=publicPath.test(location.pathname)?location.pathname:'/';
  const link='https://www.santosdodia.com'+path;
  const input=panel.querySelector('[data-sdd-public-link]'),status=panel.querySelector('[data-sdd-copy-status]');
  if(input){input.value=link;input.hidden=false}
  try{await navigator.clipboard.writeText(link);if(status)status.textContent=button.dataset.copied||''}
  catch{if(input){input.focus();input.select()}if(status)status.textContent=button.dataset.manual||''}
 });
 const lang = document.documentElement.lang === 'pt-PT' ? 'pt' : document.documentElement.lang;
 const languages = document.querySelector('[data-sdd-language]');
 const church = document.querySelector('[data-sdd-church]');
 if(!languages&&!church)return; // Interactive React pages manage their own preferences.
 const save = (key, value) => { try { localStorage.setItem(key,value); document.cookie=key+'='+encodeURIComponent(value)+'; path=/; max-age=31536000; samesite=lax'; } catch {} };
 if(languages){
  const targets=new Map();
  document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(item=>{const code=item.hreflang==='pt-PT'?'pt':item.hreflang;try{const u=new URL(item.href);if(u.origin===location.origin)targets.set(code,u.href)}catch{}});
  for(const opt of languages.options) opt.disabled=opt.value!==lang&&!targets.has(opt.value);
  languages.value=lang;
  languages.addEventListener('change',()=>{const url=targets.get(languages.value);if(url){save('sdd-locale',languages.value);location.assign(url)}else languages.value=lang;});
 }
 if(church){
  const apply=value=>{church.value=value;const picker=church.closest('label');if(picker){picker.className='church-picker '+(value==='all'?'church-all':'tradition-'+value.replaceAll('-','_'));}};
  try{const saved=localStorage.getItem('sdd-tradition');if(Array.from(church.options).some(opt=>opt.value===saved))apply(saved)}catch{}
  church.addEventListener('change',()=>{apply(church.value);save('sdd-tradition',church.value)});
 }
 // An explicit language-specific page links back into the interactive product.
 // Persist the language only on an intentional first-party navigation.
 document.addEventListener('click',event=>{const a=event.target.closest?.('a[href]');if(!a)return;try{const u=new URL(a.href);if(u.origin===location.origin&&!/^\/(en|es|pt|it)\//.test(u.pathname))save('sdd-locale',lang)}catch{}});
})();
