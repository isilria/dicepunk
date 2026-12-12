import sys, json, random
from playwright.sync_api import sync_playwright
N = int(sys.argv[1]) if len(sys.argv) > 1 else 60
AIS = int(sys.argv[2]) if len(sys.argv) > 2 else 0
MAP = int(sys.argv[3]) if len(sys.argv) > 3 else 2
RECON = int(sys.argv[4]) if len(sys.argv) > 4 else 0
import os
RWHO = int(os.environ.get('RWHO','1')); RWAIT = int(os.environ.get('RWAIT','800'))   # 이 롤 수에서 B가 접속을 끊었다가 다시 들어온다
CFG = json.dumps({'url': 'http://127.0.0.1:8790', 'key': 'x'})
STATE_JS = "(function(){var s=window.__dbg.S; if(!s) return null; return JSON.stringify({t:s.turn,w:s.winner,tc:s.turnCount,p:s.players.map(function(p){return [p.hp,p.stacks.map(function(k){return [k.id,k.pos,k.heroes.join(',')]}),p.cards,p.credits]})});})()"
AUTO_JS = """(function(rnd){
  var d=window.__dbg, b=d.board, q=function(id){return document.getElementById(id)};
  if (b && b.fork) { b.pickFork(rnd<0.5?0:1); return 'fork'; }
  var g=q('gangPop'); if (g && g.classList.contains('show')) { var p=q('gpPass'); if(p){p.click(); return 'gang';} }
  var a=q('askBox'); if (a && a.classList.contains('show')) { (rnd<0.5?q('askYes'):q('askNo')).click(); return 'ask'; }
  var bt=document.querySelector('#battle .bbtn.on'); if (bt) { bt.click(); return 'battle'; }
  return '';
})"""
def log(*a): print(*a, flush=True)
with sync_playwright() as p:
    br = p.chromium.launch()
    ctxs = []; pages = []; errs = [[], []]
    def mk(i, ctx=None):
        if ctx is None:
            ctx = br.new_context(viewport={'width': 1280, 'height': 720})
            ctx.add_init_script("localStorage.getItem('dicepunk_netcfg')||localStorage.setItem('dicepunk_netcfg', %s);" % json.dumps(CFG))
            ctxs.append(ctx)
        pg = ctx.new_page(); pg.on('pageerror', lambda e, i=i: errs[i].append(str(e)))
        pg.on('console', lambda m, i=i: errs[i].append('console:' + m.text) if m.type == 'error' and '409' not in m.text else None)
        pg.goto('http://localhost:8765/index.html#debug'); return pg
    A = mk(0); B = mk(1); pages = [A, B]
    A.wait_for_timeout(2500)
    A.click('#mnMulti'); A.fill('#olName', '가'); A.click('#olCreate'); A.wait_for_timeout(1500)
    code = A.inner_text('#lbCode').strip(); log('code', code)
    B.click('#mnMulti'); B.fill('#olName', '나'); B.fill('#olCode', code); B.click('#olJoin'); B.wait_for_timeout(1500)
    if AIS:
        A.locator('#lbAi button').nth(AIS).click(); A.wait_for_timeout(2500)
    A.locator('#lbMap button').nth(MAP).click(); A.wait_for_timeout(2500)
    for pg in pages:
        pg.click('#lbPick'); pg.wait_for_timeout(600); pg.click('#btnRandom'); pg.wait_for_timeout(300); pg.click('#btnStart'); pg.wait_for_timeout(1800)
    A.wait_for_timeout(1800)
    log('lobby A msg:', A.inner_text('#lbMsg'), '| B msg:', B.inner_text('#lbMsg'), '| start disabled:', A.evaluate("document.getElementById('lbStart').disabled"))
    A.click('#lbStart'); A.wait_for_timeout(7000)
    log('A OL', A.evaluate("window.__dbg.OL && window.__dbg.OL.me"), 'B OL', B.evaluate("window.__dbg.OL && window.__dbg.OL.me"))
    for pg in pages:
        pg.click('#btnSpeed'); pg.click('#btnSpeed')
    rng = random.Random(7); rolls = 0; asks = 0; reconned = False; winner = None
    for it in range(N * 60):
        for pg in pages:
            r = pg.evaluate(AUTO_JS + "(%f)" % rng.random())
            if r: asks += 1
        for pg in pages:
            ok = pg.evaluate("(function(){var b=document.getElementById('btnRoll');return !b.disabled && !document.getElementById('askBox').classList.contains('show')})()")
            if ok:
                pg.click('#btnRoll'); rolls += 1; break
        sa = A.evaluate(STATE_JS)
        if sa and json.loads(sa)['w'] is not None: winner = json.loads(sa)['w']; log('winner', winner); break
        if RECON and not reconned and rolls >= RECON:
            reconned = True
            A.wait_for_timeout(RWAIT)
            log('--- 접속 끊고 재접속: 자리', RWHO, '(roll', rolls, ')')
            old = pages[RWHO]; old.close(); npg = mk(RWHO, ctxs[RWHO]); pages[RWHO] = npg
            if RWHO == 0: A = npg
            else: B = npg
            npg.wait_for_timeout(2000); npg.click('#mnMulti'); npg.wait_for_timeout(400); npg.click('#olResume'); npg.wait_for_timeout(8000); npg.click('#btnSpeed'); npg.click('#btnSpeed')
            log('resumed state:', npg.evaluate(STATE_JS)[:120])
        if rolls >= N: break
        A.wait_for_timeout(250)
    for _ in range(40):
        A.wait_for_timeout(1500); sa = A.evaluate(STATE_JS); sb = B.evaluate(STATE_JS)
        if sa == sb: break
    log('rolls', rolls, 'asks', asks); log('A', sa[:200]); log('B', sb[:200]); log('SAME' if sa == sb else 'DIFFERENT')
    log('errsA', errs[0][:5]); log('errsB', errs[1][:5])
    A.screenshot(path='/tmp/ol_A.png'); B.screenshot(path='/tmp/ol_B.png')
    br.close()
