const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
// 直接載入網頁用的打包檔（和瀏覽器同一份）
function load(file,expose){const g={};new Function('window',fs.readFileSync(path.join(__dirname,'../public',file),'utf8')+';'+expose)(g);return g;}
const engine=load('ziwei-engine.js','window.E=GuanbuZiwei;').E;
const terms=load('ziwei-pattern-terms.js','window.f=zwPatternText;').f;

test('the engine rejects dates, times and genders that do not exist instead of charting another day',()=>{
  for(const [date,time,gender,msg] of [['2023-02-29','23:30','M',/day does not exist/],['2023-02-31','10:00','M',/day does not exist/],['1990-05-09','10:61','M',/invalid time/],['1990-05-09','10','M',/invalid time/],['1990-05-09','24:00','M',/invalid time/],['1990-05-09','10:00','X',/invalid gender/],['1990-05-09','10:00','',/invalid gender/],['1990-5-9','10:00','M',/invalid date/]])
    assert.throws(()=>engine.buildChart({date,time,gender}),msg,`${date} ${time} ${gender}`);
  assert.equal(engine.buildChart({date:'2024-02-29',time:'23:30',gender:'F'}).chartDate,'2024-03-01');
  // 只排 1900–2100 年：0–99 年不會被 Date.UTC 當成 1900 年代
  for(const date of ['0050-03-01','1899-12-31','2101-01-01']) assert.throws(()=>engine.validateBirth({date,time:'10:00',gender:'M'}),/year must be 1900-2100/,date);
  for(const date of ['1900-01-01','2100-12-31']) assert.doesNotThrow(()=>engine.validateBirth({date,time:'10:00',gender:'M'}),date);
});
test('the page facts limit is the same as the server limit',()=>{
  const page=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8').match(/const ZW_FACTS_LIMIT=(\d+);/)[1];
  const server=fs.readFileSync(path.join(__dirname,'../functions/ask.js'),'utf8').match(/const MAX_FACTS_LEN = (\d+);/)[1];
  assert.equal(page,server);
});
test('pattern results keep the upstream conditions, breaking warnings and source',()=>{
  const p=engine.buildChart({date:'1940-08-15',time:'10:00',gender:'M'}).patterns.find(x=>x.name==='府相朝垣');
  assert.ok(p,'府相朝垣 should be detected');
  assert.deepEqual(p.breaking,['命宫坐煞星','三方四正煞星过多']);
  assert.ok(p.required.length>0);assert.match(p.source,/紫微斗数全书/);
});
test('pattern text uses Zi Wei wording: 丑 stays 丑, stem 干 stays 干, 骨干 becomes 骨幹',()=>{
  const r=engine.buildChart({date:'1940-12-07',time:'06:00',gender:'M'}).patterns.find(p=>p.name==='武贪格');
  assert.ok(r,'武贪格 should be detected');assert.equal(terms(r.required[0]),'武曲貪狼同宮（丑/未）');
  assert.equal(terms('陰干年'),'陰干年');assert.equal(terms('年干'),'年干');assert.match(terms('技术骨干'),/骨幹/);
  assert.doesNotMatch(terms('太阳太阴同入丑宫'),/醜/);
});
test('pattern text in Traditional Chinese matches the build-time conversion of the whole sentence',async()=>{
  const {convert}=await import(pathToFileURL(path.join(__dirname,'../ziwei-engine/build-pattern-terms.mjs')).href);
  const strings=new Set();
  for(const date of ['1940-08-15','1955-02-03','1970-01-20','1988-07-15','1999-11-30','2012-05-05'])for(const time of ['00:30','06:00','10:00','15:00','21:00'])for(const gender of ['M','F'])
    engine.buildChart({date,time,gender}).patterns.forEach(p=>[p.name,p.source,p.description,...p.required,...p.bonus,...p.breaking].forEach(s=>s&&strings.add(s)));
  assert.ok(strings.size>50);
  const bad=[...strings].filter(s=>terms(s)!==convert(s));
  assert.deepEqual(bad,[]);
});

for(const [date,time,expected] of [
  ['2004-02-04','19:30','癸未 乙丑 癸丑 壬戌'],
  ['2004-02-04','20:30','甲申 丙寅 癸丑 壬戌'],
  ['2004-02-04','02:40','癸未 乙丑 癸丑 癸丑'],
  ['2026-12-07','10:30','丙午 己亥 乙卯 辛巳'],
  ['2026-12-07','10:55','丙午 庚子 乙卯 辛巳'],
  ['2026-12-07','11:30','丙午 庚子 乙卯 壬午'],
]){
  test('A1 solar pillars at '+date+' '+time,()=>{
    const {chart}=engine.buildChart({date,time,gender:'M'});
    assert.equal(chart.lunarInfo.fourPillars.join(' '),expected);
  });
}

test('B1 only the BaZi day pillar changes for late Zi',()=>{
  const birth={date:'1990-05-15',time:'23:30',gender:'M'};
  const next=engine.buildChart(birth),same=engine.buildChart({...birth,lateZiSameDay:true});
  assert.equal(next.chart.lunarInfo.fourPillars.join(' '),'庚午 辛巳 辛巳 戊子');
  assert.equal(same.chart.lunarInfo.fourPillars.join(' '),'庚午 辛巳 庚辰 戊子');
  assert.equal(next.chartDate,'1990-05-16');
  assert.equal(same.chartDate,next.chartDate);
});

function transformations(chart){
  const stars=chart.palaces.flatMap(p=>p.stars).filter(s=>s.siHua);
  assert.equal(stars.length,4);
  return [...'禄权科忌'].map(h=>stars.find(s=>s.siHua===h).name).join(' ');
}

for(const [date,options] of [
  ['1990-05-15',{
    GYWYT:'太阳 武曲 太阴 天同',GYWTY:'太阳 武曲 天同 太阴',GYWFT:'太阳 武曲 天府 天同',
    GYWFX:'太阳 武曲 天府 天相',GYWTX:'太阳 武曲 天同 天相',
  }],
  ['1992-05-15',{'ren-zuofu':'天梁 紫微 左辅 武曲','ren-tianfu':'天梁 紫微 天府 武曲'}],
]){
  test('E.7 transformations and unchanged default for '+date,()=>{
    const birth={date,time:'12:00',gender:'M'};
    const original=engine.buildChart(birth);
    assert.equal(transformations(original.chart),Object.values(options)[0]);
    for(const [sihua,expected] of Object.entries(options)){
      const result=engine.buildChart({...birth,sihua});
      assert.equal(transformations(result.chart),expected);
      assert.deepEqual(result.chart.lunarInfo,original.chart.lunarInfo);
      if(sihua===Object.keys(options)[0])assert.deepEqual(result,original);
    }
    assert.deepEqual(engine.buildChart(birth),original);
    assert.deepEqual(engine.buildChart({...birth,sihua:'unknown'}),original);
  });
}

test('E.7 uses the Zi Wei year, including the 23:00 lunar new year boundary',()=>{
  const birth={date:'1990-01-26',time:'22:59',gender:'M'};
  assert.deepEqual(engine.buildChart({...birth,sihua:'GYWFT'}),engine.buildChart(birth));
  assert.equal(transformations(engine.buildChart({...birth,time:'23:00',sihua:'GYWFT'}).chart),'太阳 武曲 天府 天同');
  assert.equal(transformations(engine.buildChart({...birth,time:'23:00',sihua:'ren-tianfu'}).chart),'太阳 武曲 太阴 天同');
});

test('E.7 sihuaOptions follows every Geng and Ren New Year boundary independently of BaZi',()=>{
  for(const [date,before,after] of [
    ['1990-01-26',undefined,'gengYearSihua'],
    ['1991-02-14','gengYearSihua',undefined],
    ['1992-02-03',undefined,'renYearSihua'],
    ['1993-01-22','renYearSihua',undefined],
  ]){
    for(const [time,key] of [['22:59',before],['23:00',after]]){
      const birth={date,time,gender:'M',lateZiSameDay:true};
      assert.equal(engine.sihuaOptions(birth)?.key,key,date+' '+time);
      const sihua=date.startsWith('1990')||date.startsWith('1991')?'GYWTX':'ren-tianfu';
      const result=engine.buildChart({...birth,sihua});
      if(key)assert.equal(transformations(result.chart),key==='gengYearSihua'?'太阳 武曲 天同 天相':'天梁 紫微 天府 武曲');
      else assert.deepEqual(result,engine.buildChart(birth));
    }
  }
});
