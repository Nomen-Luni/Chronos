// Mock-only tests; never call systemd or PowerDevil.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const source = fs.readFileSync(path.join(__dirname, '../contents/ui/SystemAPI.qml'), 'utf8');
// Top-level QML functions are indented four spaces. Capture complete bodies.
// A simple delimiter-aware scan handles both single- and multi-line methods.
const functions = [];
for (const m of source.matchAll(/^    function \w+\([^\n]*\)\s*\{/gm)) {
  let depth=1, i=m.index+m[0].length, quote=null, escaped=false;
  for (; i<source.length && depth; i++) {
    const c=source[i];
    if (quote) { if (escaped) escaped=false; else if(c==='\\') escaped=true; else if(c===quote) quote=null; continue; }
    if (c==='"' || c==="'" || c==='`') { quote=c; continue; }
    if (c==='/' && source[i+1]==='/') { i=source.indexOf('\n',i); continue; }
    if(c==='{') depth++; else if(c==='}') depth--;
  }
  assert.equal(depth,0); functions.push(source.slice(m.index,i));
}
function environment() {
  const events=[];
  let clock=1700000000000;
  const ctx=vm.createContext({Date:{now:()=>clock},Promise,Math,Number,String,Array,Error,console,
    mode:'',deadline:0,alarmMessage:'',alarmBehaviour:'both',alarmSound:'',now:clock,busy:false,activating:false,clients:1,cookie:0,protectedFromSleep:false,
    inhibitionTask:null,sessionGeneration:0,
    displayOffDelay:{interval:1000,running:false,restart(){this.running=true;},stop(){this.running=false;}},
    displayCommand:{connectSource(command){events.push(['display',command]);}}, settle:{callback:null,restart(){},stop(){}},
    DBus:{uint32:function(n){this.value=n;},SessionBus:{asyncCall(message,resolve,reject){
      assert.equal(message.service,'org.freedesktop.Notifications');assert.equal(message.path,'/org/freedesktop/Notifications');
      assert.equal(message.iface,'org.freedesktop.Notifications');assert.equal(message.member,'Notify');assert.equal(message.signature,'(susssasa{sv}i)');
      const args=message.arguments;assert.equal(args[0],'Chronos');assert.equal(args[1].value,0);assert.equal(args[3],'Alarm');assert.deepEqual(Array.from(args[5]),['dismiss','Dismiss']);assert.equal(args[6]['suppress-sound'],true);assert.equal(args[7],-1);
      events.push(['alarm',args[4]]);resolve({value:1});
    }},SystemBus:{asyncCall(message,resolve,reject){
      events.push(['login',message.member,message.signature,Array.from(message.arguments)]);
      if(message.member==='CanPowerOff') resolve({value:'yes'});
      else if(message.member==='PowerOff') resolve({value:undefined});
      else throw new Error('Unexpected logind method '+message.member);
    }}},
    appName:'Chronos',inhibitReason:'A timer is active',
    error:e=>events.push(['error',e]), alarmPlayer:{playSound(sound){events.push(['sound',sound]);},stop(){events.push(['stop-sound']);}}
  });
  Object.defineProperty(ctx,'active',{get:()=>ctx.mode!==''});
  Object.defineProperty(ctx,'inhibitionPending',{get:()=>ctx.inhibitionTask!==null});
  vm.runInContext(functions.join('\n'),ctx);
  // Evaluate the actual property binding using the bundled file's local URL.
  const idBinding=source.match(/readonly property string inhibitorId: ([^\n]+)/)[1];
  ctx.Qt={resolvedUrl(file){return pathToFileURL(path.join(__dirname,'../contents/ui',file));}};
  ctx.inhibitorId=vm.runInContext(idBinding,ctx);
  const verifyInhibition=ctx.checkInhibition;
  ctx.power=(member,sig,args)=>{
    if(member==='Inhibit'){assert.equal(sig,'(ss)');assert.deepEqual(Array.from(args),[ctx.inhibitorId,ctx.inhibitReason]);events.push(['inhibit']);return Promise.resolve(1);}
    assert.equal(member,'UnInhibit');events.push(['release',args[0].value]);return Promise.resolve();
  };
  ctx.checkInhibition=()=>Promise.resolve(true);
  return {ctx,events,verifyInhibition,advance(ms){clock+=ms;},get time(){return clock;}};
}
const drain=()=>new Promise(resolve=>setImmediate(resolve));
const settle=async e=>{e.ctx.finishSettle(); await drain();};
const warning=e=>e.events.filter(x=>x[0]==='error' && x[1].includes('timer is still active'));
const calls=(e,member)=>e.events.filter(x=>x[0]==='login'&&x[1]===member);
const start=(e,mode='timer',message='',display=false,behaviour='both',sound='',delay)=>e.ctx.activate(mode,e.time+600000,message,'',0,display,behaviour,sound,delay);
const expire=async e=>{e.advance(600000);e.ctx.tick();await drain();};
let passed=0;
async function test(name,fn){await fn();passed++;console.log('PASS: '+name);}
(async()=>{
  await test('inhibitor metadata is bundled and local paths are decoded',async()=>{
    const e=environment();
    assert.equal(e.ctx.inhibitorId,path.resolve(__dirname,'../contents/ui/Chronos'));
    const entry=fs.readFileSync(e.ctx.inhibitorId+'.desktop','utf8');
    assert.match(entry,/^Name=Chronos$/m);assert.match(entry,/^Icon=chronometer$/m);assert.match(entry,/^NoDisplay=true$/m);
    assert.equal(e.ctx.inhibitorIdentifier('file:///home/a%20b/%25/Chronos.desktop'),'/home/a b/%/Chronos');
    assert.equal(e.ctx.inhibitorIdentifier('qrc:/Chronos.desktop'),'Chronos');
    assert.equal(e.ctx.inhibitorIdentifier('file:///bad%XX/Chronos.desktop'),'Chronos');
    assert.equal(e.ctx.appName,'Chronos');
  });
  await test('inhibitor verification matches the same ID passed to PowerDevil',async()=>{
    const e=environment();
    let rows=[[{value:e.ctx.inhibitorId},{value:e.ctx.inhibitReason}]];
    e.ctx.call=(bus,service,path,iface,member,sig,args)=>{
      assert.equal(member,'ListInhibitions');return Promise.resolve(rows);
    };
    assert.equal(await e.verifyInhibition(),true);
    rows=[['Chronos',e.ctx.inhibitReason]];
    assert.equal(await e.verifyInhibition(),false);
    rows=[[e.ctx.inhibitorId,'different reason']];
    assert.equal(await e.verifyInhibition(),false);
  });
  await test('display ticker is enabled only for an active event with clients',async()=>{
    // Evaluate the actual QML running binding against mocked event state.
    const binding=source.match(/property Timer displayTicker: Timer \{[^}]*?running: ([^\n]+)/)[1];
    const running=e=>vm.runInNewContext(binding,{api:e.ctx});
    const e=environment();assert.equal(running(e),false);
    e.advance(3600000);assert.equal(await start(e,'alarm-timer'),true);
    assert.equal(e.ctx.now,e.time);assert.equal(running(e),true);
    e.ctx.attach();e.ctx.detach();assert.equal(running(e),true);
    e.ctx.removeTimer();assert.equal(running(e),false);await drain();
    await start(e,'timer');assert.equal(running(e),true);
    await expire(e);assert.equal(running(e),false);
    await start(e,'alarm-clock');assert.equal(running(e),true);
    e.ctx.detach();assert.equal(running(e),false);await drain();
    e.ctx.attach();assert.equal(running(e),false);
  });
  for (const mode of ['clock','timer','alarm-clock','alarm-timer']) {
    await test(mode+' uses local deadline and fires exactly once',async()=>{
      const e=environment(), alarm=mode.startsWith('alarm');
      assert.equal(await start(e,mode,'Tea'),true);
      assert.equal(e.ctx.deadline,e.time+600000);assert.equal(e.ctx.busy,false);
      assert.equal(e.ctx.inhibitionPending,true);
      assert.equal(calls(e,'CanPowerOff').length,alarm?0:1);
      assert.equal(calls(e,'PowerOff').length,0);
      await settle(e);assert.equal(e.ctx.protectedFromSleep,true);
      e.advance(599999);e.ctx.tick();await drain();assert.equal(e.ctx.mode,mode);
      e.advance(1);e.ctx.tick();e.ctx.tick();await drain();e.ctx.tick();await drain();
      assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
      if(alarm){assert.deepEqual(e.events.filter(x=>x[0]==='alarm'),[['alarm','Tea']]);assert.equal(calls(e,'PowerOff').length,0);}
      else {assert.deepEqual(calls(e,'PowerOff'),[['login','PowerOff','(b)',[false]]]);assert(e.events.findIndex(x=>x[0]==='release')<e.events.findIndex(x=>x[1]==='PowerOff'));}
    });
    await test(mode+' cancellation prevents expiry and releases inhibitor',async()=>{
      const e=environment();await start(e,mode,'',true);e.ctx.removeTimer();await drain();await expire(e);
      assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.displayOffDelay.running,false);
      assert.equal(calls(e,'PowerOff').length,0);assert(!e.events.some(x=>x[0]==='alarm'||x[0]==='sound'));
    });
    await test(mode+' display-off is delayed and independent',async()=>{
      const e=environment();await start(e,mode,'',true);assert.equal(e.ctx.displayOffDelay.running,true);
      assert(!e.events.some(x=>x[0]==='display'));e.ctx.turnOffDisplay();
      assert(e.events.some(x=>x[0]==='display'&&x[1]==='kscreen-doctor --dpms off'));
    });
  }
  for (const status of ['no','na','challenge']) await test('shutdown capability '+status+' rejects activation',async()=>{
    const e=environment();e.ctx.login=()=>Promise.resolve(status);assert.equal(await start(e,'timer','',true),false);
    assert.equal(e.ctx.mode,'');assert.equal(e.ctx.busy,false);assert.equal(e.ctx.displayOffDelay.running,false);assert.equal(e.ctx.cookie,0);
    assert(e.events.some(x=>x[0]==='error'));
  });
  await test('D-Bus capability failure does not activate',async()=>{
    const e=environment();e.ctx.login=()=>Promise.reject(new Error('denied'));assert.equal(await start(e),false);assert.equal(e.ctx.mode,'');assert.equal(e.ctx.busy,false);
  });
  await test('shutdown refusal at expiry is reported once, no retry',async()=>{
    const e=environment();const login=e.ctx.login;e.ctx.login=(m,s,a)=>m==='PowerOff'?(e.events.push(['attempt']),Promise.reject(new Error('blocked'))):login(m,s,a);
    await start(e);await settle(e);await expire(e);e.ctx.tick();await drain();
    assert.equal(e.events.filter(x=>x[0]==='attempt').length,1);assert.equal(e.events.filter(x=>x[0]==='error'&&x[1].includes('Scheduled shutdown failed. blocked')).length,1);
    assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
  });
  await test('replacement in both directions reuses inhibitor and clears display request',async()=>{
    const e=environment();await start(e,'timer','',true);const t=e.ctx.deadline;
    assert.equal(await e.ctx.activate('alarm-timer',t+1000,'Tea','timer',t,false),true);assert.equal(e.ctx.displayOffDelay.running,false);
    assert.equal(await e.ctx.activate('clock',t+2000,'','alarm-timer',t+1000),true);await settle(e);
    assert.equal(e.ctx.mode,'clock');assert.equal(e.ctx.deadline,t+2000);assert.equal(e.events.filter(x=>x[0]==='inhibit').length,1);assert.equal(calls(e,'PowerOff').length,0);
  });
  await test('failed replacement preserves existing alarm',async()=>{
    const e=environment();await start(e,'alarm-clock','Tea');const t=e.ctx.deadline;e.ctx.login=()=>Promise.resolve('no');
    assert.equal(await e.ctx.activate('timer',t+1000,'','alarm-clock',t),false);assert.equal(e.ctx.mode,'alarm-clock');assert.equal(e.ctx.alarmMessage,'Tea');
  });
  await test('stale confirmation and elapsed target rejected',async()=>{
    const e=environment();await start(e);assert.equal(await e.ctx.activate('alarm-clock',e.time+1000,'','',0),false);
    assert.equal(await e.ctx.activate('alarm-clock',e.time-1,'','timer',e.ctx.deadline),false);assert.equal(e.ctx.mode,'timer');
  });
  await test('old timer expiring during replacement still fires',async()=>{
    const e=environment();await start(e,'alarm-clock','Tea');let reply;e.ctx.login=()=>new Promise(r=>{reply=r;});
    const pending=e.ctx.activate('timer',e.ctx.deadline+1000,'','alarm-clock',e.ctx.deadline);e.advance(600000);e.ctx.tick();reply('yes');
    assert.equal(await pending,false);e.ctx.tick();await drain();assert(e.events.some(x=>x[0]==='alarm'&&x[1]==='Tea'));
  });
  await test('default alarm message, no system call',async()=>{
    const e=environment();await start(e,'alarm-timer');await expire(e);assert(e.events.some(x=>x[0]==='alarm'&&x[1]==='Alarm'));assert.equal(e.events.filter(x=>x[0]==='login').length,0);
  });
  await test('inhibition acquisition failure warns without cancelling',async()=>{
    const e=environment();e.ctx.power=()=>Promise.reject(new Error('denied'));await start(e);await drain();assert.equal(e.ctx.mode,'timer');assert.equal(warning(e).length,1);
  });
  await test('delayed inhibition verification failure warns once',async()=>{
    const e=environment();e.ctx.checkInhibition=()=>Promise.resolve(false);await start(e);await settle(e);e.advance(10000);e.ctx.tick();await drain();assert.equal(warning(e).length,1);assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.mode,'timer');
  });
  await test('verification D-Bus rejection keeps timer active',async()=>{
    const e=environment();e.ctx.checkInhibition=()=>Promise.reject(new Error('check failed'));await start(e,'alarm-clock');await settle(e);assert.equal(warning(e).length,1);assert.equal(e.ctx.mode,'alarm-clock');
  });
  await test('invalid inhibitor cookie warns',async()=>{
    const e=environment();e.ctx.power=()=>Promise.resolve(0);await start(e);await drain();assert.equal(warning(e).length,1);assert.equal(e.ctx.cookie,0);
  });
  await test('inhibition is verified only once per acquisition, not periodically',async()=>{
    const e=environment();let checks=0, allowed=true;
    e.ctx.checkInhibition=()=>{checks++;return Promise.resolve(allowed);};
    assert(!/property Timer inhibitionVerifier|function verifySleep|property bool inhibitionCheckPending/.test(source));
    assert.equal((source.match(/repeat: true/g)||[]).length,1);
    await start(e);assert.equal(checks,0);await settle(e);assert.equal(checks,1);
    allowed=false; // Simulate subsequent loss: deliberately not monitored.
    for(let i=0;i<120;i++){e.advance(1000);e.ctx.tick();await drain();}
    assert.equal(checks,1);assert.equal(warning(e).length,0);assert.equal(e.ctx.protectedFromSleep,true);
    assert.equal(e.events.filter(x=>x[0]==='login').length,1);
    const t=e.ctx.deadline;assert.equal(await e.ctx.activate('alarm-timer',t,'','timer',t),true);
    assert.equal(checks,1);assert.equal(e.events.filter(x=>x[0]==='inhibit').length,1);
    e.ctx.removeTimer();await drain();assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.protectedFromSleep,false);
    allowed=true;await start(e);await settle(e);assert.equal(checks,2);
  });
  await test('cancellation before initial verification skips the check and releases inhibitor',async()=>{
    const e=environment();let checks=0;e.ctx.checkInhibition=()=>{checks++;return Promise.resolve(true);};
    await start(e);assert.equal(checks,0);e.ctx.removeTimer();await drain();
    assert.equal(checks,0);assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);assert.equal(warning(e).length,0);
  });
  await test('late inhibitor cookie after cancellation is released',async()=>{
    const e=environment();let reply;const power=e.ctx.power;e.ctx.power=(m,s,a)=>m==='Inhibit'?new Promise(r=>{reply=r;}):power(m,s,a);
    await start(e);e.ctx.removeTimer();reply(99);await drain();assert(e.events.some(x=>x[0]==='release'&&x[1]===99));assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
  });
  await test('shutdown waits for late inhibitor cookie before dispatch',async()=>{
    const e=environment();let reply;const power=e.ctx.power;e.ctx.power=(m,s,a)=>m==='Inhibit'?new Promise(r=>{reply=r;}):power(m,s,a);
    await start(e);await expire(e);assert.equal(calls(e,'PowerOff').length,0);reply(99);await drain();assert.equal(calls(e,'PowerOff').length,1);assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
  });
  await test('inhibitor release failure is reported but shutdown still attempted',async()=>{
    const e=environment();const power=e.ctx.power;e.ctx.power=(m,s,a)=>m==='UnInhibit'?Promise.reject(new Error('release failed')):power(m,s,a);await start(e);await settle(e);await expire(e);assert.equal(calls(e,'PowerOff').length,1);assert(e.events.some(x=>x[0]==='error'&&x[1]==='release failed'));
  });
  for(const mode of ['timer','alarm-clock'])await test('last widget removal discards '+mode,async()=>{
    const e=environment();await start(e,mode);e.ctx.detach();await drain();e.ctx.attach();await expire(e);assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(calls(e,'PowerOff').length,0);assert(!e.events.some(x=>x[0]==='alarm'||x[0]==='sound'));
  });
  await test('non-last widget removal preserves timer',async()=>{
    const e=environment();e.ctx.attach();await start(e);e.ctx.detach();await expire(e);assert.equal(calls(e,'PowerOff').length,1);
  });
  await test('late permission response cannot resurrect removed timer',async()=>{
    const e=environment();let reply;e.ctx.login=()=>new Promise(r=>{reply=r;});const pending=start(e);e.ctx.detach();e.ctx.attach();reply('yes');assert.equal(await pending,false);assert.equal(e.ctx.mode,'');assert.equal(e.ctx.busy,false);
  });
  await test('last detach cancels shutdown waiting for inhibitor release',async()=>{
    const e=environment();let reply;const power=e.ctx.power;e.ctx.power=(m,s,a)=>m==='UnInhibit'?new Promise(r=>{reply=r;}):power(m,s,a);await start(e);await settle(e);await expire(e);e.ctx.detach();e.ctx.attach();reply();await drain();assert.equal(calls(e,'PowerOff').length,0);assert.equal(e.ctx.busy,false);
  });
  await test('unchecked display-off never requests display sleep',async()=>{
    const e=environment();await start(e);assert.equal(e.ctx.displayOffDelay.running,false);
  });
  await test('manual display sleep uses the default one-second delay without changing the event',async()=>{
    const timer=source.match(/property Timer displayOffDelay: Timer \{([^}]+)\}/)[1];
    assert.match(timer,/interval: 1000/);
    assert.match(timer,/onTriggered: api\.turnOffDisplay\(\)/);
    assert(!/repeat: true/.test(timer));
    for(const mode of ['clock','timer','alarm-clock','alarm-timer']){
      const e=environment();await start(e,mode);
      const deadline=e.ctx.deadline;
      assert.equal(e.ctx.displayOffDelay.running,false);
      e.ctx.requestDisplaySleep();
      assert.equal(e.ctx.displayOffDelay.running,true);assert.equal(e.ctx.displayOffDelay.interval,1000);
      assert(!e.events.some(x=>x[0]==='display'));
      e.advance(1000);e.ctx.displayOffDelay.stop();e.ctx.turnOffDisplay();
      assert.deepEqual(e.events.filter(x=>x[0]==='display'),[['display','kscreen-doctor --dpms off']]);
      assert.equal(e.ctx.mode,mode);assert.equal(e.ctx.deadline,deadline);
      assert.equal(e.events.filter(x=>x[0]==='inhibit').length,1);
      assert.equal(calls(e,'PowerOff').length,0);
      // A second manual request after waking the display uses the same delay.
      e.ctx.requestDisplaySleep();assert.equal(e.ctx.displayOffDelay.running,true);
    }
  });
  await test('both automatic and manual display sleep use the requested interval',async()=>{
    for(const mode of ['clock','timer','alarm-clock','alarm-timer']) for(const delay of [0,123,500,1000,2500,10000]){
      const e=environment();await start(e,mode,'',true,'both','',delay);
      assert.equal(e.ctx.displayOffDelay.interval,delay);
      assert.equal(e.ctx.displayOffDelay.running,true);
      assert(!e.events.some(x=>x[0]==='display'));
      const deadline=e.ctx.deadline;
      e.ctx.requestDisplaySleep(1750);
      assert.equal(e.ctx.displayOffDelay.interval,1750);
      assert.equal(e.ctx.displayOffDelay.running,true);
      assert.equal(e.ctx.deadline,deadline);
      assert(!e.events.some(x=>x[0]==='display'));
      e.ctx.requestDisplaySleep();
      assert.equal(e.ctx.displayOffDelay.interval,1000);
    }
  });
  await test('display sleep interval clamps invalid settings and accepts zero',async()=>{
    const e=environment();await start(e);
    for(const [delay,expected] of [[-10,0],[10001,10000],[123.6,124],[NaN,1000],[Infinity,1000],[undefined,1000],[0,0]]){
      e.ctx.requestDisplaySleep(delay);
      assert.equal(e.ctx.displayOffDelay.interval,expected);
    }
  });
  await test('configured display sleep interval is saved and passed at activation',async()=>{
    const read=name=>fs.readFileSync(path.join(__dirname,'../contents',name),'utf8');
    assert.match(read('config/main.xml'), /<entry name="displaySleepDelay" type="Int">\s*<default>1000<\/default>/);
    const general=read('ui/configGeneral.qml');
    assert.match(general,/property int cfg_displaySleepDelay: 1000/);
    assert.match(general,/value: page.cfg_displaySleepDelay/);
    assert.match(general,/onValueModified: page.cfg_displaySleepDelay = value/);
    assert.match(read('ui/main.qml'), /api\.activate\(mode, deadline, message, expectedMode, expectedDeadline, displayOff, behaviour, sound,\s*Plasmoid\.configuration\.displaySleepDelay\)/);
  });
  await test('manual display sleep is ignored without a live event',async()=>{
    const e=environment();
    e.ctx.requestDisplaySleep();assert.equal(e.ctx.displayOffDelay.running,false);
    await start(e,'alarm-timer');e.advance(600000);
    e.ctx.requestDisplaySleep();assert.equal(e.ctx.displayOffDelay.running,false);
    e.ctx.turnOffDisplay();assert(!e.events.some(x=>x[0]==='display'));
  });
  await test('removal, expiry and last detach cancel pending manual display sleep',async()=>{
    for (const clear of [e=>e.ctx.removeTimer(),e=>expire(e),e=>e.ctx.detach()]) {
      const e=environment();await start(e,'alarm-timer');e.ctx.requestDisplaySleep();
      assert.equal(e.ctx.displayOffDelay.running,true);
      await clear(e);await drain();e.ctx.turnOffDisplay();
      assert.equal(e.ctx.displayOffDelay.running,false);
      assert(!e.events.some(x=>x[0]==='display'));
    }
  });
  await test('replacement cancels a pending manual display sleep request',async()=>{
    const e=environment();await start(e);e.ctx.requestDisplaySleep();
    const deadline=e.ctx.deadline;
    assert.equal(await e.ctx.activate('alarm-timer',deadline+1000,'Tea','timer',deadline,false),true);
    assert.equal(e.ctx.displayOffDelay.running,false);
    assert(!e.events.some(x=>x[0]==='display'));
  });
  await test('manual display sleep menu action uses active state and the existing visibility setting',async()=>{
    const main=fs.readFileSync(path.join(__dirname,'../contents/ui/main.qml'),'utf8');
    const showBinding=main.match(/readonly property bool showDisplayOff: ([^\n]+)/)[1];
    const action=main.match(/PlasmaCore\.Action \{\s*id: sleepDisplayAction([\s\S]*?)\n    \}/)[1];
    const visible=action.match(/visible: ([^\n]+)/)[1];
    assert.match(action,/onTriggered: api\.requestDisplaySleep\(Plasmoid\.configuration\.displaySleepDelay\)/);
    for(const position of ['top','bottom','hidden']) for(const active of [false,true]){
      const showDisplayOff=vm.runInNewContext(showBinding,{Plasmoid:{configuration:{screenSleepPosition:position}}});
      assert.equal(vm.runInNewContext(visible,{api:{active},root:{showDisplayOff}}),active&&position!=='hidden');
    }
    assert.match(main,/action: showClockAction \}\s*PlasmaExtras\.MenuItem \{ action: sleepDisplayAction \}\s*PlasmaExtras\.MenuItem \{ action: removeAction \}/);
  });
  await test('expiry cancels pending display-off and failure does not cancel timer',async()=>{
    const e=environment();await start(e,'alarm-timer','',true);e.ctx.displayOffFinished({'exit code':1,'exit status':0,stderr:'failed'});assert.equal(warning(e).length,1);assert.equal(e.ctx.mode,'alarm-timer');await expire(e);e.ctx.turnOffDisplay();assert.equal(e.ctx.displayOffDelay.running,false);assert(!e.events.some(x=>x[0]==='display'));
  });
  await test('busy activation rejected',async()=>{
    const e=environment();e.ctx.busy=true;assert.equal(await start(e),false);assert.equal(e.ctx.mode,'');
  });
  for (const mode of ['alarm-clock','alarm-timer']) for (const behaviour of ['both','notification','sound']) {
    await test(mode+' dispatches '+behaviour+' once with captured sound',async()=>{
      const e=environment(), file='file:///tmp/My%20Sound.ogg';
      await start(e,mode,'Tea & <cake>',false,behaviour,file);await expire(e);e.ctx.tick();await drain();
      assert.deepEqual(e.events.filter(x=>x[0]==='alarm'),behaviour==='sound'?[]:[['alarm','Tea &amp; &lt;cake&gt;']]);
      assert.deepEqual(e.events.filter(x=>x[0]==='sound'),behaviour==='notification'?[]:[['sound',file]]);
      assert.equal(e.ctx.alarmSound,'');assert.equal(e.ctx.alarmBehaviour,'both');
      assert.equal(e.ctx.busy,false);assert.equal(calls(e,'PowerOff').length,0);
    });
  }
  await test('replacing alarm captures the replacement behaviour and sound',async()=>{
    const e=environment();await start(e,'alarm-clock','Old',false,'notification','file:///old.wav');
    const t=e.ctx.deadline;assert.equal(await e.ctx.activate('alarm-timer',t,'New','alarm-clock',t,false,'sound','file:///new.wav'),true);
    await expire(e);assert(!e.events.some(x=>x[0]==='alarm'));assert.deepEqual(e.events.filter(x=>x[0]==='sound'),[['sound','file:///new.wav']]);
  });
  await test('failed replacement preserves alarm behaviour and sound',async()=>{
    const e=environment();await start(e,'alarm-clock','Old',false,'sound','file:///old.wav');e.ctx.login=()=>Promise.resolve('no');
    assert.equal(await e.ctx.activate('timer',e.ctx.deadline+1,'','alarm-clock',e.ctx.deadline,false,'notification',''),false);
    await expire(e);assert.deepEqual(e.events.filter(x=>x[0]==='sound'),[['sound','file:///old.wav']]);assert(!e.events.some(x=>x[0]==='alarm'));
  });
  await test('notification failure does not suppress sound or leave service busy',async()=>{
    const e=environment();e.ctx.DBus.SessionBus.asyncCall=(message,resolve,reject)=>reject({error:{message:'offline'}});
    await start(e,'alarm-clock');await expire(e);assert.deepEqual(e.events.filter(x=>x[0]==='sound'),[['sound','']]);
    assert(e.events.some(x=>x[0]==='error'&&x[1].includes('Could not display alarm notification. offline')));assert.equal(e.ctx.busy,false);
  });
  await test('shutdown never dispatches alarm output',async()=>{
    const e=environment();await start(e,'timer','',false,'both','file:///test.wav');await expire(e);
    assert(!e.events.some(x=>x[0]==='alarm'||x[0]==='sound'));assert.equal(calls(e,'PowerOff').length,1);
  });
  await test('last detach stops playback',async()=>{
    const e=environment();await start(e,'alarm-timer');await expire(e);e.ctx.detach();assert(e.events.some(x=>x[0]==='stop-sound'));
  });
  console.log(`${passed} tests passed`);
})().catch(e=>{console.error(e);process.exitCode=1;});
