import {time,el} from '../../core/dom.js';
import {api,errorMessage} from '../../core/api.js';

const radius=1200;
const label=name=>name.replace(/^(npc_dota_hero_|item_)/,'').replaceAll('_',' ');
const sameSide=(a,b)=>(a<128)===(b<128);

export function reviewIndex(data,slot,players) {
  const names=new Map(players.map(p=>[p.player_slot,p.hero]));
  const hero=names.get(slot)||'Herói selecionado';
  const frames=new Map(), own=[];
  for(const p of data.samples){
    if(!frames.has(p.time)) frames.set(p.time,new Map());
    frames.get(p.time).set(p.player_slot,p);
    if(p.player_slot===slot) own.push(p);
  }
  const states=(data.states||[]).filter(p=>p.player_slot===slot);
  const deaths=own.filter((p,i)=>p.time>=0 && p.life_state>0 &&
    own[i-1]?.life_state===0 && p.time-own[i-1].time<=2).map(p=>p.time);
  const id=players.find(p=>p.player_slot===slot)?.hero_image?.match(/\/([a-z0-9_]+)\.png$/)?.[1];
  const actor=id?'npc_dota_hero_'+id:null;
  const casts=(data.events||[]).filter(e=>actor && e.attackername===actor &&
    ['DOTA_COMBATLOG_ABILITY','DOTA_COMBATLOG_ITEM'].includes(e.type) && e.inflictor);

  function snapshot(t){
    const self=own.findLast(p=>p.time<=t && t-p.time<=1);
    if(!self || self.life_state!==0) return null;
    const group=frames.get(self.time), allies=[], enemies=[];
    let known=0;
    for(const [other,p] of group){
      if(!Number.isFinite(p.life_state)) continue;
      known++;
      if(other===slot || p.life_state!==0) continue;
      const d=Math.round(Math.hypot(p.x-self.x,p.y-self.y)*128);
      if(d<=radius) (sameSide(slot,other)?allies:enemies).push((names.get(other)||'Slot '+other)+' ('+d+')');
    }
    const state=states.findLast(s=>s.time<=self.time && self.time-s.time<=2);
    const resources=[];
    for(const entry of [...(state?.abilities||[]),...(state?.items||[])]){
      const r=Array.isArray(entry)?{...data.resource_catalog?.[entry[0]],cooldown_remaining:entry[1]}:entry;
      if(!r.name || r.hidden || !(r.level>0 || r.main_inventory) || r.name.startsWith('special_bonus_')) continue;
      if(r.cooldown_remaining>0) resources.push(label(r.name)+' em recarga por '+r.cooldown_remaining+'s');
      else if(Number.isFinite(state.mana) && r.mana_cost>state.mana) resources.push(label(r.name)+' custa '+r.mana_cost+' de mana');
    }
    const nearby=a=>a.join(', ')||'nenhum registrado';
    const lines=[time(self.time)+' · '+known+'/10 estados conhecidos. Aliados próximos (sem você) — '+nearby(allies)+'. Inimigos — '+nearby(enemies)+'.'];
    if(state) lines.push(time(state.time)+' · Vida '+(state.health??'?')+'/'+(state.max_health??'?')+', mana '+(state.mana??'?')+'/'+(state.max_mana??'?')+'. '+resources.slice(0,6).join(', '));
    return {lines,allies,enemies,known,resources,at:self.time};
  }

  function review(t,death=false){
    const last=death?t-1:t;
    const points=[t-15,t-5,last].map(snapshot);
    const end=points.at(-1);
    const title=hero+' · '+time(t)+(death?' · transição de vivo para fora de combate':' · instante escolhido');
    const facts=points.flatMap(p=>p?.lines||[]);
    const actions=casts.filter(e=>e.time>=t-15 && e.time<=last).slice(-8);
    if(actions.length) facts.push('Ações registradas — '+actions.map(e=>time(e.time)+' '+label(e.inflictor)).join(', ')+'.');
    let advice='Faltam posições simultâneas ou uma amostra com seu herói vivo. Selecione outro instante.';
    if(end?.known===10){
      const previous=points.slice(0,-1).find(p=>p?.known===10 && p.allies.length>0);
      if(!end.allies.length && end.enemies.length>=2){
        advice=(previous?'Em '+time(previous.at)+' havia um ou mais aliados por perto — '+previous.allies.join(', ')+'. ':'')+
          'Em '+time(end.at)+' havia '+end.enemies.length+' adversários próximos e nenhum aliado nesse raio. Volte 15s e confira como a distância mudou. Se não havia objetivo urgente, compare seguir em frente com esperar o aliado mais próximo antes de se comprometer.';
      } else if(end.resources.length){
        advice='Em '+time(end.at)+', '+end.resources[0]+'. Se esse recurso fazia parte do seu plano de saída, compare a entrada com esperar a recarga ou recuperar mana. Confira cargas e controles no jogo antes de concluir.';
      } else if(end.enemies.length){
        advice='Confira a distância até '+end.enemies[0]+' em '+time(end.at)+'. Pause antes do contato e verifique quem podia iniciar e quem podia responder. Distância sozinha não determina alcance.';
      } else advice='Sem inimigo registrado no raio em '+time(end.at)+'. Esta amostra não basta para julgar a decisão.';
    }
    return {title,facts,advice,usable:Boolean(end)};
  }
  return {deaths,review};
}

const limits='Visão do observador. Distâncias em linha reta até 1.200 unidades. A posição não comprova visão, alcance ou possibilidade de agir. Recargas podem coexistir com cargas.';
export function mountReview(parent,data,slot,players,current,pause,seek){
  if(!Number.isInteger(slot)) return;
  const {deaths,review}=reviewIndex(data,slot,players);
  const panel=el('section','panel'),buttons=el('div','replay-jumps'),result=el('div');
  const button=(text,handler)=>{
    const b=el('button','secondary',text);
    b.type='button'; b.addEventListener('click',handler); return b;
  };
  let pending,spoken;
  function clear(){
    pending?.abort();
    if(spoken) globalThis.speechSynthesis?.cancel();
    spoken=false;
  }
  function show(t,death){
    clear(); pause();
    if(death) seek(Math.max(data.start,t-15));
    const {title,facts,advice,usable}=review(t,death);
    result.replaceChildren(el('h4','',title),...facts.map(f=>el('p','',f)),el('strong','',advice));
    if(!usable) return;
    const answer=el('p');answer.setAttribute('role','status');
    if(globalThis.speechSynthesis) result.append(button('Ouvir / parar',()=>{
      if(spoken){clearSpeech();return;}
      const voice=new SpeechSynthesisUtterance(title+'. '+(answer.dataset.reply||advice));
      voice.lang='pt-BR'; voice.onend=voice.onerror=()=>{spoken=false;};
      spoken=true; speechSynthesis.speak(voice);
    }));
    function clearSpeech(){speechSynthesis.cancel();spoken=false;}
    const input=el('input');
    input.placeholder='Eu deveria ter esperado meu time?';
    input.maxLength=360;input.required=true;
    input.setAttribute('aria-label','Pergunta sobre o trecho');
    const form=el('form'),submit=el('button','secondary','Perguntar ao Ollama');
    submit.type='submit';
    form.append(input,submit,answer);
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if(!input.value.trim()||submit.disabled)return;
      pending=new AbortController();
      submit.disabled=true;answer.textContent='Consultando o modelo local…';delete answer.dataset.reply;
      try{
        const reply=await api('/api/review-local',{method:'POST',signal:pending.signal,
          body:JSON.stringify({question:input.value.trim(),context:[title,limits,...facts].join('\n').slice(0,3000)})});
        answer.dataset.reply=reply.text;
        answer.textContent='Hipótese do modelo local · '+reply.text;
      }catch(err){answer.textContent=errorMessage(err);}
      finally{submit.disabled=false;}
    });
    result.append(el('p','heatmap-note','Opcional · Ollama no PC com qwen2.5:7b. Confira a interpretação no replay.'),form);
  }
  buttons.append(button('Revisar agora',()=>show(current(),false)));
  for(const t of deaths) buttons.append(button('↶ '+time(t),()=>show(t,true)));
  panel.append(el('h3','','Revisão da jogada'),el('p','heatmap-note',
    'Revise o instante atual ou volte 15s antes de uma possível morte. '+limits),buttons,result);
  parent.append(panel);
  return clear;
}
