/* 데이터 정의: 영웅 / 몹 / 맵. 규칙(rules.js)과 화면(render.js)이 함께 읽는다.
   숫자는 전부 프로토용 임의값이라 플레이 테스트로 조정할 것. */
(function (G) {
  'use strict';

  var CFG = {
    START_SPLIT: true,     // 처음에는 영웅 셋이 각자 말로 출발한다 (false면 한 말 묶음)
    ASK_MERGE: true,       // 내 말끼리 만나면 합류할지 묻는다 (AI는 자동 합류)
    HP_ON: false,          // 원작처럼 HP 없이(후퇴·귀환만). true로 두면 예전 HP 규칙
    HP_MAX: 12,
    HP_RESPAWN: 8,         // HP가 0이 되면 시작점으로 귀환해서 이 값으로 회복
    ROUT_DIFF: 7,          // 원작: 판정 차이가 이 값 이상이면 진 쪽은 시작점으로 귀환
    PUSH_CAP: 6,           // 전투 패배 시 최대 밀려나는 칸 수
    SUPPLY_HEAL: 4, TREASURE_HEAL: 6, TREASURE_BUFF: 3, ABILITY_CD: 4, FIX_VAL: 14, GS_ATK: 12, GS_DEF: 9, HAND_MAX: 5, START_CARDS: 3, PIGEON_TURNS: 5, WING_RANGE: 12, RING_MAX_ITEM: 3, TIDE_TRIES: 3, RANDOM_TILES: true, DOUBLE_BONUS: 2, TRAP_TURNS: 6, PASS_FIGHT: false, PASS_CONT: false, RING_MAX: 1, COUNTER_BACK: 3, CURSE_TURNS: 2, ROLLBACK_TURNS: 6, TRUCE_TURNS: 2, COORD_RANGE: 4, JET_MIN: 3, JET_MAX: 12, CHARGE_ATK: 0, VEHICLE_ON: true, VEHICLE_TURNS: 3, TELE_CD: 14, OPEN_MAPS: ['seoul', 'tokyo', 'singapore', 'newyork', 'prague'], TIME_ON: false, TIME_ATTR: false, TIME_TURNS: 14, TIME_PERIOD: 3, TIME_PHASES: ['morning', 'dusk', 'night'], MORNING_MOVE: 1, DUSK_ATK: 1, NIGHT_TELE_MINUS: 1, FLAG_SKIP: 1, BUDGETS: [20, 25, 30], BUDGET_DEFAULT: 25, MAX_HIGH: 2, HIGH_COST: 9, DEF_GUARD: 0.5, INT_MUL: 1.5, TRAP_SKIP: 2, STALL_CREDIT: 2, GANG_TURNS: 3, GANG_SNIPE: 2, GANG_MOVE: 2, GANG_TURRET_BACK: 2, SUPPLY_CARD_CHANCE: 0.5,
    DRUM_BUFF: 2,
    NET_ATK_SUP: 4,        // 넷러너가 지원일 때 공격 보조에 더해지는 값
    DECK_SUP: 0,           // 덱커가 지원일 때 공격·방어 보조 양쪽에 더해지는 값
    PARCEL_STEPS: 3,
    CLIFF_BACK: 10,
    ATTR_BONUS: 2, TB_MOVE: 1, TB_ATK: 1, TB_INT: 4, TB_DEF: 4,         // 속성 깃발 효과 크기
    TURN_CAP: 400          // 시뮬레이션 무한루프 방지
  };

  // 속성: 원작 「주사위의 잔영」과 같은 5종. 코드 이름은 그대로 두고 화면 이름만 원작식으로 쓴다.
  //  mu = 소드(SWORD, 공격) · chaek = 컵(CUP, 지력) · seong = 완드(WAND, 방어) · pung = 디스크(DISK, 이동) · none = 논(NONE)
  //  맵 속성(깃발 칸)이 X일 때: X 영웅은 자기 역할 +2, 대립 속성 영웅은 -2 (소드↔컵, 완드↔디스크)
  var ATTRS = {
    mu:    { sym: '■', name: '소드', color: '#c0392b' },
    seong: { sym: '▲', name: '완드', color: '#2e6fb7' },
    pung:  { sym: '◆', name: '디스크', color: '#d98a1f' },
    chaek: { sym: '●', name: '컵', color: '#5b6fc0' },
    none:  { sym: '◇', name: '논', color: '#8a8f9a' }     // 속성 보정이 없는 영웅
  };



  // stats: move 이동(1=6면체 1개, 2=4면체 2개) / atk 공격 / def 방어 / int 지력 (주사위 개수 또는 보조값)
  // ⚠ 아래 영웅 이름은 임시(가칭)입니다. 최종 이름이 정해지면 name만 바꾸면 됩니다. (tier: 밸류어블/노멀/베이직 체스맨, fac: 솔로/기업/스프롤)
  // ⚠ 아래 영웅 이름은 임시(가칭)입니다. 최종 이름이 정해지면 name만 바꾸면 됩니다. (tier: 밸류어블/노멀/베이직 체스맨, fac: 솔로/기업/스프롤)
  var ALL_HEROES = [
    { id: 'chungmu', name: '해무', attr: 'chaek', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 2, atk: 1, def: 2, int: 5 } },
    { id: 'jingbi', name: '막심', attr: 'chaek', tier: '노멀 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 3, int: 4 } },
    { id: 'hongui', name: '진홍', attr: 'pung', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 1, atk: 3, def: 2, int: 1 } },
    { id: 'jilpung', name: '섬광', attr: 'mu', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 1, atk: 4, def: 2, int: 1 } },
    { id: 'haengju', name: '포트', attr: 'seong', tier: '밸류어블 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 4, int: 2 } },
    { id: 'jinju', name: '파라솔', attr: 'seong', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 4, int: 2 } },
    { id: 'jedok', name: '금가희', attr: 'pung', tier: '노멀 체스맨', fac: '덱커', stats: { move: 2, atk: 2, def: 3, int: 2 } },
    { id: 'gwisin', name: '오니', attr: 'none', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 1, atk: 4, def: 3, int: 1 } },
    { id: 'gwiseok', name: '아이언 버팔로', attr: 'mu', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 1, atk: 4, def: 1, int: 1 } },
    { id: 'sugun', name: '보라매', attr: 'mu', tier: '노멀 체스맨', fac: '덱커', stats: { move: 2, atk: 2, def: 3, int: 2 } },
    { id: 'assassin', name: '소율', attr: 'pung', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 2, atk: 4, def: 1, int: 1 } },
    { id: 'mage', name: '세영', attr: 'chaek', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 1, atk: 2, def: 2, int: 5 } },
    { id: 'support', name: '채림', attr: 'seong', tier: '밸류어블 체스맨', fac: '덱커', stats: { move: 2, atk: 2, def: 3, int: 3 } },
    { id: 'seosan', name: '노선', attr: 'chaek', tier: '노멀 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 2, int: 4 } },
    { id: 'hanum', name: '통덕형', attr: 'chaek', tier: '노멀 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 2, int: 4 } },
    { id: 'bukgwan', name: '북풍', attr: 'mu', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 1, atk: 3, def: 2, int: 1 } },
    { id: 'jungbong', name: '칠백', attr: 'mu', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 1, atk: 3, def: 2, int: 1 } },
    { id: 'gihyeo', name: '청량', attr: 'mu', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 1, atk: 3, def: 2, int: 1 } },
    { id: 'jongin', name: '최방패', attr: 'seong', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 4, int: 2 } },
    { id: 'ganbe', name: '군사', attr: 'chaek', tier: '노멀 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 2, int: 4 } },
    { id: 'sudodan', name: '용역깡패', attr: 'none', tier: '베이직 체스맨', fac: '피지컬', stats: { move: 1, atk: 2, def: 1, int: 1 } },
    { id: 'runner', name: '배달꾼', attr: 'none', tier: '베이직 체스맨', fac: '덱커', stats: { move: 2, atk: 1, def: 2, int: 2 } },
    { id: 'ghostproc', name: '고스트', attr: 'none', tier: '베이직 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 2, int: 4 } },
    { id: 'f_brawler', name: '미르', attr: 'mu', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 1, atk: 4, def: 2, int: 1 } },
    { id: 'f_racer', name: '하린', attr: 'pung', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 2, atk: 3, def: 1, int: 1 } },
    { id: 'f_blade', name: '설', attr: 'none', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 1, atk: 4, def: 2, int: 1 } },
    { id: 'f_gunner', name: '나비', attr: 'chaek', tier: '노멀 체스맨', fac: '피지컬', stats: { move: 2, atk: 3, def: 2, int: 1 } },
    { id: 'f_hacker', name: '루나', attr: 'chaek', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 2, int: 5 } },
    { id: 'f_idol', name: '아리', attr: 'pung', tier: '노멀 체스맨', fac: '넷러너', stats: { move: 2, atk: 1, def: 2, int: 4 } },
    { id: 'f_oracle', name: '은하', attr: 'seong', tier: '노멀 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 2, int: 4 } },
    { id: 'f_doll', name: '유리', attr: 'none', tier: '노멀 체스맨', fac: '넷러너', stats: { move: 1, atk: 1, def: 2, int: 4 } },
    { id: 'd_medic', name: '서희', attr: 'seong', tier: '밸류어블 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 3, int: 2 } },
    { id: 'd_guard', name: '다온', attr: 'seong', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 4, int: 2 } },
    { id: 'd_mech', name: '도아', attr: 'none', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 3, int: 3 } },
    { id: 'pomi', name: '구라딘', attr: 'mu', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 2, atk: 4, def: 3, int: 1 } },     // 원작 살라딘2: 소드 / 이동2 공격4 방어3 지력1 / 순간이동
    { id: 'pomi3', name: '구라모드', attr: 'pung', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 1, atk: 3, def: 2, int: 3 } },     // 원작 루칼드 베라모드: 디스크 / 이동1 공격3 방어2 지력3 / 이동 A
    { id: 'pomi2', name: '구라자드', attr: 'chaek', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 2, atk: 1, def: 2, int: 5 } },     // 원작 셰라자드: 컵 / 이동2 공격1 방어2 지력5 / 팀지력+
    { id: 'pomi4', name: '구파랑', attr: 'chaek', tier: '밸류어블 체스맨', fac: '덱커', stats: { move: 1, atk: 3, def: 3, int: 2 } },     // 원작 기파랑: 컵 / 지력 A / 167
    { id: 'pomi5', name: '꾸리스티앙', attr: 'mu', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 2, atk: 3, def: 3, int: 2 } },     // 원작 크리스티앙: 소드 / FreeWarp / 187
    { id: 'pomi6', name: '구미안', attr: 'chaek', tier: '밸류어블 체스맨', fac: '덱커', stats: { move: 2, atk: 2, def: 4, int: 3 } },     // 원작 팬텀데미안: 컵 / Peace / 205
    { id: 'pomi7', name: '구몬트', attr: 'seong', tier: '밸류어블 체스맨', fac: '덱커', stats: { move: 1, atk: 3, def: 4, int: 2 } },     // 원작 버몬트: 완드 / Keeper / 181
    { id: 'pomi8', name: '꾸가면', attr: 'seong', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 1, atk: 4, def: 3, int: 2 } },     // 원작 철가면: 완드 / Destroy / 182
    { id: 'pomi9', name: '꾸지슈카', attr: 'mu', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 2, atk: 2, def: 3, int: 1 } },     // 원작 얀 지슈카: 소드 / 공격 A / 151
    { id: 'pomi10', name: '꾸태자', attr: 'none', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 2, atk: 5, def: 3, int: 2 } },     // 원작 흑태자: 논 / GS / 221
    { id: 'pomi11', name: '꾸안', attr: 'pung', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 1, atk: 3, def: 3, int: 1 } },     // 원작 죠안: 디스크 / 이동 A / 150
    { id: 'pomi12', name: '꾸슈레이', attr: 'mu', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 2, atk: 3, def: 2, int: 1 } },     // 원작 아슈레이: 소드 / 공격 A / 150
    { id: 'pomi13', name: '꾸이델룬', attr: 'mu', tier: '밸류어블 체스맨', fac: '넷러너', stats: { move: 2, atk: 4, def: 2, int: 3 } },     // 원작 하이델룬: 소드 / ExWarp / 205
    { id: 'pomi14', name: '꾸블라', attr: 'seong', tier: '밸류어블 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 3, int: 3 } },     // 원작 엠블라: 완드 / 방어 A / 164
    { id: 'pomi15', name: '솔져', attr: 'none', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 1, int: 1 } },
    { id: 'pomi16', name: '위저드', attr: 'none', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 1, int: 2 } },
    { id: 'pomi17', name: '무슬림', attr: 'none', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 1, int: 2 } },
    { id: 'pomi18', name: '제국나이트', attr: 'none', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 2, int: 1 } },
    { id: 'pomi19', name: '나이트', attr: 'none', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 1, int: 1 } },
    { id: 'pomi20', name: '꾸에네', attr: 'chaek', tier: '노멀 체스맨', fac: '덱커', stats: { move: 2, atk: 1, def: 1, int: 2 } },
    { id: 'pomi21', name: '꾸시엔', attr: 'chaek', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 2, int: 3 } },
    { id: 'pomi22', name: '꾸이트 호크', attr: 'chaek', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 1, def: 1, int: 3 } },
    { id: 'pomi23', name: '꾸이사', attr: 'pung', tier: '노멀 체스맨', fac: '덱커', stats: { move: 2, atk: 1, def: 1, int: 1 } },
    { id: 'pomi24', name: '발라', attr: 'pung', tier: '노멀 체스맨', fac: '덱커', stats: { move: 2, atk: 2, def: 3, int: 1 } },
    { id: 'pomi25', name: '꾸르자나', attr: 'mu', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 3, def: 2, int: 1 } },
    { id: 'pomi26', name: '꾸디', attr: 'mu', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 3, def: 2, int: 1 } },
    { id: 'pomi27', name: '란 꾸로승', attr: 'mu', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 3, def: 2, int: 1 } },
    { id: 'pomi28', name: '루꾸랜서드', attr: 'seong', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 2, int: 1 } },
    { id: 'pomi29', name: '꾸엔', attr: 'seong', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 3, int: 1 } },
    { id: 'pomi30', name: '꾸리아', attr: 'seong', tier: '노멀 체스맨', fac: '덱커', stats: { move: 1, atk: 2, def: 3, int: 2 } },
    { id: 'pomi31', name: '꾸리스티앙2', attr: 'mu', tier: '밸류어블 체스맨', fac: '피지컬', stats: { move: 2, atk: 3, def: 2, int: 3 } },     // 임시 수치(미확정)
    { id: 'd_bar', name: '수아', attr: 'pung', tier: '노멀 체스맨', fac: '덱커', stats: { move: 2, atk: 2, def: 3, int: 3 } },
  ];
  var TYPES = {
    '피지컬': { short: '공격 전문', desc: '공격 3~4, 방어 1~2, 지원 1. 공격 자리에서 가장 강한 유리대포형이에요. 능력은 전투 주사위(주사위 추가, 판정 +, 돌격) 위주.' },
    '넷러너': { short: '지원 전문', desc: '지원 4~5, 공격 1, 방어 1~2. 지원(2번) 자리에 두면 공격 보조가 +3 더 붙어요. 직접 싸우는 힘은 약해요. 능력은 상대 깎기, 판정 2회, 누적 위주.' },
    '덱커':   { short: '방어 전문', desc: '방어 3~4, 공격 1~2, 지원 2~3. 방어 자리에서 가장 단단해요. 능력은 후퇴 줄이기, 방어 강화, 이동 위주.' }
  };
  var HERO_BY_ID = {};
  // 구 시리즈(id가 pomi로 시작)만 출전. 기존 캐릭터는 ARCHIVED_HEROES에 보관(에셋·능력·코스트·소개도 그대로 남아 있음). CFG.GU_ONLY=false 로 되돌리면 전원 복귀.
  var GU_ONLY = true;
  var HEROES = ALL_HEROES.filter(function (h) { return !GU_ONLY || /^pomi/.test(h.id); });
  var ARCHIVED_HEROES = ALL_HEROES.filter(function (h) { return HEROES.indexOf(h) < 0; });
  HEROES.forEach(function (h) { HERO_BY_ID[h.id] = h; });

  // v0.38 포인트 드래프트: 영웅마다 비용이 있고, 한 판 편성은 예산 안에서 자유롭게 고른다 (밸런스 시뮬레이션으로 산출)
  var COST = {"chungmu":6,"jingbi":9,"hongui":11,"jilpung":8,"haengju":7,"jinju":4,"jedok":8,"gwisin":10,"gwiseok":8,"sugun":8,"assassin":10,"mage":9,"support":5,"seosan":7,"hanum":8,"bukgwan":6,"jungbong":5,"gihyeo":8,"jongin":5,"ganbe":7,"sudodan":4,"runner":6,"ghostproc":3,"f_brawler":8,"f_racer":9,"f_blade":7,"f_gunner":8,"f_hacker":6,"f_idol":8,"f_oracle":6,"f_doll":7,"d_medic":5,"d_guard":6,"d_mech":6,"d_bar":7,"pomi":11,"pomi3":9,"pomi2":6,"pomi4":6,"pomi5":6,"pomi6":8,"pomi7":8,"pomi8":8,"pomi9":5,"pomi10":13,"pomi11":9,"pomi12":8,"pomi13":13,"pomi14":5,"pomi15":3,"pomi16":3,"pomi17":4,"pomi18":4,"pomi19":4,"pomi20":4,"pomi21":4,"pomi22":3,"pomi23":9,"pomi24":10,"pomi25":5,"pomi26":5,"pomi27":5,"pomi28":4,"pomi29":4,"pomi30":6,"pomi31":8};
  HEROES.forEach(function (h) {
    h.cost = COST[h.id] || 6;
    if (h.tier !== '밸류어블 체스맨') h.tier = '노멀 체스맨';      // 등급은 원작처럼 밸류어블/노멀 두 가지만(영웅 데이터에 직접 적는다)
  });

  // 영웅 고유 능력 (파티에 있으면 내 차례에 한 번 쓸 수 있고, 쓰면 CFG.ABILITY_CD 턴 뒤에 다시 쓴다)
  // fx.k: guard(다음 전투에서 지면 후퇴 -n칸) / atkDie(공격 주사위 +n개) / bonus(다음 판정 +n) / moveAdv(이동 2회) / adv(판정 2회) / move(이동 +n칸) / heal(HP +n) / foe(상대 합계 -n)
    var ABILITIES = {
    chungmu: { name: '파도 편대', short: '지력 +4 (1턴)', desc: '1턴간 지력 능력치 +4', fx: { k: 'buffInt', n: 4, t: 1, cd: 5 } },
    jingbi: { name: '기록 학습', short: '지력 +3 (2턴)', desc: '2턴간 지력 능력치 +3', fx: { k: 'buffInt', n: 3, t: 2, cd: 4 } },
    hongui: { name: '점화 돌진', short: '팀 이동 주사위 +1 (2턴)', desc: '2턴간 팀 전체 이동 주사위 1개 추가', fx: { k: 'moveDie', n: 1, t: 2, cd: 4 } },
    jilpung: { name: '일섬 오버클럭', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    haengju: { name: '옥상 요새', short: '방어 주사위 +2', desc: '다음 상대 차례까지 방어 주사위 2개 추가', fx: { k: 'dieD', n: 2, t: 2, cd: 5 } },
    jinju: { name: '접이식 방벽', short: '방어 주사위 +1 (2턴)', desc: '방어 주사위 1개 추가 (한 턴 더 유지)', fx: { k: 'dieD', n: 1, t: 3, cd: 4 } },
    jedok: { name: '드론 편대', short: '팀 이동 주사위 +1 (2턴)', desc: '2턴간 팀 전체 이동 주사위 1개 추가', fx: { k: 'moveDie', n: 1, t: 2, cd: 4 } },
    gwisin: { name: '광폭 개방', short: 'Destroy', desc: '2턴간 공격할 때 눈 합이 14로 고정', fx: { k: 'fixA', n: 1, t: 2, cd: 6 } },
    gwiseok: { name: '버팔로 돌진', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    sugun: { name: '자유 항로 순항', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    assassin: { name: '그림자 일격', short: '팀 이동 주사위 +2', desc: '1턴간 팀 전체 이동 주사위 2개 추가', fx: { k: 'moveDie', n: 2, t: 1, cd: 5 } },
    mage: { name: '연산 마법진', short: '지력 +4 (1턴)', desc: '1턴간 지력 능력치 +4', fx: { k: 'buffInt', n: 4, t: 1, cd: 5 } },
    support: { name: '응원 드론', short: '방어 주사위 +2', desc: '다음 상대 차례까지 방어 주사위 2개 추가', fx: { k: 'dieD', n: 2, t: 2, cd: 5 } },
    seosan: { name: '신경 공명 유지', short: '지력 +3 (2턴)', desc: '2턴간 지력 능력치 +3', fx: { k: 'buffInt', n: 3, t: 2, cd: 4 } },
    hanum: { name: '번역 엔진 가속', short: '지력 +3 (2턴)', desc: '2턴간 지력 능력치 +3', fx: { k: 'buffInt', n: 3, t: 2, cd: 4 } },
    bukgwan: { name: '한파 일격', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    jungbong: { name: '충격 흡수 타격', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    gihyeo: { name: '정권 돌파', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    jongin: { name: '방패 벽 확장', short: '방어 주사위 +1 (2턴)', desc: '방어 주사위 1개 추가 (한 턴 더 유지)', fx: { k: 'dieD', n: 1, t: 3, cd: 4 } },
    ganbe: { name: '전술 도표 상시 전개', short: '지력 +3 (2턴)', desc: '2턴간 지력 능력치 +3', fx: { k: 'buffInt', n: 3, t: 2, cd: 4 } },
    sudodan: { name: '곤봉 내려치기', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    runner: { name: '지름길 배달', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    ghostproc: { name: '유령 이동', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    f_brawler: { name: '의수 과부하', short: '공격 주사위 +2', desc: '1턴간 공격 주사위 2개 추가', fx: { k: 'dieA', n: 2, t: 1, cd: 5 } },
    f_racer: { name: '인라인 부스트', short: '팀 이동 주사위 +1 (2턴)', desc: '2턴간 팀 전체 이동 주사위 1개 추가', fx: { k: 'moveDie', n: 1, t: 2, cd: 4 } },
    f_blade: { name: '이도 거합', short: 'GS', desc: '공격 눈 합 최소 12(2턴), 방어 눈 합 최소 9(1턴)', fx: { k: 'gs', n: 1, t: 3, cd: 7 } },
    f_gunner: { name: '쌍권총 연사 모드', short: '지력 +3 (2턴)', desc: '2턴간 지력 능력치 +3', fx: { k: 'buffInt', n: 3, t: 2, cd: 4 } },
    f_hacker: { name: '시스템 해킹', short: '지력 +4 (1턴)', desc: '1턴간 지력 능력치 +4', fx: { k: 'buffInt', n: 4, t: 1, cd: 5 } },
    f_idol: { name: '팬덤 성장', short: '팀 이동 주사위 +1 (2턴)', desc: '2턴간 팀 전체 이동 주사위 1개 추가', fx: { k: 'moveDie', n: 1, t: 2, cd: 4 } },
    f_oracle: { name: '예지 누적', short: '방어 주사위 +1 (2턴)', desc: '방어 주사위 1개 추가 (한 턴 더 유지)', fx: { k: 'dieD', n: 1, t: 3, cd: 4 } },
    f_doll: { name: '시스템 오류', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    d_medic: { name: '응급 치료', short: '방어 주사위 +2', desc: '다음 상대 차례까지 방어 주사위 2개 추가', fx: { k: 'dieD', n: 2, t: 2, cd: 5 } },
    d_guard: { name: '육각 방벽 증설', short: '방어 주사위 +1 (2턴)', desc: '방어 주사위 1개 추가 (한 턴 더 유지)', fx: { k: 'dieD', n: 1, t: 3, cd: 4 } },
    d_mech: { name: '긴급 수리', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    pomi: { name: '순간이동', short: '순간이동', desc: '앞쪽 랜덤 칸으로 워프. 쓴 뒤로 이 말의 공격·방어 주사위 -1개(게임 끝까지)', fx: { k: 'tele', n: 0 } },
    pomi3: { name: '질주 보조', short: '팀 이동 주사위 +2', desc: '1턴간 팀 전체 이동 주사위 2개 추가', fx: { k: 'moveDie', n: 2, t: 1, cd: 5 } },
    pomi2: { name: '팀 지력 증폭', short: '팀지력+', desc: '2턴간 팀원 전체 지력 +3', fx: { k: 'buffInt', n: 3, t: 2, cd: 5 } },
    pomi4: { name: '지력 증폭', short: '지력 +4 (1턴)', desc: '1턴간 지력 능력치 +4', fx: { k: 'buffInt', n: 4, t: 1, cd: 5 } },
    pomi5: { name: '자유 워프', short: 'FreeWarp', desc: '이번 이동을 4칸으로 확정', fx: { k: 'free', n: 4, cd: 5 } },
    pomi6: { name: '평화 협정', short: 'Peace', desc: '비둘기를 날려 모두의 전투를 멈춘다(휴전)', fx: { k: 'peace', n: 0, cd: 8 } },
    pomi7: { name: '수호 태세', short: 'Keeper', desc: '3턴간 방어 최종값 +3 (타일 지키기)', fx: { k: 'buffDef', n: 3, t: 4, cd: 5 } },
    pomi8: { name: '파쇄 일격', short: 'Destroy', desc: '2턴간 공격할 때 눈 합이 14로 고정', fx: { k: 'fixA', n: 1, t: 2, cd: 6 } },
    pomi9: { name: '공격 증폭', short: '공격 주사위 +2', desc: '1턴간 공격 주사위 2개 추가', fx: { k: 'dieA', n: 2, t: 1, cd: 5 } },
    pomi10: { name: '그랜드 슬램', short: 'GS', desc: '공격 눈 합 최소 12(2턴), 방어 눈 합 최소 9(1턴)', fx: { k: 'gs', n: 1, t: 3, cd: 7 } },
    pomi11: { name: '질주 보조', short: '팀 이동 주사위 +2', desc: '1턴간 팀 전체 이동 주사위 2개 추가', fx: { k: 'moveDie', n: 2, t: 1, cd: 5 } },
    pomi12: { name: '공격 증폭', short: '공격 주사위 +2', desc: '1턴간 공격 주사위 2개 추가', fx: { k: 'dieA', n: 2, t: 1, cd: 5 } },
    pomi13: { name: '확장 워프', short: 'ExWarp', desc: '이번 이동을 6칸으로 확정', fx: { k: 'free', n: 6, cd: 6 } },
    pomi14: { name: '방어 증폭', short: '방어 주사위 +2', desc: '다음 상대 차례까지 방어 주사위 2개 추가', fx: { k: 'dieD', n: 2, t: 2, cd: 5 } },
    pomi15: { name: '보급 질주', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    pomi16: { name: '보급 질주', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    pomi17: { name: '보급 질주', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    pomi18: { name: '보급 질주', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    pomi19: { name: '보급 질주', short: '팀 이동 +4 (1턴)', desc: '1턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 1, cd: 3 } },
    pomi20: { name: '집중', short: '지력 +2 (3턴)', desc: '3턴간 지력 능력치 +2', fx: { k: 'buffInt', n: 2, t: 3, cd: 4 } },
    pomi21: { name: '깊은 집중', short: '지력 +3 (2턴)', desc: '2턴간 지력 능력치 +3', fx: { k: 'buffInt', n: 3, t: 2, cd: 4 } },
    pomi22: { name: '집중', short: '지력 +2 (3턴)', desc: '3턴간 지력 능력치 +2', fx: { k: 'buffInt', n: 2, t: 3, cd: 4 } },
    pomi23: { name: '질주', short: '팀 이동 +4 (3턴)', desc: '3턴간 팀 전체 이동 최종값 +4', fx: { k: 'moveBuff', n: 4, t: 3, cd: 4 } },
    pomi24: { name: '연속 질주', short: '팀 이동 주사위 +1 (2턴)', desc: '2턴간 팀 전체 이동 주사위 1개 추가', fx: { k: 'moveDie', n: 1, t: 2, cd: 4 } },
    pomi25: { name: '연격', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    pomi26: { name: '연격', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    pomi27: { name: '연격', short: '공격 주사위 +1 (2턴)', desc: '2턴간 공격 주사위 1개 추가', fx: { k: 'dieA', n: 1, t: 2, cd: 4 } },
    pomi28: { name: '수비 태세', short: '방어 +4 (3턴)', desc: '3턴간 방어 최종값 +4 (한 턴 더 유지)', fx: { k: 'buffDef', n: 4, t: 4, cd: 4 } },
    pomi29: { name: '굳건한 방어', short: '방어 주사위 +1 (2턴)', desc: '방어 주사위 1개 추가 (한 턴 더 유지)', fx: { k: 'dieD', n: 1, t: 3, cd: 4 } },
    pomi30: { name: '굳건한 방어', short: '방어 주사위 +1 (2턴)', desc: '방어 주사위 1개 추가 (한 턴 더 유지)', fx: { k: 'dieD', n: 1, t: 3, cd: 4 } },
    pomi31: { name: '자유 워프', short: 'ExWarp', desc: '이번 이동을 6칸으로 확정', fx: { k: 'free', n: 6, cd: 6 } },     // 임시
    d_bar: { name: '칵테일 투척', short: '팀 이동 주사위 +1 (2턴)', desc: '2턴간 팀 전체 이동 주사위 1개 추가', fx: { k: 'moveDie', n: 1, t: 2, cd: 4 } },
    guigapho: { name: '장갑 돌진', short: '공격 +1개', desc: '다음 공격 때 주사위가 1개 더 굴러간다', fx: { k: 'atkDie', n: 1 } },
    samyeong: { name: '금강 일격', short: '공격 +1개', desc: '다음 공격 때 주사위가 1개 더 굴러간다', fx: { k: 'atkDie', n: 1 } },
    tangeum: { name: '레이저 돌격', short: '공격 +1개', desc: '다음 공격 때 주사위가 1개 더 굴러간다', fx: { k: 'atkDie', n: 1 } },
    sangseung: { name: '단일 관통', short: '판정 +3', desc: '다음 전투 판정(공격이든 방어든) 합계 +3', fx: { k: 'bonus', n: 3 } },
    dongnae: { name: '신호 차단', short: '상대 -3', desc: '다음 전투 상대 합계 -3', fx: { k: 'foe', n: 3 } },
    hyegyeong: { name: '염주 침투', short: '상대 -3', desc: '다음 전투 상대 합계 -3', fx: { k: 'foe', n: 3 } },
    heukjeon: { name: '추적 지름길', short: '이동 +3칸', desc: '이번 이동 +3칸', fx: { k: 'move', n: 3 } },
    seogun: { name: '전장 장악', short: '판정 +3', desc: '다음 전투 판정(공격이든 방어든) 합계 +3', fx: { k: 'bonus', n: 3 } },
    uiwon: { name: '응급 방호', short: '후퇴 -3', desc: '다음 전투에서 지면 후퇴가 3칸 줄어든다', fx: { k: 'guard', n: 3 } },
    baeksa: { name: '협상 라인', short: '상대 -2', desc: '다음 전투 상대 합계 -2', fx: { k: 'foe', n: 2 } },
    sunbyeon: { name: '선제 일격', short: '공격 +1개', desc: '다음 공격 때 주사위가 1개 더 굴러간다', fx: { k: 'atkDie', n: 1 } },
    gyenam: { name: '헬멧 박치기', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    gyeongeung: { name: '어깨 부딪기', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    busan: { name: '선봉 방어', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    geonjae: { name: '통신 중계', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    jonghu: { name: '맞방어', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    hwangjin: { name: '돌파 방어', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    seunghun: { name: '선발 돌진', short: '공격 +1개', desc: '다음 공격 때 주사위가 1개 더 굴러간다', fx: { k: 'atkDie', n: 1 } },
    yujeong: { name: '대형 방패', short: '상대 -2', desc: '다음 전투 상대 합계 -2', fx: { k: 'foe', n: 2 } },
    mitsu: { name: '병참 최적화', short: '후퇴 -2', desc: '다음 전투에서 지면 후퇴가 2칸 줄어든다', fx: { k: 'guard', n: 2 } },
    tada: { name: '균형 타격', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    kotaro: { name: '그림자 일격', short: '공격 +1개', desc: '다음 공격 때 주사위가 1개 더 굴러간다', fx: { k: 'atkDie', n: 1 } },
    mune: { name: '정석 일도', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    mago: { name: '연속 사격', short: '판정 2회', desc: '다음 전투 판정을 두 번 굴려 높은 쪽을 쓴다', fx: { k: 'adv', n: 0 } },
    yoshi: { name: '갈고리 걸기', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    nabe: { name: '기본 방어', short: '판정 +2', desc: '다음 전투 판정(공격이든 방어든) 합계 +2', fx: { k: 'bonus', n: 2 } },
    uiyongdae: { name: '쇠파이프 휘두르기', short: '판정 +1', desc: '다음 전투 판정(공격이든 방어든) 합계 +1', fx: { k: 'bonus', n: 1 } },
    gyeongbidae: { name: '전기 창 찌르기', short: '판정 +1', desc: '다음 전투 판정(공격이든 방어든) 합계 +1', fx: { k: 'bonus', n: 1 } },
    massproduced: { name: '일제 사격', short: '공격 +1개', desc: '다음 공격 때 주사위가 1개 더 굴러간다', fx: { k: 'atkDie', n: 1 } }
  };
  // 아이템 카드 (손패 최대 CFG.HAND_MAX장, 내 차례 주사위를 굴리기 전에 쓴다)
  var CARDS = {
    charm:  { name: '여신의 신발',   desc: '3턴간 이동 주사위 1개 추가' },
    ration: { name: '어빌리티 +50%',   desc: '내 능력 재사용 대기 2턴 단축' },
    powder: { name: '어빌리티 +25%',   desc: '내 능력 재사용 대기 1턴 단축' },
    shield: { name: '어빌리티 -25%',   desc: '상대 능력 재사용 대기 1턴 증가' },
    trap:   { name: '왕폭탄',       desc: '이번 이동이 끝난 칸에 폭탄 설치(6턴). 걸린 상대 파티는 시작지점으로' },
    reroll: { name: '발키리의 창',     desc: '전투가 시작될 때 쓰면 상대 주사위 개수의 절반(내림)을 복사해 내 주사위에 더한다' },
    twin:   { name: '지혜의 반지',  desc: '게임이 끝날 때까지 전투 판정 합계 +1 (최대 3장)' },
    jet:    { name: '날개', desc: '앞쪽 1~12칸 중 원하는 칸으로 이동' },
    coord:  { name: '4칸 전후진', desc: '앞뒤 1~4칸 중 원하는 칸으로 이동' },
    odd:    { name: '홀수 저주', desc: '2턴간 상대 주사위 눈 합이 홀수면 상대 마지막 주사위 파괴' },
    even:   { name: '짝수 저주', desc: '2턴간 상대 주사위 눈 합이 짝수면 상대 마지막 주사위 파괴' },
    rollback: { name: '오리발', desc: '6턴 안에 전투에서 지면 그 전투를 무효로 하고 한 번 더 붙는다' },
    swap:   { name: '체인지', desc: '다음 전투에서 지고 있으면 양측 최종 값을 맞바꾼다' },
    counter: { name: '어빌리티 -50%', desc: '상대 능력 재사용 대기 2턴 증가' },
    format: { name: '아마게돈', desc: '내 차례부터 3턴(상대는 2턴) 모든 말의 지력 외 능력치 반감' },
    truce:  { name: '비둘기',  desc: '5턴간 말끼리의 전투가 없다(몹 전투는 그대로)' },
    selfdestruct: { name: '자폭', desc: '말끼리 전투가 시작될 때 쓰면 둘 다 시작점으로 돌아간다(전투 없음)' },
    atkdie: { name: '공격주사위', desc: '다음 공격 때 주사위 1개 추가' },
    defdie: { name: '방어주사위', desc: '다음 방어 때 주사위 1개 추가' }
  };
  var CARD_IDS = ['charm', 'ration', 'powder', 'shield', 'reroll', 'trap', 'twin', 'jet', 'coord', 'odd', 'even', 'rollback', 'swap', 'counter', 'format', 'truce', 'selfdestruct'];
  // 카드 판매가(크레딧). 갱단 거점 칸에서만 팔 수 있다.
  var SELL = { charm: 3, ration: 2, powder: 3, shield: 3, reroll: 4, trap: 4, twin: 4, jet: 3, coord: 4, odd: 4, even: 4, rollback: 4, swap: 5, counter: 4, format: 5, truce: 5, selfdestruct: 5, atkdie: 3, defdie: 3 };
  // 갱단: 거점 칸에 멈춰 크레딧을 내고 고용한다. 고용 후 상대 차례 3번 동안 활동하고 사라진다. (한 번에 한 팀만)
  // 순서가 곧 tile_hex_gang 시트의 프레임 순서(0 용역 / 1 저격 / 2 포탑 / 3 암살)
  var GANG_IDS = ['yongyeok', 'sniper', 'turret', 'assassin'];
  var GANGS = {
    yongyeok: { name: '용역깡패',     price: 3, short: '상대 이동 -2', desc: '3턴간 상대 이동 -2칸 (최소 1칸)' },
    sniper:   { name: '저격수',       price: 4, short: '상대 판정 -2', desc: '3턴간 상대의 모든 전투 합계 -2' },
    turret:   { name: '포탑 업자',    price: 5, short: '거점에 포탑', desc: '3턴간 거점에 포탑. 지나가거나 멈춘 상대 말은 2칸 뒤로' },
    assassin: { name: '사이버 암살단', price: 7, short: '선두 말 제압', desc: '3턴간 상대 차례마다 선두 말이 한 턴 쉼' }
  };

  // 몹: dice = 방어 주사위 수, bonus = 고정 가산, hpLoss = 플레이어가 질 때 입는 피해
  var DESC = {
    "guigapho": "사람이 아닌 해상 장갑 드론. 소품: 돔 위 안테나, 측면 포구",
    "samyeong": "삭발한 승려형 전신 군용 외골격. 소품: 염주 케이블, 합장한 손",
    "pomi4": "흰 포메라니안 검객. 소품: 붉은 스카프",
    "pomi5": "흰 코트에 붉은 스카프, 쌍권총을 찬 포메라니안",
    "pomi6": "긴 검은 머리와 십자가, 검은 검을 든 포메라니안",
    "pomi7": "금발 단발에 레이피어를 든 흰 제복의 포메라니안",
    "pomi8": "금빛 깃털 가면과 긴 검은 머리의 포메라니안",
    "pomi9": "붉은 빛이 도는 포니테일, 분홍 빛 검을 휘두르는 포메라니안",
    "pomi10": "뿔 투구와 검은 갑옷, 대검을 든 포메라니안",
    "pomi11": "붉은 드레스에 금빛 검, 주황 곱슬머리 포메라니안",
    "pomi12": "은발에 긴 코트, 어두운 쌍검을 든 포메라니안",
    "pomi13": "갈색 머리에 붕대 코트, 쌍권총을 든 포메라니안",
    "pomi14": "안경에 흰 가운, 갈색 원피스의 포메라니안 박사",
    "pomi15": "녹색 군복에 소총을 멘 은발의 포메라니안 병사",
    "pomi16": "회색 모자와 망토의 수습 마법사 포메라니안",
    "pomi17": "보랏빛 머리에 허리띠를 두른 포메라니안 여행자",
    "pomi18": "보라색 제복에 장검을 든 은발의 포메라니안 기사",
    "pomi19": "푸른 갑옷에 검을 든 분홍 머리의 포메라니안 기사",
    "pomi20": "하늘색 단발에 빛나는 단검을 든 포메라니안",
    "pomi21": "노랑 머리에 녹색 브릿지, 형광 물총을 든 포메라니안",
    "pomi22": "갈색 머리에 셔츠와 넥타이, 황금 지팡이를 든 포메라니안",
    "pomi23": "흰 리본에 검은 생머리, 빨간 망치를 든 포메라니안",
    "pomi24": "회색 복면과 머리띠의 닌자 포메라니안",
    "pomi25": "묶은 금발에 보랏빛 쌍검을 든 포메라니안",
    "pomi26": "메이드 머리띠에 갈색 쌍갈래, 커다란 검을 멘 포메라니안",
    "pomi27": "검은 단발에 흰 옷, 허리에 검을 찬 포메라니안",
    "pomi28": "안경을 쓴 은발의 팔짱 낀 포메라니안 창병",
    "pomi29": "쌍둥이 올림머리에 중국풍 드레스, 쌍봉을 든 포메라니안",
    "pomi30": "검은 망토에 주황 옷, 팔짱 낀 포메라니안 마법사",
    "pomi31": "갈색 단발에 흰 터틀넥, 쌍권총을 든 포메라니안",
    "pomi2": "검은 긴 머리에 흰 원피스를 입은 포메라니안 이야기꾼. 소품: 검은 스카프, 손목 붕대",
    "pomi3": "긴 은발의 흰 포메라니안 해커. 소품: 보랏빛 데이터 꼬리, 보라 네온 장식",
    "pomi": "가지 모양 검을 멘 흰 포메라니안 용병. 소품: 형광 연두 목도리, 나뭇가지 검",
    "chungmu": "제독 코트풍 중갑. 소품: 지휘봉 형 데이터 로드",
    "jingbi": "마르고 키 큰 학자형. 소품: 떠 있는 홀로 책",
    "hongui": "붉은 롱코트(외골격 일체형), 두건과 고글. 소품: 단검형 칼 / 짧은 소형 총",
    "tangeum": "하체가 한 쌍의 궤도(탱크 트랙)로 된 바이크형 반인반기. 소품: 레이저 랜스",
    "jilpung": "젊은 의용군 검객. 소품: 블레이드 팔(고주파 푸른 광선 테두리)",
    "sangseung": "단 하나의 임플란트(왼팔 군용 암)만 쓰는 미니멀리스트. 소품: 군용 암(창 형태로 변형)",
    "haengju": "거대한 복합 장갑 외골격. 소품: 방호 패널(어깨), 홀로 깃발",
    "jinju": "등에 접이식 방벽 발생기(우산살처럼 펼쳐지는 패널 6장). 소품: 방벽 패널, 서버 안경",
    "dongnae": "관복풍 장갑 코트 위에 위상 방벽 마름모 패널. 소품: 방벽 마름모 패널",
    "jedok": "대륙 컨소시엄 장교복(금색+흰색 군용 규격). 소품: 드론 편대(주변 부유)",
    "gwisin": "전신 군용 풀바디 개조. 소품: 양손 대형 군용 암",
    "hyegyeong": "승복 차림의 협상가. 소품: 염주 케이블",
    "heukjeon": "어두운 전술 하체(무릎 유압 관절), 어깨에 정찰 모듈. 소품: 정찰 모듈",
    "gwiseok": "양팔이 육중한 근접 군용 암. 소품: 중량 군용 암",
    "sugun": "부력 모듈이 달린 해상 부츠, 신호 교란기 안테나, 짧은 망토. 소품: 교란기, 단검형 칼",
    "seogun": "제어탑처럼 큰 어깨 장갑, 얼굴 반을 가린 방패 마스크. 소품: 대형 방어 시스템(어깨)",
    "uiwon": "의료 가방(홀로 십자 표시)과 머리에 스캔 바이저. 소품: 의료 가방",
    "baeksa": "날씬한 몸. 소품: 통신 안테나",
    "f_brawler": "키 큰 격투가. 은회색 포니테일, 붉은 라인의 기계 의수, 붕대 감은 손",
    "f_racer": "인라인 스케이트를 탄 레이서. 보라 슈트 상체를 허리에 묶음, 헬멧",
    "f_blade": "흰 단발에 붉은 앞머리, 검은 롱코트. 소품: 고주파 대검",
    "f_gunner": "연두 트윈테일의 총잡이. 소품: 쌍권총",
    "f_hacker": "고양이 귀 후드의 해커. 소품: 홀로 키보드",
    "f_idol": "분홍 무대 의상의 아이돌. 소품: 부유 스피커 드론",
    "f_oracle": "긴 검은 머리에 VR 고글, 푸른 코트. 소품: 홀로 카드",
    "f_doll": "소녀형 안드로이드. 관절이 구체로 드러난 흰 슈트",
    "d_medic": "흰 가운의 닥터, 둥근 안경. 소품: 주사기 총, 의료 드론",
    "d_guard": "검은 정장의 보디가드. 소품: 홀로 육각 방패",
    "d_mech": "작업복을 허리에 묶은 정비공, 이마 고글. 소품: 대형 렌치, 드론",
    "d_bar": "바 조끼 차림의 바텐더, 묶은 보라 머리. 소품: 보라 셰이커",
    "seosan": "정보상 여성, 한쪽 눈 녹색 모노클. 소품: 신경 안테나 지팡이",
    "hanum": "정장 차림 통역가 여성, 녹색 고글. 소품: 태블릿",
    "sunbyeon": "정찰병. 소품: 단검",
    "gyenam": "바이크 헬멧을 쓴 의용군 기병. 소품: 소형 단창",
    "gyeongeung": "두꺼운 다리 장갑을 단 돌파수. 소품: 방패 팔",
    "bukgwan": "두터운 겨울 코트, 한쪽 팔만 표준 블레이드 암. 소품: 블레이드 암",
    "jungbong": "붉은 기계 팔의 중장비 여성. 소품: 도끼형 암",
    "gihyeo": "수련생 여성 격투가, 붉은 띠 도복. 소품: 맨주먹",
    "busan": "항구 노동자 안전모, 방호 피부 패널이 부분 노출. 소품: 방호 패널",
    "geonjae": "복합 장갑에 지원 통신 장비 백팩. 소품: 통신 백팩",
    "jongin": "네온 방패를 든 여성 경비. 소품: 육각 방패",
    "jonghu": "장갑 위에 가슴에 아버지 이름이 홀로 문신처럼 떠 있음. 소품: 방패 + 단검",
    "hwangjin": "다리와 일체형인 이동 장갑. 소품: 방패 팔",
    "seunghun": "번쩍이는 금장 갑옷, 성급한 자세로 앞서 달려 나가는 선발대. 소품: 군용 창",
    "yujeong": "대륙 파견군 금/백 군용 방호 장비. 소품: 대형 방패",
    "ganbe": "눈에 전략 홀로 렌즈. 소품: 부채형 태블릿",
    "mitsu": "단정한 정장, 서류철 모양 행정 코어 백팩. 소품: 서류철 코어",
    "tada": "균형 잡힌 이중 가속 다리, 정제된 정장. 소품: 단검",
    "kotaro": "후드를 쓴 척후. 소품: 단검",
    "mune": "균형 잡힌 군용 암, 정자세. 소품: 군용 암(검 형태)",
    "mago": "소총이 일체형으로 붙은 사격 통합 팔. 소품: 사격 통합 팔",
    "yoshi": "해적풍 두건과 갈고리형 암. 소품: 갈고리 암",
    "nabe": "양산형 장갑, 어깨에 양산 번호 마킹. 소품: 방패",
    "uiyongdae": "평상복 위에 구형 시각 보조 안경. 소품: 철 파이프",
    "sudodan": "풍선껌을 부는 여성 깡패. 소품: 스파이크 배트",
    "gyeongbidae": "도시 경비복과 헬멧. 소품: 전기 창",
    "runner": "골목 배달부. 소품: 배달 가방",
    "ghostproc": "반투명 글리치 인간 실루엣. 소품: 없음(손에서 글리치 파편)",
    "massproduced": "같은 모델의 반복. 소품: 소총 형태의 군용 창",
    "assassin": "보라 네온을 두른 단검 암살자. 긴 흑발과 보라색 눈, 검은 크롭 재킷. 소품: 네온 단검 두 자루",
    "mage": "푸른 마법진을 다루는 은발 마법사. 흰 코트에 푸른 회로 장식. 소품: 손 위의 육각 마법진",
    "support": "분홍 사이드테일의 응원 담당. 윙크와 V 사인이 트레이드마크. 소품: 토끼 모양 응원 드론 2대"
};
  var MOB_TYPES = {
    C:    { grade: 'C',  name: '임플란트 양아치', dice: 2, bonus: 0, hpLoss: 1 },
    B:    { grade: 'B',  name: '강화 경비',   dice: 3, bonus: 1, hpLoss: 2 },
    BOSS: { grade: 'S',  name: '쥐돌이', dice: 4, bonus: 3, hpLoss: 3 }
  };

  // ── 도시별 맵: window.MAPDEFS(mapdefs.js)에서 읽는다. D.useMap(도시)로 바꾸면 MAP/GOAL/PROG가 그 도시 것으로 바뀐다 ──
  // 칸 속성: nx=다음 칸(갈래 끝이면 합류 칸), blk=갈래 시작 칸 번호(본선은 -1), fk=갈림길이면 갈래 첫 칸
  var MAP = [], GOAL = 47, SECRET_START = 1e9, PROG = [], FORKS = [], CUR_MAP = '';
  // 판마다 칸 배치 섞기(로그라이크): 같은 도시라도 시드가 다르면 칸 종류의 순서가 달라진다. 6칸 묶음 안에서만 섞어 난이도 곡선(앞은 쉽고 뒤는 어려움)과 종류별 개수는 그대로 둔다.
  // 시작·골·보스·갈림길·도시 특수칸과 갈래 길(alts) 칸은 자리를 지킨다.
  function shuffledSpec(d, seed) {
    var spec = d.spec.slice();
    if (!seed || !CFG.RANDOM_TILES) return spec;
    var s = (seed >>> 0) ^ 0x9e3779b9, rnd = function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    var inAlt = {}; d.alts.forEach(function (a) { for (var i = 0; i < a.m; i++) inAlt[a.start + i] = true; });
    var fixed = function (k) { var t = spec[k].split(':')[0]; return k === 0 || k >= d.goal || inAlt[k] || t === 'start' || t === 'goal' || t === 'boss' || t === 'fork' || t === 'special'; };
    var chunk = [];
    function flush() {
      var vals = chunk.map(function (k) { return spec[k]; });
      for (var i = vals.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), x = vals[i]; vals[i] = vals[j]; vals[j] = x; }
      chunk.forEach(function (k, n) { spec[k] = vals[n]; }); chunk = [];
    }
    for (var k = 1; k < d.goal; k++) {
      if (fixed(k)) { flush(); continue; }
      chunk.push(k); if (chunk.length >= 6) flush();
    }
    flush();
    return spec;
  }
  function buildMap(id, seed) {
    var d = window.MAPDEFS[id], i;
    CUR_MAP = id; GOAL = d.goal; FORKS = d.alts;
    MAP.length = 0; PROG.length = 0;
    shuffledSpec(d, seed).forEach(function (s, k) {
      var p = s.split(':'), t = { i: k, type: p[0], nx: k + 1, blk: -1 };
      if (t.type === 'flag') t.attr = p[1];
      if (t.type === 'mob') t.mob = p[1];
      if (t.type === 'fork') t.fk = parseInt(p[1], 10);
      MAP.push(t); PROG.push(k <= GOAL ? k : 0);
    });
    d.alts.forEach(function (a) {
      for (i = 0; i < a.m; i++) {
        var t = MAP[a.start + i];
        t.blk = a.start; t.nx = i === a.m - 1 ? a.r : a.start + i + 1; t.fork = a.f;
        PROG[a.start + i] = a.f + (i + 1) * (a.r - a.f) / (a.m + 1);
      }
    });
    MAP[GOAL].nx = GOAL;
    placeGangs(id); placeSpecials(id); placeBonus(id);
  }
  // 거점 칸 4개(갱단 종류별 1개)를 본선의 빈 칸('base')에 놓는다. 도시마다 순서를 돌려 놓아 판마다 다른 맛이 나게 한다.
  var CITY_ORDER = ['seoul', 'singapore', 'tokyo', 'newyork', 'prague'];
  function placeGangs(id) {
    var rot = Math.max(0, CITY_ORDER.indexOf(id)), used = {}, order = [];
    for (var j = 0; j < 4; j++) order.push(GANG_IDS[(j + rot) % 4]);
    for (j = 0; j < 4; j++) {
      var want = Math.round(GOAL * (0.17 + 0.22 * j)), best = -1, bd = 1e9;
      for (var q = 3; q < GOAL - 2; q++) {
        var t = MAP[q];
        if ((t.type !== 'base' && t.type !== 'drum') || t.blk >= 0 || used[q] || used[q - 1] || used[q + 1]) continue;
        var near = MAP[q - 1].type === 'fork' || MAP[q + 1].type === 'fork' || MAP[q - 1].blk >= 0 || MAP[q + 1].blk >= 0;
        if (near) continue;
        var dd = Math.abs(q - want); if (dd < bd) { bd = dd; best = q; }
      }
      if (best >= 0) { MAP[best].type = 'gang'; MAP[best].gk = order[j]; used[best] = true; }
    }
  }
  // ── 도시 특수칸: 서울 포장마차 / 도쿄 환승 / 싱가포르 만조 / 뉴욕 맨홀 / 프라하 시계탑 ──
  var CITY_SPECIAL = { seoul: 'stall', tokyo: 'transfer', singapore: 'tide', newyork: 'manhole', prague: 'clock' };
  function placeSpecials(id) {
    var sk = CITY_SPECIAL[id], used = {};
    MAP.forEach(function (t) { if (t.type === 'special') { if (id === 'newyork') t.type = 'base'; else { t.sk = sk; used[t.i] = true; } } });
    function pick(want, lo, hi) {                       // want 근처의 빈 본선 칸(base/drum)을 고른다
      var best = -1, bd = 1e9;
      for (var q = Math.max(3, lo || 3); q < Math.min(GOAL - 2, hi || 1e9); q++) {
        var t = MAP[q];
        if ((t.type !== 'base' && t.type !== 'drum' && t.type !== 'event') || t.blk >= 0 || used[q] || used[q - 1] || used[q + 1]) continue;
        var nb = [MAP[q - 1], MAP[q + 1]]; if (nb.some(function (n) { return n.type === 'fork' || n.blk >= 0 || n.type === 'gang'; })) continue;
        var dd = Math.abs(q - want); if (dd < bd) { bd = dd; best = q; }
      }
      if (best >= 0) { MAP[best].type = 'special'; MAP[best].sk = sk; used[best] = true; }
      return best;
    }
    var g = function (f) { return Math.round(GOAL * f); };
    if (id === 'seoul') { pick(g(0.33)); pick(g(0.70)); }
    else if (id === 'tokyo') {
      [[0.22, 0], [0.55, 1]].forEach(function (c) {
        var a = pick(g(c[0])), b = a >= 0 ? pick(a + 8, a + 5, a + 18) : -1;
        if (a >= 0 && b >= 0) { MAP[a].pair = b; MAP[b].pair = a; MAP[a].col = MAP[b].col = c[1]; }
        else { if (a >= 0) MAP[a].type = 'base'; if (b >= 0) MAP[b].type = 'base'; }
      });
    }
    else if (id === 'singapore') { pick(g(0.31)); pick(g(0.55)); }
    else if (id === 'newyork') { [0.33, 0.41, 0.49, 0.57].forEach(function (f) { pick(g(f)); }); }
  }
  // ── 원작 타일: 클로버(다음 이동이 높게)/스페이드(낮게)/신의 축복(카드 가득)/신의 저주(카드 전부 잃음)/아레나(지나가도 싸움) ──
  // 본선의 빈 칸('base')에 도시마다 위치를 조금씩 달리해 놓는다.
  var BONUS_PLAN = [['clover', 0.16], ['arena', 0.27], ['spade', 0.36], ['bless', 0.45], ['clover', 0.56], ['arena', 0.64], ['curse', 0.73], ['spade', 0.83]];
  function placeBonus(id) {
    var rot = Math.max(0, CITY_ORDER.indexOf(id)), used = {};
    BONUS_PLAN.forEach(function (pl, k) {
      var want = Math.round(GOAL * (pl[1] + ((rot * 3 + k) % 5 - 2) * 0.008)), best = -1, bd = 1e9;
      for (var q = 3; q < GOAL - 2; q++) {
        var t = MAP[q];
        if (t.type !== 'base' || t.blk >= 0 || used[q] || used[q - 1] || used[q + 1]) continue;
        var nb = [MAP[q - 1], MAP[q + 1]]; if (nb.some(function (n) { return n.type === 'fork' || n.blk >= 0 || n.type === 'gang' || n.type === 'special'; })) continue;
        var dd = Math.abs(q - want); if (dd < bd) { bd = dd; best = q; }
      }
      if (best >= 0) { MAP[best].type = pl[0]; used[best] = true; }
    });
  }
  buildMap('seoul');
  function useMap(id, seed) { buildMap(id, seed); G.DATA.GOAL = GOAL; G.DATA.FORKS = FORKS; G.DATA.MAPID = id; }

  // 타일 표시 이름(화면용)
  var TILE_LABEL = {
    start: '시작', goal: '골', base: '노멀', supply: '아이템 칸', flag: '', mob: '', boss: '보스',
    drum: '전투강화', parcel: '슬라이드', ambush: '매복', cliff: 'ICE', warp: '지름', event: '랜덤', treasure: '보급상자', exit: '출구', fork: '갈림길', special: '도시 특수칸', gang: '갱단 거점', clover: '클로버', spade: '스페이드', bless: '신의 축복', curse: '신의 저주', arena: '아레나'
  };


  // ── 도시 테마: 판 그림·전투 배경·지형·몹·BGM을 도시별로 바꾼다 ──
  // alias: 게임 코드가 쓰는 기본 파일 이름 → 이 도시의 실제 파일 이름 (서울은 기본 그림 그대로)
  function cityTheme(k, o) {
    var a = {
      bg_board: 'bg_board_' + k, bg_battle_boss: 'bg_battle_boss_' + k, bg_battle_dongnae_far: 'bg_battle_' + k + '_far', bg_battle_dongnae_mid: 'bg_battle_' + k + '_mid', bg_battle_dongnae_floor: 'bg_battle_' + k + '_floor',
      tile_hex_base: 'tile_hex_base_' + k, mob_drone_battle: 'mob_' + k + '_c_battle', mob_guard_battle: 'mob_' + k + '_b_battle', boss_gate_battle: o.boss,
      ter_stain_wet: 'ter_' + k + '_stain_1', ter_stain_cable: 'ter_' + k + '_stain_2', ter_stain_crack: 'ter_' + k + '_stain_3', ter_stain_oil: 'ter_' + k + '_stain_4',
      ter_canal_v: 'ter_' + k + '_line_v', ter_canal_end: 'ter_' + k + '_line_end', ter_bridge_h: 'ter_' + k + '_bridge_h',
      ter_hill_container: 'ter_' + k + '_hill_1', ter_hill_debris: 'ter_' + k + '_hill_2', ter_hill_scrap: 'ter_' + k + '_hill_3',
      ter_tree_antenna: 'ter_' + k + '_tree_1', ter_tree_vent: 'ter_' + k + '_tree_2', ter_tree_holotree: 'ter_' + k + '_tree_3', ter_dense_pipes: 'ter_' + k + '_dense',
      ter_rock_a: 'ter_' + k + '_rock_1', ter_rock_b: 'ter_' + k + '_rock_2', ter_rock_c: 'ter_' + k + '_rock_3', ter_rock_d: 'ter_' + k + '_rock_4'
    };
    return { id: k, name: o.name, sub: o.sub, bgm: 'bgm_' + k, icon: 'ui_map_' + k + '_icon', card: 'ui_map_' + k, alias: a,
      landmarks: [1, 2, 3].map(function (i) { return 'ter_' + k + '_landmark_' + i; }), special: o.special, specialDesc: o.specialDesc,
      mobs: o.mobs };
  }
  var THEMES = {
    seoul: { id: 'seoul', name: '한울', sub: '첫 번째 도시 · 처음 하기 좋은 맵', bgm: 'bgm_seoul', icon: 'ui_map_seoul_icon', card: 'ui_map_seoul', alias: { bg_board: 'bg_board_seoul', bg_battle_dongnae_far: 'bg_battle_seoul_far', bg_battle_dongnae_mid: 'bg_battle_seoul_mid', bg_battle_dongnae_floor: 'bg_battle_seoul_floor', bg_battle_boss: 'bg_battle_boss_seoul', mob_drone_battle: 'mob_seoul_c_battle', mob_guard_battle: 'mob_seoul_b_battle', boss_gate_battle: 'boss_seoul_battle' },
      landmarks: ['ter_seoul_landmark_1', 'ter_seoul_landmark_2', 'ter_seoul_landmark_3'], special: '포장마차 칸', specialDesc: '밟으면 카드 1장(손패가 가득이면 크레딧 +2). 칸마다 한 번만',
      mobs: { C: '임플란트 양아치', B: '강화 경비', S: '쥐돌이' } },
    tokyo: cityTheme('tokyo', { name: '요조라', sub: '네온 간판과 고가 전철의 밤거리', boss: 'boss_tokyo_battle', special: '환승 칸', specialDesc: '같은 색 환승 칸의 짝(앞쪽)으로 이동할 수 있다',
      mobs: { C: '네온 낭인', B: '의수 칼잡이', S: '광배' } }),
    singapore: cityTheme('singapore', { name: '마리나 갈라', sub: '정글 나무와 물길 위 나무 데크', boss: 'boss_singapore_battle', special: '만조 칸', specialDesc: '밟으면 물에 갇힌다. 내 차례에 주사위 2개가 같은 눈이면 탈출, 3번 못 나오면 다음부터 자유',
      mobs: { C: '부두 개조인부', B: '수상 경비', S: '꼬꼬넨' } }),
    newyork: cityTheme('newyork', { name: '아이언 그리드', sub: '바둑판 도로와 맨홀 증기', boss: 'boss_newyork_battle', special: '맨홀 칸', specialDesc: '12칸 안의 다른 맨홀로 이동(앞일 수도 뒤일 수도)',
      mobs: { C: '증기 깡패', B: '개조 택시기사', S: '정철' } }),
    prague: cityTheme('prague', { name: '클록하임', sub: '안개 낀 돌다리와 천문시계탑', boss: 'boss_prague_battle', special: '시계탑 칸', specialDesc: '밟으면 맵 속성이 화→수→풍→목→화 순으로 바뀐다',
      mobs: { C: '태엽 부랑자', B: '태엽 근위병', S: '태엽골이' } })
  };
  var THEME_ORDER = ['seoul', 'tokyo', 'singapore', 'newyork', 'prague'];

  G.DATA = {
    CFG: CFG, ABILITIES: ABILITIES, CARDS: CARDS, SELL: SELL, GANGS: GANGS, GANG_IDS: GANG_IDS, CARD_IDS: CARD_IDS, ATTRS: ATTRS, HEROES: HEROES, ARCHIVED_HEROES: ARCHIVED_HEROES, DESC: DESC, HERO_BY_ID: HERO_BY_ID, TYPES: TYPES,
    MOB_TYPES: MOB_TYPES, MAP: MAP, GOAL: GOAL, SECRET_START: SECRET_START, PROG: PROG, FORKS: FORKS, MAPID: 'seoul', useMap: useMap, TILE_LABEL: TILE_LABEL,
    TIER_NO: { '밸류어블 체스맨': 1, '노멀 체스맨': 2, '베이직 체스맨': 3 }, TIER_SHORT: { '밸류어블 체스맨': '밸류어블', '노멀 체스맨': '노멀', '베이직 체스맨': '베이직' }, THEMES: THEMES, THEME_ORDER: THEME_ORDER,
    COLS: 8, ROWS: 6
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
