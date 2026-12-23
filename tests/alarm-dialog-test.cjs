// Mock the shared dialog's JavaScript; actual QML controls require Plasma.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const ui = name => fs.readFileSync(path.join(__dirname, '../contents/ui', name), 'utf8');
const source = ui('TimerDialog.qml');
const methods = [...source.matchAll(/^    function \w+\([^\n]*\) \{[\s\S]*?^    \}/gm)].map(m => m[0]);
assert.equal(methods.length, 2);
const now = 1700000000000;
const results = [];
const ctx = vm.createContext({Date: class extends Date { static now() { return now; } },
  Times: { displayHour: h => h, storageHour: h => h, clockText: n => n, clockDeadline: () => now+3600000 },
  twelveHour: false, mode: '', defaultAlarmBehaviour: 'both', alarmBehaviour: 'both',
  hourBox: {}, periodBox: {}, minuteBox: {}, durationBox: {}, messageBox: {},
  show(){}, requestActivate(){}, close(){}, submitted(...args){results.push(args);}
});
for (const key of ['isAlarm','isSleep','isRelative','showMessage']) {
  const binding=source.match(new RegExp('readonly property bool '+key+': ([^\\n]+)'))[1];
  Object.defineProperty(ctx,key,{get:()=>vm.runInContext(binding,ctx)});
}
vm.runInContext(methods.join('\n'),ctx);
let passed=0;
for (const mode of ['alarm-clock','alarm-timer']) for (const pref of ['both','notification','sound']) {
  ctx.defaultAlarmBehaviour=pref;ctx.openFor(mode);assert.equal(ctx.alarmBehaviour,pref);
  assert.equal(ctx.messageBox.text,'');ctx.messageBox.text='Tea';ctx.alarmBehaviour='sound';ctx.submit();
  assert.equal(results.at(-1)[2],'');assert.equal(results.at(-1)[3],'sound');
  ctx.alarmBehaviour='notification';ctx.submit();assert.equal(results.at(-1)[2],'Tea');assert.equal(results.at(-1)[3],'notification');
  assert.equal(ctx.defaultAlarmBehaviour,pref);ctx.openFor(mode);assert.equal(ctx.alarmBehaviour,pref);assert.equal(ctx.messageBox.text,'');passed++;
}
for(const mode of ['clock','timer','sleep-clock','sleep-timer']) {
  ctx.openFor(mode);ctx.messageBox.text='Hidden';ctx.submit();
  assert.equal(ctx.isSleep,mode.startsWith('sleep'));
  assert.equal(ctx.isRelative,mode.endsWith('timer'));
  assert.equal(results.at(-1)[0],mode);
  assert.equal(results.at(-1)[1],now+(mode.endsWith('timer')?15*60000:3600000));
  assert.equal(results.at(-1)[2],'');passed++;
}
assert.match(source,/AlarmBehaviourCombo\s*\{\s*visible: dialog.isAlarm/);
assert.equal((source.match(/visible: dialog.showMessage/g)||[]).length,2);
assert.match(ui('configAlarm.qml'),/AlarmBehaviourCombo\s*\{/);
console.log(`${passed} mocked dialog scenarios passed; shared control and visibility bindings verified`);
