const {chromium}=require('playwright'),fs=require('fs');const S='/tmp/claude-0/s/714531540354/scratchpad/',pw=fs.readFileSync(S+'ce2/pw','utf8').trim(),U='http://localhost:3007/';
(async()=>{const b=await chromium.launch({args:['--lang=en-GB']});const p=await (await b.newContext({viewport:{width:390,height:1400},deviceScaleFactor:2.6,isMobile:true,hasTouch:true,timezoneId:'Asia/Colombo',locale:'en-GB',reducedMotion:'reduce'})).newPage();p.setDefaultTimeout(9000);
const css=()=>p.addStyleTag({content:'nextjs-portal{display:none!important}*{caret-color:transparent!important}'});const el=async(l,n)=>{await l.screenshot({path:`c/${n}.png`});const r=await l.boundingBox();console.log(n,Math.round(r.width),Math.round(r.height))};
const go=async u=>{await p.goto(U+u,{waitUntil:'load'});await css();await p.waitForTimeout(500)};
await p.goto(U+'login');await p.fill('input[type=email]','owner@example.com');await p.fill('input[type=password]',pw);await p.press('input[type=password]','Enter');await p.waitForURL(u=>!u.pathname.includes('/login'));
await go('inventory/booths');await p.fill('input[name=name]','Sample fair');await p.locator('form:has(input[name=name]) button[type=submit]').click();await p.waitForURL(/booths\/[^/]+\/take$/);const B=p.url().replace(U,'').replace('/take','');console.log(B);
const K=['LG138','LG139','LG140','LG141','LG143','LG145','LG146','LG147'];
const scan=async(k)=>{await p.fill('#pick-stone',k);await p.press('#pick-stone','Enter');await p.waitForTimeout(150)};
await go(B+'/take');const card=()=>p.locator('.card:has(#pick-stone)');await el(card(),'t0');for(let i=0;i<8;i++){await scan(K[i]);await el(card(),'t'+(i+1))}
await el(p.locator('.sticky button.btn-primary'),'takebtn');await p.locator('.sticky button.btn-primary').click();await p.waitForURL(u=>u.pathname.endsWith(B.split('/').pop()));await css();await p.waitForTimeout(700);await p.screenshot({path:'c/booth.png',fullPage:true});
await go(B+'/list');await p.screenshot({path:'c/list.png',fullPage:true});
await go(B+'/sell');const sc=()=>p.locator('section[aria-label="Stones in this sale"]');await el(sc(),'s0');await p.fill('#sell-find','LG145');await p.press('#sell-find','Enter');await p.waitForTimeout(250);await el(sc(),'s1');await p.screenshot({path:'c/sell.png',fullPage:true});
const btn=p.locator('form button[type=submit]').last();console.log(await btn.innerText());await btn.click();await p.waitForSelector('text=Ready for the next customer');await p.waitForTimeout(500);await el(p.locator('[role=status]:has-text("Ready for")').first(),'sold');await p.screenshot({path:'c/sold.png',fullPage:true});
await go(B+'/back');await el(card(),'b0');const R=K.filter(k=>k!='LG145');for(let i=0;i<7;i++){await scan(R[i]);await el(card(),'b'+(i+1));await el(p.locator('.card.\\!p-0 > div').first(),'n'+(i+1))}
await p.screenshot({path:'c/back.png',fullPage:true});
const id=await p.evaluate(()=>0);await b.close()})().catch(e=>{console.log(e);process.exit(1)})
