'use strict';
const http = require('http');

const CSS = `*{box-sizing:border-box}body{margin:0;font:14px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;background:#f1f5f9;color:#0f172a}
header{height:56px;background:#fff;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;padding:0 24px}
.logo{font-weight:800;color:#4f46e5;font-size:18px}.logo b{color:#0f172a}.me{display:flex;align-items:center;gap:10px;color:#334155}
.av{width:30px;height:30px;border-radius:50%;background:#c7d2fe;display:grid;place-items:center;font-weight:700;color:#3730a3}
.wrap{display:grid;grid-template-columns:210px 1fr;min-height:calc(100vh - 56px)}aside{background:#fff;border-right:1px solid #e2e8f0;padding:18px 12px}
aside a{display:block;padding:9px 12px;border-radius:8px;color:#475569;text-decoration:none;margin-bottom:2px}aside a.on{background:#eef2ff;color:#4338ca;font-weight:600}
main{padding:28px 32px}h1{font-size:22px;margin:0}.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:18px}
.btn{background:#4f46e5;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-weight:600;font-size:14px;text-decoration:none;cursor:pointer}
.btn.ghost{background:#fff;color:#334155;border:1px solid #cbd5e1}.card{background:#fff;border-radius:12px;box-shadow:0 1px 2px #0f172a14;padding:20px}
table{width:100%;border-collapse:collapse}th{text-align:left;font-size:12px;color:#64748b;font-weight:600;padding:10px 12px;border-bottom:1px solid #e2e8f0}
td{padding:12px;border-bottom:1px solid #f1f5f9}.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;background:#dcfce7;color:#166534}
.pill.off{background:#f1f5f9;color:#64748b}form .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px 20px}label{display:block;font-size:13px;font-weight:600;color:#334155}
label input,label select{display:block;width:100%;margin-top:6px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;background:#fff}
.actions{display:flex;gap:10px;justify-content:flex-end;margin-top:22px}`;

const layout = (title, active, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title} · Acme CRM</title><style>${CSS}</style></head>
<body><header><div class="logo">Acme <b>CRM</b></div><div class="me"><span class="user-name">Carla Dias</span><span class="av">CD</span></div></header>
<div class="wrap"><aside><a href="/dashboard" class="${active === 'dash' ? 'on' : ''}">Dashboard</a><a href="/customers" class="${active === 'cust' ? 'on' : ''}">Customers</a><a href="/deals">Deals</a><a href="/reports">Reports</a></aside>
<main>${body}</main></div></body></html>`;

/** Starts the styled demo CRM used to record the README media. */
function createApp() {
  const people = [
    ['Ana Lima', 'ana.lima@globex.com', '(11) 98765-4321', 'Active'],
    ['Bruno Costa', 'bruno@initech.io', '(21) 99876-1234', 'Active'],
    ['Clara Souza', 'clara.souza@umbrella.co', '(31) 97654-3210', 'Inactive'],
    ['Diego Alves', 'diego@hooli.com', '(41) 96543-2109', 'Active'],
  ];
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (html) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); };
    if (req.method === 'POST') { req.resume(); res.writeHead(303, { location: '/customers' }); return res.end(); }
    if (url.pathname === '/customers') {
      const rows = people.map(([n, e, p, s]) => `<tr><td>${n}</td><td>${e}</td><td>${p}</td><td><span class="pill ${s === 'Active' ? '' : 'off'}">${s}</span></td></tr>`).join('');
      return send(layout('Customers', 'cust', `<div class="top"><h1>Customers</h1><a class="btn" href="/customers/new">New customer</a></div>
<div class="card"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`));
    }
    if (url.pathname === '/customers/new') {
      return send(layout('New customer', 'cust', `<div class="top"><h1>New customer</h1></div><div class="card"><form method="post" action="/customers"><div class="grid">
<label>Name <input name="name" required></label><label>Email <input name="email" type="email" required></label>
<label>Phone <input name="phone" type="tel" data-mask="(00) 00000-0000"></label><label>Status <select name="status"><option>Active</option><option>Inactive</option></select></label>
</div><div class="actions"><a class="btn ghost" href="/customers">Cancel</a><button class="btn" type="submit">Save</button></div></form></div>`));
    }
    return send(layout('Dashboard', 'dash', '<div class="top"><h1>Dashboard</h1></div><div class="card">Welcome back.</div>'));
  });
}

module.exports = { createApp };
