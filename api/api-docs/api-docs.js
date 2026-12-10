(function () {
  'use strict';

  var CFG = window.AD_CONFIG || {};
  var NOTICES = CFG.notices || 'notices.html';

  var S, OPS = [], BY = {}, TAGS = [];
  var cur = null, srv = 0, lang = 'curl';
  var pal = { i: 0, list: [] };

  var app = document.getElementById('ad-app');
  app.classList.add('ad-app');

  var $ = function (s, r) {
    return (r || app).querySelector(s);
  };

  var $$ = function (s, r) {
    return Array.prototype.slice.call((r || app).querySelectorAll(s));
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;'
      }[c];
    });
  }

  function md(s) {
    if (!s) return '';

    return esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,;:)]|$)/g,
        '$1<em>$2</em>')
      .replace(/\n\n/g, '<br><br>')
      .replace(/\n/g, ' ');
  }

  function R(o) {
    var n = 0;

    while (o && o.$ref && n++ < 20) {
      o = o.$ref.slice(2).split('/').reduce(function (a, k) {
        return a && a[k.replace(/~1/g, '/').replace(/~0/g, '~')];
      }, S);
    }

    return o || {};
  }

  var ICON = {
    pin: '<img src="../../../GateGPS_Logos (2)/GateGPS_Logos (2)/GateGPS_Logos/gg1.png" alt="GateGPS" width="20" height="20">',

    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',

    theme: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>',

    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
  };


  /* ---------- spec ---------- */

  function build() {
    var meta = {};

    (S.tags || []).forEach(function (t) {
      meta[t.name] = t.description || '';
    });

    Object.keys(S.paths).forEach(function (p) {
      var item = S.paths[p];

      ['get', 'post', 'put', 'patch', 'delete'].forEach(function (m) {
        var o = item[m];
        if (!o) return;

        var op = {
          id: o.operationId || (m + p).replace(/[^a-zA-Z0-9]+/g, '-'),
          m: m,
          p: p,
          tag: (o.tags && o.tags[0]) || 'Other',
          sum: o.summary || p,
          desc: o.description || '',
          params: (item.parameters || []).concat(o.parameters || []).map(R),
          body: o.requestBody && R(o.requestBody),
          res: o.responses || {},
          open: Array.isArray(o.security) && o.security.length === 0
        };

        OPS.push(op);
        BY[op.id] = op;
      });
    });

    var order = (S.tags || []).map(function (t) {
      return t.name;
    });

    OPS.forEach(function (o) {
      if (order.indexOf(o.tag) < 0) order.push(o.tag);
    });

    TAGS = order.map(function (n) {
      return {
        name: n,
        desc: meta[n] || '',
        ops: OPS.filter(function (o) {
          return o.tag === n;
        })
      };
    }).filter(function (t) {
      return t.ops.length;
    });
  }


  function ex(s, d) {
    d = d || 0;
    s = R(s);

    if (d > 5) return null;
    if (s.example !== undefined) return s.example;
    if (s.default !== undefined) return s.default;
    if (s.enum) return s.enum[0];

    if (s.allOf) {
      var o = {};

      s.allOf.forEach(function (x) {
        var e = ex(x, d + 1);

        if (e && typeof e === 'object') {
          Object.assign(o, e);
        }
      });

      return o;
    }

    if (s.oneOf || s.anyOf) {
      return ex((s.oneOf || s.anyOf)[0], d + 1);
    }

    var t = s.type;

    if (Array.isArray(t)) {
      t = t.filter(function (x) {
        return x !== 'null';
      })[0];
    }

    if (t === 'object' || s.properties) {
      var r = {};

      Object.keys(s.properties || {}).forEach(function (k) {
        r[k] = ex(s.properties[k], d + 1);
      });

      return r;
    }

    if (t === 'array') {
      return [ex(s.items || {}, d + 1)];
    }

    if (t === 'integer' || t === 'number') return 0;
    if (t === 'boolean') return true;

    if (t === 'string') {
      return s.format === 'date-time'
        ? '2026-01-01T00:00:00Z'
        : 'string';
    }

    return null;
  }


  function typ(s) {
    s = R(s);

    var t = s.type;

    if (Array.isArray(t)) t = t.join(' | ');

    if (t === 'array') {
      return 'array<' + typ(s.items || {}) + '>';
    }

    return (t || (s.properties || s.allOf ? 'object' : 'any')) +
      (s.format ? ' · ' + s.format : '');
  }


  function props(s) {
    s = R(s);

    if (s.allOf) {
      var m = {
        properties: {},
        required: []
      };

      s.allOf.forEach(function (x) {
        var r = R(x);

        Object.assign(m.properties, r.properties || {});
        m.required = m.required.concat(r.required || []);
      });

      return m;
    }

    return s;
  }


  function tree(s, d) {
    s = R(s);

    if (d > 3) return '';

    var it = (s.type === 'array' && s.items) ? R(s.items) : s;
    var p = props(it);
    var keys = Object.keys(p.properties || {});

    if (!keys.length) return '';

    return '<ul class="ad-tree">' +
      keys.map(function (k) {
        var c = R(p.properties[k]);

        var nested =
          (c.type === 'object' || c.type === 'array' || c.properties || c.allOf)
            ? tree(c, d + 1)
            : '';

        return '<li><div class="ad-prop">' +
          '<code class="ad-pn">' + esc(k) + '</code>' +
          '<span class="ad-pty">' + esc(typ(c)) + '</span>' +

          ((p.required || []).indexOf(k) >= 0
            ? '<span class="ad-req">required</span>'
            : '') +

          (c.enum
            ? '<span class="ad-pty">' + c.enum.map(esc).join(' | ') + '</span>'
            : '') +

          '</div>' +

          (c.description
            ? '<div class="ad-pd">' + md(c.description) + '</div>'
            : '') +

          (nested
            ? '<details><summary>Nested fields</summary>' + nested + '</details>'
            : '') +

          '</li>';
      }).join('') +
      '</ul>';
  }


  function hl(s) {
    return esc(s).replace(
      /(&quot;[\s\S]*?&quot;)(\s*:)?|\b(true|false|null)\b|-?\b\d+(?:\.\d+)?\b/g,
      function (m, str, colon, kw) {
        if (str) {
          return colon
            ? '<span class="k">' + str + '</span>' + colon
            : '<span class="s">' + str + '</span>';
        }

        return kw
          ? '<span class="b">' + m + '</span>'
          : '<span class="n">' + m + '</span>';
      }
    );
  }


  function json(c) {
    var m = c && c.content &&
      (c.content['application/json'] || c.content[Object.keys(c.content)[0]]);

    return m && m.schema ? m : null;
  }


  /* ---------- samples ---------- */

  function base() {
    var s = (S.servers || [])[srv] || { url: '' };

    return s.url.replace(/\{(\w+)\}/g, function (m, k) {
      return (s.variables && s.variables[k] && s.variables[k].default) || m;
    });
  }


  function urlFor(op) {
    var path = op.p.replace(/\{(\w+)\}/g, function (m, k) {
      var pr = op.params.filter(function (x) {
        return x.name === k;
      })[0];

      return encodeURIComponent(pr ? ex(pr.schema) : 1);
    });

    var q = op.params
      .filter(function (x) {
        return x.in === 'query' && x.required;
      })
      .map(function (x) {
        return x.name + '=' + encodeURIComponent(ex(x.schema));
      });

    return base() + path + (q.length ? '?' + q.join('&') : '');
  }


  function bodyText(op) {
    var j = json(op.body);

    return j ? JSON.stringify(ex(j.schema), null, 2) : '';
  }


  function sample(op, l) {
    var u = urlFor(op);
    var b = bodyText(op);
    var M = op.m.toUpperCase();

    if (l === 'curl') {
      return 'curl -X ' + M + " '" + u + "'" +
        (op.open ? '' : " \\\n  -u 'EMAIL:PASSWORD'") +
        (b
          ? " \\\n  -H 'Content-Type: application/json' \\\n  -d '" +
            b.replace(/'/g, "'\\''") + "'"
          : '');
    }

    if (l === 'js') {
      return 'const res = await fetch("' + u + '", {\n' +
        '  method: "' + M + '",\n' +
        '  headers: {' +
        (op.open ? '' : '\n    "Authorization": "Basic " + btoa("EMAIL:PASSWORD"),') +
        (b ? '\n    "Content-Type": "application/json"' : '') +
        '\n  }' +
        (b
          ? ',\n  body: JSON.stringify(' + b.replace(/\n/g, '\n  ') + ')'
          : '') +
        '\n});\nconsole.log(await res.json());';
    }

    return 'import requests\n\nres = requests.' + op.m + '(\n    "' + u + '"' +
      (op.open ? '' : ',\n    auth=("EMAIL", "PASSWORD")') +
      (b
        ? ',\n    headers={"Content-Type": "application/json"},\n    data=\'\'\'' +
          b + '\'\'\''
        : '') +
      '\n)\nprint(res.json())';
  }


  function codeBox(op) {
    var names = {
      curl: 'cURL',
      js: 'JavaScript',
      py: 'Python'
    };

    return '<div class="ad-code" data-code><div class="ad-tabs">' +
      ['curl', 'js', 'py'].map(function (l) {
        return '<button data-lang="' + l + '" class="' +
          (l === lang ? 'on' : '') + '">' + names[l] + '</button>';
      }).join('') +
      '<span class="sp"></span><button class="cp" data-copy-code>Copy</button>' +
      '</div><pre><code data-sample>' +
      esc(sample(op, lang)) +
      '</code></pre></div>';
  }


  /* ---------- views ---------- */

  function sidebar() {
    $('#ad-nav').innerHTML = TAGS.map(function (t) {
      return '<details class="ad-grp" ' +
        (cur && BY[cur] && BY[cur].tag === t.name ? 'open' : '') +
        '><summary>' + esc(t.name) +
        '<i>' + t.ops.length + '</i></summary>' +

        t.ops.map(function (o) {
          return '<button class="ad-item' +
            (o.id === cur ? ' on' : '') +
            '" data-op="' + esc(o.id) + '">' +
            '<span class="ad-m ' + o.m + '">' + o.m + '</span>' +
            '<span>' + esc(o.sum) + '</span>' +
            '</button>';
        }).join('') +

        '</details>';
    }).join('');
  }


  function home() {
    var first =
      OPS.filter(function (o) {
        return o.p === '/server' && o.m === 'get';
      })[0] ||
      OPS.filter(function (o) {
        return o.open;
      })[0] ||
      OPS[0];

    return '<div class="ad-hero">' +
      '<h1>' + esc(S.info.title) + '</h1>' +
      '<p class="ad-lead">' + md(S.info.description) + '</p>' +
      '</div>' +

      '<div class="ad-servers">' +
      (S.servers || []).map(function (s, i) {
        return '<div class="ad-srv"><div>' +
          '<small>' + esc(s.description || 'Server') + '</small>' +
          '<code>' + esc(s.url) + '</code>' +
          '</div><button class="ad-btn ghost sm" data-copy="' +
          esc(s.url) + '">Copy</button></div>';
      }).join('') +
      '</div>' +

      '<div class="ad-steps">' +
      '<div class="ad-step"><b>1. Pick a server</b>' +
      '<span>Use the server that matches your account. Every endpoint below is relative to it.</span></div>' +

      '<div class="ad-step"><b>2. Authenticate</b>' +
      '<span>Send your account email and password with HTTP Basic, or use an API token.</span></div>' +

      '<div class="ad-step"><b>3. Make a request</b>' +
      '<span>Open any endpoint, copy the sample, or send it from the Try it panel.</span></div>' +
      '</div>' +

      (first
        ? '<div class="ad-code" style="margin-bottom:8px">' +
          '<div class="ad-tabs">' +
          '<span style="color:#a8a29e;font-size:.82rem;padding:4px 10px">' +
          esc(first.sum) + '</span>' +
          '<span class="sp"></span>' +
          '<button class="cp" data-copy="' + esc(sample(first, 'curl')) +
          '">Copy</button></div>' +
          '<pre><code>' + esc(sample(first, 'curl')) +
          '</code></pre></div>'
        : '') +

      '<h2 class="ad-h2">Browse by resource</h2>' +
      '<div class="ad-tags">' +

      TAGS.map(function (t) {
        return '<button class="ad-tag" data-op="' +
          esc(t.ops[0].id) + '">' +
          '<b>' + esc(t.name) + '<span>' + t.ops.length + '</span></b>' +
          '<span>' + esc(t.desc || t.ops.length + ' endpoints') +
          '</span></button>';
      }).join('') +

      '</div>';
  }


  function opView(op) {
    var h =
      '<div class="ad-crumb">' + esc(op.tag) + '</div>' +
      '<h1>' + esc(op.sum) + '</h1>' +

      (op.desc
        ? '<p class="ad-lead">' + md(op.desc) + '</p>'
        : '<div style="height:8px"></div>') +

      '<div class="ad-pathbar">' +
      '<span class="ad-pill ' + op.m + '">' + op.m + '</span>' +
      '<code>' + esc(op.p) + '</code>' +
      '<span class="ad-chip' + (op.open ? ' open' : '') + '">' +
      (op.open ? 'No login needed' : 'Login required') +
      '</span>' +
      '<button class="ad-btn ghost sm" data-copy="' +
      esc(urlFor(op)) + '">Copy URL</button>' +
      '</div>';

    var pr = op.params;

    if (pr.length) {
      h += '<section class="ad-sec">' +
        '<h2>Parameters</h2>' +
        '<table class="ad-tbl"><thead><tr>' +
        '<th>Name</th><th>Type</th><th>Description</th>' +
        '</tr></thead><tbody>' +

        pr.map(function (x) {
          return '<tr><td><code class="ad-pn">' +
            esc(x.name) + '</code>' +
            (x.required ? '<span class="ad-req">required</span>' : '') +
            '<div class="ad-pty">' + esc(x.in) + '</div></td>' +
            '<td class="ad-pty">' + esc(typ(x.schema || {})) + '</td>' +
            '<td>' + md(x.description) + '</td></tr>';
        }).join('') +

        '</tbody></table></section>';
    }

    var bj = json(op.body);

    if (bj) {
      h += '<section class="ad-sec"><h2>Request body ' +
        (op.body.required ? '<span class="ad-chip">required</span>' : '') +
        '</h2>' +
        (tree(bj.schema, 0) ||
          '<p class="ad-pd">' + esc(typ(bj.schema)) + '</p>') +
        '</section>';
    }

    h += '<section class="ad-sec"><h2>Code</h2>' +
      codeBox(op) + '</section>';

    h += '<section class="ad-sec"><h2>Responses</h2>' +

      Object.keys(op.res).map(function (c, i) {
        var r = R(op.res[c]);
        var j = json(r);
        var ok = c[0] === '2';

        return '<details class="ad-res"' +
          (i === 0 ? ' open' : '') +
          '><summary><span class="ad-st ' +
          (ok ? 'ok' : 'err') + '">' + esc(c) +
          '</span>' + esc(r.description || '') +
          '</summary>' +

          (j
            ? (tree(j.schema, 0) || '') +
              '<details><summary>Example</summary>' +
              '<div class="ad-code" style="margin-top:8px">' +
              '<pre><code>' +
              hl(JSON.stringify(ex(j.schema), null, 2)) +
              '</code></pre></div></details>'
            : '') +

          '</details>';
      }).join('') +

      '</section>';

    h += '<section class="ad-sec" id="ad-try">' +
      '<h2>Try it</h2><div class="ad-form">' +

      '<div><label>Server</label><select data-srv>' +
      (S.servers || []).map(function (s, i) {
        return '<option value="' + i + '"' +
          (i === srv ? ' selected' : '') + '>' +
          esc((s.description || 'Server') + ' · ' + s.url) +
          '</option>';
      }).join('') +
      '</select></div>' +

      (op.open
        ? ''
        : '<div><label>Email</label>' +
          '<input data-f="email" autocomplete="username" placeholder="you@company.com"></div>' +
          '<div><label>Password</label>' +
          '<input data-f="pass" type="password" autocomplete="current-password"></div>') +

      pr.filter(function (x) {
        return x.in === 'path' || x.in === 'query';
      }).map(function (x) {
        return '<div><label>' + esc(x.name) +
          ' (' + esc(x.in) + ')' +
          (x.required ? ' *' : '') +
          '</label><input data-p="' + esc(x.name) +
          '" data-in="' + esc(x.in) +
          '" placeholder="' + esc(typ(x.schema || {})) +
          '"></div>';
      }).join('') +

      '</div>' +

      (bj
        ? '<label style="font-size:.78rem;color:var(--muted)">Body (JSON)</label>' +
          '<textarea data-body spellcheck="false">' +
          esc(bodyText(op)) + '</textarea>'
        : '') +

      '<div style="margin-top:12px">' +
      '<button class="ad-btn" data-send>Send request</button>' +
      '</div><div class="ad-out" data-out></div></section>';

    return h;
  }


  function render() {
    var id = decodeURIComponent((location.hash || '').slice(1));

    if (!BY[id]) id = '';

    if (id === cur && $('#ad-view').innerHTML) {
      app.classList.remove('open');
      return;
    }

    cur = id;

    $('#ad-view').innerHTML = id ? opView(BY[id]) : home();

    sidebar();

    app.classList.remove('open');

    var a = $('.ad-item.on');

    if (a && a.scrollIntoView) {
      a.scrollIntoView({ block: 'nearest' });
    }

    window.scrollTo(0, 0);

    document.title = (id ? BY[id].sum + ' · ' : '') + S.info.title;
  }


  function go(id) {
    if (location.hash.slice(1) !== id) {
      location.hash = id;
    }

    render();
  }


  /* ---------- palette ---------- */

  function palOpen() {
    var p = $('#ad-pal');

    p.hidden = false;
    $('#ad-q').value = '';

    filter('');

    $('#ad-q').focus();
  }


  function palClose() {
    $('#ad-pal').hidden = true;
  }


  function filter(q) {
    var ts = q.toLowerCase().split(/\s+/).filter(Boolean);

    pal.list = OPS.filter(function (o) {
      var h = (o.sum + ' ' + o.p + ' ' + o.m + ' ' + o.tag).toLowerCase();

      return ts.every(function (t) {
        return h.indexOf(t) >= 0;
      });
    }).slice(0, 40);

    pal.i = 0;

    palDraw();
  }


  function palDraw() {
    $('#ad-pl').innerHTML = pal.list.length
      ? pal.list.map(function (o, i) {
          return '<button class="ad-pr' +
            (i === pal.i ? ' on' : '') +
            '" data-pick="' + esc(o.id) + '">' +
            '<span class="ad-m ' + o.m + '">' + o.m + '</span>' +
            '<span>' + esc(o.sum) + '</span>' +
            '<small>' + esc(o.p) + '</small></button>';
        }).join('')
      : '<div class="ad-empty">No endpoints match</div>';

    var on = $('.ad-pr.on');

    if (on && on.scrollIntoView) {
      on.scrollIntoView({ block: 'nearest' });
    }
  }


  /* ---------- try it ---------- */

  function send(btn) {
    var op = BY[cur];
    var sec = $('#ad-try');
    var out = $('[data-out]', sec);

    var g = function (s) {
      return $(s, sec);
    };

    var path = op.p;
    var qs = [];

    $$('[data-p]', sec).forEach(function (i) {
      var v = i.value.trim();

      if (!v) return;

      if (i.getAttribute('data-in') === 'path') {
        path = path.replace(
          '{' + i.getAttribute('data-p') + '}',
          encodeURIComponent(v)
        );
      } else {
        qs.push(
          encodeURIComponent(i.getAttribute('data-p')) +
          '=' + encodeURIComponent(v)
        );
      }
    });

    var s = S.servers[+g('[data-srv]').value];

    var b = s.url.replace(/\{(\w+)\}/g, function (m, k) {
      return (s.variables && s.variables[k] && s.variables[k].default) || m;
    });

    var url = b + path + (qs.length ? '?' + qs.join('&') : '');

    var h = {};
    var init = {
      method: op.m.toUpperCase(),
      headers: h
    };

    if (!op.open && g('[data-f=email]')) {
      h.Authorization = 'Basic ' +
        btoa(
          g('[data-f=email]').value + ':' +
          g('[data-f=pass]').value
        );
    }

    var bt = g('[data-body]');

    if (bt && bt.value.trim() && op.m !== 'get') {
      h['Content-Type'] = 'application/json';
      init.body = bt.value;
    }

    btn.disabled = true;
    btn.textContent = 'Sending…';

    var t0 = performance.now();

    fetch(url, init)
      .then(function (r) {
        return r.text().then(function (t) {
          return {
            r: r,
            t: t
          };
        });
      })
      .then(function (x) {
        var pretty = x.t;

        try {
          pretty = JSON.stringify(JSON.parse(x.t), null, 2);
        } catch (e) { }

        out.innerHTML =
          '<div class="ad-meta">' +
          '<span class="ad-st ' + (x.r.ok ? 'ok' : 'err') + '">' +
          x.r.status + '</span>' +
          '<span>' + Math.round(performance.now() - t0) +
          ' ms</span></div>' +
          '<div class="ad-code"><pre><code>' +
          hl(pretty || '(empty response)') +
          '</code></pre></div>';
      })
      .catch(function () {
        out.innerHTML =
          '<p class="ad-pd">The request could not be completed. ' +
          'Check the server address and your connection. ' +
          'Browsers also block requests to another domain unless ' +
          'that server allows it (CORS).</p>';
      })
      .then(function () {
        btn.disabled = false;
        btn.textContent = 'Send request';
      });
  }


  /* ---------- events ---------- */

  function copy(text, btn) {
    function done() {
      var o = btn.textContent;

      btn.textContent = 'Copied';

      setTimeout(function () {
        btn.textContent = o;
      }, 1400);
    }

    function fb() {
      try {
        var t = document.createElement('textarea');

        t.value = text;
        t.style.cssText = 'position:fixed;opacity:0';

        document.body.appendChild(t);
        t.select();

        document.execCommand('copy');

        t.remove();

        done();
      } catch (e) { }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fb);
    } else {
      fb();
    }
  }


  function wire() {
    app.addEventListener('click', function (e) {

      var t = e.target.closest(
        '[data-op],[data-pick],[data-lang],[data-copy],' +
        '[data-copy-code],[data-send],[data-home],[data-palopen],' +
        '[data-theme-toggle],[data-menu],#ad-pal'
      );

      // Close the mobile sidebar when the user taps outside it.
      if (
        app.classList.contains('open') &&
        !e.target.closest('.ad-side') &&
        !e.target.closest('[data-menu]')
      ) {
        app.classList.remove('open');
      }

      if (!t) return;

      if (t.id === 'ad-pal') {
        if (e.target === t) palClose();
        return;
      }

      if (t.hasAttribute('data-op')) {
        go(t.getAttribute('data-op'));
      }

      else if (t.hasAttribute('data-pick')) {
        palClose();
        go(t.getAttribute('data-pick'));
      }

      else if (t.hasAttribute('data-home')) {
        go('');
      }

      else if (t.hasAttribute('data-lang')) {
        lang = t.getAttribute('data-lang');

        var box = t.closest('[data-code]');

        $$('[data-lang]', box).forEach(function (b) {
          b.classList.toggle('on', b === t);
        });

        $('[data-sample]', box).textContent = sample(BY[cur], lang);
      }

      else if (t.hasAttribute('data-copy')) {
        copy(t.getAttribute('data-copy'), t);
      }

      else if (t.hasAttribute('data-copy-code')) {
        copy(
          $('[data-sample]', t.closest('[data-code]')).textContent,
          t
        );
      }

      else if (t.hasAttribute('data-send')) {
        send(t);
      }

      else if (t.hasAttribute('data-palopen')) {
        palOpen();
      }

      // Toggle and save the selected theme.
      else if (t.hasAttribute('data-theme-toggle')) {
        var nextTheme =
          app.getAttribute('data-theme') === 'dark'
            ? 'light'
            : 'dark';

        app.setAttribute('data-theme', nextTheme);

        try {
          localStorage.setItem('ad-theme', nextTheme);
        } catch (e) { }
      }

      // Open or close the mobile sidebar.
      else if (t.hasAttribute('data-menu')) {
        app.classList.toggle('open');
      }
    });


    app.addEventListener('change', function (e) {
      if (e.target.hasAttribute('data-srv')) {
        srv = +e.target.value;

        var c = $('[data-sample]');

        if (c) {
          c.textContent = sample(BY[cur], lang);
        }
      }
    });


    app.addEventListener('input', function (e) {
      if (e.target.id === 'ad-q') {
        filter(e.target.value);
      }
    });


    document.addEventListener('keydown', function (e) {
      var open = !$('#ad-pal').hidden;

      var typing = /input|textarea|select/i.test(
        (e.target.tagName || '')
      );

      if (
        (e.key === 'k' || e.key === 'K') &&
        (e.ctrlKey || e.metaKey)
      ) {
        e.preventDefault();

        open ? palClose() : palOpen();

        return;
      }

      if (e.key === '/' && !open && !typing) {
        e.preventDefault();
        palOpen();
        return;
      }

      if (!open) return;

      if (e.key === 'Escape') {
        palClose();
      }

      else if (e.key === 'ArrowDown') {
        e.preventDefault();

        pal.i = Math.min(pal.i + 1, pal.list.length - 1);

        palDraw();
      }

      else if (e.key === 'ArrowUp') {
        e.preventDefault();

        pal.i = Math.max(pal.i - 1, 0);

        palDraw();
      }

      else if (e.key === 'Enter' && pal.list[pal.i]) {
        palClose();
        go(pal.list[pal.i].id);
      }
    });


    window.addEventListener('hashchange', render);


    function off() {
      var n = document.querySelector(
        '.navbar.fixed-top, .navbar.sticky-top'
      );

      if (n) {
        app.style.setProperty('--ad-offset', n.offsetHeight + 'px');
      }
    }

    off();

    window.addEventListener('resize', off);
  }


  /* ---------- boot ---------- */

  function start(spec) {
    S = spec;

    build();

    // Restore saved theme. First-time visitors get light mode.
    var savedTheme = 'light';

    try {
      savedTheme = localStorage.getItem('ad-theme') || 'light';
    } catch (e) { }

    if (savedTheme !== 'dark' && savedTheme !== 'light') {
      savedTheme = 'light';
    }

    app.setAttribute('data-theme', savedTheme);


    app.innerHTML =

      '<aside class="ad-side">' +

        '<button class="ad-brand" data-home aria-label="Overview">' +
          '<b>' +
          esc(S.info.title.replace(/\s*(Tracking\s+)?API$/i, '')) +
          '</b>' +
          '<span>API reference</span>' +
        '</button>' +

        '<nav class="ad-nav" id="ad-nav"></nav>' +

        '<div class="ad-foot">' +
          '<a href="' + esc(NOTICES) +
          '" target="_blank" rel="noopener">' +
          'Open-source notices</a>' +
        '</div>' +

      '</aside>' +


      '<div class="ad-main">' +

        '<div class="ad-top">' +

          '<button class="ad-ico ad-menu" data-menu aria-label="Open navigation">' +
            ICON.menu +
          '</button>' +

          '<button class="ad-search" data-palopen>' +
            ICON.search +
            '<span>Search endpoints</span>' +
            '<kbd>Ctrl K</kbd>' +
          '</button>' +

          // Theme toggle button.
          '<button class="ad-ico ad-theme" data-theme-toggle ' +
          'aria-label="Toggle colour theme" title="Toggle theme">' +
            ICON.theme +
          '</button>' +

        '</div>' +

        '<main class="ad-view" id="ad-view"></main>' +

      '</div>' +


      '<div class="ad-pal" id="ad-pal" hidden>' +

        '<div class="ad-pbox">' +

          '<input id="ad-q" ' +
          'placeholder="Search endpoints, paths or resources…" ' +
          'autocomplete="off" aria-label="Search">' +

          '<div class="ad-pl" id="ad-pl"></div>' +

        '</div>' +

      '</div>';


    wire();

    render();
  }


  if (window.AD_SPEC) {
    start(window.AD_SPEC);
  }

  else {
    fetch('openapi.yaml')
      .then(function (r) {
        return r.text();
      })
      .then(function (t) {
        start(window.jsyaml.load(t));
      })
      .catch(function () {
        app.innerHTML =
          '<p style="padding:40px">' +
          'Could not load openapi.yaml. Open this page through a web server, ' +
          'or include openapi.js.' +
          '</p>';
      });
  }

})();