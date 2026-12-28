import assert from "node:assert/strict";
import { test } from "node:test";
import { SQUARES, SEATS, squareIndex, squareName, displayCell, createState, legalMoves, resolveMove, applyLegal,
  checkingPieces, FourPlayerGame, seededRandom, positionKey } from "../engine.mjs";
import { defaultPlayers, encodeRecord, decodeRecord } from "../record.mjs";
import { castle, cases, ep, historicalTeams, modernRoyals, outside, promotion } from "./rule-fixtures.mjs";

const p = (state, at) => state.board[squareIndex(at)];
const name = piece => SEATS[piece.seat][0] + piece.kind;
const turn = (state, from, to, promotion) => {
  const move = resolveMove(state, { from, to, promotion });
  assert.ok(move, "expected legal " + from + "-" + to);
  return applyLegal(state, move);
};
const has = (state, from, to) => legalMoves(state, from).some(move => squareName(move.to) === to);
const list = game => game.history().map(({ seat,round }) => [seat,round]);
const seed = 0x4a21;

test("Modern FEN4 fixture, mask and stable display rotation", () => {
  const state = createState();
  assert.equal(SQUARES.length, 160);
  assert.equal(state.board.length - SQUARES.length, 36);
  assert.ok(outside.every(sq => squareIndex(sq) === -1));
  assert.equal(state.board.filter(Boolean).length, 64);
  for (const [square, piece] of modernRoyals) assert.equal(name(p(state,square)),piece);
  assert.deepEqual(displayCell(squareIndex("h1")), { col:7,row:13 });
  assert.deepEqual(displayCell(squareIndex("h1"), 1), { col:0,row:7 });
  for (let i=0; i<4; i++) assert.equal(new Set(SQUARES.map(at => JSON.stringify(displayCell(at,i)))).size, 160);
});

test("four pawn directions, jump clearance, capturable diagonals and holes", () => {
  const state = createState();
  for (const [seat, [from, to]] of [["d2","d4"],["b4","d4"],["d13","d11"],["m4","k4"]].entries()) {
    assert.ok(legalMoves(state,from,seat).some(move => squareName(move.to) === to));
  }
  const blocked = createState("FFA",{pieces:{ d1:"rk", h2:"rp", h3:"bn", g3:"bb", a8:"bk", g14:"yk", n7:"gk" }});
  assert.deepEqual(legalMoves(blocked,"h2").map(m=>squareName(m.to)),["g3"]);
  const ray = createState("FFA",{pieces:{d1:"rk", g9:"rb", a8:"bk", g14:"yk", n7:"gk"}});
  assert.ok(has(ray,"g9","e11"));
  assert.equal(has(ray,"g9","b14"),false);
});

test("eight castle destinations and friendly/enemy/intermediate constraints", () => {
  for (const [seat, spec] of castle.entries()) {
    const kings = Object.fromEntries(castle.map((row,i) => [row.king,{seat:i,kind:"k"}]));
    kings[spec.rooks[0]] = { seat,kind:"r" };
    kings[spec.rooks[1]] = { seat,kind:"r" };
    const state = createState("Teams",{pieces:kings,turn:seat});
    for (let side=0; side<2; side++) {
      const {state: next} = turn(state,spec.king,spec.land[side]);
      assert.equal(p(next,spec.land[side]).kind,"k");
      assert.equal(p(next,spec.rookLand[side]).kind,"r");
      assert.equal(p(next,spec.rooks[side]),null);
    }
  }
  const state = createState("FFA",{pieces:{h1:"rk", k1:"rr", d1:"rr", a8:"bk", g14:"yk",n7:"gk", i6:"br", f1:"rn"}});
  assert.equal(has(state,"h1","j1"),false);
  assert.equal(has(state,"h1","f1"),false);
});

test("en passant four directions, expiration, simultaneous windows and self check", () => {
  for (const [seat, fixture] of ep.entries()) {
    const pieces = Object.fromEntries(castle.map((row,i) => [row.king,{seat:i,kind:"k"}]));
    pieces[fixture.push[0]] = {seat,kind:"p"};
    pieces[fixture.capture[0]] = {seat:(seat+1)%4,kind:"p"};
    const state = turn(createState("FFA",{pieces,turn:seat}),...fixture.push).state;
    const next = turn(state,...fixture.capture);
    assert.equal(p(next.state,fixture.push[1]),null);
    assert.equal(next.state.points[(seat+1)%4],1);
  }
  const game = new FourPlayerGame();
  game.play({from:"d2",to:"d4"});
  game.play({from:"b5",to:"d5"});
  assert.equal(game.state.ep.length,2);
  game.play({from:"d13",to:"d12"});
  game.play({from:"m8",to:"l8"});
  assert.deepEqual(game.state.ep.map(right=>right.seat),[1]);
  const pin = createState("FFA",{pieces:{ e1:"rk",a4:"bk",c4:"bp",g14:"yk",n7:"gk",h4:"gr",d2:"rp" }});
  const after = turn(pin,"d2","d4").state;
  assert.equal(has(after,"c4","d3"),false);
});

test("automatic FFA queen and four Teams promotions in all orientations", () => {
  for (const rules of ["FFA","Teams"]) {
    for (const [seat, fixture] of promotion.entries()) {
      const [from,to] = rules === "FFA" ? fixture.ffa : fixture.teams;
      const pieces = Object.fromEntries(castle.map((row,i) => [row.king,{seat:i,kind:"k"}]));
      pieces[from] = {seat,kind:"p"};
      const state = createState(rules,{pieces,turn:seat});
      const options = legalMoves(state,from).filter(move=>squareName(move.to) === to);
      assert.deepEqual(options.map(move=>move.promotion),rules === "FFA" ? ["q"] : ["q","r","b","n"]);
      const result = turn(state,from,to,rules === "Teams" ? "n" : undefined);
      assert.equal(p(result.state,to).promoted,true);
    }
  }
});

test("multi-check ledger and FFA capture value including promoted and gray", () => {
  for (const fixture of [cases.tripleKnight,cases.tripleQueen,cases.doubleKnight,cases.doubleQueen,cases.doubleOnOneKing]) {
    const result = turn(createState("FFA",{pieces:fixture.pieces}),...fixture.move).state;
    assert.equal(result.points[0],fixture.points);
    assert.equal(result.ledger.filter(entry=>entry.reason==="multiCheck").length, fixture.points ? 1 : 0);
  }
  for (const [piece,value] of [["bp",1],["bn",3],["bb",5],["br",5],["bq",9],["bq~",1]]) {
    const state = createState("FFA",{pieces:{ ...cases.exposedKing.pieces, g8:piece, a8:"bk" }});
    const {state:next} = turn(state,"g6","g8");
    assert.equal(next.ledger.find(entry=>entry.reason==="capture").delta,value);
  }
  const {state:next,events} = turn(createState("FFA",cases.gray),...cases.gray.move);
  assert.equal(events[0].piece.dead,true);
  assert.equal(next.points[0],0);
  assert.equal(next.turn,2);
});

test("king capture FFA only, seat elimination, mate, stalemate and Teams result", () => {
  const {state:captured} = turn(createState("FFA",{pieces:cases.exposedKing.pieces}),...cases.exposedKing.move);
  assert.equal(captured.live[1],false);
  assert.deepEqual(captured.ledger.map(entry=>[entry.reason,entry.delta]),[["capture",20]]);
  assert.equal(has(createState("Teams",{pieces:cases.exposedKing.pieces}),...cases.exposedKing.move),false);
  const mate = turn(createState("FFA",cases.mate),...cases.mate.move).state;
  assert.equal(mate.live[1],false);
  assert.equal(p(mate,"d14").dead,true);
  assert.equal(mate.ledger[0].reason,"mate");
  const pat = turn(createState("FFA",cases.pat),...cases.pat.move).state;
  assert.equal(pat.live[1],false);
  assert.equal(pat.points[1],20);
  const teamMate = turn(createState("Teams",cases.mate),...cases.mate.move).state;
  assert.equal(teamMate.result.winnerTeam,0);
  assert.deepEqual(teamMate.result.winners,[0,2]);
  const teamPat = turn(createState("Teams",cases.pat),...cases.pat.move).state;
  assert.equal(teamPat.result.winnerTeam,null);
  assert.deepEqual(teamPat.result.winners,[]);
});

test("pins, double threats, intervening rescue, and allied captures forbidden", () => {
  assert.equal(has(createState("FFA",cases.pinned),...cases.pinned.forbidden),false);
  const double = createState("FFA",{pieces:{g5:"rk",g8:"br",d8:"gb",a8:"bk",g14:"yk",n7:"gk",g4:"rr"}});
  assert.equal(checkingPieces(double,0).length,2);
  assert.equal(has(double,"g4","g6"),false);
  const knightPin = createState("FFA",{pieces:{e6:"rk",h8:"bn",h11:"bk",h5:"gr",n7:"gk",g14:"yk"}});
  assert.equal(has(knightPin,"e6","f7"),false);
  const rescue = createState("Teams",cases.pendingThenRescue);
  const pending = turn(rescue,...cases.pendingThenRescue.move).state;
  assert.equal(pending.result,null);
  assert.equal(checkingPieces(pending,1).length,1);
  // The allied green rook uses the intervening turn to block the yellow rook.
  const saved = turn(pending,...cases.pendingThenRescue.reply).state;
  assert.equal(saved.result,null);
  assert.equal(checkingPieces(saved,1).length,0);
  assert.equal(has(createState("Teams",{pieces:{d1:"rk",g6:"rr",g8:"yb",a8:"bk",g14:"yk",n7:"gk"}}),"g6","g8"),false);
});

test("offline crown ends once, strongest score may belong to an eliminated seat", () => {
  const state = createState("FFA",{pieces:{d1:"rk",g6:"rr",g8:"bk",j14:"yk",n7:"gk",h7:"br"},inactive:[2,3]});
  state.points[1] = 21; // Score accumulated before the fixture position.
  const next = turn(state,"g6","g8").state;
  assert.deepEqual(next.result.winners,[1]);
  assert.equal(next.result.reason,"lastStanding");
  assert.equal(p(next,"h7").dead,true);
  assert.deepEqual(next.ledger.map(entry=>entry.reason),["capture"]);
  assert.equal(legalMoves(next).length,0);
  assert.equal(resolveMove(next,{from:"g8",to:"g9"}),null);
});

test("dead armies stop attacks but remain physical blockers; promotion may capture", () => {
  const state = createState("FFA",{pieces:{d1:"rk",g6:"rr",g8:"bb",g11:"bp",g14:"yk",n7:"gk"},inactive:[1]});
  assert.equal(has(state,"g6","g9"),false);
  assert.equal(checkingPieces(state,0).length,0);
  const {state:cleared} = turn(state,"g6","g8");
  assert.equal(cleared.points[0],0);
  const capture = createState("FFA",{pieces:{d1:"rk",h7:"rp",i8:"bn",a8:"bk",g14:"yk",n7:"gk"}});
  const result = turn(capture,"h7","i8").state;
  assert.equal(p(result,"i8").kind,"q");
  assert.equal(p(result,"i8").promoted,true);
  assert.equal(result.points[0],3);
});

test("repetition, 50 per live seat, insufficient force and FFA shared ranking", () => {
  const game = new FourPlayerGame();
  const cycle = [["e1","f3"],["a5","c6"],["j14","i12"],["n10","l9"],
    ["f3","e1"],["c6","a5"],["i12","j14"],["l9","n10"]];
  for (const [from,to] of [...cycle,...cycle]) assert.ok(game.play({from,to}));
  assert.equal(game.state.result.reason,"repetition");
  assert.deepEqual(game.state.points,[10,10,10,10]);
  assert.deepEqual(game.state.result.winners,[0,1,2,3]);
  const {state:quiet} = turn(createState("FFA",{pieces:{d1:"rk",h1:"rr",a8:"bk",g14:"yk",n7:"gk"},quiet:[49,50,50,50]}),"h1","h2");
  assert.equal(quiet.result.reason,"fiftyMoves");
  const {state:kings} = turn(createState("Teams",{pieces:{d1:"rk",a8:"bk",g14:"yk",n7:"gk"}}),"d1","d2");
  assert.equal(kings.result.reason,"insufficient");
  assert.deepEqual(kings.points,[0,0,0,0]);
});

test("published Teams #519084 produces the recorded win and round-trip",()=>{
  const game = new FourPlayerGame("Teams");
  for (const item of historicalTeams.join(" ").split(" ")) {
    const [from,to] = item.split("-");
    assert.ok(game.play({from,to}),item);
  }
  assert.equal(game.ply,28);
  assert.equal(game.state.result.reason,"checkmate");
  assert.deepEqual(game.state.result.winners,[1,3]);
  assert.deepEqual(decodeRecord(encodeRecord(game,defaultPlayers())).game.state,game.state);
});

test("deterministic seeded playout, versioned restore, redo branches, copy and notes", () => {
  for (const rules of ["FFA","Teams"]) {
    function playout() {
      const rand = seededRandom(seed);
      const game = new FourPlayerGame(rules);
      for (let i=0;i<100 && !game.state.result;i++) {
        const moves = legalMoves(game.state);
        assert.ok(moves.length > 0);
        assert.ok(game.play(moves[Math.floor(rand()*moves.length)]));
        assert.equal(new Set(game.state.ledger.map(entry=>entry.id)).size,game.state.ledger.length);
      }
      return game;
    }
    const game = playout();
    assert.deepEqual(game.exportState(),playout().exportState());
    const original = game.state;
    assert.ok(game.undo());
    const stored = FourPlayerGame.importState(JSON.parse(JSON.stringify(game.exportState())));
    assert.deepEqual(stored.state,game.state);
    assert.ok(stored.redo());
    assert.deepEqual(stored.state,original);
    const notes = [{annotation:"!?",comment:"góc xanh\nthử ♟"}];
    const decoded = decodeRecord(encodeRecord(stored,defaultPlayers(),notes));
    assert.deepEqual(decoded.game.state, original);
    assert.equal(decoded.parsed[0].comment,notes[0].comment);
    assert.deepEqual(list(decoded.game),list(stored));
    assert.equal(positionKey(decoded.game.state),positionKey(stored.state));
    assert.throws(()=>FourPlayerGame.importState({...stored.exportState(),rulesVersion:"unknown"}));
    assert.throws(()=>decodeRecord(encodeRecord(stored,defaultPlayers()).replace(/\d+\. R:/,"99. R:")));
    game.play(legalMoves(game.state)[0]);
    assert.equal(game.redo(),false);
  }
});
