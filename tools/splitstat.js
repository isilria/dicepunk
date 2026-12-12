const path=require('path');const base=path.join(__dirname,'..','web','js');
globalThis.window=globalThis;['mapdefs','data','rules','ai'].forEach(f=>require(path.join(base,f+'.js')));
const D=globalThis.DATA,R=globalThis.Rules,AI=globalThis.AI;const N=+process.argv[2]||300,rm=R.mulberry32(77);
let sp=0,mg=0,turns=0,stk=0,split1=0,lens=[],won=[0,0];
for(let g=0;g<N;g++){const ps=[AI.randomParty(rm),AI.randomParty(rm)];const S=R.createGame(ps[0],ps[1],500+g,[true,true]);let gd=0;
 while(S.winner===null&&gd++<3000){const w=S.turn;const ev=R.takeTurn(S);ev.forEach(e=>{if(e.t==='split')sp++;if(e.t==='merge')mg++;});turns++;stk+=S.players[w].stacks.length;}
 lens.push(S.turnCount);if(S.winner>=0&&S.winner!==null)won[S.winner]++;}
console.log('games',N,'avgTurns',(lens.reduce((a,b)=>a+b)/N).toFixed(0),'splits/game',(sp/N).toFixed(1),'merges/game',(mg/N).toFixed(1),'avg stacks per player-turn',(stk/turns).toFixed(2),'wins',won);
