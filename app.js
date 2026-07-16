(function () {
  'use strict';

  var BACKEND = (window.APP_CONFIG || {}).BACKEND_URL;
  var INSPECTOR_KEY = 'sohwagi_inspector';
  var QUEUE_KEY = 'sohwagi_queue';
  var GATE_KEY = 'sohwagi_gate';
  var GATE_PASSWORD = String((window.APP_CONFIG || {}).GATE_PASSWORD || '2277');

  function $(s) { return document.querySelector(s); }
  function render(html) { $('#app').innerHTML = html; }
  function uuid() { try { return crypto.randomUUID(); } catch (e) { return 'r' + Date.now() + Math.random().toString(36).slice(2); } }
  function nowIso() { return new Date().toISOString(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------- 오프라인 큐 ----------
  function getQueue() { try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch (e) { return []; } }
  function setQueue(q) { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); renderBadge(); }
  function enqueue(item) { var q = getQueue(); q.push(item); setQueue(q); }
  function renderBadge() {
    var n = getQueue().length, b = $('#badge');
    if (n > 0) { b.textContent = '⏳ 미전송 ' + n + '건 — 신호가 잡히면 자동 전송됩니다'; b.classList.remove('hidden'); }
    else b.classList.add('hidden');
  }
  var flushing = false;
  async function flushQueue() {
    if (flushing) return;
    var q = getQueue(); if (!q.length) return;
    flushing = true;
    var remain = [];
    for (var i = 0; i < q.length; i++) {
      try { await jsonp({ action: 'record', qr: q[i].qr, inspector: q[i].inspector, req: q[i].req, ts: q[i].ts }); }
      catch (e) { remain.push(q[i]); }
    }
    setQueue(remain);
    flushing = false;
  }

  // ---------- JSONP (CORS 우회) ----------
  function jsonp(params, timeoutMs) {
    timeoutMs = timeoutMs || 12000;
    return new Promise(function (resolve, reject) {
      var cb = 'cb_' + Math.random().toString(36).slice(2);
      var s = document.createElement('script');
      var done = false;
      function cleanup() { try { delete window[cb]; } catch (e) { window[cb] = undefined; } if (s.parentNode) s.parentNode.removeChild(s); }
      var timer = setTimeout(function () { if (done) return; done = true; cleanup(); reject(new Error('timeout')); }, timeoutMs);
      window[cb] = function (data) { if (done) return; done = true; clearTimeout(timer); cleanup(); resolve(data); };
      var qs = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
      s.src = BACKEND + '?' + qs + '&callback=' + cb;
      s.onerror = function () { if (done) return; done = true; clearTimeout(timer); cleanup(); reject(new Error('network')); };
      document.head.appendChild(s);
    });
  }

  // ---------- 화면 ----------
  function screenMessage(icon, title, sub, cls, actionsHtml) {
    render('<div class="card ' + (cls || '') + '">' +
      '<div class="big-icon">' + icon + '</div>' +
      '<div class="title">' + esc(title) + '</div>' +
      (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') +
      (actionsHtml || '') +
    '</div>');
  }
  function scanAgain() { return '<div class="sub" style="margin-top:14px">다음 소화기의 QR을 스캔하세요</div>'; }
  function backHome() { return '<button class="btn-text" onclick="location.href=\'./\'">처음으로</button>'; }

  var _inspectors = null;
  async function loadInspectors() {
    if (_inspectors) return _inspectors;
    try { var r = await jsonp({ action: 'inspectors' }); if (r && r.ok) { _inspectors = r.inspectors; } } catch (e) {}
    return _inspectors;
  }

  function screenPicker(id) {
    var list = _inspectors || [];
    var btns = list.map(function (n) { return '<button class="pick" data-n="' + esc(n) + '">' + esc(n) + '</button>'; }).join('');
    render('<div class="card">' +
      '<div class="title">점검자를 선택하세요</div>' +
      '<div class="sub">이 폰에 저장되어 다음부터는 안 물어봐요</div>' +
      '<div class="grid">' + (btns || '<div class="sub">명단을 불러올 수 없어요. 인터넷 연결 후 새로고침하세요.</div>') + '</div>' +
    '</div>');
    Array.prototype.forEach.call(document.querySelectorAll('.pick'), function (b) {
      b.addEventListener('click', function () {
        localStorage.setItem(INSPECTOR_KEY, b.getAttribute('data-n'));
        showConfirm(id);
      });
    });
  }

  async function ensurePickerThen(id) {
    screenMessage('🧯', '명단 불러오는 중…', '', '');
    await loadInspectors();
    screenPicker(id);
  }

  async function showConfirm(id) {
    var name = localStorage.getItem(INSPECTOR_KEY);
    if (!name) { ensurePickerThen(id); return; }

    screenMessage('🧯', '위치 확인 중…', '', '');
    var locText = '', kind = '';
    try {
      var r = await jsonp({ action: 'loc', id: id });
      if (r && r.ok) {
        kind = r['설비구분'] || '';
        if (kind === '소화전') {
          // 소화전 관리번호(H-xxx)만으로는 위치를 알 수 없어 건물/층/위치를 조합해 표시
          var place = [String(r['건물'] || '').trim(), String(r['층'] || '').trim()].filter(Boolean).join(' ');
          locText = [place, String(r['위치'] || '').trim()].filter(Boolean).join(' / ');
          if (r['관리번호']) locText += (locText ? ' · ' : '') + r['관리번호'];
        } else {
          locText = r['관리번호'] || r['위치'] || '';
        }
      }
      else { screenMessage('⚠️', '등록되지 않은 코드', '이 QR은 대장에 없습니다', 'err', backHome()); return; }
    } catch (e) { locText = ''; } // 오프라인이어도 확정은 가능(기록은 큐로)

    var icon = kind === '소화전' ? '🚰' : '🧯';
    render('<div class="card">' +
      '<div class="big-icon">' + icon + '</div>' +
      (kind ? '<div class="sub">' + esc(kind) + ' 점검</div>' : '') +
      '<div class="loc">' + (locText ? esc(locText) : '(오프라인 — 위치 확인 불가)') + '</div>' +
      '<div class="who">점검자: <b>' + esc(name) + '</b> <a href="#" id="change">바꾸기</a></div>' +
      '<button id="confirm" class="btn-confirm">✅ 점검 확정</button>' +
    '</div>');
    $('#confirm').addEventListener('click', function () { doRecord(id, name); });
    $('#change').addEventListener('click', function (e) { e.preventDefault(); localStorage.removeItem(INSPECTOR_KEY); ensurePickerThen(id); });
  }

  async function doRecord(id, name) {
    var req = uuid(), ts = nowIso();
    screenMessage('⏳', '기록 중…', '', '');
    try {
      var r = await jsonp({ action: 'record', qr: id, inspector: name, req: req, ts: ts });
      showResult(r, id, name);
    } catch (e) {
      enqueue({ qr: id, inspector: name, req: req, ts: ts });
      screenMessage('⏳', '전송 대기', '신호가 약해 임시 저장했어요. 신호가 잡히면 자동 전송됩니다.', 'queued', backHome());
    }
  }

  function showResult(r, id, name) {
    if (!r || !r.ok) {
      screenMessage('⚠️', (r && r.msg) || '기록할 수 없습니다', '', 'err', backHome());
      return;
    }
    if (r.status === 'duplicate') {
      screenMessage('☑️', '이미 점검됨', (r['위치'] || '') + (r['직전시각'] ? (' · ' + r['직전시각']) : ''), 'dup', backHome());
      return;
    }
    if (r.status === 'voided') {
      screenMessage('↩️', '점검 취소됨', r['위치'] || '', 'dup', backHome());
      return;
    }
    // recorded
    screenMessage('✅', '점검 완료',
      (r['위치'] || '') + ' · ' + (r['점검자'] || name) + (r['시각'] ? (' · ' + r['시각']) : ''),
      'ok', '<button id="undo" class="btn-text">방금 점검 취소</button>' + scanAgain());
    var u = $('#undo'); if (u) u.addEventListener('click', function () { doVoid(id, name); });
  }

  async function doVoid(id, name) {
    screenMessage('⏳', '취소 중…', '', '');
    try { var r = await jsonp({ action: 'record', op: 'void', qr: id, inspector: name, req: uuid(), ts: nowIso() }); showResult(r, id, name); }
    catch (e) { screenMessage('⚠️', '취소 실패', '신호를 확인하세요', 'err', backHome()); }
  }

  function screenFallback() {
    render('<div class="card">' +
      '<div class="title">QR이 안 읽히나요?</div>' +
      '<div class="sub">라벨에 적힌 코드(예: K7M2P9QR)를 입력하세요</div>' +
      '<input id="manual" class="input" placeholder="코드 입력" autocapitalize="characters" autocomplete="off" spellcheck="false">' +
      '<button id="go" class="btn-confirm">확인</button>' +
    '</div>');
    $('#go').addEventListener('click', function () {
      var v = ($('#manual').value || '').trim().toUpperCase();
      if (v) location.search = '?id=' + encodeURIComponent(v);
    });
  }

  // ---------- 비밀번호 게이트 ----------
  // 공개 장소 소화기의 QR 을 아무나 찍어 점검 데이터를 보내는 것을 막는 1차 잠금.
  // 한 번 통과하면 이 브라우저에는 다시 묻지 않는다(localStorage).
  function screenGate(onPass) {
    render('<div class="card">' +
      '<div class="big-icon">🔒</div>' +
      '<div class="title">점검 시작</div>' +
      '<div class="sub">비밀번호를 입력하세요</div>' +
      '<input id="gate" class="input" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="••••">' +
      '<button id="gate-go" class="btn-confirm">확인</button>' +
      '<div id="gate-err" class="sub" style="color:#c62828;margin-top:12px"></div>' +
    '</div>');
    var input = $('#gate');
    function submit() {
      if ((input.value || '').trim() === GATE_PASSWORD) { onPass(); }
      else { $('#gate-err').textContent = '비밀번호가 올바르지 않습니다'; input.value = ''; input.focus(); }
    }
    $('#gate-go').addEventListener('click', submit);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    input.focus();
  }

  // ---------- main ----------
  function runApp() {
    renderBadge();
    flushQueue();
    if (!BACKEND || BACKEND.indexOf('script.google.com') < 0) {
      screenMessage('⚙️', '설정 필요', 'config.js 의 BACKEND_URL 을 확인하세요', 'err');
      return;
    }
    var id = new URLSearchParams(location.search).get('id');
    if (!id) { screenFallback(); return; }
    showConfirm(id);
  }

  function main() {
    if (localStorage.getItem(GATE_KEY) === '1') { runApp(); return; }
    screenGate(function () { localStorage.setItem(GATE_KEY, '1'); runApp(); });
  }

  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') flushQueue(); });
  window.addEventListener('online', flushQueue);
  if ('serviceWorker' in navigator) { navigator.serviceWorker.register('./sw.js').catch(function () {}); }

  main();
})();
