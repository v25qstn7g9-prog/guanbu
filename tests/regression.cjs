const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
let browser,server;let base='http://127.0.0.1';
before(async()=>{server=http.createServer((req,res)=>{const pathname=new URL(req.url,base).pathname;const file=path.join(__dirname,'../public',pathname==='/'?'index.html':pathname);if(!file.startsWith(path.resolve(__dirname,'../public')+path.sep)){res.writeHead(404).end();return;}fs.readFile(file,(e,b)=>{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.writeHead(e?404:200).end(e?'':b);});});await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),headless:true,args:['--no-sandbox']});});
after(async()=>{await browser?.close();await new Promise(r=>server?.close(r));});
async function page(width=320){const p=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});await p.route('**/ask',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));await p.goto(base);return p;}
async function draw(p,module){await p.locator(`[data-t=${module}]`).click();await p.locator(`#${module}-btn`).click();await p.waitForTimeout(350);if(module==='ziwei')await p.waitForFunction(()=>!document.querySelector('#ziwei-result .ritual'),null,{timeout:15000});}
test('phone chart exposes every star and transformation without clipping',async()=>{const p=await page();try{await p.locator('[data-t=ziwei]').click();await p.locator('#zw-date').fill('1990-01-01');await p.locator('#zw-hour').fill('12:00');await draw(p,'ziwei');const clipped=await p.locator('.zw-cell').evaluateAll(a=>a.filter(e=>e.scrollHeight>e.clientHeight+1).map(e=>e.innerText));assert.deepEqual(clipped,[]);}finally{await p.close();}});
test('language changes translate existing local readings without drawing or requesting AI again',async()=>{const p=await page();try{let requests=0;p.on('request',r=>{if(r.url().endsWith('/ask'))requests++;});await draw(p,'tarot');const cards=await p.locator('.t-num').allTextContents();assert.equal(requests,1);await p.locator('#lang-toggle').click();assert.equal(await p.locator('html').getAttribute('lang'),'en');assert.doesNotMatch(await p.locator('#tarot-result .meta-card .result-text').innerText(),/[\u3400-\u9fff]/);await p.locator('#lang-toggle').click();assert.equal(await p.locator('html').getAttribute('lang'),'id');assert.doesNotMatch(await p.locator('#tarot-result .meta-card .result-text').innerText(),/[\u3400-\u9fff]/);assert.deepEqual(await p.locator('.t-num').allTextContents(),cards);assert.equal(requests,1);await draw(p,'daily');assert.doesNotMatch(await p.locator('.daily-msg').innerText(),/[\u3400-\u9fff]/);}finally{await p.close();}});
test('phone controls have 44px targets and inputs use at least 16px',async()=>{const p=await page();try{await draw(p,'yijing');const small=await p.locator('button,input,select').evaluateAll(a=>a.filter(e=>e.getBoundingClientRect().width).filter(e=>e.getBoundingClientRect().height<44||(['INPUT','SELECT'].includes(e.tagName)&&parseFloat(getComputedStyle(e).fontSize)<16)).map(e=>e.id||e.textContent));assert.deepEqual(small,[]);}finally{await p.close();}});
test('clearing a pending chat discards the stale reply and its future history',async()=>{const p=await page(390);try{let pending,requests=[];await p.route('**/chat',r=>{pending=r;requests.push(r.request().postDataJSON());});await draw(p,'yijing');const chat=p.locator('.chat-card');await chat.locator('input').fill('Old question');await chat.locator('[id$="-send"]').click();await p.waitForTimeout(50);await chat.locator('[id$="-clear"]').click();await pending.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"reply":"Stale reply"}'}).catch(()=>{});await p.waitForTimeout(100);assert.equal(await chat.locator('[id$="-history"]').innerText(),'');await chat.locator('input').fill('New question');await chat.locator('[id$="-send"]').click();await p.waitForTimeout(50);assert.equal(requests.length,2);assert.deepEqual(requests[1].history,[]);await pending.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"reply":"Fresh reply"}'});await p.waitForTimeout(50);assert.match(await chat.locator('[id$="-history"]').innerText(),/Fresh reply/);}finally{await p.close();}});
test('future birth dates are rejected before any AI request',async()=>{const p=await page();try{let requests=0;p.on('request',r=>{if(r.url().endsWith('/ask'))requests++;});await p.locator('[data-t=ziwei]').click();await p.locator('#zw-date').fill('2099-01-01');await p.locator('#zw-hour').fill('12:00');await draw(p,'ziwei');assert.equal(requests,0);assert.equal(await p.locator('.zw-grid').count(),0);assert.match(await p.locator('#ziwei-result').innerText(),/未來/);}finally{await p.close();}});
test('all five existing results switch through three languages with the same reading data',async()=>{const p=await page(390);try{let requests=0;p.on('request',r=>{if(r.url().endsWith('/ask'))requests++;});for(const mod of ['tarot','runes','yijing','daily','ziwei']){if(mod==='ziwei'){await p.locator('[data-t=ziwei]').click();await p.locator('#zw-date').fill('1990-01-01');await p.locator('#zw-hour').fill('12:00');}await draw(p,mod);}const before=await p.locator('[data-reading-text]').evaluateAll(a=>a.map(e=>e.dataset.readingText));for(const lang of ['en','id']){await p.locator('#lang-toggle').click();assert.equal(await p.locator('html').getAttribute('lang'),lang);for(const mod of ['tarot','runes','yijing','daily','ziwei']){await p.locator(`[data-t=${mod}]`).click();assert.doesNotMatch(await p.locator(`#${mod}-result`).innerText(),/[\u3400-\u9fff]/);}assert.deepEqual(await p.locator('[data-reading-text]').evaluateAll(a=>a.map(e=>e.dataset.readingText)),before);assert.equal(requests,5);}await p.locator('#lang-toggle').click();assert.equal(await p.locator('html').getAttribute('lang'),'zh-Hant');assert.match(await p.locator('#ziwei-result').innerText(),/命宮/);}finally{await p.close();}});
test('translation coverage includes every local card, rune, hexagram and daily message',async()=>{const p=await page();try{const missing=await p.evaluate(()=>{const all=[...TAROT.flat(),...RUNES.flatMap(x=>x.slice(1)),...Object.values(HEX_NAMES).flatMap(name=>[name,name+'卦']),...Object.values(HEX_TEXT),...DAILY_MSGS];return ['en','id'].flatMap(lang=>all.filter(text=>!LOCAL_READING_TRANSLATIONS[lang][text]).map(text=>({lang,text})));});assert.deepEqual(missing,[]);}finally{await p.close();}});
test('a late AI response keeps interface labels in the language currently selected',async()=>{const p=await page();try{let pending,requests=0;await p.unroute('**/ask');await p.route('**/ask',r=>{pending=r;requests++;});await draw(p,'tarot');await p.locator('#lang-toggle').click();await pending.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,explanation:'Original generated reply.\n\nSecond paragraph.'})});await p.waitForTimeout(100);assert.match(await p.locator('.oracle').innerText(),/The Sage/);assert.equal(await p.locator('.oracle [data-act=share]').innerText(),'📜 Share this reading');assert.equal(requests,1);await p.locator('#lang-toggle').click();assert.match(await p.locator('.oracle').innerText(),/Wejangan Sang Resi/);assert.equal(await p.locator('.oracle .smart-text p').first().innerText(),'Original generated reply.');}finally{await p.close();}});
test('clearing a pending chat allows a new question while the old response is still pending',async()=>{const p=await page();try{const pending=[],requests=[];await p.route('**/chat',r=>{pending.push(r);requests.push(r.request().postDataJSON());});await draw(p,'yijing');const chat=p.locator('.chat-card');await chat.locator('input').fill('Old');await chat.locator('[id$="-send"]').click();await p.waitForTimeout(50);await chat.locator('[id$="-clear"]').click();await chat.locator('input').fill('New');await chat.locator('[id$="-send"]').click();await p.waitForTimeout(50);assert.equal(pending.length,2);await pending[0].fulfill({status:200,contentType:'application/json',body:'{"ok":true,"reply":"Stale reply"}'});await p.waitForTimeout(100);assert.equal(await chat.locator('[id$="-send"]').isDisabled(),true);assert.doesNotMatch(await chat.innerText(),/Stale reply/);assert.deepEqual(requests[1].history,[]);await pending[1].fulfill({status:200,contentType:'application/json',body:'{"ok":true,"reply":"Fresh reply"}'});await p.waitForTimeout(100);assert.equal(await chat.locator('[id$="-send"]').isDisabled(),false);assert.match(await chat.innerText(),/Fresh reply/);}finally{await p.close();}});
test('long translated tarot names fit inside the card without overlapping its position',async()=>{const p=await page();try{await p.locator('#lang-toggle').click();await p.locator('#lang-toggle').click();await p.evaluate(()=>Math.random=()=>10.1/22);await draw(p,'tarot');const box=await p.locator('.tcard').evaluate(card=>{const name=card.querySelector('.t-name').getBoundingClientRect(),position=card.querySelector('.t-pos').getBoundingClientRect(),bounds=card.getBoundingClientRect();return {left:name.left,right:name.right,bottom:name.bottom,cardLeft:bounds.left,cardRight:bounds.right,positionTop:position.top};});assert.ok(box.left>=box.cardLeft&&box.right<=box.cardRight,JSON.stringify(box));assert.ok(box.bottom<=box.positionTop-3,JSON.stringify(box));}finally{await p.close();}});
test('primary actions keep a 44px target when a fallback font has shorter line metrics',async()=>{const p=await page();try{await p.addStyleTag({content:'.btn{font-family:Arial,sans-serif;line-height:17px}'});await p.locator('#lang-toggle').click();assert.ok((await p.locator('#yijing-btn').boundingBox()).height>=44);}finally{await p.close();}});

async function ziweiChart(p,date,time,gender='M'){await p.locator('[data-t=ziwei]').click();await p.locator('#zw-date').fill(date);await p.locator('#zw-hour').fill(time);await p.locator('#zw-gender').selectOption(gender);await draw(p,'ziwei');}
test('Zi Wei chart comes from the full engine with auxiliary stars, brightness and patterns',async()=>{const p=await page(390);try{await ziweiChart(p,'1970-01-20','06:00');
  const life=await p.locator('.zw-cell.life').innerText();assert.match(life,/天機/);assert.match(life,/天梁/);assert.match(life,/科/);
  assert.match(await p.locator('#ziwei-result .zw-meta').innerText(),/火六局/);
  const center=await p.locator('.zw-center').innerText();assert.match(center,/命主: 祿存/);assert.match(center,/身主: 天同/);
  assert.ok(await p.locator('.zw-star.lucky').count()>10);assert.ok(await p.locator('.zw-star.sha').count()>5);assert.ok(await p.locator('.zw-bright').count()>20);
  assert.match(await p.locator('#ziwei-result .meta-card').innerText(),/機月同梁/);
  assert.equal(await p.locator('.zw-cell .zw-branch').first().innerText(),'巳');
  assert.equal(await p.locator('.zw-cell.now').count(),1);
}finally{await p.close();}});
test('every term the Zi Wei engine can show has Traditional Chinese, English and Indonesian text',async()=>{const p=await page();try{const missing=await p.evaluate(async()=>{const engine=await ensureZiweiEngine();const terms=new Set();
  for(let y=1931;y<=2025;y+=7)for(const m of ['01','04','07','10'])for(const t of ['00:30','09:00','17:45'])for(const g of ['M','F']){const r=engine.buildChart({date:`${y}-${m}-${String(3+(y%25)).padStart(2,'0')}`,time:t,gender:g}),c=r.chart;
    c.palaces.forEach(pl=>{terms.add(pl.name);pl.stars.forEach(s=>{terms.add(s.name);if(s.brightnessRaw)terms.add(s.brightnessRaw);if(s.siHua)terms.add(s.siHua);});});
    [c.wuxingJuName,c.mingZhu,c.shenZhu,c.yinYangGender,...r.patterns.map(x=>x.name)].forEach(x=>terms.add(x));}
  return [...terms].filter(s=>!ZW_S2T[s]||!LOCAL_READING_TRANSLATIONS.en[ZW_S2T[s]]||!LOCAL_READING_TRANSLATIONS.id[ZW_S2T[s]]);});
  assert.deepEqual(missing,[]);}finally{await p.close();}});
test('a birth after 23:00 is charted on the next day and the chart says so',async()=>{const p=await page();try{await ziweiChart(p,'1990-05-09','23:30');assert.match(await p.locator('#ziwei-result').innerText(),/隔天子時/);assert.ok(await p.locator('.zw-grid').count()===1);}finally{await p.close();}});
test('if the Zi Wei engine cannot load the panel explains it and asks no AI',async()=>{const p=await page();try{let requests=0;p.on('request',r=>{if(r.url().endsWith('/ask'))requests++;});await p.route('**/ziwei-engine.js*',r=>r.fulfill({status:500,body:''}));await ziweiChart(p,'1990-01-01','12:00');assert.match(await p.locator('#ziwei-result').innerText(),/引擎載入失敗/);assert.equal(await p.locator('.zw-grid').count(),0);assert.equal(requests,0);}finally{await p.close();}});
test('clear and start over resets a panel after a result and stays hidden otherwise',async()=>{const p=await page(390);try{
  assert.equal(await p.locator('[data-clear=ziwei]').isVisible(),false);
  await ziweiChart(p,'1985-03-04','10:20','F');
  const clear=p.locator('[data-clear=ziwei]');assert.equal(await clear.isVisible(),true);assert.ok((await clear.boundingBox()).height>=44);
  await clear.click();
  assert.deepEqual([await p.locator('#zw-date').inputValue(),await p.locator('#zw-hour').inputValue(),await p.locator('#zw-gender').inputValue()],['','','M']);
  assert.equal(await p.locator('.zw-grid').count(),0);assert.match(await p.locator('#ziwei-result').innerText(),/輸入出生資料/);assert.equal(await clear.isVisible(),false);
  await p.locator('[data-t=tarot]').click();await p.locator('#tarot-question').fill('Work?');await p.locator('#tarot-mode').selectOption('3');await draw(p,'tarot');
  await p.locator('#lang-toggle').click();const tclear=p.locator('[data-clear=tarot]');assert.equal(await tclear.innerText(),'Clear and start over');await tclear.click();
  assert.equal(await p.locator('#tarot-question').inputValue(),'');assert.equal(await p.locator('#tarot-mode').inputValue(),'1');
  assert.equal(await p.locator('#tarot-result .tcard').count(),0);assert.doesNotMatch(await p.locator('#tarot-result').innerText(),/[㐀-鿿]/);
}finally{await p.close();}});
async function ziweiPlace(p,country,city){await p.locator('[data-t=ziwei]').click();await p.locator('#zw-country').selectOption(country);if(city!==undefined)await p.locator('#zw-city').selectOption(String(city));}
test('a chosen birthplace charts by true solar time, including that year\'s daylight saving',async()=>{const p=await page(390);try{const asks=[];p.on('request',r=>{if(r.url().endsWith('/ask'))asks.push(r.postDataJSON());});
  await ziweiChart(p,'1970-01-20','07:03');assert.match(await p.locator('.zw-meta').innerText(),/07:03 · 辰時/);
  await ziweiPlace(p,'tw',0);await draw(p,'ziwei');let meta=await p.locator('.zw-meta').innerText();assert.match(meta,/07:03 · 卯時/);assert.match(meta,/台灣 · 台北/);assert.match(meta,/真太陽時\s*06:59/);
  assert.equal(asks.at(-1).facts.BirthPlace,'台灣 台北');assert.equal(asks.at(-1).facts.TrueSolarTime,'1970-01-20 06:59');
  await p.locator('#zw-date').fill('1988-07-15');await p.locator('#zw-hour').fill('07:30');await ziweiPlace(p,'cn',0);await draw(p,'ziwei');meta=await p.locator('.zw-meta').innerText();assert.match(meta,/07:30 · 卯時/);assert.match(meta,/06:09/);
  await ziweiPlace(p,'');await draw(p,'ziwei');meta=await p.locator('.zw-meta').innerText();assert.match(meta,/07:30 · 辰時/);assert.doesNotMatch(meta,/真太陽時/);assert.equal(asks.at(-1).facts.BirthPlace,undefined);
}finally{await p.close();}});
test('a country without a city asks for the city before charting or asking AI',async()=>{const p=await page();try{let requests=0;p.on('request',r=>{if(r.url().endsWith('/ask'))requests++;});await ziweiPlace(p,'us');await p.locator('#zw-date').fill('1990-01-01');await p.locator('#zw-hour').fill('12:00');await draw(p,'ziwei');assert.match(await p.locator('#ziwei-result').innerText(),/請再選出生城市/);assert.equal(await p.locator('.zw-grid').count(),0);assert.equal(requests,0);
  await ziweiPlace(p,'sg');assert.equal(await p.locator('#zw-city').inputValue(),'0');await ziweiPlace(p,'');assert.equal(await p.locator('#zw-city').isDisabled(),true);}finally{await p.close();}});
test('the chart explains all twelve palaces from the Life Palace and ends with the AI summary',async()=>{const p=await page(390);try{await ziweiPlace(p,'tw',0);await ziweiChart(p,'1970-01-20','06:00');
  const names=await p.locator('.zw-ex-palace .zw-ex-name').allInnerTexts();assert.deepEqual(names.map(n=>n.split(' · ')[0]),['命宮','兄弟','夫妻','子女','財帛','疾厄','遷移','僕役','官祿','田宅','福德','父母']);
  assert.equal(await p.locator('.zw-ex-palace[open]').count(),1);const life=await p.locator('.zw-ex-palace[open]').innerText();assert.match(life,/個性/);assert.match(life,/天機/);assert.match(life,/化科/);
  assert.ok(await p.locator('.zw-ex-stars li').count()>=14);
  const order=await p.locator('#ziwei-result > .smart-card').evaluateAll(a=>a.map(e=>e.classList.contains('zw-evidence')?'evidence':e.classList.contains('zw-explain')?'explain':e.classList.contains('oracle')?'summary':'chat'));assert.deepEqual(order,['evidence','explain','summary','chat']);
  assert.match(await p.locator('#ziwei-result .oracle .smart-title').innerText(),/綜合總結/);
  for(const lang of ['en','id']){await p.locator('#lang-toggle').click();assert.doesNotMatch(await p.locator('.zw-explain').evaluate(e=>e.textContent),/[㐀-鿿]/);assert.doesNotMatch(await p.locator('.zw-meta').innerText(),/[㐀-鿿]/);assert.doesNotMatch(await p.locator('#zw-country').evaluate(e=>e.textContent),/[㐀-鿿]/);assert.equal(await p.locator('#zw-country').inputValue(),'tw');}
}finally{await p.close();}});
test('every explained star, palace and brightness has text in three languages',async()=>{const p=await page();try{const missing=await p.evaluate(()=>{const keys=[...Object.values(ZWX_STAR_KEY).map(k=>'zwx_s_'+k),...Object.values(ZWX_PALACE_KEY).map(k=>'zwx_p_'+k),...Object.values(ZWX_BRIGHT_GROUP).map(k=>'zwx_b_'+k),...Object.values(ZWX_SIHUA_KEY).map(k=>'zwx_h_'+k)];return ['zh','en','id'].flatMap(l=>keys.filter(k=>!dict[l][k]).map(k=>l+':'+k)).concat(Object.keys(ZWX.zh).filter(k=>!ZWX.en[k]||!ZWX.id[k]));});assert.deepEqual(missing,[]);}finally{await p.close();}});
test('hexagram details match the cast lines and have three languages',async()=>{const p=await page();try{const problems=await p.evaluate(()=>{const T={'111':'乾','110':'兌','101':'離','100':'震','011':'巽','010':'坎','001':'艮','000':'坤'};const out=[];
  for(let n=0;n<64;n++){const bits=[0,1,2,3,4,5].map(i=>(n>>i)&1),num=hexFromBits(bits),d=HEX_DETAIL[num];if(!d){out.push('missing '+num);continue;}
    if(T[bits.slice(0,3).join('')]!==d.lower||T[bits.slice(3).join('')]!==d.upper)out.push(num+' trigrams');
    if(!d.image.includes(HEX_NAMES[num]))out.push(num+' name '+d.image);
    for(const lang of ['en','id'])for(const k of ['image','text','ni','advice'])if(!LOCAL_READING_TRANSLATIONS[lang][d[k]])out.push(lang+' '+num+' '+k);}
  return out.concat(Object.keys(HEX_DETAIL).length===64?[]:['count']);});assert.deepEqual(problems,[]);}finally{await p.close();}});
test('an I Ching reading shows hexagram details before the AI card and sends them to AI',async()=>{const p=await page(390);try{const asks=[];p.on('request',r=>{if(r.url().endsWith('/ask'))asks.push(r.postDataJSON());});await castNumbers(p,1,2);
  const card=p.locator('.hex-detail-card');assert.equal(await card.count(),1);const text=await card.innerText();assert.match(text,/經文節錄/);assert.match(text,/第三方天紀摘要/);assert.match(text,/占斷/);
  const order=await p.locator('#yijing-result > .smart-card').evaluateAll(a=>a.map(e=>e.classList.contains('hex-detail-card')?'detail':e.classList.contains('oracle')?'ai':'chat'));assert.deepEqual(order,['detail','ai','chat']);
  assert.match(asks[0].facts.PresentDetail,/經文節錄：.+第三方天紀摘要：.+占斷：/);assert.match(asks[0].facts.FutureDetail,/占斷：/);
  await p.locator('#lang-toggle').click();assert.doesNotMatch(await card.innerText(),/[㐀-鿿]/);assert.match(await card.innerText(),/Verdict/);assert.match(await card.innerText(),/Third-party Tianji summary/);}finally{await p.close();}});
test('manual I Ching casting uses the six numbers the user entered, from line 1 at the bottom',async()=>{const p=await page(390);try{const asks=[];p.on('request',r=>{if(r.url().endsWith('/ask'))asks.push(r.postDataJSON());});
  assert.equal(await p.locator('#yj-manual').isVisible(),false);await p.locator('#yijing-cast').selectOption('manual');assert.equal(await p.locator('#yj-manual').isVisible(),true);
  await p.locator('#yj-line-1').selectOption('9');await p.locator('#yj-line-2').selectOption('7');await draw(p,'yijing');
  assert.match(await p.locator('#yijing-result').innerText(),/第 1～6 爻都選好/);assert.equal(await p.locator('.hex-pair').count(),0);assert.equal(asks.length,0);
  assert.equal(await p.evaluate(()=>document.activeElement.id),'yj-line-3');
  for(const [i,v] of [[3,'7'],[4,'8'],[5,'8'],[6,'8']])await p.locator('#yj-line-'+i).selectOption(v);
  await p.evaluate(()=>{Math.random=()=>0;});await draw(p,'yijing');
  assert.deepEqual(await p.locator('.result-name').allInnerTexts(),['泰卦','升卦']);assert.match(await p.locator('.moving').innerText(),/初爻/);
  assert.equal(asks.length,1);assert.equal(asks[0].facts.PresentHexagram,'泰');assert.equal(asks[0].facts.FutureHexagram,'升');assert.match(asks[0].facts.CastMethod,/手動/);
  await p.locator('[data-clear=yijing]').click();assert.equal(await p.locator('#yijing-cast').inputValue(),'auto');assert.equal(await p.locator('#yj-manual').isVisible(),false);assert.equal(await p.locator('#yj-line-1').inputValue(),'');
  await p.locator('#lang-toggle').click();await p.locator('#yijing-cast').selectOption('manual');assert.doesNotMatch(await p.locator('#panel-yijing').innerText(),/[㐀-鿿]/);
}finally{await p.close();}});
test('the Zi Wei summary shows every section in full with its headings',async()=>{const p=await page(390);try{await p.unroute('**/ask');
  const body='【整體來看】你是很會思考的人。\n\n【你的個性】反應快。\n【給你的建議】\n1. 每週固定一天整理財務。\n2. 重要決定先睡一晚再說。';
  await p.route('**/ask',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,explanation:body})}));
  await ziweiChart(p,'1970-01-20','06:00');await p.waitForSelector('#ziwei-result .oracle .reading-head');const card=p.locator('#ziwei-result .oracle');
  assert.deepEqual(await card.locator('.reading-head').allInnerTexts(),['整體來看','你的個性','給你的建議']);assert.equal(await card.locator('details').count(),0);
  assert.match(await card.innerText(),/2\. 重要決定先睡一晚再說/);assert.doesNotMatch(await card.innerText(),/【/);
  await draw(p,'tarot');assert.equal(await p.locator('#tarot-result .reading-head').count(),0);}finally{await p.close();}});
test('manual line fields stay two per row on a narrow phone',async()=>{const p=await page(320);try{await p.locator('#yijing-cast').selectOption('manual');const rows=await p.locator('#yj-manual select').evaluateAll(a=>new Set(a.map(e=>Math.round(e.getBoundingClientRect().top))).size);assert.equal(rows,3);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);}finally{await p.close();}});
test('Zi Wei shows pattern evidence with breaking warnings and sends it to AI within the facts limit',async()=>{const p=await page(390);try{const asks=[];p.on('request',r=>{if(r.url().endsWith('/ask'))asks.push(r.postDataJSON());});
  await ziweiChart(p,'1940-08-15','10:00');const card=p.locator('.zw-evidence');assert.equal(await card.count(),1);
  const fx=card.locator('details.zw-ev',{hasText:'府相朝垣'});assert.equal(await fx.getAttribute('open'),'');
  const text=await fx.innerText();assert.match(text,/有破格警示/);assert.match(text,/破格警示 命宮坐煞星；三方四正煞星過多/);assert.match(text,/出處 《紫微斗數全書/);
  // 整張卡再轉一次正體不會有任何改變＝沒有殘留簡體字
  const cardText=await card.innerText();assert.equal(await p.evaluate(t=>zwPatternText(t)===t,cardText),true);
  const order=await p.locator('#ziwei-result > .smart-card').evaluateAll(a=>a.map(e=>e.classList.contains('zw-evidence')?'evidence':e.classList.contains('zw-explain')?'explain':e.classList.contains('oracle')?'summary':'chat'));assert.deepEqual(order,['evidence','explain','summary','chat']);
  const facts=asks[0].facts;assert.ok(JSON.stringify(facts).length<=2500);const ev=facts.PatternEvidence.find(e=>e.格局==='府相朝垣');assert.deepEqual(ev.破格警示,['命宮坐煞星','三方四正煞星過多']);assert.equal(facts.PatternEvidence[0].破格警示?.length>0,true);
  for(const lang of ['en','id']){await p.locator('#lang-toggle').click();const t=await card.innerText();assert.doesNotMatch(t,/[㐀-鿿]/);assert.match(t,lang==='en'?/only available in Chinese/:/hanya tersedia/);}
}finally{await p.close();}});
test('the facts packer drops whole pattern entries, keeps warnings first and says how many were left out',async()=>{const p=await page();try{await p.locator('[data-t=ziwei]').click();await p.evaluate(()=>ensureZiweiEngine());
  const r=await p.evaluate(()=>{const mk=(i,brk)=>({name:'格局'+i,level:'good',palaces:[],description:'',required:['條件'.repeat(60)],bonus:[],breaking:brk?['警示'+i]:[],source:'《出處》'});
    const ps=[...Array(12)].map((_,i)=>mk(i,i===11));const f=packZiweiFacts({Base:'命盤'.repeat(300)},ps);return {len:JSON.stringify(f).length,first:f.PatternEvidence[0].格局,n:f.PatternEvidence.length,omitted:f.PatternEvidenceOmitted,whole:f.PatternEvidence.every(e=>e.成立[0].length===120)};});
  assert.ok(r.len<=2500,JSON.stringify(r));assert.equal(r.first,'格局11');assert.ok(r.omitted>0);assert.equal(r.n+r.omitted,12);assert.equal(r.whole,true);}finally{await p.close();}});
test('an invalid gender value is rejected before charting or asking AI',async()=>{const p=await page();try{let asks=0;p.on('request',r=>{if(r.url().endsWith('/ask'))asks++;});await p.locator('[data-t=ziwei]').click();
  await p.evaluate(()=>{const s=document.getElementById('zw-gender');s.add(new Option('X','X'));s.value='X';});await p.locator('#zw-date').fill('1990-05-09');await p.locator('#zw-hour').fill('10:00');await draw(p,'ziwei');
  assert.match(await p.locator('#ziwei-result').innerText(),/格式不正確/);assert.equal(await p.locator('.zw-grid').count(),0);assert.equal(asks,0);}finally{await p.close();}});
test('I Ching details are labelled as a third-party summary and the AI is told what is missing',async()=>{const p=await page(390);try{const asks=[];p.on('request',r=>{if(r.url().endsWith('/ask'))asks.push(r.postDataJSON());});await castNumbers(p,1,2);
  const t=await p.locator('.hex-detail-card').innerText();assert.match(t,/第三方天紀摘要/);assert.match(t,/不是原典全文/);assert.doesNotMatch(t,/倪師要義/);
  assert.match(asks[0].facts.PresentDetail,/第三方天紀摘要：/);assert.match(asks[0].facts.SourceNote,/沒有逐爻爻辭/);}finally{await p.close();}});
test('a too-large AI request explains itself and offers no retry that would fail again',async()=>{const p=await page(390);try{await p.unroute('**/ask');let asks=0;await p.route('**/ask',r=>{asks++;r.fulfill({status:413,contentType:'application/json',body:'{"error":"Facts too large"}'});});
  await draw(p,'yijing');await p.waitForFunction(()=>!document.querySelector('.oracle .thinking'));const card=p.locator('.oracle');assert.match(await card.innerText(),/資料太多/);assert.equal(await card.locator('[data-act=retry]').count(),0);assert.equal(asks,1);}finally{await p.close();}});
test('if the pattern table fails to load the chart still draws, and a later try loads it without loading the engine twice',async()=>{const p=await page();try{await p.route('**/ziwei-pattern-terms.js*',r=>r.fulfill({status:404,body:''}));
  await ziweiChart(p,'1940-08-15','10:00');assert.equal(await p.locator('.zw-grid').count(),1);assert.match(await p.locator('.zw-evidence').innerText(),/命宫坐煞星/);
  await p.unroute('**/ziwei-pattern-terms.js*');await draw(p,'ziwei');assert.equal(await p.locator('.zw-grid').count(),1);assert.match(await p.locator('.zw-evidence').innerText(),/命宮坐煞星/);
  assert.equal(await p.locator('script[src^="ziwei-engine.js"]').count(),1);assert.equal(await p.locator('script[src^="ziwei-pattern-terms.js"]').count(),1);}finally{await p.close();}});
test('a birthplace that moves a 1900-01-01 birth into 1899 gets a clear year message, not an engine error',async()=>{const p=await page();try{await p.locator('[data-t=ziwei]').click();await p.locator('#zw-country').selectOption('cn');await p.locator('#zw-city').selectOption('0');
  await ziweiChart(p,'1900-01-01','00:10');const t=await p.locator('#ziwei-result').innerText();assert.match(t,/1900～2100/);assert.doesNotMatch(t,/invalid|year must/);}finally{await p.close();}});
test('chat only sends recent history and does not call a long chat a facts problem',async()=>{const p=await page(390);try{const bodies=[];await p.route('**/chat',r=>{bodies.push(r.request().postDataJSON());r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"reply":"好"}'});});
  await draw(p,'yijing');const chat=p.locator('.chat-card');for(let i=0;i<5;i++){await chat.locator('input').fill('問題'+i);await chat.locator('[id$="-send"]').click();await p.waitForFunction(n=>document.querySelectorAll('.bubble-sage').length>=n,i+1);}
  assert.equal(bodies.at(-1).history.length,6);
  await p.unroute('**/chat');await p.route('**/chat',r=>r.fulfill({status:413,contentType:'application/json',body:'{"error":"Request too large"}'}));await chat.locator('input').fill('再問');await chat.locator('[id$="-send"]').click();await p.waitForSelector('.bubble-err');
  assert.doesNotMatch(await chat.locator('.bubble-err').innerText(),/資料太多/);}finally{await p.close();}});
async function sourceScreenshot(p,name){const out=path.join(__dirname,'../test-artifacts/source-review');fs.mkdirSync(out,{recursive:true});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true});}
async function castNumbers(p,a,b=a){await p.locator('#yijing-cast').selectOption('manual');const lines=await p.evaluate(([a,b])=>{const patterns=[];for(let n=0;n<64;n++){const bits=Array.from({length:6},(_,i)=>(n>>i)&1);patterns[hexFromBits(bits)]=bits;}return patterns[a].map((bit,i)=>bit===patterns[b][i]?(bit?7:8):(bit?9:6));},[a,b]);for(let i=0;i<6;i++)await p.locator('#yj-line-'+(i+1)).selectOption(String(lines[i]));await draw(p,'yijing');}
test('reviewed sources reach first question and follow-up, without contradictory legacy advice, in all three languages',async()=>{const p=await page(390);try{const asks=[],chats=[];p.on('request',r=>{if(r.url().endsWith('/ask'))asks.push(r.postDataJSON());});await p.route('**/chat',r=>{chats.push(r.request().postDataJSON());r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"reply":"synthetic fixture"}'});});for(const lang of ['zh','en','id']){await p.locator('#yijing-question').fill(lang==='zh'?'問題尚未解決':'The problem is not resolved');await castNumbers(p,32,40);const f=asks.at(-1).facts;assert.equal(f.PresentNumber,32);assert.equal(f.FutureNumber,40);assert.equal(f.PresentDetail,undefined);assert.equal(f.FutureMeaning,undefined);assert.match(f.InterpretationEvidence.Changed.contextCondition,/若.*初解/);assert.ok(JSON.stringify(f).length<=2500);const card=p.locator('.hex-detail-card');assert.equal(await card.locator('a[href*="836579418"]').count(),2);if(lang!=='zh')assert.doesNotMatch(await card.innerText(),/[㐀-鿿]/);const chat=p.locator('#yijing-result .chat-card');await chat.locator('input').fill('Can I change methods?');await chat.locator('button[id$="-send"]').click();await p.waitForTimeout(50);assert.deepEqual(chats.at(-1).facts,f);assert.equal(chats.at(-1).lang,lang);await sourceScreenshot(p,'follow-up-'+lang);if(lang!=='id')await p.locator('#lang-toggle').click();}}finally{await p.close();}});
test('missing written source module fails closed before AI requests',async()=>{const p=await page();try{await p.route('**/yijing-evidence.js*',r=>r.fulfill({status:404,body:''}));await p.reload();let calls=0;p.on('request',r=>{if(/\/(ask|chat)$/.test(r.url()))calls++;});for(const [lang,error] of [['zh',/來源資料.*載入/],['en',/Source data could not load/],['id',/Data sumber gagal dimuat/]]){await castNumbers(p,40);assert.match(await p.locator('#yijing-result').innerText(),error);assert.equal(calls,0);await sourceScreenshot(p,'missing-source-'+lang);if(lang!=='id')await p.locator('#lang-toggle').click();}}finally{await p.close();}});
test('source review screenshots cover eight reviewed and one unreviewed hexagram in three languages at phone and desktop widths',async()=>{
 const out=path.join(__dirname,'../test-artifacts/source-review');fs.mkdirSync(out,{recursive:true});
 for(const width of [375,430,1280]){const p=await page(width);try{for(const lang of ['zh','en','id']){for(const n of [24,26,32,34,37,39,40,42,1]){await castNumbers(p,n);await p.waitForFunction(()=>!document.querySelector('#yijing-result .oracle .thinking'));const f=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.equal(f,0,`${width}/${lang}/${n} page overflow`);const clipped=await p.locator('#yijing-result .meta-row,#yijing-result .hex-detail').evaluateAll(a=>a.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent));assert.deepEqual(clipped,[],`${width}/${lang}/${n} content overflow`);await p.screenshot({path:path.join(out,`${width}-${lang}-${n}.png`),fullPage:true});}if(lang!=='id')await p.locator('#lang-toggle').click();}}finally{await p.close();}}
});

for(const [date,time,expected] of [
  ['1999-02-11','12:00','己卯 丙寅 甲午 庚午'],
  ['2026-12-07','11:30','丙午 庚子 乙卯 壬午'],
]){
  test('A2 AI facts use solar pillars '+date,async t=>{
    const p=await page();t.after(()=>p.close());
    await p.clock.setFixedTime(new Date('2026-12-13T12:00:00Z'));
    const request=p.waitForRequest('**/ask');
    await ziweiChart(p,date,time);
    assert.equal((await request).postDataJSON().facts.FourPillars,expected);
  });
}

test('A3 Taiwan standard time without a birthplace',async t=>{
  const p=await page();t.after(()=>p.close());
  for(const [date,hour] of [['1979-07-15',4],['1975-06-01',4],['1980-07-15',5]]){
    await ziweiChart(p,date,'09:30');
    assert.equal(await p.evaluate(d=>buildZiweiReading(GuanbuZiwei,d,'09:30','M',null).c.birthInfo.hour,date),hour,date);
    const meta=await p.locator('.zw-meta').innerText();
    assert.match(meta,hour===4?/09:30 · 辰時/:/09:30 · 巳時/);
    assert.equal(meta.includes('已扣夏令時間 1 小時'),hour===4);
    if(hour===4)assert.equal(await p.locator('.smart-chip:has([data-ui-key="zw_dst"]) strong').innerText(),'08:30');
  }
});

test('A4 year and Life Palace Na Yin',async t=>{
  const p=await page();t.after(()=>p.close());
  await ziweiChart(p,'1984-06-15','10:00');
  const center=await p.locator('.zw-center').innerText();
  assert.match(center,/年納音: 海中金/);
  assert.match(center,/命宮納音: 澗下水/);
  assert.match(await p.locator('.zw-meta').innerText(),/水二局/);
});

test('B1 late Zi setting reaches AI facts',async t=>{
  const p=await page();t.after(()=>p.close());
  await p.locator('[data-t=ziwei]').click();
  assert.equal(await p.locator('#zw-settings summary').count(),1);
  await p.locator('#zw-settings summary').click();
  const option=p.getByLabel('晚子時日柱算當天');
  assert.equal(await option.isChecked(),false);
  const defaultRequest=p.waitForRequest('**/ask');
  await ziweiChart(p,'1990-05-15','23:30');
  assert.equal((await defaultRequest).postDataJSON().facts.FourPillars,'庚午 辛巳 辛巳 戊子');
  assert.equal(await p.locator('[data-ui-key="zw_late_zi"]').count(),1);
  await option.check();
  const request=p.waitForRequest('**/ask');
  await ziweiChart(p,'1990-05-15','23:30');
  assert.equal((await request).postDataJSON().facts.FourPillars,'庚午 辛巳 庚辰 戊子');
  assert.equal(await p.locator('[data-ui-key="zw_same_hint"]').innerText(),'紫微以隔天子時排盤，八字日柱算當天。');
  await p.locator('[data-clear=ziwei]').click();
  assert.equal(await p.locator('#zw-late-same').isChecked(),false);
});

test('B2 different year boundaries and mobile layout',async t=>{
  const p=await page();t.after(()=>p.close());
  await ziweiChart(p,'1999-02-11','12:00');
  const center=await p.locator('.zw-center').innerText();
  assert.match(await p.locator('#ziwei-result').innerText(),/紫微年以正月初一換年，八字年柱以立春換年/);
  assert.match(center,/紫微年: 戊寅/);
  assert.match(center,/八字年柱: 己卯/);
  await p.locator('#zw-settings summary').click();
  for(const lang of ['zh','en','id']){
    if(lang!=='zh')await p.locator('#lang-toggle').click();
    assert.equal(await p.locator('#zw-settings summary').innerText(),{zh:'排盤設定',en:'Chart settings',id:'Pengaturan bagan'}[lang]);
    assert.doesNotMatch(await p.locator('.zw-center').innerText(),/undefined/);
    if(lang==='id'){
      assert.match(await p.locator('.zw-center').innerText(),/Istana Diri:[\s\S]*Na Yin Istana Diri:/);
      assert.doesNotMatch(await p.locator('#ziwei-result').innerText(),/Istana Kehidupan/);
    }
    for(const width of [320,375,430]){
      await p.setViewportSize({width,height:900});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),lang+width);
      assert.ok(await p.locator('.zw-center').evaluate(el=>el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1),lang+width);
      for(const el of await p.locator('#zw-settings summary,#zw-settings label:visible,#zw-settings input').all()){
        const box=await el.boundingBox();
        assert.ok(box.height>=44 && box.width>=44);
      }
    }
  }
});

test('A1 Taipei true solar time moves 20:00 before Li Chun',async t=>{
  const p=await page();t.after(()=>p.close());
  await ziweiPlace(p,'tw',0);
  const request=p.waitForRequest('**/ask');
  await ziweiChart(p,'2004-02-04','20:00');
  const {facts}=(await request).postDataJSON();
  assert.equal(facts.TrueSolarTime,'2004-02-04 19:52');
  assert.equal(await p.locator('.smart-chip:has([data-ui-key="zw_tst"]) strong').innerText(),'19:52');
  assert.equal(facts.FourPillars,'癸未 乙丑 癸丑 壬戌');
});

test('B1 checkbox keeps a small visible square inside the touch target',async t=>{
  const p=await page();t.after(()=>p.close());
  await p.locator('[data-t=ziwei]').click();
  await p.locator('#zw-settings summary').click();
  const input=p.locator('#zw-late-same');
  const square=await input.evaluate(el=>{
    const box=getComputedStyle(el,'::before');
    return [getComputedStyle(el).appearance,box.width,box.height];
  });
  assert.deepEqual(square,['none','20px','20px']);
  await input.click({position:{x:3,y:3}});
  assert.ok(await input.isChecked());
});

test('A3 Taiwan UTC+9 is standard in 1945 and daylight saving in July 1946',()=>{
  const {zwTaipeiStandardTime}=require('../public/ziwei-place.js');
  assert.equal(zwTaipeiStandardTime('1945-07-15','09:30'),null);
  assert.deepEqual(zwTaipeiStandardTime('1946-07-15','09:30'),{date:'1946-07-15',time:'08:30'});
});

test('A3 DST crosses midnight before the late Zi rule',async t=>{
  const p=await page();t.after(()=>p.close());
  await ziweiChart(p,'1979-07-15','00:30');
  assert.equal(await p.locator('.smart-chip:has([data-ui-key="zw_dst"]) strong').innerText(),'1979-07-14 23:30');
  assert.equal(await p.locator('[data-ui-key="zw_late_zi"]').count(),0);
  for(const pattern of [/扣除夏令時間後/,/daylight saving/i,/waktu musim panas/i]){
    assert.match(await p.locator('#ziwei-result .hint').first().innerText(),pattern);
    await p.locator('#lang-toggle').click();
  }
});

test('E.7 only the applicable selector appears, fits a phone and follows language changes',async t=>{
  const p=await page(320);t.after(()=>p.close());
  await p.locator('[data-t=ziwei]').click();
  await p.evaluate(()=>ensureZiweiEngine().then(()=>true));
  await p.locator('#zw-settings summary').click();
  const select=p.locator('#zw-sihua');
  await p.locator('#zw-date').fill('1990-01-26');
  await p.locator('#zw-hour').fill('22:59');
  assert.equal(await select.isVisible(),false);
  await p.locator('#zw-hour').fill('23:00');
  for(const [date,labels,count] of [
    ['1990-01-26',['庚年四化','Geng','Geng'],5],
    ['1992-05-15',['壬年四化','Ren','Ren'],2],
  ]){
    await p.locator('#zw-date').fill(date);
    assert.ok(await select.isVisible());
    assert.equal(await select.locator('option').count(),count);
    for(const label of labels){
      assert.ok((await p.locator('label[for=zw-sihua]').innerText()).includes(label));
      const box=await select.boundingBox();
      assert.ok(box.width>=44 && box.height>=44);
      assert.ok((await p.locator('#zw-late-same').boundingBox()).height>=44);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(label==='Geng'||label==='Ren')assert.doesNotMatch(await select.innerText(),/[\u3400-\u9fff]/);
      await p.locator('#lang-toggle').click();
    }
  }
  await p.locator('#zw-date').fill('1990-05-15');
  await select.selectOption('GYWFX');
  assert.match(await p.locator('#zw-sihua-note').innerText(),/另說表/);
  await p.locator('#zw-date').fill('1991-05-15');
  assert.equal(await select.isVisible(),false);
});

test('E.7 the chart and AI use the selected stars and preferences survive reload',async t=>{
  const p=await page();t.after(()=>p.close());
  await p.evaluate(()=>localStorage.setItem('ziwei-school-config-v1',JSON.stringify({leapMonth:'next-month'})));
  for(const [date,initial,choice,expected] of [
    ['1990-05-15','GYWYT','GYWFT',['太陽化祿','武曲化權','天府化科','天同化忌']],
    ['1992-05-15','ren-zuofu','ren-tianfu',['天梁化祿','紫微化權','天府化科','武曲化忌']],
  ]){
    await p.locator('[data-t=ziwei]').click();
    await p.locator('#zw-date').fill(date);
    await p.locator('#zw-hour').fill('12:00');
    await p.locator('#zw-settings summary').click();
    const select=p.locator('#zw-sihua');
    await select.waitFor({state:'visible',timeout:4000});
    assert.equal(await select.inputValue(),initial);
    await select.selectOption(choice);
    assert.match(await p.locator('#zw-sihua-note').innerText(),/中州派/);
    const request=p.waitForRequest('**/ask');
    await draw(p,'ziwei');
    assert.deepEqual((await request).postDataJSON().facts.FourTransformations,expected);
    assert.match(await p.locator('.zw-star').filter({hasText:'天府'}).first().innerText(),/科/);
    await p.reload();
  }
  await p.locator('[data-t=ziwei]').click();
  await p.locator('#zw-settings summary').click();
  await p.locator('#zw-hour').fill('12:00');
  for(const [date,choice] of [['1990-05-15','GYWFT'],['1992-05-15','ren-tianfu']]){
    await p.locator('#zw-date').fill(date);
    await p.locator('#zw-sihua').waitFor({state:'visible',timeout:4000});
    assert.equal(await p.locator('#zw-sihua').inputValue(),choice);
  }
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('ziwei-school-config-v1')).leapMonth),'next-month');
});

test('late Zi same day refers to the date after daylight saving correction',async t=>{
  const p=await page();t.after(()=>p.close());
  await p.locator('[data-t=ziwei]').click();
  await p.locator('#zw-settings summary').click();
  await p.locator('#zw-late-same').check();
  await ziweiChart(p,'1979-07-15','00:30');
  for(const match of [/扣除夏令時間後/,/daylight saving/i,/waktu musim panas/i]){
    const hint=await p.locator('#ziwei-result .hint').first().innerText();
    assert.match(hint,match);
    assert.match(hint,/[：:] *1979-07-14[。.]$/);
    await p.locator('#lang-toggle').click();
  }
});

test('E.7 corrected Taipei date and punctuation follow all three languages',async t=>{
  const p=await page();t.after(()=>p.close());
  await ziweiPlace(p,'tw',0);
  await p.locator('#zw-settings summary').click();
  await p.locator('#zw-late-same').check();
  await ziweiChart(p,'1979-07-15','00:30');
  for(const pattern of [/真太陽時.*：1979-07-14。$/,/true solar time.*: 1979-07-14\.$/i,/waktu matahari sejati.*: 1979-07-14\.$/i]){
    assert.match(await p.locator('#ziwei-result .hint').first().innerText(),pattern);
    await p.locator('#lang-toggle').click();
  }
});

test('E.7 solar time controls New Year selector; impossible dates do not escape render',async t=>{
  const p=await page(320);t.after(()=>p.close());
  await ziweiPlace(p,'tw',0);
  await p.evaluate(()=>ensureZiweiEngine().then(()=>true));
  await p.locator('#zw-settings summary').click();
  const select=p.locator('#zw-sihua');
  await p.locator('#zw-date').fill('1990-01-26');
  await p.locator('#zw-hour').fill('23:00'); // Taipei 22:54, still the previous Zi Wei year
  assert.ok(await select.isHidden());
  await p.locator('#zw-hour').fill('23:15');
  assert.ok(await select.isVisible());
  await select.selectOption('GYWTX');
  assert.match(await p.locator('#zw-sihua-note').innerText(),/部分北派／飛星另說/);
  await p.locator('#zw-date').fill('1992-02-04');
  await select.selectOption('ren-tianfu');
  assert.match(await p.locator('#zw-sihua-note').innerText(),/《全書》／中州派/);
  // A native date control often sanitizes bad input to an empty string.
  await p.evaluate(()=>{
    const date=document.getElementById('zw-date');
    date.type='text';date.value='1990-02-30';
    renderZwSihua();
  });
  assert.ok(await select.isHidden());
  await ziweiPlace(p,'');
  await p.evaluate(()=>renderZwSihua());
  assert.ok(await select.isHidden());
});
