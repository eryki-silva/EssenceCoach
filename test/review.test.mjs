import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewIndex} from '../public/features/replays/review.js';
import {askLocal} from '../backend/features/coaching/local-review.mjs';
import {createApp} from '../backend/app.mjs';

const players=[0,1,2,3,4,128,129,130,131,132].map((player_slot,i)=>({
  player_slot,hero:'H'+i,hero_image:'https://example.org/h'+i+'.png'
}));
const data={
  start:0,end:21,
  samples:[5,15,19,20,21].flatMap(time=>players.map(({player_slot},i)=>({
    time,player_slot,life_state:i===0 && time>=20?2:0,
    x:i===0?100:i===1 && time===5?102:i===5||i===6?106:150,y:110
  }))),
  resource_catalog:[{name:'blink',level:1},{name:'nova',level:2,mana_cost:50}],
  states:[{time:18,player_slot:0,health:123,mana:45,abilities:[[0,6],[1,0]]},
          {time:20,player_slot:0,health:9999}],
  events:[{time:16,type:'DOTA_COMBATLOG_ITEM',attackername:'npc_dota_hero_h0',inflictor:'item_blink'}]
};
test('janela pré-morte exclui o futuro e separa times e recursos',()=>{
  const index=reviewIndex(data,0,players);
  assert.deepEqual(index.deaths,[20]);
  const {advice,facts}=index.review(20,true);
  assert.match(advice,/H1 .*2 adversários/);
  for(const re of [/H5 \(768\)/,/recarga por 6s/,/nova custa 50/,/0:16 blink/])assert.match(facts.join(' '),re);
  assert.doesNotMatch(facts.join(' '),/9999/);
  assert.deepEqual(reviewIndex(data,128,players).deaths,[]);
});
test('não infere isolamento nem morte através de lacunas',()=>{
  const index=reviewIndex({samples:data.samples.filter(p=>p.time!==19 && p.player_slot!==132)},0,players);
  assert.deepEqual(index.deaths,[]);
  assert.match(index.review(15).advice,/Faltam posições/);
  assert.equal(index.review(60).usable,false);
});
const input={question:'Entrar?',context:'0:15 vida 123'};
test('consulta usa endpoint fixo e modelo local',async()=>{
  const reply=await askLocal(input,async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    assert.equal(JSON.parse(options.body).model,'qwen2.5:7b');
    return Response.json({message:{content:'Em 0:15 havia 123 de vida.'}});
  });
  assert.match(reply.text,/123/);
});
test('erros úteis sem modelo, resposta vazia ou sem horário válido',async()=>{
  await assert.rejects(askLocal(input,async()=>{throw Error()}),/indisponível/);
  await assert.rejects(askLocal(input,async()=>new Response(null,{status:404})),/ollama pull/);
  for(const content of ['', 'Em 10:15...'])await assert.rejects(askLocal(input,async()=>Response.json({message:{content}})),{status:502});
  await assert.rejects(askLocal({...input,question:'a'.repeat(361)}),{status:400});
});
test('servidor exige origem local e serve módulo',async t=>{
  const app=createApp({});
  await new Promise(ok=>app.listen(0,'127.0.0.1',ok));
  t.after(()=>app.close());
  const url='http://127.0.0.1:'+app.address().port;
  assert.equal((await fetch(url+'/features/replays/review.js')).status,200);
  for(const [origin,status] of [['https://example.com',403],[url,400]]){
    const r=await fetch(url+'/api/review-local',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
    assert.equal(r.status,status);
  }
});

test('controles pausam, voltam 15s e exibem a resposta como texto',async t=>{
  const {mountReview}=await import('../public/features/replays/review.js');
  const nodes=[];
  const previous=globalThis.fetch;
  t.after(()=>{delete globalThis.document;globalThis.fetch=previous;});
  globalThis.document={createElement(tag){
    const node={tag,append(){},replaceChildren(){},setAttribute(){},
      dataset:{},addEventListener(event,fn){this[event]=fn;}};
    nodes.push(node);return node;
  }};
  let paused=false,clock=20;
  const clear=mountReview({append(){}},data,0,players,()=>clock,()=>{paused=true;},t=>{clock=t;});
  nodes.find(n=>n.textContent==='↶ 0:20').click();
  assert.equal(clock,5);
  assert.equal(paused,true);
  nodes.find(n=>n.tag==='input').value='Quando recuar?';
  globalThis.fetch=async(path,options)=>{
    assert.equal(path,'/api/review-local');
    assert.match(JSON.parse(options.body).context,/0:18/);
    return Response.json({text:'Em 0:18 havia 45 de mana.'});
  };
  await nodes.find(n=>n.tag==='form').submit({preventDefault(){}});
  assert.ok(nodes.some(n=>n.textContent?.includes('Hipótese do modelo local · Em 0:18')));
  nodes.find(n=>n.textContent==='Revisar agora').click();
  assert.ok(nodes.some(n=>n.textContent?.includes('0:05 · instante escolhido')));
  clear();
});
