const puppeteer = require('puppeteer-core');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const FLAGS=['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-blink-features=AutomationControlled','--window-size=1366,900','--lang=en-US','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
(async()=>{
  console.log('EN2_START');
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:FLAGS});
  const bver=(await browser.version().catch(()=>'Chrome/159.0.0.0')).match(/(\d+)\./);
  const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({width:1366,height:900});
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+((bver&&bver[1])||'131')+'.0.0.0 Safari/537.36');
  await page.setExtraHTTPHeaders({'Accept-Language':'en-US,en;q=0.9'});
  page.on('request', r=>{ if(/emailnator\.com\/api\//.test(r.url())||/emailnator\.com\/(inbox|message)/.test(r.url())) console.log('APIREQ '+r.method()+' '+r.url().slice(0,130)+' body='+(r.postData()||'').slice(0,300)); });
  page.on('response', async r=>{ if(/emailnator\.com\/api\//.test(r.url())){ let t=''; try{t=(await r.text()).slice(0,900);}catch(e){} console.log('APIRESP '+r.status()+' '+r.url().slice(0,100)+' :: '+t.replace(/\s+/g,' ')); } });
  const info=async(tag)=>{ const d=await page.evaluate(()=>({url:location.href, addrs:[...new Set((document.body.innerText.match(/[A-Za-z0-9._%+-]+@(?:gmail|googlemail)\.com/g)||[]))].slice(0,6), text:document.body.innerText.replace(/\s+/g,' ').slice(0,1200)})).catch(e=>({err:e.message})); console.log(tag+' '+JSON.stringify(d).slice(0,1700)); return d; };
  await page.goto('https://www.emailnator.com/',{waitUntil:'domcontentloaded',timeout:60000}).catch(e=>console.log('GOTO_ERR',e.message));
  await sleep(9000);
  await info('HOME');
  const clickText=async(txt)=>{ const r=await page.evaluate((txt)=>{
      const els=[...document.querySelectorAll('button,a,div[role="button"],span,label,li')];
      const el=els.find(e=>((e.innerText||'').trim())===txt && e.getBoundingClientRect().width>0) || els.find(e=>((e.innerText||'').trim()).toLowerCase()===txt.toLowerCase() && e.getBoundingClientRect().width>0) || els.find(e=>((e.innerText||'').trim()).toLowerCase().includes(txt.toLowerCase()) && e.getBoundingClientRect().width>0);
      if(!el) return null;
      el.scrollIntoView({block:'center'}); const b=el.getBoundingClientRect();
      el.click(); return {x:b.left+b.width/2,y:b.top+b.height/2,tag:el.tagName,txt:(el.innerText||'').slice(0,30)};
    }, txt).catch(e=>null);
    console.log('CLICK "'+txt+'" -> '+JSON.stringify(r));
    if(r){ await page.mouse.click(r.x,r.y).catch(()=>{}); }
    return r; };
  for(const t of ['+Gmail','.Gmail','Generate New']){
    await clickText(t); await sleep(3500); await info('AFTER_'+t.replace(/[^A-Za-z]/g,'_'));
  }
  await clickText('GO !'); await sleep(6000); await info('AFTER_GO');
  await browser.close();
})();
