const puppeteer = require('puppeteer-core');
const { decode } = require('turbo-stream');
const CANDS=(process.env.CANDIDATES||'').split(',').map(s=>s.trim()).filter(Boolean);
const PW=process.env.REG_PW||'Ridgeway2026x';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const FLAGS=['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-blink-features=AutomationControlled','--window-size=1366,900','--lang=en-US','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
async function tsDec(text){ try{ const rs=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(text));c.close();}}); const v=await decode(rs); return JSON.stringify(v); }catch(e){ return 'TSERR:'+e.message; } }
(async()=>{
  console.log('REGTEST_START n='+CANDS.length);
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:FLAGS});
  const bver=(await browser.version().catch(()=>'Chrome/159.0.0.0')).match(/(\d+)\./);
  const UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+((bver&&bver[1])||'159')+'.0.0.0 Safari/537.36';
  let idx=0;
  for(const cand of CANDS){
    idx++;
    const [label,email]=cand.split('|');
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({width:1366,height:900});
    await page.setUserAgent(UA);
    await page.setExtraHTTPHeaders({'Accept-Language':'en-US,en;q=0.9'});
    let lastPost='', lastResp='', respStatus=0;
    page.on('request', r=>{ if(r.method()==='POST' && /accounts\.censys\.io\/register\.data/.test(r.url())) { const pd=r.postData()||''; lastPost=pd.replace(/(confirm-)?password=[^&]*/g, (m,g)=>g?'confirm-password=***':'password=***'); } });
    page.on('response', async r=>{ if(/accounts\.censys\.io\/register\.data/.test(r.url()) && r.request().method()==='POST'){ respStatus=r.status(); try{ lastResp=await r.text(); }catch(e){ lastResp='RERR:'+e.message; } } });
    try{
      await page.goto('https://accounts.censys.io/register',{waitUntil:'domcontentloaded',timeout:60000});
      let ok=false; for(let i=0;i<40;i++){ await sleep(500); ok=await page.evaluate(()=>!!document.getElementById('register-form')).catch(()=>false); if(ok)break; }
      if(!ok){ console.log('ATT '+idx+' '+label+' '+email+' FORM_NOT_READY'); await ctx.close(); continue; }
      await sleep(2500);
      await page.evaluate((email,pw)=>{
        function setv(sel,val){ const e=document.querySelector(sel); if(!e) return; const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value'); d.set.call(e,val); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }
        setv('#register-form [name="first_name"]','Liam'); setv('#register-form [name="last_name"]','Carter'); setv('#register-form [name="identifier"]',email); setv('#register-form [name="org_name"]','Northbridge Research'); setv('#register-form [name="password"]',pw); setv('#register-form [name="confirm-password"]',pw);
        const cb=document.getElementById('terms-and-conditions'); if(cb && cb.getAttribute('aria-checked')!=='true') cb.click();
      }, email, PW);
      await sleep(700);
      let tok='';
      for(let i=0;i<8;i++){
        const r=await page.evaluate(()=>{ const c=document.getElementById('cf-turnstile'); if(!c) return null; c.scrollIntoView({block:'center'}); const b=c.getBoundingClientRect(); return {x:b.left,y:b.top,w:b.width,h:b.height}; }).catch(()=>null);
        if(r) await page.mouse.click(r.x+30, r.y+Math.min(30,r.h/2)).catch(()=>{});
        await sleep(2500);
        tok=await page.evaluate(()=>{ const e=document.querySelector('#register-form input[name="cf-turnstile-response"]'); return e?e.value:''; }).catch(()=>'');
        if(tok) break;
      }
      console.log('ATT '+idx+' '+label+' '+email+' token_len='+tok.length+' flow='+(await page.evaluate(()=>location.search).catch(()=>'')));
      if(!tok.length){ await ctx.close(); continue; }
      await sleep(300);
      await page.evaluate(()=>{ const b=document.getElementById('register-form').querySelector('button[type="submit"]'); if(b) b.click(); }).catch(()=>{});
      for(let i=0;i<30 && !lastResp;i++) await sleep(500);
      await sleep(2500);
      let decObj=null, dec='';
      try{ const rs=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(lastResp||''));c.close();}}); decObj=await decode(rs); dec=JSON.stringify(decObj); }catch(e){ dec='TSERR:'+e.message; }
      const emsg = decObj && decObj.value && decObj.value.data ? decObj.value.data.errorMessage : undefined;
      let bodyHasToken=false; try{ bodyHasToken=/cf-turnstile-response=1\./.test(lastPost)||/cf-turnstile-response=[^&]{20,}/.test(lastPost); }catch(e){}
      console.log('ATT '+idx+' RESULT status='+respStatus+' hasTokInBody='+bodyHasToken+' err='+JSON.stringify(emsg)+' raw='+(lastResp||'').slice(0,300));
      console.log('ATT '+idx+' DECODED '+dec.slice(0,500));
      let pt=''; try{ pt=await page.evaluate(()=>document.body.innerText.replace(/\s+/g,' ')); }catch(e){}
      console.log('ATT '+idx+' PAGE url='+page.url().slice(0,120)+' text='+pt.slice(0,240));
      const success = respStatus===200 && decObj && !emsg;
      if(success){ console.log('REG_SUCCESS_EMAIL '+email); await ctx.close(); break; }
    }catch(e){ console.log('ATT '+idx+' '+label+' ERR '+e.message); }
    await ctx.close();
    await sleep(2500);
  }
  await browser.close();
})();
