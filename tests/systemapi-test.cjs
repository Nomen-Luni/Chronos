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
    inhibitionTask:null,sessionGeneration:0,pendingPowerWarning:null,activePowerWarning:null,warningSerial:0,
    i18n:s=>s,i18np:(one,many,n)=>(n===1?one:many).replace('%1',n),
    warningPlayer:{playSound(sound){events.push(['warning-sound',sound]);},stop(){events.push(['stop-warning-sound']);}},
    displayOffDelay:{interval:1000,running:false,restart(){this.running=true;},stop(){this.running=false;}},
    displayCommand:{connectSource(command){events.push(['display',command]);}}, settle:{callback:null,restart(){},stop(){}},
    DBus:{uint32:function(n){this.value=n;},byte:function(n){this.value=n;},SessionBus:{asyncCall(message,resolve,reject){
      assert.equal(message.service,'org.freedesktop.Notifications');assert.equal(message.path,'/org/freedesktop/Notifications');
      assert.equal(message.iface,'org.freedesktop.Notifications');
      if(message.member==='CloseNotification'){
        assert.equal(message.signature,'(u)');events.push(['close-warning',message.arguments[0].value]);resolve({value:undefined});return;
      }
      assert.equal(message.member,'Notify');assert.equal(message.signature,'(susssasa{sv}i)');
      if(message.arguments[3]!=='Alarm'){
        const args=message.arguments;assert.equal(args[0],'Chronos');assert.equal(args[1].value,0);assert.equal(args[6].urgency.value,2);assert.equal(args[7],0);
        events.push(['power-warning',args]);resolve({value:123});return;
      }
      const args=message.arguments;assert.equal(args[0],'Chronos');assert.equal(args[1].value,0);assert.equal(args[3],'Alarm');assert.deepEqual(Array.from(args[5]),['dismiss','Dismiss']);assert.equal(args[6]['suppress-sound'],true);assert.equal(args[7],-1);
      events.push(['alarm',args[4]]);resolve({value:1});
    }},SystemBus:{asyncCall(message,resolve,reject){
      events.push(['login',message.member,message.signature,Array.from(message.arguments)]);
      if(message.member==='CanPowerOff'||message.member==='CanSuspend') resolve({value:'yes'});
      else if(message.member==='PowerOff'||message.member==='Suspend') resolve({value:undefined});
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
const powerActions=e=>e.events.filter(x=>x[0]==='login'&&['PowerOff','Suspend'].includes(x[1]));
const modes=['clock','timer','alarm-clock','alarm-timer','sleep-clock','sleep-timer'];
const start=(e,mode='timer',message='',display=false,behaviour='both',sound='',delay)=>e.ctx.activate(mode,e.time+600000,message,'',0,display,behaviour,sound,delay);
const expire=async e=>{e.advance(600000);e.ctx.tick();await drain();};
let passed=0;
async function test(name,fn){await fn();passed++;console.log('PASS: '+name);}
(async()=>{
  const warningOptions=(overrides={})=>({enabled:true,advance:30,wakeDisplay:true,sound:'system',...overrides});
  const startPower=(e,mode='timer',duration=60000,options=warningOptions(),sound='file:///alarm.ogg')=>
    e.ctx.activate(mode,e.time+duration,'',e.ctx.mode,e.ctx.deadline,false,'both',sound,1000,options);
  const notifications=e=>e.events.filter(x=>x[0]==='power-warning');
  const closeCalls=e=>e.events.filter(x=>x[0]==='close-warning');
  const hitWarning=async(e,ms)=>{e.advance(ms);e.ctx.tick();await drain();};
  for(const mode of ['clock','timer','sleep-clock','sleep-timer']){
    await test(mode+' warning fires once and cancels via matching D-Bus action',async()=>{
      const e=environment();
      assert.equal(await startPower(e,mode),true);await settle(e);
      await hitWarning(e,29999);assert.equal(notifications(e).length,0);
      await hitWarning(e,1);assert.equal(notifications(e).length,1);
      const args=notifications(e)[0][1];
      assert.equal(args[3],mode.startsWith('sleep')?'Scheduled sleep':'Scheduled shutdown');
      assert.equal(args[5][1],'OK');assert.equal(args[5][3],mode.startsWith('sleep')?'Cancel sleep':'Cancel shutdown');assert.equal(args[6]['suppress-sound'],false);
      assert.equal(args[6]['sound-name'],'message-new-instant');
      assert.equal(e.ctx.pendingPowerWarning,null);
      await hitWarning(e,1000);assert.equal(notifications(e).length,1);
      assert.deepEqual(e.events.filter(x=>x[0]==='display'),[['display','kscreen-doctor --dpms on']]);
      e.ctx.powerNotificationAction(99,args[5][2]);assert.equal(e.ctx.mode,mode);
      e.ctx.powerNotificationAction(123,'dismiss');assert.equal(e.ctx.mode,mode);
      e.ctx.powerNotificationAction({value:123},{value:args[5][2]});await drain();
      assert.equal(e.ctx.mode,'');assert.deepEqual(closeCalls(e),[['close-warning',123]]);
      await hitWarning(e,60000);assert.equal(powerActions(e).length,0);
    });
  }
  for(const mode of ['clock','timer','sleep-clock','sleep-timer']){
    await test(mode+' OK dismisses the warning without cancelling the power event',async()=>{
      const e=environment();await startPower(e,mode,60000,warningOptions({sound:'alarm'}));await settle(e);
      await hitWarning(e,30000);
      const args=notifications(e)[0][1], deadline=e.ctx.deadline, cookie=e.ctx.cookie;
      assert.deepEqual(Array.from(args[5]).filter((_,i)=>i%2===1),['OK',mode.startsWith('sleep')?'Cancel sleep':'Cancel shutdown']);
      e.ctx.powerNotificationAction(999,args[5][0]);assert(e.ctx.activePowerWarning);
      e.ctx.powerNotificationAction({value:123},{value:args[5][0]});await drain();
      assert.equal(e.ctx.activePowerWarning,null);assert.equal(e.ctx.pendingPowerWarning,null);
      assert.equal(e.ctx.mode,mode);assert.equal(e.ctx.deadline,deadline);assert.equal(e.ctx.cookie,cookie);
      assert.deepEqual(closeCalls(e),[['close-warning',123]]);
      assert.equal(e.events.filter(x=>x[0]==='stop-warning-sound').length,1);
      e.ctx.powerNotificationAction(123,args[5][2]);assert.equal(e.ctx.mode,mode);
      await hitWarning(e,1000);assert.equal(notifications(e).length,1);
      await hitWarning(e,29000);assert.equal(powerActions(e).length,1);
      assert.equal(powerActions(e)[0][1],mode.startsWith('sleep')?'Suspend':'PowerOff');
      assert.equal(closeCalls(e).length,1);
    });
  }
  await test('stale OK action cannot dismiss a replacement warning',async()=>{
    const e=environment();await startPower(e);await hitWarning(e,30000);
    const old=notifications(e)[0][1][5][0];await startPower(e,'sleep-timer');await hitWarning(e,30000);
    const current=notifications(e)[1][1][5][0];assert.notEqual(old,current);
    e.ctx.powerNotificationAction(123,old);assert(e.ctx.activePowerWarning);assert.equal(closeCalls(e).length,1);
    e.ctx.powerNotificationAction(123,current);assert.equal(e.ctx.activePowerWarning,null);assert.equal(e.ctx.mode,'sleep-timer');
    assert.equal(closeCalls(e).length,2);
  });
  for(const mode of ['alarm-clock','alarm-timer']){
    await test(mode+' never arms a power notification',async()=>{
      const e=environment();await startPower(e,mode);assert.equal(e.ctx.pendingPowerWarning,null);
      await hitWarning(e,30000);assert.equal(notifications(e).length,0);
      await hitWarning(e,30000);assert.equal(notifications(e).length,0);
      assert.equal(e.events.filter(x=>x[0]==='alarm').length,1);
    });
  }
  await test('disabled and shorter-than-lead warnings remain disarmed',async()=>{
    for(const [duration,options] of [[60000,warningOptions({enabled:false})],[29999,warningOptions()]]){
      const e=environment();await startPower(e,'timer',duration,options);assert.equal(e.ctx.pendingPowerWarning,null);
      await hitWarning(e,duration-1);assert.equal(notifications(e).length,0);
      await hitWarning(e,1);assert.equal(notifications(e).length,0);assert.equal(powerActions(e).length,1);
    }
  });
  await test('equal lead is eligible; no wake or sound when disabled',async()=>{
    const e=environment();await startPower(e,'timer',30000,warningOptions({wakeDisplay:false,sound:'none'}));
    assert(e.ctx.pendingPowerWarning);await hitWarning(e,1000);
    const args=notifications(e)[0][1];assert.equal(args[6]['suppress-sound'],true);
    assert.equal(args[6]['sound-name'],undefined);assert(!e.events.some(x=>x[0]==='display'||x[0]==='warning-sound'));
    await hitWarning(e,29000);assert.deepEqual(closeCalls(e),[['close-warning',123]]);
    assert.equal(powerActions(e).length,1);
  });
  await test('configured warning sound is independent from alarm and stops on removal',async()=>{
    const e=environment();await startPower(e,'timer',60000,warningOptions({sound:'alarm'}));await hitWarning(e,30000);
    assert.equal(notifications(e)[0][1][6]['suppress-sound'],true);
    assert.deepEqual(e.events.filter(x=>x[0]==='warning-sound'),[['warning-sound','file:///alarm.ogg']]);
    assert(!e.events.some(x=>x[0]==='sound'));e.ctx.removeTimer();await drain();
    assert(e.events.some(x=>x[0]==='stop-warning-sound'));assert.equal(closeCalls(e).length,1);
  });
  await test('warning does not delay an overdue power event',async()=>{
    const e=environment();await startPower(e);await hitWarning(e,60001);assert.equal(notifications(e).length,0);
    assert.equal(powerActions(e).length,1);
  });
  await test('replacement dismisses warning and stale action cannot cancel new event',async()=>{
    const e=environment();await startPower(e);await hitWarning(e,30000);
    const old=notifications(e)[0][1][5][2];
    await startPower(e,'sleep-timer');assert.equal(closeCalls(e).length,1);
    e.ctx.powerNotificationAction(123,old);assert.equal(e.ctx.mode,'sleep-timer');
    await hitWarning(e,30000);const current=notifications(e)[1][1][5][2];
    assert.notEqual(old,current);e.ctx.powerNotificationAction(123,old);assert.equal(e.ctx.mode,'sleep-timer');
    e.ctx.powerNotificationAction(123,current);await drain();assert.equal(e.ctx.mode,'');
  });
  await test('late notification reply is closed after cancellation',async()=>{
    const e=environment();let resolveId;
    const old=e.ctx.notification;e.ctx.notification=(m,s,a)=>m==='Notify'?new Promise(r=>{resolveId=r;}):old(m,s,a);
    await startPower(e);await hitWarning(e,30000);e.ctx.removeTimer();await drain();
    resolveId(777);await drain();assert.deepEqual(closeCalls(e),[['close-warning',777]]);
  });
  await test('notification failure leaves power event active and does not retry',async()=>{
    const e=environment();let calls=0;
    e.ctx.notification=()=>{calls++;return Promise.reject(new Error('failed'))};
    await startPower(e);await hitWarning(e,30000);
    assert.equal(e.ctx.mode,'timer');assert.equal(calls,1);assert.equal(warning(e).length,1);
    await hitWarning(e,1000);assert.equal(calls,1);
    await hitWarning(e,29000);assert.equal(powerActions(e).length,1);
  });
  await test('removing last widget dismisses warning and blocks stale action',async()=>{
    const e=environment();await startPower(e);await hitWarning(e,30000);
    const action=notifications(e)[0][1][5][2];e.ctx.detach();await drain();assert.equal(closeCalls(e).length,1);
    e.ctx.attach();await startPower(e);e.ctx.powerNotificationAction(123,action);assert.equal(e.ctx.mode,'timer');
  });
  await test('wake warning cancels pending display-off',async()=>{
    const e=environment();await startPower(e,'timer',30000);e.ctx.requestDisplaySleep(10000);
    assert.equal(e.ctx.displayOffDelay.running,true);await hitWarning(e,1000);assert.equal(e.ctx.displayOffDelay.running,false);
  });
  await test('warning eligibility is captured before the asynchronous capability check',async()=>{
    const e=environment();let allow;
    e.ctx.login=()=>new Promise(r=>{allow=r;});
    const activation=startPower(e,'timer',30000);
    e.advance(2000);allow('yes');assert.equal(await activation,true);
    assert(e.ctx.pendingPowerWarning);await hitWarning(e,1000);
    assert.equal(notifications(e).length,1);
  });
  await test('power notification settings are persisted, wired and ordered after Menu',async()=>{
    const read=name=>fs.readFileSync(path.join(__dirname,'../contents',name),'utf8');
    const xml=read('config/main.xml'), page=read('ui/configPowerNotification.qml');
    for (const [key,type,value] of [['notifyBeforePowerAction','Bool','true'],['powerNotificationAdvance','Int','30'],['wakeDisplayForNotification','Bool','true'],['powerNotificationSound','String','system']]){
      assert(xml.includes('<entry name="'+key+'" type="'+type+'">'));
      assert.match(xml,new RegExp('<entry name="'+key+'"[^>]*>\\s*<default>'+value+'</default>'));
      assert(page.includes('cfg_'+key));assert(read('ui/main.qml').includes('Plasmoid.configuration.'+key));
    }
    assert.match(page,/from: 10/);assert.match(page,/to: 600/);assert.match(page,/enabled: page.cfg_notifyBeforePowerAction/);
    const categories=read('config/config.qml');assert(categories.indexOf('configMenu.qml')<categories.indexOf('configPowerNotification.qml'));
    assert.match(source,/DBus.SignalWatcher/);assert.match(source,/function dbusActionInvoked\(id, action\)/);
  });
  await test('taskbar icon follows every active mode and returns to the clock when idle',async()=>{
    const e=environment();
    const main=fs.readFileSync(path.join(__dirname,'../contents/ui/main.qml'),'utf8');
    const binding=main.match(/readonly property string modeIcon: ([\s\S]*?)\n    readonly property string eventLabel:/)[1];
    const expected={'':'chronometer','alarm-clock':'notifications','alarm-timer':'notifications',
      'sleep-clock':'system-suspend','sleep-timer':'system-suspend','clock':'system-shutdown','timer':'system-shutdown'};
    for(const [mode,icon] of Object.entries(expected)){
      e.ctx.mode=mode;assert.equal(vm.runInNewContext(binding,{api:e.ctx}),icon,mode||'idle');
    }
    e.ctx.mode='';assert.equal(vm.runInNewContext(binding,{api:e.ctx}),'chronometer');
  });
  await test('taskbar icon and timer text share the saved colour with theme defaults',async()=>{
    const read=name=>fs.readFileSync(path.join(__dirname,'../contents',name),'utf8');
    const compact=read('ui/CompactRepresentation.qml');
    const iconBinding=compact.match(/Kirigami.Icon\s*\{[\s\S]*?color: ([^\n]+)/)[1];
    const textBinding=compact.match(/PlasmaComponents.Label\s*\{[\s\S]*?color: ([^\n]+)/)[1];
    for(const iconColour of ['#22aaff','#cc2233','']){
      const context={compact:{iconColour},Kirigami:{Theme:{textColor:'#123456'}}};
      assert.equal(vm.runInNewContext(iconBinding,context),iconColour||'transparent');
      assert.equal(vm.runInNewContext(textBinding,context),iconColour||'#123456');
    }
    assert.match(compact,/isMask: compact.iconColour !== ""/);
    assert.match(read('ui/main.qml'),/iconColour: Plasmoid.configuration.taskbarIconColour/);
    assert.match(read('ui/configGeneral.qml'),/Taskbar icon and time colour/);
    assert.match(read('config/main.xml'),/<entry name="taskbarIconColour" type="String">/);
  });
  await test('active popup cancellation label matches all six scheduling modes',async()=>{
    const e=environment();
    const main=fs.readFileSync(path.join(__dirname,'../contents/ui/main.qml'),'utf8');
    const action=main.match(/id: removeAction\n([\s\S]*?)\n    \}/)[1];
    const binding=action.match(/text: ([\s\S]*?)\n        icon.name:/)[1];
    const expected={'alarm-clock':'Cancel alarm','alarm-timer':'Cancel alarm','sleep-clock':'Cancel sleep',
      'sleep-timer':'Cancel sleep','clock':'Cancel shutdown','timer':'Cancel shutdown'};
    for(const [mode,label] of Object.entries(expected)){
      e.ctx.mode=mode;assert.equal(vm.runInNewContext(binding,{api:e.ctx,i18n:s=>s}),label,mode);
    }
    assert.match(action,/visible: api.active/);
    assert.match(action,/onTriggered: api.removeTimer\(\)/);
  });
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
  for (const mode of modes) {
    await test(mode+' uses local deadline and fires exactly once',async()=>{
      const e=environment(), alarm=mode.startsWith('alarm'), sleep=mode.startsWith('sleep');
      const capability=sleep?'CanSuspend':'CanPowerOff', action=sleep?'Suspend':'PowerOff';
      assert.equal(await start(e,mode,'Tea'),true);
      assert.equal(e.ctx.deadline,e.time+600000);assert.equal(e.ctx.busy,false);
      assert.equal(e.ctx.inhibitionPending,true);
      assert.deepEqual(e.events.filter(x=>x[0]==='login'),alarm?[]:[['login',capability,'',[]]]);
      assert.equal(powerActions(e).length,0);
      await settle(e);assert.equal(e.ctx.protectedFromSleep,true);
      e.advance(599999);e.ctx.tick();await drain();assert.equal(e.ctx.mode,mode);
      e.advance(1);e.ctx.tick();e.ctx.tick();await drain();e.ctx.tick();await drain();
      assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
      if(alarm){assert.deepEqual(e.events.filter(x=>x[0]==='alarm'),[['alarm','Tea']]);assert.equal(powerActions(e).length,0);}
      else {assert.deepEqual(powerActions(e),[['login',action,'(b)',[false]]]);assert(e.events.findIndex(x=>x[0]==='release')<e.events.findIndex(x=>x[1]===action));assert(!e.events.some(x=>x[0]==='alarm'||x[0]==='sound'));}
    });
    await test(mode+' cancellation prevents expiry and releases inhibitor',async()=>{
      const e=environment();await start(e,mode,'',true);e.ctx.removeTimer();await drain();await expire(e);
      assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.displayOffDelay.running,false);
      assert.equal(powerActions(e).length,0);assert(!e.events.some(x=>x[0]==='alarm'||x[0]==='sound'));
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
  for(const status of ['no','na','challenge','inhibited','inhibitor-blocked','challenge-inhibitor-blocked']) await test('sleep capability '+status+' rejects activation',async()=>{
    const e=environment();e.ctx.login=(member)=>{assert.equal(member,'CanSuspend');return Promise.resolve(status);};
    assert.equal(await start(e,'sleep-timer','',true),false);
    assert.equal(e.ctx.mode,'');assert.equal(e.ctx.busy,false);assert.equal(e.ctx.cookie,0);
    assert.equal(e.ctx.displayOffDelay.running,false);
    assert(e.events.some(x=>x[0]==='error'&&x[1].startsWith('Sleep')));
    assert(!e.events.some(x=>x[0]==='inhibit'));
  });
  await test('sleep blocked at expiry is reported once without retry or forced suspend',async()=>{
    const e=environment(), login=e.ctx.login;
    e.ctx.login=(m,s,a)=>m==='Suspend'?(e.events.push(['login',m,s,Array.from(a)]),Promise.reject(new Error('blocked'))):login(m,s,a);
    await start(e,'sleep-timer');await settle(e);await expire(e);e.ctx.tick();await drain();
    assert.deepEqual(powerActions(e),[['login','Suspend','(b)',[false]]]);
    assert.equal(e.events.filter(x=>x[0]==='error'&&x[1].includes('Scheduled sleep failed. blocked')).length,1);
    assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
  });
  await test('sleep waits for a pending inhibitor cookie before dispatch',async()=>{
    const e=environment();let reply;const power=e.ctx.power;
    e.ctx.power=(m,s,a)=>m==='Inhibit'?new Promise(r=>{reply=r;}):power(m,s,a);
    await start(e,'sleep-clock');await expire(e);assert.equal(powerActions(e).length,0);
    reply(99);await drain();assert.deepEqual(powerActions(e),[['login','Suspend','(b)',[false]]]);
    assert(e.events.findIndex(x=>x[0]==='release')<e.events.findIndex(x=>x[1]==='Suspend'));
    assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
  });
  await test('last detach cancels suspend waiting for inhibitor release',async()=>{
    const e=environment();let reply;const power=e.ctx.power;
    e.ctx.power=(m,s,a)=>m==='UnInhibit'?new Promise(r=>{reply=r;}):power(m,s,a);
    await start(e,'sleep-timer');await settle(e);await expire(e);e.ctx.detach();e.ctx.attach();reply();await drain();
    assert.equal(powerActions(e).length,0);assert.equal(e.ctx.busy,false);
  });
  await test('replacing alarm with sleep, then shutdown preserves the existing inhibitor',async()=>{
    const e=environment();await start(e,'alarm-clock','Tea');await settle(e);const deadline=e.ctx.deadline;
    assert.equal(await e.ctx.activate('sleep-timer',deadline,'','alarm-clock',deadline,false),true);
    assert.equal(e.ctx.mode,'sleep-timer');assert.equal(calls(e,'CanSuspend').length,1);
    assert.equal(await e.ctx.activate('timer',deadline,'','sleep-timer',deadline,false),true);
    assert.equal(e.ctx.mode,'timer');assert.equal(calls(e,'CanPowerOff').length,1);
    assert.equal(e.events.filter(x=>x[0]==='inhibit').length,1);
    await expire(e);assert.deepEqual(powerActions(e),[['login','PowerOff','(b)',[false]]]);
    assert(!e.events.some(x=>x[0]==='alarm'||x[0]==='sound'));
  });
  await test('refused sleep replacement preserves the existing shutdown',async()=>{
    const e=environment();await start(e);const deadline=e.ctx.deadline;
    const login=e.ctx.login;e.ctx.login=(m,s,a)=>m==='CanSuspend'?Promise.resolve('no'):login(m,s,a);
    assert.equal(await e.ctx.activate('sleep-clock',deadline,'','timer',deadline,false),false);
    assert.equal(e.ctx.mode,'timer');assert.equal(e.ctx.deadline,deadline);
    await expire(e);assert.deepEqual(powerActions(e),[['login','PowerOff','(b)',[false]]]);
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
    assert.equal(e.ctx.mode,'clock');assert.equal(e.ctx.deadline,t+2000);assert.equal(e.events.filter(x=>x[0]==='inhibit').length,1);assert.equal(powerActions(e).length,0);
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
    await start(e);await expire(e);assert.equal(powerActions(e).length,0);reply(99);await drain();assert.equal(calls(e,'PowerOff').length,1);assert.equal(e.ctx.cookie,0);assert.equal(e.ctx.busy,false);
  });
  await test('inhibitor release failure is reported but shutdown still attempted',async()=>{
    const e=environment();const power=e.ctx.power;e.ctx.power=(m,s,a)=>m==='UnInhibit'?Promise.reject(new Error('release failed')):power(m,s,a);await start(e);await settle(e);await expire(e);assert.equal(calls(e,'PowerOff').length,1);assert(e.events.some(x=>x[0]==='error'&&x[1]==='release failed'));
  });
  for(const mode of ['timer','alarm-clock','sleep-timer'])await test('last widget removal discards '+mode,async()=>{
    const e=environment();await start(e,mode);e.ctx.detach();await drain();e.ctx.attach();await expire(e);assert.equal(e.ctx.mode,'');assert.equal(e.ctx.cookie,0);assert.equal(powerActions(e).length,0);assert(!e.events.some(x=>x[0]==='alarm'||x[0]==='sound'));
  });
  await test('non-last widget removal preserves timer',async()=>{
    const e=environment();e.ctx.attach();await start(e);e.ctx.detach();await expire(e);assert.equal(calls(e,'PowerOff').length,1);
  });
  await test('late permission response cannot resurrect removed timer',async()=>{
    const e=environment();let reply;e.ctx.login=()=>new Promise(r=>{reply=r;});const pending=start(e);e.ctx.detach();e.ctx.attach();reply('yes');assert.equal(await pending,false);assert.equal(e.ctx.mode,'');assert.equal(e.ctx.busy,false);
  });
  await test('last detach cancels shutdown waiting for inhibitor release',async()=>{
    const e=environment();let reply;const power=e.ctx.power;e.ctx.power=(m,s,a)=>m==='UnInhibit'?new Promise(r=>{reply=r;}):power(m,s,a);await start(e);await settle(e);await expire(e);e.ctx.detach();e.ctx.attach();reply();await drain();assert.equal(powerActions(e).length,0);assert.equal(e.ctx.busy,false);
  });
  await test('unchecked display-off never requests display sleep',async()=>{
    const e=environment();await start(e);assert.equal(e.ctx.displayOffDelay.running,false);
  });
  await test('manual display sleep uses the default one-second delay without changing the event',async()=>{
    const timer=source.match(/property Timer displayOffDelay: Timer \{([^}]+)\}/)[1];
    assert.match(timer,/interval: 1000/);
    assert.match(timer,/onTriggered: api\.turnOffDisplay\(\)/);
    assert(!/repeat: true/.test(timer));
    for(const mode of modes){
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
      assert.equal(powerActions(e).length,0);
      // A second manual request after waking the display uses the same delay.
      e.ctx.requestDisplaySleep();assert.equal(e.ctx.displayOffDelay.running,true);
    }
  });
  await test('both automatic and manual display sleep use the requested interval',async()=>{
    for(const mode of modes) for(const delay of [0,123,500,1000,2500,10000]){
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
    assert.match(read('ui/main.qml'), /api\.activate\(mode, deadline, message, expectedMode, expectedDeadline, displayOff, behaviour, sound,\s*Plasmoid\.configuration\.displaySleepDelay,\s*\{/);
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
    const e=environment();await start(e,'alarm-timer','',true);e.ctx.displayPowerFinished('kscreen-doctor --dpms off',{'exit code':1,'exit status':0,stderr:'failed'});assert.equal(warning(e).length,1);assert.equal(e.ctx.mode,'alarm-timer');await expire(e);e.ctx.turnOffDisplay();assert.equal(e.ctx.displayOffDelay.running,false);assert(!e.events.some(x=>x[0]==='display'));
  });
  await test('sleep options default to hidden and precede shutdown without resetting old menu orders',async()=>{
    const read=name=>fs.readFileSync(path.join(__dirname,'../contents',name),'utf8');
    const context=vm.createContext({});
    vm.runInContext(read('ui/MenuOrder.js').replace(/^\.pragma library$/m,''),context);
    const old=['alarm-clock','alarm-timer','clock','timer'];
    const expected=['alarm-clock','alarm-timer','sleep-clock','sleep-timer','clock','timer'];
    const normalise=values=>Array.from(context.validatedOrder(values));
    assert.deepEqual(normalise([]),expected);
    assert.deepEqual(normalise(old),expected);
    assert.deepEqual(normalise(['timer','alarm-timer','clock','alarm-clock']),['sleep-clock','sleep-timer','timer','alarm-timer','clock','alarm-clock']);
    const custom=['timer','alarm-clock','sleep-timer','sleep-clock','clock','alarm-timer'];
    assert.deepEqual(normalise(custom),custom);
    assert.deepEqual(normalise(['timer','timer','clock','alarm-clock']),expected);
    assert.deepEqual(Array.from(context.move(expected,2,-1)),['alarm-clock','sleep-clock','alarm-timer','sleep-timer','clock','timer']);
    assert.deepEqual(Array.from(context.popupOrder(old,'bottom')),[...expected,'display-separator','display-off']);
    const config=read('config/main.xml');
    assert(config.includes('<default>'+expected.join(',')+'</default>'));
    for(const key of ['showSleepTime','showSleepCountdown']){
      assert.match(config,new RegExp('<entry name="'+key+'" type="Bool">\\s*<default>false</default>'));
      assert(read('ui/configMenu.qml').includes('property bool cfg_'+key+': false'));
      assert(read('ui/configMenu.qml').includes('Number(cfg_'+key+')'));
      assert(read('ui/main.qml').includes('visible: !api.active && Plasmoid.configuration.'+key));
    }
  });
  await test('sleep preset and custom menu handlers select the intended mode',async()=>{
    const main=fs.readFileSync(path.join(__dirname,'../contents/ui/main.qml'),'utf8');
    assert.match(main,/visualParent = sleepClockMenuItem.action\s*onPresetSelected: value => root.startClockPreset\("sleep-clock", value\)\s*onCustomSelected: inputDialog.openFor\("sleep-clock"\)/);
    assert.match(main,/visualParent = sleepTimerMenuItem.action\s*onPresetSelected: minutes => root.startPreset\("sleep-timer", minutes\)\s*onCustomSelected: inputDialog.openFor\("sleep-timer"\)/);
    const fn=main.match(/^    function formatDisplayTime\([^\n]+\) \{[\s\S]*?^    \}/m)[0];
    const context=vm.createContext({formatAbsoluteTime:()=> 'time',Times:{formatTimer:()=> 'countdown'}});
    vm.runInContext(fn,context);
    assert.equal(context.formatDisplayTime('sleep-clock',1,10,'12','always','minutes'),'time');
    assert.equal(context.formatDisplayTime('sleep-timer',1,10,'12','always','minutes'),'countdown');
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
      assert.equal(e.ctx.busy,false);assert.equal(powerActions(e).length,0);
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
