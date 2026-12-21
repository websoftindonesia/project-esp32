'use strict';
const $ = id => document.getElementById(id);
const demoMode = location.protocol === 'file:' || new URLSearchParams(location.search).get('demo') === '1';
let live = false, current = null, busy = false, refreshing = false, pingLockedUntil = 0;
let lastConnection = '';
const demoStarted = Date.now();
const demo = {radio_ready:true, output_on:false, uptime_s:0, clients:1, ip:'192.168.4.1', ssid:'ESP32-IoT-Lab (simulasi)', channel:76, sent:0, acknowledged:0, failed:0, last_ping_ack:null, last_ack_ms:null, battery_percent:null, battery_voltage:null};
function log(message, type='') {
  const list = $('log');
  list.querySelector('.empty')?.remove();
  const li = document.createElement('li');
  const time = document.createElement('time');
  time.textContent = new Date().toLocaleTimeString('id-ID');
  li.className = type;
  const span = document.createElement('span');
  span.textContent = message;
  li.append(time, span);
  list.prepend(li);
  while (list.children.length > 12) list.lastElementChild.remove();
}
function duration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const h=Math.floor(seconds/3600), m=Math.floor((seconds%3600)/60), s=seconds%60;
  return h ? `${h}j ${m}m` : m ? `${m}m ${s}d` : `${s}d`;
}
function setConnection(state, message) {
  $('connection').dataset.state = state;
  $('connection-label').textContent = state === 'online' ? 'Terhubung' : state === 'demo' ? 'Mode demo' : 'Terputus';
  $('notice').dataset.state = state;
  $('notice').textContent = message;
  if (lastConnection !== state) {
    log(message, state === 'offline' ? 'error' : 'ok');
    lastConnection = state;
  }
}
function controls() {
  $('ping').disabled = !live || !current?.radio_ready || busy || refreshing || Date.now() < pingLockedUntil;
  $('output').disabled = !live || busy || refreshing;
  $('refresh').disabled = refreshing || busy;
}
function setMetric(id, value) { $(id).textContent = value ?? '—'; }
function render(status) {
  current = status;
  setMetric('radio-status', status.radio_ready ? 'Terdeteksi' : 'Tidak terdeteksi');
  setMetric('clients', status.clients);
  setMetric('uptime', duration(status.uptime_s));
  setMetric('ssid', status.ssid);
  setMetric('ip', status.ip);
  setMetric('radio-chip', 'CH ' + status.channel);
  setMetric('frequency', (2400 + status.channel) + ' MHz');
  setMetric('sent', status.sent);
  setMetric('acknowledged', status.acknowledged);
  setMetric('failed', status.failed);
  setMetric('latency', status.last_ack_ms === null ? '—' : status.last_ack_ms + ' ms');
  const rate = status.sent ? Math.round(status.acknowledged / status.sent * 100) : null;
  setMetric('success-rate', rate === null ? '—' : rate+'%');
  $('rate-bar').style.width = (rate ?? 0)+'%';
  $('rate-progress').setAttribute('aria-valuenow', String(rate ?? 0));
  $('rate-progress').setAttribute('aria-valuetext', rate === null ? 'Belum ada data' : rate+' persen');
  setMetric('last-result', status.last_ping_ack === null ? 'Belum ada pengujian' : status.last_ping_ack ? 'Pengujian terakhir: ACK diterima' : 'Pengujian terakhir: tanpa ACK');
  $('output').setAttribute('aria-checked', String(status.output_on));
  setMetric('output-label', status.output_on ? 'HIGH · aktif' : 'LOW · nonaktif');
  setMetric('updated', new Date().toLocaleTimeString('id-ID'));
  controls();
}
async function request(path, options = {}) {
  if (demoMode) {
    demo.uptime_s = Math.floor((Date.now()-demoStarted)/1000);
    if (path === '/api/ping') {
      demo.sent++;
      // A predictable, simulated test; never used in hardware mode.
      demo.last_ping_ack = demo.sent % 4 !== 0;
      if (demo.last_ping_ack) demo.acknowledged++;
      demo.failed = demo.sent - demo.acknowledged;
      demo.last_ack_ms = demo.last_ping_ack ? 9 : null;
    }
    if (path === '/api/output') demo.output_on = new URLSearchParams(options.body).get('state') === 'on';
    return {...demo};
  }
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),5000);
  try {
    const response = await fetch(path,{...options, cache:'no-store', signal:controller.signal});
    if (!response.ok) {
      let message = 'HTTP ' + response.status;
      try { message = (await response.json()).error || message; } catch {}
      throw new Error(message);
    }
    const data = await response.json();
    if (typeof data.radio_ready !== 'boolean' || typeof data.output_on !== 'boolean' || !Number.isFinite(data.channel)) throw new Error('Data status tidak valid');
    return data;
  } finally { clearTimeout(timer); }
}
async function refresh() {
  if (busy || refreshing) return;
  refreshing = true;
  controls();
  try {
    const status = await request('/api/status');
    live = true;
    setConnection(demoMode?'demo':'online',demoMode?'Mode demo: data simulasi, bukan pembacaan perangkat fisik.':'Terhubung ke gateway ESP32. Data berasal dari perangkat lokal.');
    render(status);
  } catch (error) {
    live = false;
    const msg = 'Perangkat tidak dapat dijangkau. Hubungkan Wi-Fi ESP32 dan buka alamat gateway.';
    setConnection('offline', msg);
    if(current) $('notice').textContent += ' Nilai yang terlihat adalah data terakhir.';
  } finally { refreshing=false;controls(); }
}
async function command(path, body) {
  if (!live || busy || refreshing) return;
  busy=true;
  if (path==='/api/ping') pingLockedUntil=Date.now()+1500;
  controls();
  try {
    const status = await request(path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-ESP32-Control':'1'},body});
    render(status);
    if(path==='/api/ping') log(status.last_ping_ack?'Paket uji berhasil: ACK diterima.':'Paket uji tidak memperoleh ACK.',status.last_ping_ack?'ok':'error');
    else log('Output GPIO2: '+(status.output_on?'HIGH':'LOW'),'ok');
  } catch(error) {
    log('Perintah gagal: '+error.message,'error');
    // Check actual hardware state after the request, rather than guessing.
    live=false;
  } finally {
    busy=false;
    controls();
    if (!live) refresh();
    setTimeout(controls,1500);
  }
}
$('refresh').addEventListener('click',refresh);
$('ping').addEventListener('click',()=>command('/api/ping',''));
$('output').addEventListener('click',()=>command('/api/output','state='+(current?.output_on?'off':'on')));
$('clear-log').addEventListener('click',()=> {
  $('log').replaceChildren(Object.assign(document.createElement('li'),{className:'empty',textContent:'Belum ada aktivitas.'}));
});
refresh();
setInterval(refresh,3000);
