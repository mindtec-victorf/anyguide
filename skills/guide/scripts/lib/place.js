'use strict';
const fs = require('fs');
const path = require('path');
const { EXIT, GuideError } = require('./contract');

const STACKS = ['nginx', 'express', 'laravel', 'django', 'iframe'];

/** Picks the stack from the project files: artisan, manage.py, an express dependency, or an iframe otherwise. */
function detectStack(dir) {
  if (fs.existsSync(path.join(dir, 'artisan'))) return 'laravel';
  if (fs.existsSync(path.join(dir, 'manage.py'))) return 'django';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if ({ ...pkg.dependencies, ...pkg.devDependencies }.express) return 'express';
  } catch (_) {
    return 'iframe';
  }
  return 'iframe';
}

/** Returns the code that serves the site behind the system's own login for a stack, or the iframe that embeds it. */
function snippet(stack, { route = '/help', site = 'userguide/site', abs } = {}) {
  if (!/^\/[\w\-/]*$/.test(route)) throw new GuideError('usage', `invalid route: ${route}`, EXIT.USAGE);
  if (!/^[\w\-./]+$/.test(site)) throw new GuideError('usage', `invalid site path: ${site}`, EXIT.USAGE);
  const r = route.replace(/\/+$/, '');
  const re = r.slice(1).replace(/\//g, '\\/');
  switch (stack) {
    case 'nginx': return `location ${r}/ {\n    alias ${abs || site}/;\n    index index.html;\n    try_files $uri $uri/index.html =404;\n}\n`;
    case 'express': return `const path = require('path');\napp.use('${r}', requireLogin, express.static(path.join(__dirname, '${site}'), { index: 'index.html' }));\n`;
    case 'laravel': return `Route::middleware('auth')->get('${r}/{path?}', function (string $path = 'index.html') {
    $base = realpath(base_path('${site}'));
    $file = realpath($base . DIRECTORY_SEPARATOR . ($path === '' ? 'index.html' : $path));
    abort_unless($file && str_starts_with($file, $base . DIRECTORY_SEPARATOR) && is_file($file), 404);
    return response()->file($file);
})->where('path', '.*');
`;
    case 'django': return `from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.urls import re_path
from django.views.static import serve

urlpatterns += [
    re_path(r'^${re}/(?P<path>.*)$', login_required(lambda request, path: serve(request, path or 'index.html', document_root=settings.BASE_DIR / '${site}'))),
]
`;
    case 'iframe': return `<iframe src="${r}/index.html?embed=1" title="Help" style="width:100%;height:80vh;border:0"></iframe>\n`;
    default: throw new GuideError('usage', `unknown stack ${stack}; use ${STACKS.join(', ')}`, EXIT.USAGE);
  }
}

module.exports = { STACKS, detectStack, snippet };
