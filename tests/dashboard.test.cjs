const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const html=read('data/index.html'), js=read('data/script.js'), fw=read('src/gateway.cpp'), radio=read('include/radio_config.h'), config=read('platformio.ini');
test('HTML includes separate CSS and JS',()=>{
  assert.match(html,/href="style\.css"/);
  assert.match(html,/src="script\.js"/);
});
test('all referenced DOM ids exist and no duplicate ids',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const match of js.matchAll(/\$\('([^']+)'\)|setMetric\('([^']+)'/g)) assert.ok(ids.includes(match[1]||match[2]),match[0]);
});
test('every frontend API route is implemented with correct HTTP method',()=>{
  for(const [route,method] of [['/api/status','HTTP_GET'],['/api/ping','HTTP_POST'],['/api/output','HTTP_POST']]) {
    assert.ok(js.includes(route));
    assert.ok(fw.includes(`server.on("${route}", ${method}`));
  }
});
test('simulation is explicit, not offline fallback',()=>{
  assert.match(js,/location\.protocol === 'file:'/);
  assert.match(js,/get\('demo'\) === '1'/);
  assert.match(js,/data simulasi/);
  assert.match(js,/setConnection\('offline'/);
});
test('radio defaults and control safeguards',()=>{
  assert.match(radio,/RADIO_CHANNEL = 76/);
  assert.match(radio,/RF24_PA_LOW/);
  assert.match(fw,/PING_INTERVAL_MS = 1500/);
  assert.match(fw,/X-ESP32-Control/);
  assert.match(fw,/battery_percent\\":null/);
  assert.match(config,/board_build\.filesystem = littlefs/);
});

const vm = require('node:vm');
function mockElement() {
  return {
    textContent:'', dataset:{}, style:{}, attributes:{}, children:[], listeners:{}, disabled:false,
    setAttribute(k,v){this.attributes[k]=String(v);},
    addEventListener(k,fn){this.listeners[k]=fn;},
    querySelector(){return null;},
    prepend(el){this.children.unshift(el);},
    append(...els){this.children.push(...els);},
    replaceChildren(...els){this.children=els;},
    get lastElementChild(){return {remove:()=>this.children.pop()};}
  };
}
function loadDashboard(location, fetchImpl) {
  const nodes=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],mockElement()]));
  const context=vm.createContext({
    document:{getElementById:id=>nodes[id],createElement:mockElement},
    location, URLSearchParams, AbortController,
    fetch:fetchImpl,
    setTimeout,clearTimeout,setInterval:()=>0,console
  });
  vm.runInContext(js,context);
  return {context,nodes};
}
const settle = () => new Promise(resolve=>setImmediate(resolve));
test('demo dashboard updates ping counters, ACK rate, GPIO state and log', async()=>{
  const {nodes}=loadDashboard({protocol:'file:',search:''},()=>assert.fail('Demo must not fetch hardware'));
  await settle();
  assert.equal(nodes.connection.dataset.state,'demo');
  assert.equal(nodes.sent.textContent,0);
  await nodes.ping.listeners.click();
  await settle();
  assert.equal(nodes.sent.textContent,1);
  assert.equal(nodes.acknowledged.textContent,1);
  assert.equal(nodes['success-rate'].textContent,'100%');
  await nodes.output.listeners.click();
  await settle();
  assert.equal(nodes.output.attributes['aria-checked'],'true');
  assert.ok(nodes.log.children.length>=3);
  nodes['clear-log'].listeners.click();
  assert.equal(nodes.log.children[0].textContent,'Belum ada aktivitas.');
});
test('real mode API failure reports offline and disables hardware controls',async()=>{
  const {nodes}=loadDashboard({protocol:'http:',search:''},async()=>{throw new Error('offline')});
  await settle();
  assert.equal(nodes.connection.dataset.state,'offline');
  assert.equal(nodes.ping.disabled,true);
  assert.equal(nodes.output.disabled,true);
});
