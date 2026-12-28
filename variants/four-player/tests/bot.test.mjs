import assert from "node:assert/strict";
import { test } from "node:test";
import { createState, legalMoves, applyLegal, resolveMove, checkingPieces, seededRandom, squareName } from "../engine.mjs";
import { chooseBaseline, search } from "../bot.mjs";
import { cases } from "./rule-fixtures.mjs";

test("Teams finds terminal mate and legal rescue",()=>{
  const mate = createState("Teams",cases.mate);
  const result = search(mate,{budgetMs:300,maxDepth:2,maxNodes:900});
  assert.ok(resolveMove(mate,result.move));
  assert.equal(applyLegal(mate,result.move).state.result?.winnerTeam,0);
  const save = createState("Teams",{pieces:{ d14:"bk", f13:"rk", d12:"yr", e13:"gr", n7:"gk", i14:"yk", e10:"rr" },turn:3});
  assert.equal(checkingPieces(save,1).length,1);
  const good = search(save,{budgetMs:240,maxDepth:3,maxNodes:1100});
  const next = applyLegal(save,good.move).state;
  assert.notEqual(next.result?.winnerTeam,0);
  assert.equal(checkingPieces(next,1).length,0);
});

test("FFA looks for valuable multi-checks, baselines stay legal for all seats",()=>{
  const state = createState("FFA",cases.tripleKnight);
  const result = search(state,{budgetMs:220,maxDepth:2,maxNodes:550});
  assert.ok(resolveMove(state,result.move));
  const next = applyLegal(state,result.move).state;
  assert.ok(next.points[0] >= 5, squareName(result.move.to));

  for (const rules of ["FFA","Teams"]) {
    let board = createState(rules);
    const rand = seededRandom(9248);
    for (let i=0;i<40 && !board.result;i++) {
      for (const method of ["random","greedy","tactical"]) assert.ok(resolveMove(board,chooseBaseline(board,method,rand)));
      const move = chooseBaseline(board,"random",rand);
      board = applyLegal(board,move).state;
    }
  }
});

test("bounded iterative search leaves a legal fallback and supports deterministic node budget",()=>{
  const state = createState();
  const tight = search(state,{budgetMs:1,maxNodes:1});
  assert.ok(resolveMove(state,tight.move));
  const options = {budgetMs:2000,maxNodes:100,maxDepth:4};
  const a = search(state,options);
  const b = search(state,options);
  assert.deepEqual(a.move,b.move);
  assert.equal(a.depth,b.depth);
  assert.ok(a.nodes <= 100);
  assert.ok(legalMoves(state).length > 15);
});

test("partial root search rejects a king capture that hands first place to a rival",()=>{
  const state = createState("FFA",{pieces:{d1:"rk",g6:"rr",g8:"bk"},inactive:[2,3]});
  state.points[1] = 21;
  const greedy = chooseBaseline(state);
  assert.deepEqual(applyLegal(state,greedy).state.result.winners,[1]);
  const response = search(state,{budgetMs:300,maxDepth:4,maxNodes:2});
  assert.equal(response.depth,0);
  assert.equal(response.nodes,2);
  assert.ok(resolveMove(state,response.move));
  assert.equal(applyLegal(state,response.move).state.result,null);
});
