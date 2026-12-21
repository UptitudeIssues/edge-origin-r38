const puppeteer = require('puppeteer-core');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const URL=process.env.PROBE_URL||'https://example.com';
const CLICK=(process.env.CLICK_TEXT||'').split('|').filter(Boolean);
const WAIT=parseInt(process.env.WAIT_MS||'7000',10);
const FLAGS=['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-blink-features=AutomationControlled','--window-size=1366,900','--lang=en-US','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
(async()=>{
  console.log('PROBE_START url='+URL);
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:FLAGS});
  const bver=(await browser.version().catch(()=>'Chrome/159.0.0.0')).match(/(\d+)\./);
  const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({width:1366,height:900});
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+((bver&&bver[1])||'131')+'.0.0.0 Safari/537.36');
  await page.setExtraHTTPHeaders({'Accept-Language':'en-US,en;q=0.9'});
  const xhr=[];
  page.on('request', r=>{ const t=r.resourceType(); if(t==='xhr'||t==='fetch') xhr.push(r.method()+' '+r.url().slice(0,180)+(r.postData()?' body='+String(r.postData()).slice(0,200):'')); });
  page.on('response', async r=>{ const t=r.request().resourceType(); if((t==='xhr'||t==='fetch')&&/email|generate|message|inbox|api|mail/i.test(r.url())){ let tx=''; try{ tx=(await r.text()).slice(0,300); }catch(e){} if(tx) console.log('XRESP '+r.status()+' '+r.url().slice(0,120)+' :: '+tx.replace(/\s+/g,' ').slice(0,260)); } });
  await page.goto(URL,{waitUntil:'domcontentloaded',timeout:60000}).catch(e=>console.log('GOTO_ERR',e.message));
  await sleep(WAIT);
  const dump=async(tag)=>{
    const d=await page.evaluate(()=>({
      url:location.href, title:document.title,
      text:document.body.innerText.replace(/\s+/g,' ').slice(0,1600),
      inputs:[...document.querySelectorAll('input,select,textarea')].map(e=>(e.tagName+' '+(e.name||e.id||'')+' '+(e.type||'')+' ph='+(e.placeholder||'')).slice(0,90)).slice(0,25),
      buttons:[...document.querySelectorAll('button,a[role="button"],input[type="submit"]')].map(e=>((e.innerText||e.value||'').trim().slice(0,40))).filter(Boolean).slice(0,30),
      iframes:[...document.querySelectorAll('iframe')].map(f=>(f.src||'').slice(0,120)),
      gmail:[...new Set((document.body.innerText.match(/[A-Za-z0-9._%+-]+@gmail\.com/g)||[]))].slice(0,5)
    })).catch(e=>({err:e.message}));
    console.log('DUMP_'+tag+' '+JSON.stringify(d).slice(0,2600));
  };
  await dump('0');
  let ci=0;
  for(const txt of CLICK){
    ci++;
    const clicked=await page.evaluate((txt)=>{
      const els=[...document.querySelectorAll('button,a,div[role="button"],span,label')];
      const el=els.find(e=>((e.innerText||'').trim()).toLowerCase().includes(txt.toLowerCase()) && e.getBoundingClientRect().width>0);
      if(!el) return false;
      el.scrollIntoView({block:'center'});
      const b=el.getBoundingClientRect(); window.__clickpt={x:b.left+b.width/2,y:b.top+b.height/2}; el.click(); return true;
    }, txt).catch(()=>false);
    console.log('CLICK_'+ci+' "'+txt+'" -> '+clicked);
    if(clicked){
      const pt=await page.evaluate(()=>window.__clickpt).catch(()=>null);
      if(pt){ await page.mouse.click(pt.x,pt.y).catch(()=>{}); }
    }
    await sleep(4500);
    const d=await page.evaluate(()=>({text:document.body.innerText.replace(/\s+/g,' ').slice(0,600), gmail:[...new Set((document.body.innerText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g)||[]))].slice(0,6)})).catch(()=>({}));
    console.log('AFTER_CLICK_'+ci+' '+JSON.stringify(d).slice(0,1200));
  }
  for(const x of xhr.slice(-15)) console.log('XHR '+x);
  await browser.close();
})();
