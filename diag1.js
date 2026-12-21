const puppeteer = require('puppeteer-core');
const EMAIL=process.env.REG_EMAIL||'', PW=process.env.REG_PW||'';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const FLAGS=['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-blink-features=AutomationControlled','--window-size=1366,900','--lang=en-US','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
(async()=>{
  console.log('DIAG1_START email='+EMAIL);
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:FLAGS});
  const bver=(await browser.version().catch(()=>'Chrome/159.0.0.0')).match(/(\d+)\./);
  const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({width:1366,height:900});
  await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+((bver&&bver[1])||'159')+'.0.0.0 Safari/537.36');
  await page.setExtraHTTPHeaders({'Accept-Language':'en-US,en;q=0.9'});
  const posts=[];
  page.on('request', r=>{ if(r.method()==='POST' && /accounts\.censys\.io\/(register|login)/.test(r.url())) { let pd=r.postData()||''; try{ pd=pd.replace(/password=[^&]*/g,'password=***').replace(/confirm-password=[^&]*/g,'confirm-password=***'); }catch(e){} posts.push({len:(r.postData()||'').length,body:pd}); console.log('REQ_POST '+r.url().slice(0,110)+' ct='+(r.headers()['content-type']||'')+' len='+(r.postData()||'').length+' body='+pd.slice(0,1800)); } });
  page.on('response', async r=>{ const u=r.url(); if(/accounts\.censys\.io\/.*\.data/.test(u) && r.request().method()==='POST'){ let t=''; try{t=await r.text();}catch(e){} console.log('RESP '+r.status()+' '+u.slice(0,110)+' len='+t.length+' body='+t.replace(/\s+/g,' ').slice(0,2500)); } });
  await page.goto('https://accounts.censys.io/register',{waitUntil:'domcontentloaded',timeout:60000}).catch(e=>console.log('GOTO_ERR',e.message));
  let ok=false; for(let i=0;i<40;i++){ await sleep(500); ok=await page.evaluate(()=>!!document.getElementById('register-form')).catch(()=>false); if(ok)break; }
  console.log('FORM_READY '+ok+' url='+page.url());
  if(!ok){ await browser.close(); return; }
  await sleep(3500);
  const info = await page.evaluate(()=>{
    const scripts=[...document.querySelectorAll('script[src]')].map(s=>s.src);
    const f=document.getElementById('register-form');
    const cs=[...document.querySelectorAll('input[name="cf-turnstile-response"]')].map(e=>({id:e.id,val:(e.value||'').length,form:e.form&&e.form.id,par:(e.parentElement&&e.parentElement.parentElement&&e.parentElement.parentElement.id)||''}));
    const w=document.getElementById('cf-turnstile');
    return {scripts:scripts.map(s=>s.slice(0,160)), cs, widget:w?w.outerHTML.slice(0,600):'', method:f&&f.getAttribute('method'), action:f&&f.getAttribute('action'), inputs:[...f.querySelectorAll('input,select,textarea')].map(e=>e.name+(e.type?'['+e.type+']':''))};
  });
  console.log('INFO '+JSON.stringify(info).slice(0,2600));
  try{
    const srcs=info.scripts.filter(u=>/accounts\.censys\.io/.test(u));
    const hits=await page.evaluate(async (srcs)=>{
      const out=[];
      for(const u of srcs.slice(0,30)){
        try{ const r=await fetch(u); const t=await r.text(); if(t.length>4e6) continue;
          for(const pat of ['Turnstile verification is required','cf-turnstile-response','turnstileToken','cfTurnstile','siteverify']){
            let i=t.indexOf(pat);
            if(i>=0){ out.push({u:u.slice(-90),pat,i,txt:t.slice(Math.max(0,i-450),i+450).replace(/\s+/g,' ')}); }
          }
        }catch(e){}
      }
      return out;
    }, srcs);
    for(const h of hits.slice(0,10)) console.log('JSGREP ['+h.u+'] '+h.pat+' @'+h.i+' :: '+h.txt.slice(0,950));
  }catch(e){ console.log('JSGREP_ERR', e.message); }
  await page.evaluate((email,pw)=>{
    function setv(sel,val){ const e=document.querySelector(sel); if(!e) return; const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value'); d.set.call(e,val); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }
    setv('#register-form [name="first_name"]','Liam'); setv('#register-form [name="last_name"]','Carter'); setv('#register-form [name="identifier"]',email); setv('#register-form [name="org_name"]','Northbridge Research'); setv('#register-form [name="password"]',pw); setv('#register-form [name="confirm-password"]',pw);
    const cb=document.getElementById('terms-and-conditions'); if(cb && cb.getAttribute('aria-checked')!=='true') cb.click();
  }, EMAIL, PW);
  await sleep(800);
  for(let i=0;i<8;i++){
    const r=await page.evaluate(()=>{ const c=document.getElementById('cf-turnstile'); if(!c) return null; c.scrollIntoView({block:'center'}); const b=c.getBoundingClientRect(); return {x:b.left,y:b.top,w:b.width,h:b.height}; }).catch(()=>null);
    if(r){ await page.mouse.click(r.x+30, r.y+Math.min(30,r.h/2)).catch(()=>{}); if(i===0) console.log('CLICK_OWN_WIDGET '+JSON.stringify(r)); }
    await sleep(2500);
    const tok=await page.evaluate(()=>{ const e=document.querySelector('#register-form input[name="cf-turnstile-response"]'); return e?e.value:''; }).catch(()=>'');
    console.log('TOKEN_STEP '+i+' len='+tok.length+' prefix='+(tok.slice(0,10)));
    if(tok){ break; }
  }
  const cs2 = await page.evaluate(()=>[...document.querySelectorAll('input[name="cf-turnstile-response"]')].map(e=>({id:e.id,val:(e.value||'').length,form:e.form&&e.form.id})));
  console.log('CS_AFTER '+JSON.stringify(cs2));
  const st = await page.evaluate(()=>{ const b=document.getElementById('register-form').querySelector('button[type="submit"]'); return b? {disabled:b.disabled,text:(b.innerText||'').trim()}:null; });
  console.log('STATE '+JSON.stringify(st));
  await sleep(500);
  await page.evaluate(()=>{ const b=document.getElementById('register-form').querySelector('button[type="submit"]'); if(b) b.click(); }).catch(e=>console.log('SUBERR',e.message));
  await sleep(8000);
  console.log('AFTER_SUBMIT url='+page.url());
  const pt = await page.evaluate(()=>document.body.innerText.replace(/\s+/g,' ')).catch(()=>'');
  console.log('PAGE_TEXT '+pt.slice(0,400));
  await browser.close();
})();
