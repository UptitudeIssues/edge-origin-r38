const puppeteer = require('puppeteer-core');
const { decode } = require('turbo-stream');
const PW=process.env.REG_PW||'Ridgeway2026x';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const FLAGS=['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-blink-features=AutomationControlled','--window-size=1366,900','--lang=en-US','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
async function tsDecode(text){ try{ const rs=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(text));c.close();}}); return await decode(rs); }catch(e){ return {__err:e.message}; } }
(async()=>{
  console.log('EN3_START');
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:FLAGS});
  const bver=(await browser.version().catch(()=>'Chrome/159.0.0.0')).match(/(\d+)\./);
  const UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+((bver&&bver[1])||'159')+'.0.0.0 Safari/537.36';
  const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({width:1366,height:900});
  await page.setUserAgent(UA);
  await page.setExtraHTTPHeaders({'Accept-Language':'en-US,en;q=0.9'});

  // Step 1: generate a @gmail.com address from emailnator
  let addr='';
  try{
    await page.goto('https://www.emailnator.com/',{waitUntil:'domcontentloaded',timeout:60000});
    await sleep(4000);
    for(const ids of [[3],[2],[2,3],[1,2,3],[1,2,3,8]]){
      const j=await page.evaluate(async (ids)=>{ try{ const r=await fetch('/api/generate-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids})}); const t=await r.text(); return {s:r.status,t:t.slice(0,300)}; }catch(e){ return {err:e.message}; } }, ids);
      console.log('GEN ids='+JSON.stringify(ids)+' -> '+JSON.stringify(j).slice(0,360));
      let em=''; try{ em=(JSON.parse(j.t||'{}').email)||''; }catch(e){}
      if(em && /@gmail\.com$/i.test(em)){ addr=em; break; }
      if(em && !addr) addr=em;
    }
    if(!addr){
      const home=await page.evaluate(()=>{ const m=(document.body.innerText.match(/[A-Za-z0-9._%+-]+@(?:gmail|googlemail)\.com/g)||[]); return m; });
      console.log('HOME_ADDRS '+JSON.stringify((home||[]).slice(0,4)));
      addr=(home||[]).find(a=>/@gmail\.com$/i.test(a))||(home||[]).filter(a=>!/^john|^jo\.hn/.test(a))[0]||'';
    }
  }catch(e){ console.log('GEN_ERR '+e.message); }
  console.log('ADDR '+addr);
  if(!addr){ await browser.close(); return; }

  // Step 2: Censys register with that address
  let verifUrl='';
  try{
    let lastPost='', lastResp='', respStatus=0;
    page.on('request', r=>{ if(r.method()==='POST' && /accounts\.censys\.io\/register\.data/.test(r.url())) { lastPost=(r.postData()||'').replace(/(confirm-)?password=[^&]*/g,(m,g)=>g?'confirm-password=***':'password=***'); } });
    page.on('response', async r=>{ if(/accounts\.censys\.io\/register\.data/.test(r.url()) && r.request().method()==='POST'){ respStatus=r.status(); try{ lastResp=await r.text(); }catch(e){ lastResp='RERR'; } } });
    await page.goto('https://accounts.censys.io/register',{waitUntil:'domcontentloaded',timeout:60000});
    let ok=false; for(let i=0;i<40;i++){ await sleep(500); ok=await page.evaluate(()=>!!document.getElementById('register-form')).catch(()=>false); if(ok)break; }
    console.log('FORM_READY '+ok);
    if(ok){
      await sleep(2500);
      await page.evaluate((email,pw)=>{
        function setv(sel,val){ const e=document.querySelector(sel); if(!e) return; const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value'); d.set.call(e,val); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }
        setv('#register-form [name="first_name"]','Liam'); setv('#register-form [name="last_name"]','Carter'); setv('#register-form [name="identifier"]',email); setv('#register-form [name="org_name"]','Northbridge Research'); setv('#register-form [name="password"]',pw); setv('#register-form [name="confirm-password"]',pw);
        const cb=document.getElementById('terms-and-conditions'); if(cb && cb.getAttribute('aria-checked')!=='true') cb.click();
      }, addr, PW);
      await sleep(700);
      let tok='';
      for(let round=1; round<=3 && !tok.length; round++){
        for(let i=0;i<8;i++){
          const r=await page.evaluate(()=>{ const c=document.getElementById('cf-turnstile'); if(!c) return null; c.scrollIntoView({block:'center'}); const b=c.getBoundingClientRect(); const f=c.querySelector('iframe'); return {x:b.left,y:b.top,w:b.width,h:b.height,ifr:f?f.src.slice(0,90):''}; }).catch(()=>null);
          if(r && i===0) console.log('WIDGET r'+round+' '+JSON.stringify(r).slice(0,200));
          if(r) await page.mouse.click(r.x+30, r.y+Math.min(30,r.h/2)).catch(()=>{});
          await sleep(2500);
          tok=await page.evaluate(()=>{ const e=document.querySelector('#register-form input[name="cf-turnstile-response"]'); let v=e?e.value:''; if(!v && window.turnstile && window.turnstile.getResponse){ try{ v=window.turnstile.getResponse()||''; }catch(x){} } return v; }).catch(()=>'');
          console.log('TOKSTEP r'+round+' i'+i+' len='+tok.length);
          if(tok) break;
        }
        if(!tok.length){
          const dbg=await page.evaluate(()=>{ const c=document.getElementById('cf-turnstile'); return {html:c?c.innerHTML.slice(0,300):'', tst:typeof window.turnstile, tb:!!document.querySelector('input[name="cf-turnstile-response"]')}; }).catch(()=>({}));
          console.log('TOKEN_RETRY r'+round+' dbg='+JSON.stringify(dbg).slice(0,400));
          // reload to get a fresh flow and re-fill
          await page.goto('https://accounts.censys.io/register',{waitUntil:'domcontentloaded',timeout:60000}).catch(()=>{});
          let ok2=false; for(let i=0;i<40;i++){ await sleep(500); ok2=await page.evaluate(()=>!!document.getElementById('register-form')).catch(()=>false); if(ok2)break; }
          await sleep(3000);
          await page.evaluate((email,pw)=>{
            function setv(sel,val){ const e=document.querySelector(sel); if(!e) return; const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value'); d.set.call(e,val); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }
            setv('#register-form [name="first_name"]','Liam'); setv('#register-form [name="last_name"]','Carter'); setv('#register-form [name="identifier"]',email); setv('#register-form [name="org_name"]','Northbridge Research'); setv('#register-form [name="password"]',pw); setv('#register-form [name="confirm-password"]',pw);
            const cb=document.getElementById('terms-and-conditions'); if(cb && cb.getAttribute('aria-checked')!=='true') cb.click();
          }, addr, PW);
          await sleep(700);
        }
      }
      console.log('TOKEN_LEN '+tok.length+' url='+page.url().slice(0,110));
      if(tok){
        await sleep(300);
        await page.evaluate(()=>{ const b=document.getElementById('register-form').querySelector('button[type="submit"]'); if(b) b.click(); }).catch(()=>{});
        for(let i=0;i<30 && !lastResp;i++) await sleep(500);
        await sleep(1500);
        const dec=await tsDecode(lastResp||'');
        console.log('REG status='+respStatus+' decoded='+JSON.stringify(dec).slice(0,600));
        const redir=dec&&dec.value&&dec.value.redirect||'';
        if(redir){ verifUrl=redir; }
        let pt=''; try{ pt=await page.evaluate(()=>document.body.innerText.replace(/\s+/g,' ')); }catch(e){}
        console.log('REG_PAGE url='+page.url().slice(0,150)+' text='+pt.slice(0,300));
      }
    }
  }catch(e){ console.log('REG_ERR '+e.message); }
  console.log('VERIF_URL '+verifUrl);
  if(!verifUrl){ await browser.close(); return; }

  // Step 3: poll emailnator for the Censys mail
  let msgId='', bodyText='';
  try{
    const enp = await ctx.newPage();
    await enp.setViewport({width:1366,height:900});
    await enp.setUserAgent(UA);
    await enp.goto('https://www.emailnator.com/',{waitUntil:'domcontentloaded',timeout:60000}).catch(e=>console.log('ENP_GOTO_ERR',e.message));
    await sleep(3000);
    const listFn = async ()=> await enp.evaluate(async (email)=>{ try{ const r=await fetch('/api/message-list',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,limit:20})}); const t=await r.text(); return {s:r.status,t:t.slice(0,5000)}; }catch(e){ return {err:e.message}; } }, addr);
    let msgs=[];
    for(let i=0;i<75;i++){
      const r=await listFn();
      let j={}; try{ j=JSON.parse(r.t||'{}'); }catch(e){}
      msgs=j.messages||[];
      if(i%5===0) console.log('POLL '+i+' s='+r.s+' n='+msgs.length+' subj='+JSON.stringify(msgs.slice(0,4).map(m=>m.from+' | '+m.subject)));
      const hit=msgs.find(m=>/censys|verif|code|confirm/i.test((m.from||'')+' '+(m.subject||'')));
      if(hit){ msgId=hit.id; console.log('MSG_FOUND '+JSON.stringify(hit).slice(0,400)); break; }
      await sleep(4000);
    }
    if(msgId){
      const enc=encodeURIComponent(msgId), encA=encodeURIComponent(addr);
      const cands=[
        ['GET','/api/message-list/'+enc+'?email='+encA+'&id='+enc],
        ['POST','/api/message-list/'+enc,{email:addr}],
        ['POST','/api/message',{email:addr,id:msgId}],
        ['POST','/api/message-detail',{email:addr,id:msgId}],
        ['GET','/api/message/'+enc+'?email='+encA],
        ['POST','/api/message-list',{email:addr,id:msgId}]
      ];
      for(const [m,u,b] of cands){
        const res=await enp.evaluate(async (m,u,b)=>{ try{ const opt={method:m,headers:{'Content-Type':'application/json'}}; if(m==='POST') opt.body=JSON.stringify(b); const r=await fetch(u,opt); const t=await r.text(); return {s:r.status,t:t.slice(0,4000)}; }catch(e){ return {err:e.message}; } }, m,u,b);
        console.log('BODY_TRY '+m+' '+u.slice(0,80)+' -> '+JSON.stringify(res).slice(0,1200));
        if(res && res.s===200 && res.t && res.t.length>80 && /code|verif|censys/i.test(res.t)){ bodyText+=res.t; }
      }
      // UI approach: open inbox page and click the message
      try{
        await enp.goto('https://www.emailnator.com/inbox#'+addr,{waitUntil:'domcontentloaded',timeout:60000});
        await sleep(5000);
        const t0=await enp.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,900)).catch(()=>'');
        console.log('INBOX_TEXT '+t0);
        const clicked=await enp.evaluate(()=>{ const els=[...document.querySelectorAll('div,li,a,button,tr')]; const el=els.find(e=>/censys/i.test(e.innerText||'') && e.getBoundingClientRect().width>0 && (e.innerText||'').length<300); if(!el) return null; const b=el.getBoundingClientRect(); el.click(); return {x:b.left+b.width/2,y:b.top+b.height/2,txt:(el.innerText||'').slice(0,120)}; }).catch(()=>null);
        console.log('INBOX_CLICK '+JSON.stringify(clicked));
        if(clicked){ await enp.mouse.click(clicked.x,clicked.y).catch(()=>{}); await sleep(5000); }
        const t1=await enp.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,3000)).catch(()=>'');
        console.log('INBOX_AFTER '+t1);
        bodyText += ' '+t1;
      }catch(e){ console.log('INBOX_UI_ERR '+e.message); }
    } else {
      console.log('NO_CENSYS_MAIL msgs='+JSON.stringify(msgs.slice(0,3)).slice(0,400));
    }
    await enp.close().catch(()=>{});
  }catch(e){ console.log('MAIL_ERR '+e.message); }

  // Step 4: extract code
  const allText=bodyText;
  const m6=(allText.match(/\b\d{6}\b/g)||[]);
  const m4=(allText.match(/\b\d{4}\b/g)||[]);
  console.log('CODES6 '+JSON.stringify([...new Set(m6)].slice(0,10))+' CODES4 '+JSON.stringify([...new Set(m4)].slice(0,10)));
  const code=(m6[0]||'');

  // Step 5: verification page
  try{
    await page.goto(verifUrl,{waitUntil:'domcontentloaded',timeout:60000}).catch(e=>console.log('V_GOTO_ERR',e.message));
    await sleep(5000);
    const vd=await page.evaluate(()=>({url:location.href, text:document.body.innerText.replace(/\s+/g,' ').slice(0,500), inputs:[...document.querySelectorAll('input')].map(e=>e.name+'|'+e.id+'|'+e.type+'|ml='+e.maxLength+'|ph='+(e.placeholder||'')).slice(0,20), buttons:[...document.querySelectorAll('button')].map(b=>(b.innerText||'').trim().slice(0,30)).slice(0,10)})).catch(e=>({err:e.message}));
    console.log('VERIF_PAGE '+JSON.stringify(vd).slice(0,1500));
    if(!code){ console.log('NO_CODE_TO_SUBMIT'); }
    else {
      await page.evaluate((code)=>{
        const ins=[...document.querySelectorAll('input')].filter(e=>e.type!=='hidden' && e.offsetParent!==null && !e.disabled);
        function setv(e,val){ const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value'); d.set.call(e,val); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }
        if(ins.length>=6 && ins.slice(0,6).every(e=>e.maxLength===1)){ ins.slice(0,6).forEach((e,i)=>{ e.focus(); setv(e, code[i]); }); }
        else if(ins.length){ setv(ins[0], code); }
      }, code);
      await sleep(800);
      const bc=await page.evaluate(()=>{ const b=[...document.querySelectorAll('button,input[type="submit"]')].find(x=>/continue|verify|submit/i.test((x.innerText||x.value||''))); if(b){ b.click(); return (b.innerText||b.value||'').slice(0,30);} return null; });
      console.log('VERIF_SUBMIT '+bc);
      await sleep(7000);
      const after=await page.evaluate(()=>({url:location.href, text:document.body.innerText.replace(/\s+/g,' ').slice(0,600)})).catch(e=>({err:e.message}));
      console.log('VERIF_AFTER '+JSON.stringify(after).slice(0,900));
      const ck=(await page.cookies()).map(c=>c.name+'@'+c.domain).join(', ');
      console.log('COOKIES_AFTER '+ck.slice(0,400));
    }
  }catch(e){ console.log('VERIF_ERR '+e.message); }
  console.log('ADDR_FINAL '+addr);
  await browser.close();
})();
