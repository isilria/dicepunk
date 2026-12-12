// node tools/aiwtune.js 게임수 coh merge  : 기본 AI(P0) vs 조정 AI(P1), 좌석 번갈아
const path=require('path');const base=path.join(__dirname,'..','web','js');
globalThis.window=globalThis;['mapdefs','data','rules','ai'].forEach(f=>require(path.join(base,f+'.js')));
const D=globalThis.DATA,R=globalThis.Rules,AI=globalThis.AI;const N=+process.argv[2]||400,coh=+process.argv[3],mg=+process.argv[4],sc=process.argv[5]!=null?+process.argv[5]:null;
const def=Object.assign({},R.AIW),tuned=Object.assign({},def,{coh:coh,merge:mg});if(sc!=null)tuned.splitCost=sc;
const rm=R.mulberry32(99);let w=[0,0],stk=[0,0],tn=[0,0],lens=0;
for(let g=0;g<N;g++){const ps=[AI.randomParty(rm),AI.randomParty(rm)];const flip=g%2;   // 조정 AI가 seat flip
 const S=R.createGame(ps[0],ps[1],700+g,[true,true]);let gd=0;
 while(S.winner===null&&gd++<3000){const who=S.turn,isT=(who===flip);Object.assign(R.AIW,isT?tuned:def);R.takeTurn(S);const k=isT?1:0;stk[k]+=S.players[who].stacks.length;tn[k]++;}
 lens+=S.turnCount;if(S.winner!==null&&S.winner>=0){w[S.winner===flip?1:0]++;}}
console.log('coh',coh,'merge',mg,'split',tuned.splitCost,'| base wins',w[0],'tuned wins',w[1],'tuned%',(100*w[1]/(w[0]+w[1])).toFixed(1),'| stacks/turn base',(stk[0]/tn[0]).toFixed(2),'tuned',(stk[1]/tn[1]).toFixed(2),'avgTurns',(lens/N).toFixed(0));
