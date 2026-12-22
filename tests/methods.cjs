const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const fs=require('node:fs');

// King Wen sequence, bottom first. https://en.wikipedia.org/wiki/King_Wen_sequence
const wen='111111 000000 100010 010001 111010 010111 010000 000010 111011 110111 111000 000111 101111 111101 001000 000100 100110 011001 110000 000011 100101 101001 000001 100000 100111 111001 100001 011110 010010 101101 001110 011100 001111 111100 000101 101000 101011 110101 001010 010100 110001 100011 111110 011111 000110 011000 010110 011010 101110 011101 100100 001001 001011 110100 101100 001101 011011 110110 010011 110010 110011 001100 101010 010101'.split(' ');

test('Guanbu local calculations and mobile flows',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({timezoneId:'Asia/Taipei',reducedMotion:'reduce',viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname!=='local.test'||route.request().method()!=='GET') return route.abort();
    const file=path.join(__dirname,'../public',path.basename(url.pathname)||'index.html');
    return fs.existsSync(file)?route.fulfill({path:file}):route.abort();
  });
  await page.goto('https://local.test/');
  await page.evaluate(async wen=>{
    const check=(v,msg)=>{if(!v)throw Error(msg)};
    for(let i=0;i<4096;i++){
      const lines=Array.from({length:6},(_,j)=>6+((i>>(j*2))&3));
      const c=castLines(lines);
      check(wen[c.hexNum-1]===lines.map(n=>n%2).join(''),'original '+i);
      check(wen[c.changedNum-1]===lines.map(n=>Number(n===6||n===7)).join(''),'changed '+i);
      check(c.moving.join()===lines.flatMap((n,j)=>n===6||n===9?[j]:[]).join(),'moving '+i);
    }
    const random=Math.random,counts=[0,0,0,0];
    try{
      for(let i=0;i<8;i++){
        let bits=i;
        Math.random=()=>{const value=bits&1; bits>>=1;return value*.75};
        counts[tossLine()-6]++;
      }
      check(counts.join()==='1,3,3,1','coins');
      for(const deck of [TAROT,RUNES]){
        check(new Set(deck.map(card=>card[0])).size===deck.length,'duplicate');
        for(let i=0;i<deck.length;i++)for(let j=0;j<deck.length-1;j++){
          let values=[(i+.5)/deck.length,(j+.5)/(deck.length-1),.99];
          Math.random=()=>values.shift();
          const picks=drawIndices(deck.length,3);
          check(new Set(picks).size===3&&picks.every(x=>deck[x])&&picks[0]===i,'draw');
        }
      }
    }finally{Math.random=random}
    check(TAROT.length===22&&RUNES.length===24,'deck sizes');
    const messages=new Set(),energies=new Set();
    for(let i=0;i<366;i++){
      const d=new Date(2024,0,1+i);
      const args=[2024,d.getMonth()+1,d.getDate(),'1990-05-01'];
      const x=dailyReading(...args);
      check(JSON.stringify(x)===JSON.stringify(dailyReading(...args)),'daily');
      messages.add(x.advice);energies.add(x.energy);
    }
    check(messages.size===10&&[...energies].sort().join()==='3,4,5','range');
    const engine=await ensureZiweiEngine();
    const chart=(date,time,gender='M',same=false)=>buildZiweiReading(engine,date,time,gender,null,same);
    for(const gender of ['M','F'])for(let h=0;h<24;h++){
      const z=chart('2000-02-29',String(h).padStart(2,'0')+':00',gender);
      check(z.c.birthInfo.hour===Math.floor((h+1)/2)%12,'hour '+h);
      check(new Set(z.c.palaces.map(p=>p.branch)).size===12&&z.ming&&z.shen,'palaces');
      check(z.c.palaces.flatMap(p=>p.stars).filter(s=>s.type==='major').length===14,'stars');
      check(new Set(z.four.map(f=>f[1])).size===4,'sihua');
    }
    for(const [date,m,d] of [['2024-02-10',1,1],['2024-02-09',12,30],['2023-03-22',2,1],['2023-04-06',3,16]]){
      const l=chart(date,'12:00').c.lunarInfo;
      check(l.lunarMonth===m&&l.lunarDay===d,'chart month '+date);
    }
    const a=chart('2024-02-09','23:30'),b=chart('2024-02-09','23:30','M',true);
    check(a.r.chartDate==='2024-02-10'&&b.r.chartDate===a.r.chartDate&&a.c.lunarInfo.fourPillars[2]!==b.c.lunarInfo.fourPillars[2],'late zi');
    check(Math.abs(zwEquationOfTime(Date.UTC(2024,6,2,12))-229.18*(.000075-.001868-.014615))<1e-8,'leap year');
    check(zwTrueSolarTime('2024-02-10','00:01',120,'Asia/Taipei').date==='2024-02-09','rollover');
    for(const [date,time,type] of [['2024-03-10','02:30','gap'],['2024-11-03','01:30','fold']]){
      let error;
      try{zwLocalInstant(date,time,'America/New_York')}catch(e){error=e}
      check(error&&zwInputErrorKey(error)==='zw_'+type,type);
    }
  },wen);
  for(const kind of ['yijing','tarot','runes','daily','ziwei']){
    await page.click('[data-t='+kind+']');
    if(kind==='ziwei'){
      await page.fill('#zw-date','2024-02-10');
      await page.fill('#zw-hour','12:00');
    }
    if(['tarot','runes'].includes(kind)) await page.selectOption('#'+kind+'-mode','3');
    await page.click('#'+kind+'-btn');
    await page.waitForSelector('#'+kind+'-result.reveal',{timeout:4000});
    const selector={yijing:'.line',tarot:'.tcard',runes:'.rune-glyph',daily:'.daily-msg',ziwei:'.zw-cell'}[kind];
    assert.equal(await page.locator('#'+kind+'-result '+selector).count(),{yijing:12,tarot:3,runes:3,daily:1,ziwei:12}[kind],kind);
  }
  await page.selectOption('#zw-country','us');
  await page.selectOption('#zw-city','0');
  await page.fill('#zw-date','2024-03-10');
  await page.fill('#zw-hour','02:30');
  await page.click('#ziwei-btn');
  await page.waitForSelector('#ziwei-result [role=alert]',{timeout:3000});
  assert.match(await page.innerText('#ziwei-result'),/不存在/);
  assert.deepEqual(errors,[]);
});
