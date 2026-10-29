#!/usr/bin/env node
"use strict";
// Local only. --baseline loads immutable B0; --stage=a runs correctness tests only.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {execFileSync}=require("node:child_process"),ROOT=path.resolve(__dirname,".."),{Chess}=require(path.join(ROOT,"chess.js"));
const BASE="99c800633f4cb35a64bf9fd5082fc7e22b8cf4d8",SEEDS=[1,2026,424242,305419896,2882400001];
const VALUES={p:100,n:320,b:330,r:500,q:900,k:0},baseline=process.argv.includes("--baseline");
const stage=(process.argv.find(x=>x.startsWith("--stage="))||"--stage=c").slice(8);
const P36="e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6 O-O O-O d3 Bd4 Bd2 d5 exd5 Ne7 Be3 Bb6 Nxe5 Nfxd5 Qd2 Be6 d4 Qd6 a3 c6 Be2 f5 Nc4 Qb8 Bg5 Nf6 Bf4 Qd8 Be5 Ned5 h3 c5 dxc5 Bxc5 b4 Be7 Na2 b5 Ne3 Bd6 Bd4 Nf4 Bxb5 N4d5 c4 Nc7 Bc6 Rb8 Bf3 f4 Nc2 Bxc4 Rfc1 Bd5 Ne1 Be4 Bc3 Ncd5 Bd4 Rb5 Qe2 Qe8 Nc3 Nxc3 Bxc3 Rf5 Qa6 Rd5 h4 Qf7 a4 Qe6 a5 Qf5 g4 Nxg4 Be2 Be5 Ra2 Bd4 Raa1 Nxf2 Ra2 Nh3+ Kf1 Qg6 Nf3 Qxa6";
function game(fen,history=""){
  const g=fen?new Chess(fen):new Chess();if(fen)assert.equal(g.fen(),fen);
  for(const san of history.split(/\s+/).filter(Boolean)){
    assert.equal(g.game_over(),false,"fixture ended before "+san);
    const m=g.move(san);assert.ok(m,"illegal SAN "+san);assert.equal(m.san,san,"exact +/# suffix");
  }
  assert.equal(g.game_over(),false,"fixture must be live");return g;
}
function snapshot(g){return JSON.stringify({fen:g.fen(),turn:g.turn(),history:g.history({verbose:true}),pgn:g.pgn(),moves:g.moves().sort(),draw:g.in_draw(),over:g.game_over()});}
function unchanged(g,fn){const before=snapshot(g);try{return fn();}finally{assert.equal(snapshot(g),before,"FEN/history/PGN/turn/rights/ep/clocks/draw mutated");}}
function candidate(g,san){const m=g.moves({verbose:true}).find(x=>x.san===san);assert.ok(m,"missing candidate "+san);return m;}
function after(g,m,fn){return unchanged(g,()=>{assert.ok(g.move(m));try{return fn();}finally{g.undo();}});}
function material(g,c){return g.board().flat().filter(Boolean).reduce((n,p)=>n+(p.color===c?1:-1)*VALUES[p.type],0);}
function mirror(fen){
  const f=fen.split(" ");f[0]=f[0].split("/").reverse().join("/").replace(/[a-z]/gi,p=>p===p.toLowerCase()?p.toUpperCase():p.toLowerCase());
  f[1]=f[1]==="w"?"b":"w";
  f[2]=f[2]==="-"?"-":"KQkq".split("").filter(c=>f[2].includes(c===c.toLowerCase()?c.toUpperCase():c.toLowerCase())).join("");
  if(f[3]!=="-")f[3]=f[3][0]+(9-Number(f[3][1]));return f.join(" ");
}
const mirrorHistory=h=>h.replace(/[1-8]/g,n=>String(9-Number(n)));
function loadBot({useBaseline=baseline,disableActiveTactics=false,disableDefensiveTactics=false}={}){
  const b={console,Chess,Math:Object.create(Math)};b.window=b;b.self=b;b.globalThis=b;vm.createContext(b);
  vm.runInContext(fs.readFileSync(path.join(ROOT,"bots/bee-vision.js"),"utf8"),b);
  let source=useBaseline?execFileSync("git",["show",BASE+":bots/bee1.js"],{cwd:ROOT,encoding:"utf8"}):fs.readFileSync(path.join(ROOT,"bots/bee1.js"),"utf8");
  if(disableActiveTactics){
    const changed=source.replace(/^  function evaluateBee1ActiveTactic[\s\S]*?(?=^  function [A-Za-z])/m,
      '  function evaluateBee1ActiveTactic(){return {kind:"",gain:0,targets:[]};}\n\n');
    assert.notEqual(changed,source,"active tactic switch-off anchor missing");source=changed;
  }
  if(disableDefensiveTactics){
    const changed=source.replace(/^  function evaluateBasicTacticRiskAfterMove[\s\S]*?(?=^  function [A-Za-z])/m,
      '  function evaluateBasicTacticRiskAfterMove(){return {exposes:false,reason:"",penalty:0,reject:false};}\n\n');
    assert.notEqual(changed,source,"defensive tactic switch-off anchor missing");source=changed;
  }
  const inspected=source.replace("  window.chooseBee1BotMove =",
    '  window.testHelpers={lowerLevelGate,evaluateBasicTacticRiskAfterMove,classifyMoveIntent,detectMaterialEmergency,evaluateSimpleExchangeAfterMove,activeTactic:typeof evaluateBee1ActiveTactic==="function"?evaluateBee1ActiveTactic:null};\n  window.chooseBee1BotMove =');
  assert.notEqual(inspected,source);vm.runInContext(inspected,b,{filename:"bots/bee1.js"});
  b.bind=g=>{b.Bee1BotContext={game:g};};
  b.seed=initial=>{let state=initial>>>0;b.randomCalls=0;b.Math.random=()=>{b.randomCalls++;state^=state<<13;state^=state>>>17;state^=state<<5;return(state>>>0)/4294967296;};};
  return b;
}
// Optional local paired pilot; stdout contains every PGN and no result is adjudicated by material.
if(process.argv.includes("--pilot")){assert.equal(baseline,false,"pilot uses current production bots");runPairedPilot();process.exit(0);}
const bot=loadBot();
function choose(g,seed,b=bot){
  b.bind(g);b.seed(seed);const m=unchanged(g,()=>b.Bee1Bot.chooseBee1Move());assert.ok(m,"must return a move");
  assert.ok(g.moves({verbose:true}).some(x=>x.from===m.from&&x.to===m.to&&x.promotion===m.promotion),"illegal selected move");return m;
}
function mateReplies(g){return g.game_over()?[]:g.moves({verbose:true}).filter(m=>m.san.includes("#")).map(m=>m.san);}
function safe(g,m){after(g,m,()=>assert.deepEqual(mateReplies(g),[],"allows mate in one"));}
function worstDirectBalance(g,m){
  const c=g.turn();return after(g,m,()=>{
    let worst=material(g,c);if(g.game_over())return worst;
    for(const reply of g.moves({verbose:true}).filter(m=>m.captured)){
      const net=after(g,reply,()=>{
        let best=material(g,c);
        for(const recap of g.moves({verbose:true}).filter(m=>m.captured&&m.to===reply.to))best=Math.max(best,after(g,recap,()=>material(g,c)));
        return best;
      });worst=Math.min(worst,net);
    }return worst;
  });
}
function allSeeds(g,verify){
  const rows=SEEDS.map(seed=>({seed,move:choose(g,seed)}));
  console.log("  "+rows.map(x=>x.seed+":"+x.move.san).join(" "));
  for(const x of rows)verify(x.move,x.seed);
}
let passed=0,failed=0,excluded=0;
function test(id,level,fn){if(level>stage){excluded++;return;}try{fn();passed++;console.log("PASS "+id);}catch(e){failed++;console.error("FAIL "+id+": "+e.message);}}
for(const black of[false,true]){
  const side=black?"B":"W",orient=fen=>black?mirror(fen):fen,hist=h=>black?mirrorHistory(h):h;
  test("A-P36-"+side+" profitable queen recapture reaches root","a",()=>{
    const g=game(orient("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),hist(P36));
    if(!black)assert.equal(g.fen(),"5rk1/p5pp/q7/P2r4/1P1bbp1P/2B2N1n/R3B3/2R2K2 w - - 0 48");
    const san=black?"Bxa3":"Bxa6",m=candidate(g,san),before=material(g,g.turn());safe(g,m);
    assert.ok(worstDirectBalance(g,m)>=before+500,"net gain including newly hanging pieces");
    allSeeds(g,m=>{assert.equal(m.san,san);safe(g,m);});
  });
  test("A-S17-"+side+" saving threefold survives emergency","a",()=>{
    const g=game(orient("1Rb1Q3/b7/8/8/8/5k2/r7/7K b - - 0 1"),hist("Ra1+ Kh2 Ra2+ Kh1 Ra1+ Kh2 Ra2+"));
    after(g,candidate(g,black?"Kh8":"Kh1"),()=>assert.equal(g.in_threefold_repetition(),true));
    allSeeds(g,m=>after(g,m,()=>assert.equal(g.in_draw(),true,"discarded saving draw")));
  });
  test("A-WIN-DRAW-"+side+" avoid needless threefold with safe alternative","a",()=>{
    const g=game(orient("R7/7k/8/8/8/8/8/5K2 b - - 0 1"),hist("Kh6 Kg1 Kh7 Kf1 Kh6 Kg1 Kh7"));
    after(g,candidate(g,black?"Kf8":"Kf1"),()=>assert.equal(g.in_threefold_repetition(),true));
    allSeeds(g,m=>{after(g,m,()=>assert.equal(g.in_draw(),false));safe(g,m);assert.ok(worstDirectBalance(g,m)>=material(g,g.turn()));});
    const fresh=game(g.fen());after(fresh,candidate(fresh,black?"Kf8":"Kf1"),()=>assert.equal(fresh.in_threefold_repetition(),false));
  });
  test("A-LOSE-DRAW-"+side+" draw is rational while behind","a",()=>{
    const g=game(orient("8/7k/8/8/8/8/8/R5K1 w - - 0 1"),hist("Kf1 Kh6 Kg1 Kh7 Kf1 Kh6 Kg1"));
    assert.ok(material(g,g.turn())<0);allSeeds(g,m=>after(g,m,()=>assert.equal(g.in_draw(),true)));
  });
  test("A-E26-E27-"+side+" no pawn donation for central intent","a",()=>{
    const g=game(orient("7k/8/4p3/8/3P4/p7/P7/R5K1 w - - 0 1"),hist("Kf1 Kh7 Kg1 Kh8")),before=material(g,g.turn());
    assert.equal(worstDirectBalance(g,candidate(g,black?"d4":"d5")),before-100);
    allSeeds(g,m=>{safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
  });
  test("A-HEALTHY-PAWN-"+side+" defended pawn exchange remains allowed","a",()=>{
    const g=game(orient("7k/8/4p3/8/3PK3/p7/P7/R7 w - - 0 1")),push=candidate(g,black?"d4":"d5");
    assert.ok(worstDirectBalance(g,push)>=material(g,g.turn()));bot.bind(g);
    assert.equal(unchanged(g,()=>bot.Bee1Bot.evaluateSimpleExchangeAfterMove(g,push,g.turn())).safe,true);
    allSeeds(g,m=>safe(g,m));
  });
  test("A-E29-E30-"+side+" non-stalemating promotion","a",()=>{
    const g=game(orient("k7/2P5/2K5/8/8/8/8/8 b - - 0 1"),black?"Ka2":"Ka7");
    after(g,candidate(g,black?"c1=Q":"c8=Q"),()=>assert.equal(g.in_stalemate(),true));
    allSeeds(g,m=>{assert.equal(m.promotion,"r");after(g,m,()=>assert.equal(g.in_draw(),false));safe(g,m);});
  });
  test("A-QUEEN-PROMO-"+side+" healthy queen promotion retained","a",()=>{
    const g=game(orient("7k/P7/8/8/8/8/8/6K1 w - - 0 1"));
    allSeeds(g,m=>{assert.equal(m.promotion,"q");safe(g,m);});
  });
  test("A-50-DRAW-"+side+" strict opening and book cannot reintroduce needless terminal draw","a",()=>{
    const g=game(orient("7k/8/8/8/8/8/P7/6NK w - - 99 1"));
    after(g,candidate(g,black?"Nf6":"Nf3"),()=>assert.equal(g.in_draw(),true));
    allSeeds(g,m=>{assert.equal(m.piece,"p");after(g,m,()=>assert.equal(g.in_draw(),false));safe(g,m);});
  });
  test("A-KNIGHT-MATE-"+side+" underpromotion mate first","a",()=>{
    const g=game(orient("8/4Pk2/7K/8/2B5/8/2B5/4R3 b - - 0 1"),black?"Kf3":"Kf6");
    allSeeds(g,m=>{assert.equal(m.promotion,"n");after(g,m,()=>assert.equal(g.in_checkmate(),true));});
  });
  test("A-ALL-PROMOS-DRAW-"+side+" mate instead of invented underpromotion escape","a",()=>{
    const g=game(orient("1N5k/P4Q2/6K1/8/8/8/8/8 w - - 0 1")),promos=g.moves({verbose:true}).filter(m=>m.promotion);
    assert.equal(promos.length,4);for(const m of promos)after(g,m,()=>assert.equal(g.in_draw(),true));
    allSeeds(g,m=>after(g,m,()=>assert.equal(g.in_checkmate(),true)));
  });
  test("A-C09-C10-"+side+" poisoned queen cannot override mate safety","a",()=>{
    const g=game(orient("4r2k/8/8/8/8/8/q4PPP/R5K1 w - - 0 1"));
    after(g,candidate(g,black?"Rxa7":"Rxa2"),()=>assert.ok(mateReplies(g).length));allSeeds(g,m=>safe(g,m));
  });
  test("A-CHECK-PRIORITY-"+side+" capture-checker priority cannot bypass safe king capture","a",()=>{
    const g=game(orient("k3r2R/8/8/8/8/8/6Pq/7K w - - 0 1"));
    assert.equal(g.in_check(),true);
    allSeeds(g,m=>{assert.equal(m.san,black?"Kxh7":"Kxh2");safe(g,m);});
  });
  test("A-LOSING-EXCHANGE-"+side+" no queen for protected rook","a",()=>{
    const g=game(orient("1b5k/r7/8/8/8/8/8/6QK w - - 0 1")),bad=candidate(g,black?"Qxa2":"Qxa7");
    assert.ok(worstDirectBalance(g,bad)<material(g,g.turn()));allSeeds(g,m=>{assert.notEqual(m.san,bad.san);safe(g,m);});
  });
  test("A-T24-"+side+" fallback avoids free pawn loss","a",()=>{
    const g=game(orient("7k/8/P1b5/8/8/3KP3/P3R2P/8 w - - 0 1"));
    assert.ok(worstDirectBalance(g,candidate(g,black?"a5":"a4"))<material(g,g.turn()));
    const before=material(g,g.turn());
    allSeeds(g,m=>{
      safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);
      after(g,m,()=>{
        for(const check of g.moves({verbose:true}).filter(x=>x.san.includes("+"))){
          after(g,check,()=>{
            const replies=g.moves({verbose:true});
            const best=Math.max(...replies.map(reply=>worstDirectBalance(g,reply)));
            assert.ok(best>=before,"checking reply still forces material loss: "+check.san);
          });
        }
      });
    });
  });
  test("B-T25-"+side+" ordinary check is not skewer","b",()=>{
    const g=game(orient("7k/8/2b5/8/8/8/P7/R5K1 w - - 0 1")),probe=candidate(g,black?"Kf8":"Kf1");
    after(g,probe,()=>after(g,candidate(g,black?"Bb4+":"Bb5+"),()=>after(g,candidate(g,black?"Kg8":"Kg1"),()=>assert.equal(g.in_check(),false))));
    bot.bind(g);assert.equal(unchanged(g,()=>bot.testHelpers.evaluateBasicTacticRiskAfterMove(g,probe,g.turn())).exposes,false,"king-only check mislabeled skewer");
    allSeeds(g,m=>safe(g,m));
  });
  test("B-T34-T35-"+side+" real defensive knight fork remains guarded","b",()=>{
    const g=game(orient("6k1/8/P7/8/3n4/8/P6P/R1B1K3 w - - 0 1"));bot.bind(g);
    assert.equal(unchanged(g,()=>bot.testHelpers.evaluateBasicTacticRiskAfterMove(g,candidate(g,black?"Be6":"Be3"),g.turn())).reason,"ALLOWS_FORK");
    allSeeds(g,m=>{safe(g,m);after(g,m,()=>{
      const rook=g.get(black?"a8":"a1");assert.equal(!!rook&&g.moves().includes(black?"Nc7+":"Nc2+"),false,"allows king/rook fork");
    });});
    const off=loadBot({disableDefensiveTactics:true}),unguarded=SEEDS.map(seed=>choose(g,seed,off));
    for(const m of unguarded)after(g,m,()=>assert.ok(g.moves().includes(black?"Nc7+":"Nc2+"),"switch-off must expose real fork"));
    console.log("  DEFENSIVE CAUSAL "+side+": disabled="+unguarded.map(m=>m.san).join(","));
  });
  test("B-TRUE-SKEWER-"+side+" king and rear rook are real targets","b",()=>{
    const g=game(orient("7k/8/P1b5/8/8/3KP3/P3R2P/8 w - - 0 1"));bot.bind(g);
    const risk=unchanged(g,()=>bot.testHelpers.evaluateBasicTacticRiskAfterMove(g,candidate(g,black?"a2":"a7"),g.turn()));
    assert.equal(risk.reason,"ALLOWS_SKEWER");assert.equal(risk.victimValue,500,"rear rook, not imaginary king loss");
    allSeeds(g,m=>{safe(g,m);assert.ok(worstDirectBalance(g,m)>=material(g,g.turn()));});
  });
  test("B-FORK-CONTROL-"+side+" absent knight fork must not be invented","b",()=>{
    const g=game(orient("6k1/3n4/P7/8/8/8/P6P/R3K3 w - - 0 1"));bot.bind(g);
    assert.equal(unchanged(g,()=>bot.testHelpers.evaluateBasicTacticRiskAfterMove(g,candidate(g,black?"a2":"a7"),g.turn())).exposes,false);
    allSeeds(g,m=>safe(g,m));
  });
}
test("A-EQUAL-TRADE material-neutral rook exchange","a",()=>{
  const g=game("R1b1Q3/8/1bN5/8/8/1b3k2/r7/7K b - - 0 1","Ra1+ Kh2 Ra2+ Kh1 Ra1+ Kh2 Ra2+"),before=material(g,g.turn());
  allSeeds(g,m=>{assert.equal(m.san,"Rxa2");after(g,m,()=>after(g,candidate(g,"Bxa2"),()=>assert.equal(material(g,"w"),before)));});
});
test("A-FORCED-LOSS still returns legal move","a",()=>{
  const g=game("k3r2R/2b5/8/8/8/8/6Pq/7K w - - 0 1");assert.deepEqual(g.moves(),["Rxh2"]);allSeeds(g,m=>assert.equal(m.san,"Rxh2"));
});
test("A-TERMINAL mate stalemate fifty-move insufficient and actual threefold stop unchanged","a",()=>{
  for(const fen of["7k/6Q1/6K1/8/8/8/8/8 b - - 0 1","7k/5Q2/6K1/8/8/8/8/8 b - - 0 1",
    "7k/8/8/8/8/8/8/R5K1 w - - 100 1","7k/8/8/8/8/8/8/6K1 w - - 0 1"]){
    const g=new Chess(fen);bot.bind(g);assert.equal(unchanged(g,()=>bot.Bee1Bot.chooseBee1Move()),null);
  }
  const g=game("R7/7k/8/8/8/8/8/5K2 b - - 0 1","Kh6 Kg1 Kh7 Kf1 Kh6 Kg1 Kh7");
  assert.ok(g.move("Kf1"));assert.equal(g.in_threefold_repetition(),true);bot.bind(g);
  assert.equal(unchanged(g,()=>bot.Bee1Bot.chooseBee1Move()),null);
});
test("A-STATE scoring preserves castling ep clocks and history","a",()=>{
  const g=game(null,"e4 a6 e5 d5");assert.equal(g.fen().split(" ")[3],"d6");candidate(g,"exd6");bot.bind(g);
  for(const m of g.moves({verbose:true}))unchanged(g,()=>bot.Bee1Bot.evaluateBee1Move(m));allSeeds(g,m=>safe(g,m));
  const repeated=game("rnbqkbnr/ppppppp1/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1","Nf6 Nf3 Ng8 Ng1 Nf6 Nf3 Ng8");
  assert.equal(repeated.fen().split(" ")[2],"KQkq");bot.bind(repeated);
  for(const m of repeated.moves({verbose:true}))unchanged(repeated,()=>bot.Bee1Bot.evaluateBee1Move(m));
  allSeeds(repeated,m=>safe(repeated,m));
});
const PILOT_REPETITION_HISTORY="d4 d5 Nf3 Nf6 Nc3 Nc6 Bf4 e5 Bxe5 Be6 e4 dxe4 Ng5 Nxd4 Bxd4 Rg8 Bb5+ Bd7 O-O Bxb5 Nxb5 c6 Nxa7 c5 Nb5 cxd4 Nxd4 h6 Nh3 Bc5 c3 Bxd4 cxd4 b6 f3 exf3 Qxf3 Qxd4+ Nf2 Ra4 Qc6+ Kd8 Qxa4 Qxa4 Rfd1+ Nd7 b3 Qa5 b4 Qxb4 Nd3 Qf8 Nf4 g5 Nd5 b5 Rd4 Qg7 Rad1 Ke8 Re4+ Ne5 Nc7+ Ke7 Nxb5 f5 Re3 f4 Rc3 Kf6 Rd6+ Kf5 Nd4+ Kg4 h3+ Kh5 g4+ fxg3 Rxg3 Nf7 Rd5 Kg6 Nf5 Qf8 Kf2 Nh8 Rf3 Kh7 Rd7+ Nf7 Ne7 Rh8 Ke3 Qe8 Rb7 Nd8 Ra7 Nc6 Rb7 Nxe7 Kd4 h5 Ke4 Qc6+ Ke3 Qxb7 Rf7+ Kg8 Rf3 g4 Rf6 Nd5+ Kd4 Nxf6 Ke5 Qf7 Kf5 gxh3 Ke5 Nd7+ Kd6 Nf8 Ke5 Qxa2 Kd4 Ne6+ Ke5 Ng7 Kf6 Ne8+ Ke7 Ng7 Kf6 Ne8+ Ke7";
for(const mirrored of[false,true]){
  test("A-PILOT-OPP-DRAW-"+(mirrored?"W":"B")+" safe escape from opponent-triggered third repeat","a",()=>{
    const initial="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const g=game(mirrored?mirror(initial):initial,mirrored?mirrorHistory(PILOT_REPETITION_HISTORY):PILOT_REPETITION_HISTORY);
    const bad=mirrored?"Ng2":"Ng7",answer=mirrored?"Kf3":"Kf6",escape=mirrored?"Kh2":"Kh7";
    after(g,candidate(g,bad),()=>after(g,candidate(g,answer),()=>assert.equal(g.in_threefold_repetition(),true)));
    assert.ok(worstDirectBalance(g,candidate(g,escape))>=material(g,g.turn()));
    allSeeds(g,m=>{
      safe(g,m);
      after(g,m,()=>{
        assert.equal(g.in_draw(),false);
        for(const reply of g.moves({verbose:true}))after(g,reply,()=>assert.equal(g.in_threefold_repetition(),false,"allows opponent to end in threefold"));
      });
    });
    const fresh=game(g.fen());
    after(fresh,candidate(fresh,bad),()=>after(fresh,candidate(fresh,answer),()=>assert.equal(fresh.in_threefold_repetition(),false)));
  });
}

test("B-SHIELD cannot abandon queen shield for pawn","b",()=>{
  const g=game("3r2k1/8/8/8/2p5/8/3N4/3Q2K1 w - - 0 1");allSeeds(g,m=>{assert.notEqual(m.san,"Nxc4");safe(g,m);});
});
test("B-OPENING development Scholar defense and castling remain safe","b",()=>{
  for(const history of["","e4","e4 e5","e4 e5 Qh5 Nc6 Bc4","e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6"]){
    const g=game(null,history);allSeeds(g,m=>safe(g,m));
  }
});
for(const [id,history,square]of[["B","d4 Nc6 d5","c6"],["W","Nc3 d5 Nb1 d4 Nc3 Nf6","c3"]]){
  test("B-KNIGHT-PAWN-"+id+" defended knight must escape cheaper pawn","b",()=>{
    const g=game(null,history),before=material(g,g.turn());
    allSeeds(g,m=>{assert.equal(m.from,square);safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
  });
}

const ACTIVE_FIXTURES={"fork":"8/4k3/5q2/8/8/b1N5/1P1P4/R5K1 w - - 0 1","pin":"4k3/4q2p/8/8/n7/8/7P/R4K2 w - - 0 1","skewer":"4q3/4k2p/8/8/8/b7/7P/R4K2 w - - 0 1","forkBad":"8/4k3/2p2q2/8/8/b1N5/1P1P4/R5K1 w - - 0 1","pinBad":"4k3/4q2p/8/8/n7/8/7P/R5K1 w - - 0 1","skewerBad":"8/4k2p/8/8/8/b7/7P/R4K2 w - - 0 1"};
for(const black of[false,true]){
  const side=black?"B":"W";
  for(const [kind,key,san]of[["FORK","fork","Nd5+"],["PIN","pin","Re1"],["SKEWER","skewer","Re1+"]]){
    test("C-ACTIVE-"+kind+"-"+side+" root choice and causal switch-off","c",()=>{
      const g=game(black?mirror(ACTIVE_FIXTURES[key]):ACTIVE_FIXTURES[key]);
      const expected=black?mirrorHistory(san):san,before=material(g,g.turn());
      allSeeds(g,m=>{assert.equal(m.san,expected);safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
      assert.ok(bot.testHelpers.activeTactic,"active tactical signal missing");
      bot.bind(g);
      const signal=unchanged(g,()=>bot.testHelpers.activeTactic(g,candidate(g,expected),g.turn()));
      assert.equal(signal.kind,kind);assert.ok(signal.gain>=400,"verified target gain must exceed immediate alternative");
      const off=loadBot({disableActiveTactics:true});
      const choices=SEEDS.map(seed=>choose(g,seed,off));
      assert.ok(choices.every(m=>m.san!==expected),"new signal must actually change root choice");
      console.log("  CAUSAL "+kind+" "+side+": enabled="+expected+" gain="+signal.gain+"; disabled="+choices.map(m=>m.san).join(","));
    });
    test("C-NEGATIVE-"+kind+"-"+side+" unsound or absent geometry is not a tactic","c",()=>{
      const g=game(black?mirror(ACTIVE_FIXTURES[key+"Bad"]):ACTIVE_FIXTURES[key+"Bad"]);
      const bad=black?mirrorHistory(san):san;
      if(bot.testHelpers.activeTactic){
        bot.bind(g);assert.equal(unchanged(g,()=>bot.testHelpers.activeTactic(g,candidate(g,bad),g.turn())).gain,0);
      }
      allSeeds(g,m=>{assert.notEqual(m.san,bad);safe(g,m);});
    });
  }
}

for(const black of[false,true]){
  test("G-PERF-HISTORY-"+(black?"W":"B")+" reuse root history without crossing decisions","c",()=>{
    const initial="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const g=game(black?mirror(initial):initial,black?mirrorHistory(PILOT_REPETITION_HISTORY):PILOT_REPETITION_HISTORY),b=loadBot();
    for(const seed of SEEDS){
      const before=snapshot(g),root=g.fen(),native=g.history;let calls=0,m;
      g.history=function(options){if(g.fen()===root&&!options)calls++;return native.apply(g,arguments);};
      try{b.bind(g);b.seed(seed);m=b.Bee1Bot.chooseBee1Move();}finally{g.history=native;}
      assert.equal(snapshot(g),before);assert.ok(m);candidate(g,m.san);safe(g,m);
      assert.ok(calls<=1,"unchanged root history replayed "+calls+" times");
      const fresh=game(root),reused=choose(fresh,seed,b),isolated=choose(fresh,seed,loadBot());
      assert.equal(reused.san,isolated.san,"root cache leaked across equal FENs with different histories");
    }
  });
}

for(const black of[false,true]){
  const orient=fen=>black?mirror(fen):fen,side=black?"B":"W";
  test("G-ENDGAME-PILOT-"+(black?"W":"B")+" advance a safe passer instead of checking shuffle","c",()=>{
    const initial="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const history=PILOT_REPETITION_HISTORY.split(" ").slice(0,125).join(" ");
    const g=game(orient(initial),black?mirrorHistory(history):history),advance=black?"h7":"h2",promotion=black?"h8=Q":"h1=Q";
    const before=material(g,g.turn());assert.equal(bot.detectBee1Phase(g),"endgame");
    assert.ok(worstDirectBalance(g,candidate(g,advance))>=before);
    allSeeds(g,m=>{assert.equal(m.san,advance);safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
    after(g,candidate(g,advance),()=>{
      for(const reply of g.moves({verbose:true}))after(g,reply,()=>{
        const promote=g.moves({verbose:true}).find(m=>m.san.replace(/[+#]/g,"")===promotion);assert.ok(promote);
        safe(g,promote);after(g,promote,()=>assert.equal(g.in_draw(),false,"promotion must continue or win"));
      });
    });
  });
  test("G-ENDGAME-PASSER-"+side+" independent safe passed pawn makes progress","c",()=>{
    const g=game(orient("7k/8/P7/8/8/8/8/R5K1 w - - 0 1")),before=material(g,g.turn());
    allSeeds(g,m=>{assert.equal(m.san,black?"a2":"a7");safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
  });
  test("G-ENDGAME-WAIT-"+side+" wait rather than stalemate with pawn push","c",()=>{
    const g=game(orient("k7/8/1KP5/8/8/8/8/8 w - - 0 1")),push=candidate(g,black?"c2":"c7");
    after(g,push,()=>assert.equal(g.in_stalemate(),true));
    allSeeds(g,m=>{assert.notEqual(m.san,push.san);safe(g,m);after(g,m,()=>assert.equal(g.in_draw(),false));});
  });
  test("G-ENDGAME-UNSAFE-"+side+" passed status cannot justify free pawn loss","c",()=>{
    const g=game(orient("8/1k6/8/P7/8/8/8/6KR w - - 0 1")),push=candidate(g,black?"a3+":"a6+"),before=material(g,g.turn());
    assert.ok(worstDirectBalance(g,push)<before);
    allSeeds(g,m=>{assert.notEqual(m.san,push.san);safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
  });
  test("G-ENDGAME-CAPTURE-"+side+" safe queen capture outranks quiet passed pawn","c",()=>{
    const g=game(orient("7k/8/6KP/8/3P4/2B5/q7/R7 w - - 0 1")),push=candidate(g,black?"h2":"h7"),before=material(g,g.turn());
    assert.ok(before>0);assert.ok(worstDirectBalance(g,push)>=before);after(g,push,()=>assert.equal(g.in_draw(),false));
    allSeeds(g,m=>{assert.equal(m.san,black?"Rxa7":"Rxa2");safe(g,m);assert.ok(worstDirectBalance(g,m)>before);});
  });
}

for(const black of[false,true]){
  test("G-ENDGAME-SUPPORT-"+(black?"B":"W")+" pawn must keep a rook defended","c",()=>{
    const fen="KB6/6p1/6p1/2k3P1/1Rb1p2P/P7/5P2/8 w - - 23 81";
    const g=game(black?mirror(fen):fen),before=material(g,g.turn()),push=candidate(g,black?"a5":"a4");
    assert.equal(worstDirectBalance(g,push),before-500,"pawn advance abandons rook to legal king capture");
    allSeeds(g,m=>{assert.notEqual(m.san,push.san);safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
  });
}

const OWNER_GAME_2="e4 c5 Nf3 d6 Bc4 Nc6 Nc3 Bd7 O-O Nf6 d3 g6 Bg5 Bg7 e5 Nxe5 Bb3 O-O Bf4 Nxf3+ Qxf3 e5 Bg3 Bc6 Ne4 d5 Nxf6+ Bxf6 Bxd5 Bxd5 Qe3";
for(const black of[false,true]){
  const side=black?"B":"W",orient=fen=>black?mirror(fen):fen,hist=h=>black?mirrorHistory(h):h;
  for(const [id,plies,bad,line,loss]of[
    ["PAWN",14,"e5","e5 Nxe5 Nxe5 dxe5",100],
    ["CAPTURE",28,"Bxd5","Bxd5 Bxd5 Qxd5 Qxd5",800]
  ])test("I-OWNER-"+id+"-"+side+" a hanging recapturer is not free compensation","c",()=>{
    const initial=orient("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    const history=hist(OWNER_GAME_2.split(" ").slice(0,plies).join(" ")),g=game(initial,history),before=material(g,g.turn());
    const proof=game(initial,history+" "+hist(line));assert.equal(material(proof,g.turn()),before-loss);
    const m=candidate(g,hist(bad));bot.bind(g);
    assert.equal(unchanged(g,()=>bot.Bee1Bot.evaluateSimpleExchangeAfterMove(g,m,g.turn())).safe,false);
    allSeeds(g,chosen=>{assert.notEqual(chosen.san,m.san);safe(g,chosen);assert.ok(worstDirectBalance(g,chosen)>=before);});
  });
  for(const [id,fen,bad,line,loss]of[
    ["PAWN","7k/8/3p1p2/8/4P3/5N2/8/6K1 w - - 0 1","e5","e5 dxe5 Nxe5 fxe5",320],
    ["BISHOP","3q3k/8/2b5/3p4/2B5/5Q2/8/6K1 w - - 0 1","Bxd5","Bxd5 Bxd5 Qxd5 Qxd5",800]
  ])test("I-INDEPENDENT-"+id+"-"+side+" recapture safety generalizes outside Owner history","c",()=>{
    const g=game(orient(fen)),before=material(g,g.turn()),proof=game(orient(fen),hist(line));
    assert.equal(material(proof,g.turn()),before-loss);bot.bind(g);
    assert.equal(unchanged(g,()=>bot.Bee1Bot.evaluateSimpleExchangeAfterMove(g,candidate(g,hist(bad)),g.turn())).safe,false);
    allSeeds(g,m=>{assert.notEqual(m.san,hist(bad));safe(g,m);assert.ok(worstDirectBalance(g,m)>=before);});
  });
  test("I-COMPENSATED-PAWN-"+side+" temporary pawn offer has concrete exchange compensation","c",()=>{
    const fen=orient("7k/p7/2b2n2/8/2BP4/4N3/P7/6K1 w - - 0 1"),g=game(fen),before=material(g,g.turn());
    for(const [line,gain]of[["d5 Bxd5 Nxd5 Nxd5 Bxd5",230],["d5 Nxd5 Bxd5 Bxd5 Nxd5",220]]){
      const proof=game(fen,hist(line));assert.equal(material(proof,g.turn()),before+gain);
    }
    bot.bind(g);assert.equal(unchanged(g,()=>bot.Bee1Bot.evaluateSimpleExchangeAfterMove(g,candidate(g,hist("d5")),g.turn())).safe,true);
    allSeeds(g,m=>{assert.equal(m.san,hist("d5"));safe(g,m);});
  });
  for(const [id,fen,san]of[
    ["E5","r2qk2r/pp1bppbp/2n2np1/2p3B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w kq - 0 8","e5"],
    ["BXD5","r2q1rk1/pp3p1p/5bp1/2ppp3/8/1B1P1QB1/PPP2PPP/R4RK1 w - - 0 15","Bxd5"]
  ])test("I-SAFE-"+id+"-"+side+" same destination is allowed when capture compensation is real","c",()=>{
    const g=game(orient(fen)),m=candidate(g,hist(san));bot.bind(g);
    assert.equal(unchanged(g,()=>bot.Bee1Bot.evaluateSimpleExchangeAfterMove(g,m,g.turn())).safe,true);
    assert.equal(unchanged(g,()=>bot.testHelpers.lowerLevelGate(g,m,g.turn(),bot.testHelpers.detectMaterialEmergency(g,g.turn()))).rejected,false);
    assert.ok(worstDirectBalance(g,m)>=material(g,g.turn()));
    allSeeds(g,chosen=>{if(id==="BXD5")assert.equal(chosen.san,m.san);safe(g,chosen);});
  });
}

console.log("Bee1 integrated "+(baseline?"B0 "+BASE:"working tree")+": "+passed+"/"+(passed+failed)+" passed; "+failed+" failed; "+excluded+" later-stage tests excluded; seeds="+SEEDS.join(","));
process.exitCode=failed?1:0;
function runPairedPilot(){
 const {performance}=require("node:perf_hooks");
 const VALUES={p:1,n:3,b:3,r:5,q:9,k:0},opposite=c=>c==="w"?"b":"w";
 const sources={bee:fs.readFileSync(path.join(ROOT,"bots/bee1.js"),"utf8"),t3:fs.readFileSync(path.join(ROOT,"bots/turtle3.js"),"utf8"),vision:fs.readFileSync(path.join(ROOT,"bots/bee-vision.js"),"utf8")};
 function load(kind){
  const b={console,Chess,Math:Object.create(Math),Date,performance,setTimeout,clearTimeout};b.window=b;b.self=b;b.globalThis=b;vm.createContext(b);
  vm.runInContext(sources.vision,b);vm.runInContext(sources[kind],b);b.kind=kind;
  b.reset=seed=>{let state=seed>>>0;b.randomCalls=0;b.Math.random=()=>{b.randomCalls++;state^=state<<13;state^=state>>>17;state^=state<<5;return(state>>>0)/4294967296;};};
  b.bind=g=>{
   const last=g.history({verbose:true}).filter(m=>m.color===g.turn()).at(-1)||null;
   const ctx={game:g,pieceValues:VALUES,oppositeColor:opposite,getLastBotMove:()=>last,getKingSquare:color=>g.SQUARES.find(s=>{const p=g.get(s);return p&&p.color===color&&p.type==="k";})};
   if(kind==="bee")b.Bee1BotContext=ctx;else b.Turtle3BotContext=ctx;
  };return b;
 }
 function choose(b,g){
  b.bind(g);let ms;
  const m=unchanged(g,()=>{const start=performance.now(),m=b.kind==="bee"?b.Bee1Bot.chooseBee1Move():b.chooseTurtle3BotMove();ms=performance.now()-start;return m;});
  assert.ok(m,"null in live pilot");assert.ok(g.moves({verbose:true}).some(x=>x.from===m.from&&x.to===m.to&&x.promotion===m.promotion),"illegal pilot move");
  return{move:m,ms};
 }
 const create=game;
 function balance(g,c){return g.board().flat().filter(Boolean).reduce((n,p)=>n+(p.color===c?1:-1)*VALUES[p.type],0);}

const crypto=require('node:crypto');
const REVISION=crypto.createHash('sha256').update(sources.bee).digest('hex');
const pilotGate=process.argv.includes('--pilot-gate');
const PAIRS=[];
for(const seed of(pilotGate?[1,2026,424242]:[1,2026]))for(const[openingName,opening]of[
 ['open','e4 e5 Nf3 Nc6'],['queen-pawn','d4 d5 Nf3 Nf6'],['flank','c4 e5']]){
 PAIRS.push({id:openingName+'-'+seed,seed,opening});
}
// Gate order reaches every seed early, even if the CPU budget censors later pairs.
if(pilotGate)PAIRS.sort((a,b)=>a.opening.localeCompare(b.opening)||a.seed-b.seed);
const MAX_PLIES=160,PER_GAME_CPU_SECONDS=180,TOTAL_CPU_SECONDS=Number((process.argv.find(x=>x.startsWith('--pilot-cpu='))||('--pilot-cpu='+(pilotGate?900:1500))).slice(12));
assert.ok(Number.isFinite(TOTAL_CPU_SECONDS)&&TOTAL_CPU_SECONDS>=0,"pilot CPU budget must be finite and nonnegative");
const cpuStart=process.cpuUsage(),wallStart=performance.now(),results=[];
const cpu=()=>{const u=process.cpuUsage(cpuStart);return(u.user+u.system)/1e6;};
function reason(g){if(g.in_checkmate())return'CHECKMATE';if(g.in_stalemate())return'STALEMATE';if(g.in_threefold_repetition())return'THREEFOLD';if(g.insufficient_material())return'INSUFFICIENT';if(+g.fen().split(' ')[4]>=100)return'FIFTY_MOVE';return null;}
console.log('R1_PILOT_SETTINGS '+JSON.stringify({revisionSHA256:REVISION,nodePID:process.pid,pairs:PAIRS,maxPlies:MAX_PLIES,perGameCPUSeconds:PER_GAME_CPU_SECONDS,totalCPUSeconds:TOTAL_CPU_SECONDS,softCaps:'finish the current selector; never adjudicate by material',PRNG:'xorshift32, independent per bot; reset once per game from pair seed; exact production selectors'}));
outer:for(const pair of PAIRS)for(const beeColor of(pair.seed===1?['w','b']:['b','w'])){
 if(cpu()>=TOTAL_CPU_SECONDS){console.log('TOTAL_BUDGET_EXHAUSTED '+JSON.stringify({games:results.length,cpuSeconds:cpu()}));break outer;}
 const g=create(null,pair.opening),b=load('bee'),t=load('t3');b.reset(pair.seed);t.reset(pair.seed);
 const id=pair.id+'-'+beeColor,started=performance.now(),gameCPU=cpu(),timing={bee:[],t3:[]},events=[],concerns=[];
 let lastBee=null;
 console.log('R1_GAME_START '+JSON.stringify({id,seed:pair.seed,beeColor,opening:pair.opening,cpuSeconds:cpu()}));
 while(!g.game_over()&&g.history().length<MAX_PLIES&&cpu()-gameCPU<PER_GAME_CPU_SECONDS&&cpu()<TOTAL_CPU_SECONDS){
  const kind=g.turn()===beeColor?'bee':'t3',fen=g.fen(),history=g.history().join(' '),beforeBalance=balance(g,beeColor);
  const r=choose(kind==='bee'?b:t,g),m=r.move;timing[kind].push(r.ms);
  if(kind==='bee')lastBee={ply:g.history().length+1,fen,history,san:m.san,beforeBalance,ms:r.ms};
  const applied=g.move({from:m.from,to:m.to,promotion:m.promotion||'q'});assert.ok(applied);assert.equal(applied.san,m.san);
  if(m.captured&&VALUES[m.captured]>=3){
   const event={ply:g.history().length,kind,san:m.san,captured:m.captured,beeBalance:balance(g,beeColor)};events.push(event);
   if(kind==='t3'&&lastBee){
    let recovered=balance(g,beeColor);
    if(!g.game_over())for(const recap of g.moves({verbose:true}).filter(x=>x.captured&&x.to===m.to)){
     recovered=Math.max(recovered,after(g,recap,()=>balance(g,beeColor)));
    }
    if(recovered<lastBee.beforeBalance-1)concerns.push({event,previousBee:lastBee,bestSameSquareRecapture:recovered,note:'requires analysis; another tactical capture or forced loss may explain it'});
   }
  }
  if(g.history().length%20===0)console.log('R1_GAME_PROGRESS '+JSON.stringify({id,plies:g.history().length,last:m.san,beeBalance:balance(g,beeColor),gameCPUSeconds:+(cpu()-gameCPU).toFixed(2),totalCPUSeconds:+cpu().toFixed(2),wallSeconds:+((performance.now()-wallStart)/1000).toFixed(2)}));
 }
 const terminal=reason(g),termination=terminal||(cpu()>=TOTAL_CPU_SECONDS?'TOTAL_CPU_CAP':cpu()-gameCPU>=PER_GAME_CPU_SECONDS?'GAME_CPU_CAP':'PLY_CAP');
 const winner=g.in_checkmate()?opposite(g.turn()):null;
 const outcome=winner?(winner===beeColor?'BEE_WIN':'T3_WIN'):g.game_over()?'DRAW':'UNFINISHED';
 const score=winner?(winner==='w'?'1-0':'0-1'):g.game_over()?'1/2-1/2':'*';
 const pgn=g.pgn()+' '+score,verified=new Chess();assert.equal(verified.load_pgn(pgn),true);assert.equal(verified.fen(),g.fen());
 const stats=a=>{const s=[...a].sort((x,y)=>x-y);return{moves:s.length,medianMs:s[Math.floor(s.length/2)]||0,maxMs:Math.max(0,...s)};};
 const result={id,revisionSHA256:REVISION,seed:pair.seed,beeColor,opening:pair.opening,outcome,termination,plies:g.history().length,elapsedMs:performance.now()-started,cpuSeconds:cpu()-gameCPU,finalFen:g.fen(),pgn,beeBalance:balance(g,beeColor),timing:{bee:stats(timing.bee),t3:stats(timing.t3)},beeRandomCalls:b.randomCalls,t3RandomCalls:t.randomCalls,events,concerns,critical:outcome==='T3_WIN'?lastBee:null,fullPGNRevalidated:true};
 results.push(result);console.log('R1_GAME_RESULT '+JSON.stringify(result));
}
console.log('R1_PILOT_COMPLETE '+JSON.stringify({revisionSHA256:REVISION,games:results.length,counts:results.reduce((a,r)=>(a[r.outcome]++,a),{BEE_WIN:0,T3_WIN:0,DRAW:0,UNFINISHED:0}),perColor:Object.fromEntries(['w','b'].map(c=>[c,results.filter(r=>r.beeColor===c).reduce((a,r)=>(a[r.outcome]++,a),{BEE_WIN:0,T3_WIN:0,DRAW:0,UNFINISHED:0})])),cpuSeconds:cpu(),wallSeconds:(performance.now()-wallStart)/1000}));

}
