const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../centurion-logs');
test('journaux : événements dédupliqués et essais distincts après réinitialisation et chargement',()=>{
  const logs=L.create({now:()=> '2026-10-18T03:00:00.000Z',maxRuns:3,maxSession:3});
  const model={state:{time:5,events:[{time:4,kind:'protection',text:'AAR engagé'}]}};
  logs.observe(model);logs.observe(model);assert.equal(logs.snapshot().runs[0].events.length,1);
  logs.begin('Réinitialisation');logs.observe({state:{time:0,events:[]}});
  logs.begin('État chargé : exercice.json',80);logs.observe(model);
  assert.deepEqual(logs.snapshot().runs.map(r=>r.label),['Démarrage','Réinitialisation','État chargé : exercice.json']);
  logs.session('Connecté');logs.session('Connecté');logs.session('Édition transférée');assert.equal(logs.snapshot().session.length,2);
  for(let i=0;i<10;i++)logs.session('Moment '+i);assert.equal(logs.snapshot().session.length,3);
  const aux=L.create();aux.session('Auxiliaire connecté');aux.receive(logs.snapshot());assert.equal(aux.data().runs.length,3);assert.match(aux.data().session.at(-1).text,/Ce navigateur/);
});

test('journal physique : transitions jaunes et rouges horodatées, indépendantes du quota courant',()=>{
  const logs=L.create({maxEvents:1});
  const alarm=(level,time)=>logs.alarm('205MN',level,time);
  logs.note('Simulation démarrée');
  alarm('warning',10.1);alarm('warning',10.2);
  alarm('danger',10.3);alarm('warning',10.4);alarm('',10.5);
  logs.note('Simulation en pause',11);
  const events=logs.data().runs[0].events;
  assert.deepEqual(events.slice(0,-1).map(e=>[e.time,e.level,e.active]),[
    [10.1,'warning',true],[10.3,'warning',false],[10.3,'danger',true],
    [10.4,'danger',false],[10.4,'warning',true],[10.5,'warning',false]
  ]);
  assert.equal(events.at(-1).text,'Simulation en pause');
  assert.equal(events[0].text,'Alarme jaune apparue · 205MN');
  assert.equal(events[3].text,'Alarme rouge disparue · 205MN');
  alarm('danger',12);logs.begin('Réinitialisation');alarm('danger',0);
  assert.equal(logs.data().runs[1].events[0].time,0);
});
