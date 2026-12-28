import test from 'node:test';
import assert from 'node:assert/strict';
import { dateFor, dayFor, dayStatus, START, season, preparePlan, expandReading, progressByDay, completedDays, percentage } from '../plan.mjs';
import { pieces } from '../reveal.mjs';
import { accountStore } from '../storage.mjs';

test('civil dates round trip including leap days, year boundaries and DST', () => {
  for (const start of [START,'2027-07-12','2028-02-29','2027-12-31']) {
    for (let n=1; n<=365; n++) assert.equal(dayFor(start, dateFor(start,n)), n);
  }
  assert.equal(dateFor(START,365),'2027-12-31');
  assert.equal(dateFor('2027-04-01',335),'2028-02-29');
  assert.equal(dateFor('2027-04-01',365),'2028-03-30');
  assert.equal(dayFor(START,'2026-12-31'),0);
});

test('calendar indicators and seasonal readings follow the plan', () => {
  const easter = {day_number:87, main_reading:'Matthew 27-28'};
  const advent = {day_number:350, main_reading:'Advent Reading 1: \nGenesis 3:1-21'};
  for (const row of [easter,advent]) assert.equal(season(row,START),'');
  assert.equal(season(easter,'2027-04-01'),'Easter');
  assert.equal(season({...easter,day_number:86},'2027-04-01'),'');
  assert.equal(season(advent,'2027-04-01'),'Advent');
  const saved = new Set([1]);
  assert.deepEqual([1,2,3,4].map(n => dayStatus(n,3,saved)),['complete','catchup','today','upcoming']);
});

test('YouVersion NASB 1995 handles the reference formats used in both fields', () => {
  const links = text => expandReading(text).flatMap(p=>p.links.map(l=>l.url));
  for (const [source, ids] of [
    ['Genesis 1–4',['GEN.1','GEN.2','GEN.3','GEN.4']],
    ['Advent Reading 2: \nGenesis 12:1-9; 22:1-18',['GEN.12.1-9','GEN.22.1-18']],
    ['John 3:16, 18-20; Psalm 1',['JHN.3.16','JHN.3.18-20','PSA.1']],
    ['Psalm 119:88-176',['PSA.119.88-137','PSA.119.138-176']],
    ['Psalm 148, Psalm 150',['PSA.148','PSA.150']],
    ['2 & 3 John',['2JN.1','3JN.1']],
    ['Titus',['TIT.1','TIT.2','TIT.3']],
    ['Jude',['JUD.1']], [null,[]]
  ]) assert.deepEqual(links(source),ids.map(id=>'https://www.bible.com/bible/100/'+id+'.NASB1995'));
  assert.equal(expandReading('Psalm 119:88-176').length,1);
});

test('only distinct days with all required keys explicitly true count', () => {
  const rows = Array.from({length:365},(_,i)=>({day_number:i+1,main_reading:'Genesis 1-2',supplemental_reading:'Psalm 1'}));
  const plan=preparePlan(rows);
  const records=plan.flatMap(day=>day.keys.map(reading_key=>({day_number:day.day_number,reading_key,completed:true})));
  const count=()=>completedDays(plan,progressByDay(records)).size;
  assert.equal(count(),365);
  records.push({...records[0]},{day_number:1,reading_key:'other',completed:true});
  records[2].completed=false;
  assert.equal(count(),364);
  assert.equal(percentage(count()),99.7);
  records[3].completed=null;
  assert.equal(count(),363);
  assert.equal(percentage(0),0);
  assert.equal(percentage(1),0.3);
  assert.equal(percentage(365),100);
  assert.throws(()=>preparePlan(rows.slice(1)));
});

test('progress reads all pages and verifies explicit boolean upserts',async()=>{
  const source=Array.from({length:1387},(_,i)=>i);
  const client = {
    from(name) {assert.equal(name,'progress_2027');return this},
    select() {return this},
    eq(key,value) {assert.equal(key,'user_id');assert.equal(value,'reader');return this},
    order() {return this},
    range(start,end) {return {data:source.slice(start,end+1)}},
    upsert(row,options) {
      assert.equal(options.onConflict,'user_id,day_number,reading_key');
      this.row=row;
      return this;
    },
    single() {return {data:this.row}}
  };
  const store=accountStore(client,'reader');
  assert.deepEqual(await store.progress(),source);
  for(const value of [true,false]) {
    await store.mark(1,'GEN.1',value);
    assert.deepEqual(client.row,{day_number:1,user_id:'reader',reading_key:'GEN.1',completed:value});
  }
});

test('365 reveal steps cover every pixel exactly once without loading artwork',()=>{
  assert.equal(pieces.length,365);
  const mask=new Uint8Array(1440*960);
  for(const [x,y,w,h] of pieces) {
    for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++) mask[1440*j+i]++;
  }
  assert.ok(mask.every(n=>n===1));
});
