/* 온라인 대전 통신층.
   Supabase(PostgREST)에 fetch만으로 붙는다. SDK 없음.
   규칙(rules.js)은 서버가 모른다: 서버는 "방 / 자리 / 행동 기록(actions)"만 저장하고,
   각 클라이언트가 같은 씨앗(seed)과 같은 행동 기록을 같은 순서로 재생해서 같은 판을 만든다.
   다른 서버로 바꾸려면 이 파일의 api()/rest 호출부만 갈아끼우면 된다. */
(function () {
  'use strict';
  var CFG = window.NETCFG || {};
  var URL = (CFG.url || '').replace(/\/+$/, ''), KEY = CFG.key || '';
  try { var ov = JSON.parse(localStorage.getItem('dicepunk_netcfg') || 'null'); if (ov && ov.url && ov.key) { URL = ov.url.replace(/\/+$/, ''); KEY = ov.key; } } catch (e) {}

  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function pid() {
    var p = null; try { p = localStorage.getItem('dicepunk_pid'); } catch (e) {}
    if (!p) { p = ''; for (var i = 0; i < 16; i++) p += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; try { localStorage.setItem('dicepunk_pid', p); } catch (e) {} }
    return p;
  }
  function newCode() { var c = ''; for (var i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function cleanCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  var status = 'ok', onStatus = null;
  function setStatus(s) { if (s !== status) { status = s; if (onStatus) onStatus(s); } }

  // REST 한 번 호출. 실패(네트워크)는 throw, HTTP 오류는 {ok:false, status} 로 돌려준다.
  async function rest(method, path, body, extra) {
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 10000);
    try {
      var h = { apikey: KEY, 'Content-Type': 'application/json' };
      if (extra) for (var k in extra) h[k] = extra[k];
      var r = await fetch(URL + '/rest/v1/' + path, { method: method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal });
      var txt = await r.text(), data = null;
      if (txt) { try { data = JSON.parse(txt); } catch (e) { data = txt; } }
      setStatus('ok');
      return { ok: r.ok, status: r.status, data: data };
    } catch (e) { setStatus('offline'); throw e; }
    finally { clearTimeout(tm); }
  }
  async function restRetry(method, path, body, extra, tries) {
    for (var i = 0; ; i++) {
      try { return await rest(method, path, body, extra); }
      catch (e) { if (i + 1 >= (tries || 6)) throw e; await sleep(Math.min(4000, 400 * (i + 1))); }
    }
  }
  function q(s) { return encodeURIComponent(s); }

  // ───────── 방 ─────────
  async function createRoom(name, config) {
    for (var t = 0; t < 8; t++) {
      var code = newCode();
      var r = await restRetry('POST', 'rooms', { code: code, host: pid(), status: 'lobby', config: config || {} }, { Prefer: 'return=minimal' });
      if (r.ok) {
        var s = await claimSeat(code, name, 0);
        return { code: code, seat: s };
      }
      if (r.status !== 409) throw new Error('방을 만들 수 없어요 (' + r.status + ')');
    }
    throw new Error('방 코드를 만들지 못했어요. 다시 시도해 주세요');
  }
  async function getRoom(code) {
    var r = await restRetry('GET', 'rooms?code=eq.' + q(code) + '&select=*');
    if (!r.ok) throw new Error('방을 읽지 못했어요 (' + r.status + ')');
    return (r.data && r.data[0]) || null;
  }
  async function getSeats(code) {
    var r = await restRetry('GET', 'seats?room=eq.' + q(code) + '&order=seat.asc&select=*');
    if (!r.ok) throw new Error('자리를 읽지 못했어요 (' + r.status + ')');
    return r.data || [];
  }
  // 빈 자리 하나를 잡는다. 이미 내 자리가 있으면 그대로 돌려준다.
  async function claimSeat(code, name, prefer) {
    var seats = await getSeats(code), me = pid();
    for (var i = 0; i < seats.length; i++) if (seats[i].player === me) return seats[i].seat;
    for (var s = (prefer || 0); s < 4; s++) {
      var r = await restRetry('POST', 'seats', { room: code, seat: s, player: me, name: name }, { Prefer: 'return=minimal' });
      if (r.ok) return s;
      if (r.status !== 409) throw new Error('자리를 잡을 수 없어요 (' + r.status + ')');
    }
    throw new Error('방이 가득 찼어요');
  }
  async function joinRoom(code, name) {
    code = cleanCode(code);
    var room = await getRoom(code);
    if (!room) throw new Error('그런 방이 없어요. 코드를 다시 확인해 주세요');
    var seats = await getSeats(code), me = pid(), mine = null;
    seats.forEach(function (s) { if (s.player === me) mine = s.seat; });
    if (room.status !== 'lobby' && mine === null) throw new Error('이미 시작한 방이에요');
    var seat = mine !== null ? mine : await claimSeat(code, name, 0);
    return { code: code, seat: seat, room: room };
  }
  async function leaveSeat(code, seat) { try { await rest('DELETE', 'seats?room=eq.' + q(code) + '&seat=eq.' + seat); } catch (e) {} }
  async function patchRoom(code, patch) {
    var r = await restRetry('PATCH', 'rooms?code=eq.' + q(code), patch, { Prefer: 'return=minimal' });
    if (!r.ok) throw new Error('방 설정을 저장하지 못했어요 (' + r.status + ')');
  }
  async function putSeat(code, seat, patch) {
    var r = await restRetry('PATCH', 'seats?room=eq.' + q(code) + '&seat=eq.' + seat, patch, { Prefer: 'return=minimal' });
    if (!r.ok) throw new Error('자리 정보를 저장하지 못했어요 (' + r.status + ')');
  }
  async function clearParties(code) { await restRetry('PATCH', 'seats?room=eq.' + q(code), { party: null }, { Prefer: 'return=minimal' }); }
  async function deleteRoom(code) { try { await rest('DELETE', 'rooms?code=eq.' + q(code)); } catch (e) {} }

  // ───────── 행동 기록 ─────────
  // log: 서버와 같은 순서의 행동 목록. rc: 읽은 곳(화면에 반영한 곳).
  var L = { code: null, log: [], rc: 0, timer: null, waiters: [], sendQ: Promise.resolve(), fatal: null, fast: false };
  function openLog(code) {
    closeLog();
    L = { code: code, log: [], rc: 0, timer: null, waiters: [], sendQ: Promise.resolve(), fatal: null, fast: false, busyPoll: false };
    pollLoop(L);
  }
  function closeLog() { if (L.timer) clearTimeout(L.timer); L.closed = true; L.waiters.forEach(function (w) { w.reject(new Error('closed')); }); L.waiters = []; L = { code: null, log: [], rc: 0, timer: null, waiters: [], sendQ: Promise.resolve(), fatal: null, closed: true }; }
  async function pollOnce(me) {
    var r = await rest('GET', 'actions?room=eq.' + q(me.code) + '&idx=gte.' + me.log.length + '&order=idx.asc&select=idx,seat,data');
    if (me.closed || !r.ok || !Array.isArray(r.data)) return;
    for (var i = 0; i < r.data.length; i++) {
      var a = r.data[i];
      if (a.idx === me.log.length) me.log.push({ idx: a.idx, seat: a.seat, d: a.data });
    }
    flush(me);
  }
  function flush(me) {
    for (var i = me.waiters.length - 1; i >= 0; i--) {
      var w = me.waiters[i];
      if (me.log.length > w.at) { me.waiters.splice(i, 1); w.resolve(); }
    }
  }
  function pollLoop(me) {
    if (me.closed) return;
    me.timer = setTimeout(async function () {
      if (me.closed) return;
      try { await pollOnce(me); } catch (e) { /* 다음 주기에 다시 */ }
      pollLoop(me);
    }, me.waiters.length ? 450 : 1500);
  }
  // log[at] 이 생길 때까지 기다린다
  function waitFor(at) {
    var me = L;
    if (me.log.length > at) return Promise.resolve();
    return new Promise(function (resolve, reject) { me.waiters.push({ at: at, resolve: resolve, reject: reject }); if (me.timer) { clearTimeout(me.timer); pollLoop(me); } });
  }
  // 읽을 곳의 다음 기록을 받는다 (없으면 올 때까지 기다린다)
  async function next() {
    var me = L;
    await waitFor(me.rc);
    if (me !== L) throw new Error('closed');
    return me.log[me.rc++];
  }
  // ms 안에 다음 기록이 오면 꺼내고, 안 오면 null (기다리다 멈춘 자리를 알아채는 용도)
  async function nextWithin(ms) {
    var me = L, end = Date.now() + ms;
    for (;;) {
      if (me !== L || me.closed) throw new Error('closed');
      if (me.log.length > me.rc) return me.log[me.rc++];
      var left = end - Date.now(); if (left <= 0) return null;
      await new Promise(function (res) {
        var w = { at: me.rc, resolve: res, reject: res };
        me.waiters.push(w);
        setTimeout(function () { var i = me.waiters.indexOf(w); if (i >= 0) { me.waiters.splice(i, 1); res(); } }, Math.min(left, 1000));
        if (me.timer) { clearTimeout(me.timer); pollLoop(me); }
      });
    }
  }
  function unread() { return L.log.length - L.rc; }
  // 아직 안 읽은 기록이 있으면 모두 꺼낸다 (기다리지 않음)
  async function drain() {
    var me = L;
    try { await pollOnce(me); } catch (e) {}
    var out = me.log.slice(me.rc); me.rc = me.log.length; return out;
  }
  // 내 행동 올리기. 내 차례에 이전 기록을 다 읽은 상태에서만 부른다(읽는 곳 = 쓰는 곳).
  function post(seat, d) {
    var me = L, idx = me.log.length;
    me.log.push({ idx: idx, seat: seat, d: d }); if (me.rc === idx) me.rc = idx + 1;
    me.sendQ = me.sendQ.then(async function () {
      for (var t = 0; t < 40; t++) {
        if (me.closed) return;
        try {
          var r = await rest('POST', 'actions', { room: me.code, idx: idx, seat: seat, data: d }, { Prefer: 'return=minimal' });
          if (r.ok) return;
          if (r.status === 409) {                         // 같은 번호가 이미 있다: 내 재전송이 먼저 닿았는지 확인
            var c = await rest('GET', 'actions?room=eq.' + q(me.code) + '&idx=eq.' + idx + '&select=seat,data');
            if (c.ok && c.data && c.data[0] && c.data[0].seat === seat && JSON.stringify(c.data[0].data) === JSON.stringify(d)) return;
            me.fatal = '다른 기기와 기록이 어긋났어요 (번호 ' + idx + '). 방을 나갔다가 다시 들어와 주세요'; if (L.onFatal) L.onFatal(me.fatal); return;
          }
          if (r.status >= 400 && r.status < 500) { me.fatal = '기록을 올리지 못했어요 (' + r.status + ')'; if (L.onFatal) L.onFatal(me.fatal); return; }
        } catch (e) { /* 네트워크: 재시도 */ }
        await sleep(Math.min(3000, 300 * (t + 1)));
      }
      me.fatal = '서버에 연결할 수 없어요'; if (L.onFatal) L.onFatal(me.fatal);
    });
    return idx;
  }
  // 모든 전송이 끝날 때까지 기다린다
  function flushSent() { return L.sendQ; }


  // ───────── 채팅 (별도 표 chat: 행동 기록과 섞지 않는다) ─────────
  var C = { code: null, last: 0, timer: null, cb: null, closed: true, seen: {}, fast: false };
  function chatOpen(code, cb) {
    if (C.code === code && !C.closed) { C.cb = cb; return; }
    chatClose(); C = { code: code, last: 0, timer: null, cb: cb, closed: false, seen: {}, fast: false };
    chatLoop(C);
  }
  function chatClose() { if (C.timer) clearTimeout(C.timer); C.closed = true; C.code = null; }
  async function chatPoll(me) {
    var r = await rest('GET', 'chat?room=eq.' + q(me.code) + '&id=gt.' + me.last + '&order=id.asc&limit=100&select=id,seat,name,text');
    if (me.closed || !r.ok || !Array.isArray(r.data)) return;
    r.data.forEach(function (m) { if (m.id > me.last) me.last = m.id; if (!me.seen[m.id]) { me.seen[m.id] = true; if (me.cb) me.cb(m, false); } });
  }
  function chatLoop(me) {
    if (me.closed) return;
    me.timer = setTimeout(async function () { if (me.closed) return; try { await chatPoll(me); } catch (e) {} chatLoop(me); }, me.fast ? 700 : 1500);
    if (!me.started) { me.started = true; clearTimeout(me.timer); chatPoll(me).catch(function () {}).then(function () { chatLoop(me); }); }
  }
  function chatFast(on) { C.fast = !!on; }
  async function chatSend(seat, name, text) {
    var me = C; if (me.closed) throw new Error('채팅에 연결되지 않았어요');
    var r = await restRetry('POST', 'chat', { room: me.code, seat: seat, name: name, text: String(text).slice(0, 200) }, { Prefer: 'return=representation' }, 3);
    if (!r.ok) throw new Error('보내지 못했어요 (' + r.status + ')');
    var m = r.data && r.data[0]; if (m && !me.seen[m.id]) { me.seen[m.id] = true; if (m.id > me.last) me.last = m.id; if (me.cb) me.cb(m, true); }
  }

  window.Net = {
    ready: function () { return !!(URL && KEY); },
    pid: pid, cleanCode: cleanCode,
    createRoom: createRoom, joinRoom: joinRoom, getRoom: getRoom, getSeats: getSeats, leaveSeat: leaveSeat, patchRoom: patchRoom, putSeat: putSeat, clearParties: clearParties, deleteRoom: deleteRoom,
    chatOpen: chatOpen, chatClose: chatClose, chatSend: chatSend, chatFast: chatFast, chatCode: function () { return C.closed ? null : C.code; },
    openLog: openLog, closeLog: closeLog, next: next, nextWithin: nextWithin, unread: unread, drain: drain, post: post, flushSent: flushSent,
    log: function () { return L.log; }, rc: function (v) { if (v !== undefined) L.rc = v; return L.rc; },
    setOnFatal: function (f) { L.onFatal = f; }, fatal: function () { return L.fatal; },
    onStatus: function (f) { onStatus = f; }, status: function () { return status; },
    sleep: sleep
  };
})();
