export interface JwxtBridgePayload {
  text?: string
  error?: string
  xnm?: string
  xqm?: string
  /** 教务课表页默认停在本周时显示的周次（自动检测，拿不到就不传） */
  zc?: number | string
  username?: string
  password?: string
  college?: string
}

function basePathOf(url: string): string {
  const path = url.match(/^https?:\/\/[^/]+(\/.*)?$/i)?.[1] ?? '/'
  const index = path.toLowerCase().indexOf('/jwglxt')
  if (index < 0) return ''
  return path.slice(0, index + '/jwglxt'.length)
}

export function buildCaptureScript(): string {
  return `
(function () {
  function save() {
    try {
      var u = document.getElementById('yhm');
      var p = document.getElementById('mm');
      if (u && p && u.value && p.value) {
        localStorage.setItem(
          '__zk_login',
          JSON.stringify({ u: u.value, p: p.value })
        );
      }
    } catch (e) {}
  }
  function bind() {
    var u = document.getElementById('yhm');
    var p = document.getElementById('mm');
    if (!u || !p) return;
    var events = ['input', 'change', 'keyup'];
    for (var i = 0; i < events.length; i++) {
      u.addEventListener(events[i], save);
      p.addEventListener(events[i], save);
    }
    if (u.form) u.form.addEventListener('submit', save, true);
    save();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
  setTimeout(bind, 1500);
})();
true;
`
}

export function buildAutoLoginScript(
  username: string,
  password: string,
): string {
  return `
(function () {
  function post(msg) {
    window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  }
  function save(u, p) {
    try {
      localStorage.setItem(
        '__zk_login',
        JSON.stringify({ u: u.value, p: p.value })
      );
    } catch (e) {}
  }
  try {
    var u = document.getElementById('yhm') ||
      document.querySelector('input[name="yhm"]');
    var p = document.getElementById('mm') ||
      document.querySelector('input[name="mm"]');
    if (u && p) {
      u.value = ${JSON.stringify(username)};
      p.value = ${JSON.stringify(password)};
      save(u, p);
      var btn = document.getElementById('dl') ||
        document.querySelector('button[type="submit"]') ||
        document.querySelector('.btn.btn-primary') ||
        document.querySelector('input[type="submit"]');
      post({ type: 'zk-login' });
      if (btn) {
        btn.click();
      } else if (u.form) {
        u.form.submit();
      }
      return;
    }
    if (
      location.pathname.indexOf('/jwglxt') >= 0 &&
      location.pathname.indexOf('login_slogin') < 0
    ) {
      post({ type: 'zk-page' });
    }
  } catch (e) {}
})();
true;
`
}

export function buildTimetableScript(
  targetUrl: string,
  fallback: { xnm: string; xqm: string },
): string {
  const origin = targetUrl.match(/^https?:\/\/[^/]+/i)?.[0] ?? ''
  const basePath = basePathOf(targetUrl)
  return `
(function () {
  function post(msg) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    } catch (e) {}
  }
  function pickSelect(doc, id) {
    try {
      var el = doc.getElementById(id);
      if (!el) return '';
      if (el.value) return String(el.value);
      var opt = el.querySelector('option[selected]');
      if (opt && opt.value) return String(opt.value);
      var first = el.querySelector('option');
      if (first && first.value) return String(first.value);
    } catch (e) {}
    return '';
  }
  function pickTerm(html) {
    try {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      return {
        xnm: pickSelect(doc, 'xnm'),
        xqm: pickSelect(doc, 'xqm')
      };
    } catch (e) {
      return { xnm: '', xqm: '' };
    }
  }
  function validZc(v) {
    var n = Number(v);
    return isFinite(n) && n >= 1 && n <= 30 ? Math.round(n) : 0;
  }
  function pickZcDoc(doc) {
    try {
      var names = ['dqzc', 'zc'];
      for (var i = 0; i < names.length; i++) {
        var el = doc.getElementById(names[i]) || doc.querySelector('[name="' + names[i] + '"]');
        if (!el) continue;
        var v = validZc(el.value);
        if (v) return v;
        var tm = String(el.textContent || '').match(/(\\d{1,2})/);
        if (tm) { v = validZc(tm[1]); if (v) return v; }
      }
      var sels = doc.querySelectorAll('select');
      for (var j = 0; j < sels.length; j++) {
        var s = sels[j];
        var key = String(s.id || '') + ' ' + String(s.name || '');
        if (!/zc/i.test(key)) continue;
        var opt = s.querySelector('option[selected]');
        if (opt) {
          var om = (String(opt.value || '') + ' ' + String(opt.textContent || '')).match(/(\\d{1,2})/);
          if (om) { v = validZc(om[1]); if (v) return v; }
        }
      }
      var els = doc.querySelectorAll('a,li,span,button,div,td,dd');
      for (var k = 0; k < els.length; k++) {
        var e = els[k];
        var cls = String(e.className || '');
        if (!/(active|curr|current|selected)/i.test(cls)) continue;
        var txt = String(e.textContent || '').replace(/\\s+/g, '');
        var m = txt.match(/^第?(\\d{1,2})周$/);
        if (m) { v = validZc(m[1]); if (v) return v; }
      }
    } catch (e) {}
    return 0;
  }
  function pickZcHtml(html) {
    try {
      var raw = String(html || '');
      var m = raw.match(/dqzc\\s*[:=]\\s*["']?(\\d{1,2})/i) ||
        raw.match(/["']dqzc["']\\s*[:=]\\s*["']?(\\d{1,2})/i) ||
        raw.match(/[?&]zc=(\\d{1,2})/) ||
        raw.match(/(?:当前周|本周)[^0-9]{0,8}(\\d{1,2})/);
      if (m) {
        var v = validZc(m[1]);
        if (v) return v;
      }
      var doc = new DOMParser().parseFromString(raw, 'text/html');
      return pickZcDoc(doc);
    } catch (e) {}
    return 0;
  }
  // 当前周可能是页面脚本渲染后才出现的：用同源隐藏 iframe 打开课表页，等它渲染完再读 DOM
  function probeZcByIframe(root) {
    return new Promise(function (resolve) {
      try {
        var frame = document.createElement('iframe');
        frame.style.display = 'none';
        var done = false;
        function finish(v) {
          if (done) return;
          done = true;
          try { if (frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) {}
          resolve(validZc(v));
        }
        frame.onload = function () {
          setTimeout(function () {
            var v = 0;
            try {
              v = pickZcDoc(frame.contentDocument) ||
                pickZcHtml(frame.contentDocument.documentElement.innerHTML);
            } catch (e) {}
            finish(v);
          }, 900);
        };
        setTimeout(function () { finish(0); }, 5000);
        frame.src = root + '/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151';
        document.body.appendChild(frame);
      } catch (e) {
        resolve(0);
      }
    });
  }
  function extractCollege(html, className) {
    try {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var p = doc.querySelector('.media-body p') ||
        doc.querySelector('.media-body');
      var text = p ? String(p.textContent || '').replace(/\\s+/g, ' ').trim() : '';
      if (className && text.indexOf(className) >= 0) {
        text = text.replace(className, '');
      }
      text = text.replace(/\\s*\\d{6,}\\s*$/, '').trim();
      return text;
    } catch (e) {
      return '';
    }
  }
  function readLogin(text) {
    return /id="yhm"|name="yhm"|id=["']yhm["']/i.test(text) ||
      text.indexOf('login_slogin') >= 0;
  }
  try {
    var at = location.pathname.indexOf('/jwglxt');
    var base = at >= 0
      ? location.pathname.substring(0, at + 7)
      : ${JSON.stringify(basePath)};
    var root = at >= 0
      ? location.origin + base
      : ${JSON.stringify(origin)} + base;
    if (!root || root === 'null') {
      root = ${JSON.stringify(origin + basePath)};
    }
    fetch(root + '/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151', {
      credentials: 'include'
    }).then(function (res) {
      return res.text();
    }).then(function (html) {
      if (readLogin(html)) {
        post({
          type: 'zk-kb',
          error: '登录状态已失效，请重新登录办事大厅或教务系统后再导入。'
        });
        return;
      }
      var term = pickTerm(html);
      var xnm = term.xnm || ${JSON.stringify(fallback.xnm)};
      var xqm = term.xqm || ${JSON.stringify(fallback.xqm)};
      var zc = pickZcHtml(html);
      return fetch(root + '/kbcx/xskbcx_cxXsKb.html?gnmkdm=N2151', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: 'xnm=' + encodeURIComponent(xnm) +
          '&xqm=' + encodeURIComponent(xqm) + '&kzlx=ck'
      }).then(function (res) {
        return res.text();
      }).then(function (text) {
        if (text.trim().charAt(0) === '<') {
          post({
            type: 'zk-kb',
            error: '登录状态已失效，请重新登录办事大厅或教务系统后再导入。'
          });
          return;
        }
        var captured = null;
        try {
          captured = JSON.parse(localStorage.getItem('__zk_login') || 'null');
        } catch (e) {}
        try {
          localStorage.removeItem('__zk_login');
        } catch (e) {}
        var className = '';
        try {
          var json = JSON.parse(text);
          var xsxx = json && json.xsxx ? json.xsxx : {};
          className = xsxx.BJMC || xsxx.bjmc || '';
        } catch (e) {}
        function deliver(zcFinal) {
          return fetch(
            root + '/xtgl/index_cxYhxxIndex.html?xt=jw&localeKey=zh_CN&gnmkdm=index',
            { credentials: 'include' }
          ).then(function (res) {
            return res.text();
          }).then(function (userHtml) {
            post({
              type: 'zk-kb',
              text: text,
              xnm: xnm,
              xqm: xqm,
              zc: zcFinal || undefined,
              college: extractCollege(userHtml, className),
              username: captured && captured.u,
              password: captured && captured.p
            });
          }).catch(function () {
            post({
              type: 'zk-kb',
              text: text,
              xnm: xnm,
              xqm: xqm,
              zc: zcFinal || undefined,
              username: captured && captured.u,
              password: captured && captured.p
            });
          });
        }
        if (zc) {
          deliver(zc);
          return;
        }
        return probeZcByIframe(root).then(function (v) {
          return deliver(v);
        });
      });
    }).catch(function () {
      post({
        type: 'zk-kb',
        error: '读取课表失败，请确认已登录并停留在教务系统首页后重试。'
      });
    });
  } catch (err) {
    post({ type: 'zk-kb', error: String(err) });
  }
})();
true;
`
}

export function buildOneCardTokenScript(): string {
  return `
(function () {
  if (window.__hgtOneCardHook) return;
  window.__hgtOneCardHook = true;
  var lastPosted = '';
  function post(msg) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(msg);
        return true;
      }
    } catch (e) {}
    return false;
  }
  function clean(value) {
    if (!value) return '';
    var text = String(value);
    try { text = decodeURIComponent(text.replace(/\\+/g, '%20')); } catch (e) {}
    return text.replace(/^bearer\\s+/i, '').trim();
  }
  function looksToken(value) {
    if (!value || value.length < 20) return false;
    return !/[\\s"'<>]/.test(value);
  }
  function tokenFromUrl(href) {
    var match = href.match(/[?&#](?:synjones-auth|access_token|token)=([^&#]+)/i);
    if (match) {
      var token = clean(match[1]);
      if (looksToken(token)) return token;
    }
    return '';
  }
  function tokenFromStorage() {
    var keys = ['access_token', 'synjones-auth', 'token', 'Authorization'];
    var stores = [];
    try { stores.push(window.sessionStorage); } catch (e) {}
    try { stores.push(window.localStorage); } catch (e) {}
    for (var k = 0; k < keys.length; k++) {
      for (var s = 0; s < stores.length; s++) {
        try {
          var direct = stores[s].getItem(keys[k]);
          if (direct) {
            var cleaned = clean(direct);
            if (looksToken(cleaned)) return cleaned;
          }
        } catch (e) {}
      }
    }
    for (var s2 = 0; s2 < stores.length; s2++) {
      try {
        for (var i = 0; i < stores[s2].length; i++) {
          var key = stores[s2].key(i) || '';
          if (!/token|auth/i.test(key)) continue;
          var value = stores[s2].getItem(key);
          if (!value) continue;
          try {
            var parsed = JSON.parse(value);
            if (parsed && typeof parsed === 'object') {
              var candidate = parsed.access_token || parsed.token || parsed['synjones-auth'];
              if (candidate) {
                var parsedToken = clean(candidate);
                if (looksToken(parsedToken)) return parsedToken;
              }
            }
          } catch (e) {}
          var stored = clean(value);
          if (looksToken(stored)) return stored;
        }
      } catch (e) {}
    }
    return '';
  }
  function check() {
    try {
      if (window.location.hostname.indexOf('hghxyx.hbeu.edu.cn') === -1) return;
      var href = window.location.href;
      var path = window.location.pathname || '';
      if (
        path.indexOf('/berserker-auth/cas/login') === 0 ||
        path.indexOf('/berserker-auth/cas/callback') === 0
      ) return;
      var token = tokenFromUrl(href);
      if (!token && path.indexOf('/plat') === 0) token = tokenFromStorage();
      if (token && token !== lastPosted && post('hgt-hbeu-token:' + token)) {
        lastPosted = token;
      }
    } catch (e) {}
  }
  try {
    var originalPush = history.pushState;
    history.pushState = function () {
      originalPush.apply(history, arguments);
      setTimeout(check, 40);
    };
    var originalReplace = history.replaceState;
    history.replaceState = function () {
      originalReplace.apply(history, arguments);
      setTimeout(check, 40);
    };
  } catch (e) {}
  try {
    var originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      originalSetItem.apply(this, arguments);
      try {
        if (/token|auth/i.test(String(key))) setTimeout(check, 30);
      } catch (e) {}
    };
  } catch (e) {}
  setInterval(check, 500);
  window.addEventListener('load', check);
  document.addEventListener('DOMContentLoaded', check);
  setTimeout(check, 80);
})();true;`
}
