import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyLegal, checkingPieces, createState, displayCell, legalMoves, resolveMove, squareIndex, squareName, RULES_VERSION } from "../engine.mjs";
import { decodeRecord, decodeSession, encodeRecord } from "../record.mjs";
import { cases } from "./rule-fixtures.mjs";

const at = (state, square) => state.board[squareIndex(square)];
const kings = { h1:"rk", a8:"bk", g14:"yk", n7:"gk" };

function play(state, from, to, promotion) {
  const move = resolveMove(state,{from,to,promotion});
  assert.ok(move,from+"-"+to+" should be legal");
  return applyLegal(state,move);
}

function rotateSquare(name, quarterTurns) {
  const { row,col } = displayCell(squareIndex(name),quarterTurns);
  return squareName((13-row)*14+col);
}

function rotatePosition(pieces, rotation) {
  return Object.fromEntries(Object.entries(pieces).map(([name, piece])=>
    [rotateSquare(name,rotation), "rbyg"[("rbyg".indexOf(piece[0])+rotation)%4]+piece[1]]));
}

test("first three published FFA rounds in game #37701390 replay across all four seats",()=>{
  // These rounds do not move either side's back-rank queen or king.
  // Source: https://www.chess.com/blog/11-Kaizen/my-best-4-player-chess-ever
  const rounds = [
    ["h2-h4","b7-d7","e14-f12","m8-k8"],
    ["h4-h5","d7-e7","j14-i12","n5-l6"],
    ["h5-h6","b8-d8","h13-h11","n10-l9"]
  ];
  let state = createState("FFA");
  for (const round of rounds) {
    for (const [seat,move] of round.entries()) {
      assert.equal(state.turn,seat);
      state = play(state,...move.split("-")).state;
    }
  }
  assert.equal(state.ply,12);
  assert.equal(state.turn,0);
  assert.deepEqual(state.points,[0,0,0,0]);
  for (const [seat,move] of rounds.at(-1).entries()) {
    assert.equal(at(state,move.split("-")[1]).seat,seat);
  }
});

test("iChess v1 en passant lasts across intervening turns in each orientation",()=>{
  for (let seat=0;seat<4;seat++) {
    const rotate = name => rotateSquare(name,seat);
    const pieces = rotatePosition({...kings,d2:"rp",c4:"yp",e4:"gp"},seat);
    const state = createState("FFA",{pieces,turn:seat});
    const first = play(state,rotate("d2"),rotate("d4")).state;
    const second = play(first,rotate("a8"),rotate("b8")).state;
    const byYellow = play(second,rotate("c4"),rotate("d3")).state;
    assert.equal(at(byYellow,rotate("d4")),null);
    assert.equal(byYellow.points[(seat+2)%4],1);

    const third = play(second,rotate("g14"),rotate("g13")).state;
    const byGreen = play(third,rotate("e4"),rotate("d3")).state;
    assert.equal(at(byGreen,rotate("d4")),null);
    assert.equal(byGreen.points[(seat+3)%4],1);
    const expired = play(third,rotate("n7"),rotate("m7")).state;
    assert.equal(expired.ep.length,0);
    assert.equal(expired.turn,seat);
  }
});

test("Teams allied pawn cannot be captured en passant; enemy can capture and promote",()=>{
  const state = createState("Teams",{pieces:{...kings,d2:"rp",c4:"yp",e4:"gp"}});
  const first = play(state,"d2","d4").state;
  const yellow = play(first,"a8","b8").state;
  assert.equal(resolveMove(yellow,{from:"c4",to:"d3"}),null);
  const green = play(yellow,"g14","g13").state;
  const promoted = play(green,"e4","d3","n").state;
  assert.equal(at(promoted,"d4"),null);
  assert.equal(at(promoted,"d3").kind,"n");
  assert.deepEqual(green.points,[0,0,0,0]);
});

test("FFA third-party line exposes king; the capturing side earns one royal award",()=>{
  const setup = { pieces:{d1:"rk",g7:"rr",a8:"bk",g6:"br",g8:"yk",n7:"gk"} };
  const opened = play(createState("FFA",setup),"g7","h7").state;
  assert.equal(opened.turn,1);
  assert.deepEqual(checkingPieces(opened,2).map(source=>source.piece.seat),[1]);
  assert.equal(opened.ledger.length,0);
  const {state:final,events} = play(opened,"g6","g8");
  assert.equal(final.live[2],false);
  assert.deepEqual(final.points,[0,20,0,0]);
  assert.deepEqual(final.ledger.map(row=>row.reason),["capture"]);
  assert.deepEqual(events.filter(row=>row.kind==="eliminated").map(row=>row.reason),["kingCaptured"]);

  const teams = play(createState("Teams",setup),"g7","h7").state;
  assert.equal(resolveMove(teams,{from:"g6",to:"g8"}),null);
});

test("FFA v1 attribution uses newest active check source, once per king",()=>{
  const pieces = {f13:"rk",e11:"rr",d14:"bk",k14:"yk",e13:"yb",n7:"gk"};
  const state = createState("FFA",{pieces});
  assert.deepEqual(checkingPieces(state,1).map(source=>source.piece.seat),[2]);
  const mate = play(state,"e11","d11").state;
  assert.equal(mate.live[1],false);
  assert.equal(at(mate,"d14").dead,true);
  assert.deepEqual(mate.points,[20,0,0,0]);
  assert.equal(mate.ledger.filter(row=>row.reason==="mate").length,1);
});

test("FFA capture and multi-check both score, while stalemate can win on points",()=>{
  const multi = createState("FFA",{pieces:{...cases.doubleKnight.pieces,h8:"bp"}});
  const hit = play(multi,...cases.doubleKnight.move).state;
  assert.deepEqual(hit.ledger.map(row=>[row.reason,row.delta]),[["capture",1],["multiCheck",5]]);
  assert.equal(hit.points[0],6);
  assert.equal(new Set(hit.ledger.map(row=>row.id)).size,hit.ledger.length);

  const state = createState("FFA",{...cases.pat,inactive:[2,3]});
  const ended = play(state,...cases.pat.move).state;
  assert.equal(ended.result.reason,"lastStanding");
  assert.deepEqual(ended.result.winners,[1]);
  assert.deepEqual(ended.ledger.map(row=>[row.reason,row.delta]),[["selfStalemate",20]]);
  assert.equal(legalMoves(ended).length,0);
});

test("iChess v1 quiet count ignores skipped seats and resets on gray capture",()=>{
  const pieces = {d1:"rk",h1:"rr",d14:"bk",d13:"bb",n7:"gk",k2:"gr",g14:"yk"};
  const ready = createState("FFA",{pieces,inactive:[1,2],quiet:[49,0,0,50]});
  const quiet = play(ready,"h1","h2").state;
  assert.equal(quiet.result.reason,"fiftyMoves");
  assert.deepEqual(quiet.points,[10,0,0,10]);

  const captureBoard = createState("FFA",{pieces:{...pieces,h3:"bp"},inactive:[1,2],quiet:[49,0,0,50]});
  const capture = play(captureBoard,"h1","h3").state;
  assert.equal(capture.result,null);
  assert.deepEqual(capture.quiet,[0,0,0,0]);
  assert.deepEqual(capture.points,[0,0,0,0]);
});

test("Gameplay ZIP v1 session and annotated record retain redo cursor, language-independent names and notes",async()=>{
  const rawSession = await readFile(new URL("./fixtures/gameplay-v1-session.json",import.meta.url),"utf8");
  const rawRecord = await readFile(new URL("./fixtures/gameplay-v1-record.txt",import.meta.url),"utf8");
  const session = decodeSession(rawSession);
  assert.equal(RULES_VERSION,"ichess-4pc-offline/1");
  assert.equal(session.game.ply,3);
  assert.equal(session.game.length,4);
  assert.equal(session.rotation,2);
  assert.equal(session.players[0].name,"Người Đỏ");
  assert.equal(session.game.redo(),true);
  assert.equal(at(session.game.state,"k8").seat,3);
  const replay = decodeRecord(rawRecord);
  assert.deepEqual(replay.game.state,session.game.state);
  assert.equal(replay.parsed[2].annotation,"!?");
  assert.equal(replay.parsed[2].comment,"Ghi chú từ Gameplay\nGiữ dòng thứ hai.");
  assert.equal(decodeRecord(encodeRecord(replay.game,replay.players,replay.parsed)).parsed[2].comment,replay.parsed[2].comment);
});
