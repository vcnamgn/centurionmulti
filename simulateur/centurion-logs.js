/* Journaux bornés : événements physiques par essai et moments marquants de séance. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CenturionLogs=api;})(typeof window==='object'?window:globalThis,function(){
  'use strict';
  const eventCategories={
    'alarm-red':{label:'Alarmes rouges',badge:'Alarme rouge',alarm:true},
    'alarm-yellow':{label:'Alarmes jaunes',badge:'Alarme jaune',alarm:true},
    alarm:{label:'Autres alarmes',badge:'Alarme',alarm:true},
    protection:{label:'Protections',badge:'Protection'},
    incident:{label:'Incidents',badge:'Incident'},
    conduite:{label:'Actions de conduite',badge:'Conduite'},
    system:{label:'Événements système',badge:'Système'}
  };
  function eventCategory(event){
    if(event.kind==='alarm-transition'){
      if(event.level==='danger')return 'alarm-red';
      if(event.level==='warning')return 'alarm-yellow';
      return 'alarm';
    }
    if(event.kind==='action')return 'conduite';
    return ['alarm','protection','incident','conduite'].includes(event.kind)?event.kind:'system';
  }
  function create({document=null,now=()=>new Date().toISOString(),maxRuns=12,maxEvents=300,maxSession=160}={}){
    let version=0,serial=0,runs=[],session=[],seen=new Set(),remote=null,dirty=true,lastSession='';
    const alarmLevels=new Map();
    const visibleCategories=new Set(Object.keys(eventCategories));
    let ordinaryCount=0,lastPhysicsEvent;
    const copy=value=>JSON.parse(JSON.stringify(value));
    function begin(label,time=0){
      runs.push({id:++serial,label:String(label),at:now(),time,events:[]});
      if(runs.length>maxRuns)runs.shift();
      seen=new Set();
      alarmLevels.clear();
      ordinaryCount=0;
      lastPhysicsEvent=undefined;
      version++;dirty=true;
    }
    function append(event){
      const events=runs.at(-1).events;
      events.push(event);
      if(event.kind!=='alarm-transition'&&++ordinaryCount>maxEvents){
        events.splice(events.findIndex(item=>item.kind!=='alarm-transition'),1);
        ordinaryCount--;
      }
      version++;dirty=true;
    }
    function note(text,time=0){append({time,text:String(text).slice(0,1000),kind:'conduite'});}
    function observe(model){if(!runs.length)begin('Démarrage',model.state.time);
      const events=model.state.events||[];
      if(events.at(-1)===lastPhysicsEvent)return;
      for(let i=events.lastIndexOf(lastPhysicsEvent)+1;i<events.length;i++){
        const event=events[i],key=JSON.stringify(event);
        if(seen.has(key))continue;
        seen.add(key);append({...event,text:String(event.text||'').slice(0,1000)});
      }
      lastPhysicsEvent=events.at(-1);
      // Le moteur borne ses événements ; retenir aussi les signatures sur une fenêtre bornée.
      if(seen.size>1000)seen=new Set(events.map(e=>JSON.stringify(e)));
    }
    function alarm(id,level,time,label=id){
      const previous=alarmLevels.get(id)||'';
      if(previous===level)return;
      const color=value=>value==='danger'?'rouge':'jaune';
      if(previous)append({time,kind:'alarm-transition',id,level:previous,active:false,
        text:`Alarme ${color(previous)} disparue · ${label}`});
      if(level){
        append({time,kind:'alarm-transition',id,level,active:true,text:`Alarme ${color(level)} apparue · ${label}`});
        alarmLevels.set(id,level);
      }else alarmLevels.delete(id);
    }
    function addSession(text){text=String(text).slice(0,500);if(text===lastSession)return;lastSession=text;session.push({at:now(),text});if(session.length>maxSession)session.shift();version++;dirty=true;}
    function snapshot(){return {runs,session};}
    function receive(data){if(!data||!Array.isArray(data.runs)||!Array.isArray(data.session))return;remote=copy(data);dirty=true;}
    function data(){return remote?{runs:remote.runs,session:[...remote.session,...session.map(e=>({...e,text:'Ce navigateur · '+e.text}))].sort((a,b)=>a.at.localeCompare(b.at)).slice(-maxSession)}:snapshot();}
    const clock=time=>{const n=Math.max(0,Math.floor(Number(time)||0));return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');};
    function renderPhysical(physical,records){
      const openRuns=new Map(Array.from(physical.children,details=>[details.dataset.logRun,details.open]));
      physical.replaceChildren();
      for(const run of [...records].reverse()){
        const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ol');
        const runKey=String(run.id);
        details.dataset.logRun=runKey;
        details.open=openRuns.get(runKey)??(run===records.at(-1));
        list.className='physical-log-list';
        let visibleCount=0;
        for(const event of run.events){
          const category=eventCategory(event);
          if(!visibleCategories.has(category))continue;
          visibleCount++;
          const item=document.createElement('li');
          item.className='physical-log-entry';
          item.dataset.logCategory=category;
          const time=document.createElement('span');
          time.className='physical-log-time';
          const description=document.createElement('span');
          if(event.kind==='alarm-transition'){
            const deciseconds=Math.round(event.time*10);
            time.textContent=`${clock(deciseconds/10)},${deciseconds%10}`;
            if(event.active===false)item.classList.add('log-resolved');
          }else{
            time.textContent=clock(event.time);
            const badge=document.createElement('span');
            badge.className='physical-log-badge';
            badge.textContent=eventCategories[category].badge;
            description.appendChild(badge);
          }
          description.appendChild(document.createTextNode(event.text));
          item.append(time,description);
          list.appendChild(item);
        }
        const count=visibleCount===run.events.length?String(visibleCount):`${visibleCount} sur ${run.events.length}`;
        summary.textContent=`${run.label} · ${new Date(run.at).toLocaleString('fr-FR')} · ${count} événement${run.events.length>1?'s':''}`;
        if(!visibleCount){
          const item=document.createElement('li');
          item.className='physical-log-empty';
          item.textContent=run.events.length?'Aucun événement pour les filtres sélectionnés.':'Aucun événement physique enregistré.';
          list.appendChild(item);
        }
        details.append(summary,list);
        physical.appendChild(details);
      }
    }
    function bindFilters(){
      const choices=document?.getElementById('physicalLogFilters');
      if(!choices)return;
      const physical=document.getElementById('physicalLogs');
      const refresh=()=>renderPhysical(physical,data().runs);
      const inputs=Object.entries(eventCategories).map(([category,definition])=>{
        const label=document.createElement('label'),input=document.createElement('input');
        label.className='physical-log-choice';
        label.dataset.logCategory=category;
        input.type='checkbox';
        input.checked=true;
        input.addEventListener('change',()=>{
          if(input.checked)visibleCategories.add(category);
          else visibleCategories.delete(category);
          refresh();
        });
        label.append(input,document.createTextNode(definition.label));
        choices.appendChild(label);
        return {category,input,alarm:definition.alarm};
      });
      function applyPreset(alarmsOnly){
        visibleCategories.clear();
        for(const {category,input,alarm} of inputs){
          input.checked=!alarmsOnly||Boolean(alarm);
          if(input.checked)visibleCategories.add(category);
        }
        refresh();
      }
      document.getElementById('physicalLogShowAll').addEventListener('click',()=>applyPreset(false));
      document.getElementById('physicalLogShowAlarms').addEventListener('click',()=>applyPreset(true));
    }
    function render(){
      if(!document||!dirty)return;
      const physical=document.getElementById('physicalLogs'),connection=document.getElementById('sessionLogs');
      if(!physical||!connection)return;
      dirty=false;
      const value=data();
      renderPhysical(physical,value.runs);
      connection.replaceChildren();
      for(const event of value.session){const item=document.createElement('li');item.textContent=new Date(event.at).toLocaleTimeString('fr-FR')+' · '+event.text;connection.appendChild(item);}
      if(!value.session.length){const item=document.createElement('li');item.textContent='Aucun événement de séance.';connection.appendChild(item);}
    }
    begin('Démarrage');
    bindFilters();
    return {begin,note,observe,alarm,session:addSession,snapshot,receive,data,render,get version(){return version;}};
  }
  return {create};
});
