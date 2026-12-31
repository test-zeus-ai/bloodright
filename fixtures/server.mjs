import { createServer } from 'node:http';
import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const css = `body{font:16px system-ui;margin:32px}button,input{font:inherit;padding:8px;margin:4px}
  #box{position:relative;width:400px;height:100px}#target,#neighbor,#overlay{position:absolute;top:8px;left:8px}
  #neighbor{left:220px}#overlay{background:#b1b9cc;width:170px;height:55px;z-index:1}
  #zero{display:block;width:0;height:0;overflow:visible}#result{min-height:24px}`;

const SLOW = 'SLOW_IMAGE';
const markup = (body, logic = '') => `<!doctype html><meta charset="utf-8"><title>PWB fixture</title><style>${css}</style>
${body}<script>
const $ = selector => document.querySelector(selector);
const post = (action, data) => fetch(location.pathname.replace(/\\/dest$/, '') + '/' + action, {
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),keepalive:true
});
const event = name => post('event', {name});
const wire = (selector,name) => $(selector).addEventListener('click',() => { void event(name); });
const ready = (selector, milliseconds, name) => setTimeout(async () => {
  await event(name); const button = $(selector); button.disabled = false;
}, milliseconds);
${logic}</script>`;

function form(target = 'confirm') {
  return `<input id="name" data-testid="booking-name" aria-label="Name"><button id="${target}" data-testid="confirm-now">Confirm</button><p id="result">Ready</p>`;
}

function pageFor(scenario) {
  switch (scenario) {
    case 'fieldset':
    case 'legend':
      return markup('<fieldset disabled><legend><button id="legend">Legend action</button></legend><button id="target">Disabled</button></fieldset>',
        'wire("#target","target");wire("#legend","legend");');
    case 'delayed-enable':
      return markup('<button id="target" disabled>Delayed</button>', 'wire("#target","target");ready("#target",350,"enabled");');
    case 'aria-disabled':
      return markup('<div role="group" aria-disabled="true"><button id="target">Disabled</button></div>', 'wire("#target","target");');
    case 'zero-area':
      return markup('<span id="zero">Approved</span><p id="positive">Approved</p>');
    case 'delayed-navigation':
    case 'navigation-cancel':
      return markup('<p id="result">Approved</p><button id="target">Next</button>',
        '$("#target").onclick = () => { void event("target"); location.href = location.pathname + "/dest"; };');
    case 'overlay':
    case 'overlay-removes':
      return markup('<div id="box"><button id="target">Target</button><div id="overlay">Cover</div></div>',
        `wire("#target","target");wire("#overlay","overlay");${scenario === 'overlay-removes'
          ? 'setTimeout(async()=>{await event("uncovered");$("#overlay").remove();},260);' : ''}`);
    case 'moving':
      return markup('<div id="box"><button id="target">Target</button><button id="neighbor">Neighbor</button></div>',
        `wire("#target","target");wire("#neighbor","neighbor");
        let tick=0;const move=()=>{if(tick++<14){$("#target").style.left=(8+tick*5)+"px";requestAnimationFrame(move);}
        else {void event("stopped");}};move();`);
    case 'replaced':
      return markup('<button id="target" disabled>Old</button>',
        `wire("#target","old");setTimeout(async()=>{await event("replaced");const b=document.createElement("button");
        b.id="target";b.textContent="New";$("#target").replaceWith(b);wire("#target","new");},200);`);
    case 'ambiguous':
      return markup('<button id="first" class="match">First</button><button id="second" class="match">Second</button>',
        'wire("#first","first");wire("#second","second");');
    case 'readonly':
      return markup('<input id="target" value="original" readonly>', '$("#target").oninput = () => event("input");');
    case 'cancel':
      return markup('<button id="target" disabled>Waiting</button>', 'wire("#target","target");');
    case 'hover-replaces':
      return markup('<button id="target">Target</button>', `wire("#target","target");
        $("#target").onmouseenter=()=>{ const node=document.createElement("button");node.id="replacement";
        node.textContent="Another action";$("#target").replaceWith(node);wire("#replacement","replacement"); };`);
    case 'unicode':
      return markup('<input id="name" aria-label="Name" value="old"><p id="echo" data-pwb-mask></p>',
        '$("#name").addEventListener("input",()=>{$("#echo").textContent=$("#name").value;void event("input");});');
    case 'hash':
      return markup('<button id="target">Update</button><p id="result">Before</p>',
        '$("#target").onclick=()=>{void event("target");$("#result").textContent="After";location.hash="updated";};');
    case 'scope':
      return markup('<div id="host"></div><iframe srcdoc="<button id=\'inside\'>Inside</button>"></iframe>',
        '$("#host").attachShadow({mode:"open"}).innerHTML="<button id=\'inside\'>Inside</button>";');
    case 'reload':
      return markup('<p id="result">Loaded</p><button id="target">Reload</button>',
        '$("#target").onclick=()=>{void event("target");location.reload();};');
    case 'label-for':
      return markup('<input type="checkbox" id="box-input"><label id="target" for="box-input">Agree to the terms</label><p id="result">off</p>',
        '$("#box-input").onchange=()=>{void event("change");$("#result").textContent=$("#box-input").checked?"on":"off";};');
    case 'slow-image':
      return markup('<button id="target">Go</button><p id="result">Ready</p><img src="' + SLOW + '">',
        '$("#target").onclick=()=>{void event("target");$("#result").textContent="Done";};');
    case 'link-download':
    case 'link-no-content':
      return markup(`<a id="target" href="${scenario}/${scenario === 'link-download' ? 'file' : 'none'}">Go</a><p id="result">Ready</p>`,
        '$("#target").href=location.pathname+"/"+$("#target").getAttribute("href").split("/")[1];' +
        '$("#target").onclick=()=>{void event("target");$("#result").textContent="Done";};');
    case 'dialogs':
      return markup('<button id="target">Go</button><p id="result">Ready</p>',
        '$("#target").onclick=()=>{void event("target");alert("Saved");$("#result").textContent=confirm("Sure?")?"yes":"no";};');
    case 'rerender':
      return markup('<div id="slot"></div><p id="result">Ready</p>', `let held=false;
        addEventListener("pointerdown",()=>{held=true;});const draw=()=>{if(held)return;$("#slot").innerHTML='<button id="target">Go</button>';
        $("#target").onclick=()=>{void event("target");$("#result").textContent="Done";};};draw();
        const timer=setInterval(draw,40);setTimeout(()=>clearInterval(timer),900);`);
    case 'number':
      return markup('<input id="target" type="number">', '$("#target").oninput=()=>event("input");');
    case 'overlap':
      return markup('<input id="a"><input id="b"><p id="echo"></p>', '$("#b").oninput=()=>{$("#echo").textContent=$("#b").value;};');
    case 'mask':
      // Every echo has a fixed place, so two captures match byte for byte only if no value is painted.
      return markup(`<style>input,p,div,span,iframe{position:absolute;left:20px;width:500px;height:30px;transition:all .4s}</style>
        <input id="name" style="top:10px"><p id="plain" style="top:60px"></p><div id="shadow" style="top:120px"></div>
        <iframe id="frame" style="top:180px;height:60px"></iframe><p id="split" style="top:260px"></p>
        <div data-pwb-mask style="top:320px"><span id="child" style="visibility:visible"></span></div>`,
        `const root=$("#shadow").attachShadow({mode:"open"});$("#name").oninput=()=>{const v=$("#name").value;
        $("#plain").textContent=v;root.textContent=v;$("#frame").contentDocument.body.textContent=v;
        $("#split").innerHTML="<b>"+v.slice(0,4)+"</b><i>"+v.slice(4)+"</i>";$("#child").textContent=v;};`);
    case 'network':
    case 'http':
      return markup('<p id="result">Failed</p>');
    default:
      return markup(form(), `$("#confirm").onclick = async () => {
        $("#confirm").disabled = true;
        const response = await post("book", {name: $("#name").value});
        if (response.ok) $("#result").textContent = "Booked";
      };`);
  }
}

export async function fixtures(ledgerDir, port = 0) {
  const cases = new Map();
  const writeLedger = entry => {
    const file = join(ledgerDir, entry.runId + '.json');
    const working = file + '.partial';
    writeFileSync(working, JSON.stringify({
      schema: 'pwb.bookings/1', runId: entry.runId, available: entry.available,
      settled: entry.settled, count: entry.names.length, names: entry.names,
    }), {mode: 0o600});
    renameSync(working, file);
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const [, prefix, id, action] = url.pathname.split('/');
    const entry = prefix === 'cases' ? cases.get(id) : prefix === 'booking' ? cases.get('case-042') : undefined;
    const command = prefix === 'booking' ? id : action;
    if (!entry) { response.writeHead(404).end(); return; }
    if (request.method === 'POST' && (command === 'event' || command === 'book')) {
      try {
        let text = '';
        for await (const chunk of request) {
          text += chunk.toString();
          if (text.length > 65536) { response.writeHead(413).end(); return; }
        }
        const body = JSON.parse(text);
        if (command === 'event') {
          entry.events.push(body.name);
        } else {
          entry.events.push('confirm');
          if (entry.scenario === 'booking-one') entry.names.push(body.name);
          if (entry.scenario === 'booking-two') entry.names.push(body.name, body.name);
          if (entry.scenario === 'booking-unavailable') entry.available = false;
          entry.settled = true;
          writeLedger(entry);
        }
        response.writeHead(204).end();
      } catch { response.writeHead(400).end(); }
      return;
    }
    if (request.method !== 'GET') { response.writeHead(405).end(); return; }
    entry.requests++;
    if (entry.scenario === 'cancel') {
      const timer = setTimeout(() => response.writeHead(200, {'content-type': 'text/html; charset=utf-8'})
        .end(pageFor(entry.scenario)), 3000);
      response.on('close', () => clearTimeout(timer));
      return;
    }
    if (entry.scenario === 'network') { request.socket.destroy(); return; }
    if (command === 'none') { response.writeHead(204).end(); return; }
    if (command === 'file') {
      response.writeHead(200, {'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="fixture.bin"'}).end('data');
      return;
    }
    if (command === 'slow') {
      const timer = setTimeout(() => response.writeHead(404).end(), 8000);
      response.on('close', () => clearTimeout(timer));
      return;
    }
    if (command === 'dest') {
      const duration = entry.scenario === 'navigation-cancel' ? 3000 : 450;
      const timer = setTimeout(() => response.writeHead(200, {'content-type': 'text/html; charset=utf-8'})
        .end(markup('<p id="result">Declined</p>')), duration);
      response.on('close', () => clearTimeout(timer));
      return;
    }
    response.writeHead(entry.scenario === 'http' ? 503 : 200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'})
      .end(pageFor(entry.scenario).replace(SLOW, url.pathname + '/slow'));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    add(runId, scenario) {
      if (cases.has(runId)) throw new Error('Duplicate fixture run ID');
      const entry = {runId, scenario, events: [], requests: 0, names: [], settled: false, available: true};
      cases.set(runId, entry);
      writeLedger(entry);
      return entry;
    },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}
