'use strict';
const crypto = require('crypto');
const http = require('http');

const page = (title, body, user = true) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:14px sans-serif;margin:0}header{display:flex;justify-content:space-between;padding:12px;background:#eee}
main{padding:16px}label{display:block;margin:8px 0}table td,table th{padding:4px 8px}</style></head>
<body><header><b>Acme CRM</b>${user ? '<span data-user class="user-name">Carla Dias</span>' : ''}</header><main>${body}</main></body></html>`;

/** Starts the demo app the tests capture: a customer list with personal data, a form, a dialog and volatile pages. */
function startApp(opts = {}) {
  const state = { resets: 0, customers: [{ name: 'Ana Lima', email: 'ana@acme.com', cpf: '123.456.789-09' }], extra: !!opts.extra };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (code, html, type = 'text/html') => { res.writeHead(code, { 'content-type': type }); res.end(html); };
    if (req.method === 'POST' && url.pathname === '/__reset') { state.resets++; state.customers = state.customers.slice(0, 1); return send(204, ''); }
    if (url.pathname === '/__resets') return send(200, String(state.resets), 'text/plain');
    if (req.method === 'POST' && url.pathname === '/customers') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const f = new URLSearchParams(body);
        state.customers.push({ name: f.get('name') || '', email: f.get('email') || '', cpf: f.get('cpf') || '' });
        res.writeHead(303, { location: '/customers' });
        res.end();
      });
      return undefined;
    }
    if (url.pathname === '/customers') {
      const rows = state.customers.map((c, i) => `<tr><td>${c.name}</td><td>${c.email}</td><td>${c.cpf}</td><td><a href="/customers/${i}">Edit</a></td></tr>`).join('');
      return send(200, page('Customers', `<h1>Customers</h1><a href="/customers/new" role="button">New customer</a>
<table><thead><tr><th>Name</th><th>Email</th><th>CPF</th></tr></thead><tbody>${rows}</tbody></table>`));
    }
    if (url.pathname === '/customers/new') {
      const extra = state.extra || url.searchParams.has('extra');
      return send(200, page('New customer', `<h1>New customer</h1>
<form method="post" action="/customers">
<label>Name <span aria-hidden="true">*</span> <input name="name" required></label>
<label>Email <input name="email" type="email" required></label>
<label>Status <select name="status"><option>Active</option><option>Inactive</option></select></label>
<label>CPF <input name="cpf" data-mask="000.000.000-00"></label>
${extra ? '<label>Phone <input name="phone" type="tel"></label>' : ''}
<button type="button" id="details">Open details</button>
<button type="submit">Save</button>
</form>
<dialog id="dlg"><label>Notes <textarea name="notes"></textarea></label><button type="button" onclick="this.closest('dialog').close()">Save</button></dialog>
<script>document.getElementById('details').onclick=()=>document.getElementById('dlg').showModal()</script>`));
    }
    if (url.pathname === '/time') {
      return send(200, page('Time', `<h1>Clock</h1><p id="now">${new Date().toISOString()}</p>
<form><input type="hidden" name="_token" value="${Math.random().toString(36).slice(2)}"><button type="button">Refresh</button></form>`));
    }
    if (url.pathname === '/bounce') { res.writeHead(302, { location: url.searchParams.get('to') }); return res.end(); }
    if (url.pathname === '/shadow') {
      return send(200, page('Shadow', `<h1>Shadow</h1><x-card></x-card><script>customElements.define('x-card', class extends HTMLElement {
  connectedCallback() { const r = this.attachShadow({ mode: 'open' }); r.innerHTML = '<p class="who">ana@acme.com</p><label>Nota <input name="nota"></label><button type="button">Salvar</button>'; }
});</script>`));
    }
    if (url.pathname === '/hydrated') return send(200, page('Hydrated', '<h1>Hydrated</h1><div id="root"></div><script src="/hydrate.js"></script>'));
    if (url.pathname === '/hydrate.js') return send(200, "new WebSocket(location.origin.replace('http', 'ws') + '/live').onopen = () => { document.getElementById('root').innerHTML = '<button type=\"button\">Continue</button>'; };", 'text/javascript');
    if (url.pathname === '/plain') return send(200, page('Plain', '<h1>Plain</h1><div class="icon-btn" onclick="1"></div><button type="button">Go</button>', false));
    return send(404, page('Not found', '<h1>Not found</h1>'));
  });
  server.on('upgrade', (req, socket) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.end(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    resolve({ url, state, close: () => new Promise((r) => server.close(r)) });
  }));
}

module.exports = { startApp };
