import { ONLINE_ROTATION_KEY, openOnlineClient } from "./client.mjs?v=4pc-r3";
import { node, seatLabels } from "../presentation.mjs?v=4pc-polish";
import { resolveMove, squareName } from "../engine.mjs";

const text = {
  online:["Chơi online","Play online"], title:["Chơi online · Cờ vua 4 người","Play online · Four-Player Chess"],
  info:["Thông tin bàn","Table information"], name:["Tên (tùy chọn)","Name (optional)"],
  time:["Thời gian","Time control"], code:["Mã bàn 4PC hoặc link mời","4PC room code or invite link"],
  create:["Tạo bàn","Create room"], enterCode:["Nhập mã","Enter code"], join:["Vào bàn","Join room"],
  invite:["Link mời","Invite link"], resume:["Kết nối lại","Reconnect"], close:["Đóng","Close"], ready:["Sẵn sàng","Ready"],
  waiting:["Đang chờ đủ người sẵn sàng","Waiting for four ready players"], unready:["Hủy sẵn sàng","Cancel ready"],
  rematch:["Tái đấu","Rematch"], leave:["Rời bàn","Leave table"], copyCode:["Sao chép mã","Copy code"],
  leaveLobby:["Rời bàn và nhường ghế?","Leave the table and give up your seat?"],
  leaveGame:["Rời bàn? Đồng hồ vẫn chạy và bạn có thể kết nối lại.","Leave the table? Your clock keeps running and you can reconnect."],
  addBot:["Thêm Bot","Add bot"], removeBot:["Bỏ Bot","Remove bot"], copiedCode:["Đã sao chép mã.","Code copied."],
  empty:["Ghế trống","Empty seat"], timed:["Vua tự đi","Automatic king"], me:["Bạn","You"], copied:["Đã sao chép link.","Invite link copied."],
  network:["Mất kết nối. Đồng hồ ván vẫn chạy.","Connection lost. The match clock keeps running."],
  notFound:["Không tìm thấy bàn 4PC này.","This 4PC room was not found."], full:["Bàn đã đầy hoặc ván đã bắt đầu.","The room is full or the match has started."],
  stale:["Bàn vừa cập nhật. Hãy thử lại thao tác.","The room just changed. Try the action again."],
  seat:["Ghế không còn hiệu lực.","The seat has expired."], action:["Thao tác chưa hợp lệ ở lượt này.","That action is unavailable now."],
  illegal:["Nước đi không hợp lệ.","That move is illegal."], unavailable:["Dịch vụ 4PC đang bận.","The 4PC service is unavailable."],
  storage:["Thiết bị không lưu được ghế để kết nối lại.","This device cannot save your seat for reconnection."],
  history:["Đang đồng bộ lại biên bản.","Resynchronizing the game record."], version:["Phiên bản luật không khớp.","The rules version differs."]
};

const clockText = ms => {
  const seconds = Math.max(0,Math.ceil(ms/1000));
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
};

const markup = '<div class="panel-title"><h2 id="fp-online-title"></h2><button class="fp-online-close" type="button" data-online="close"></button></div>' +
  '<form id="fp-admit"><div class="fp-admit-tabs"><button type="button" data-online="createTab"></button><button type="button" data-online="joinTab"></button></div>' +
  '<label><span data-online-text="name"></span><input id="fp-online-name" type="text" maxlength="32" autocomplete="off"></label>' +
  '<div id="fp-create-fields" class="setup-fields"><label><span data-online-text="time"></span><select id="fp-online-time"><option>3+2</option><option selected>5+0</option><option>10+5</option><option>15+10</option></select></label>' +
  '<label><span>FFA / Teams</span><select id="fp-online-rules"><option>FFA</option><option>Teams</option></select></label></div>' +
  '<label id="fp-join-field" hidden><span data-online-text="code"></span><input maxlength="240" id="fp-online-code" autocomplete="off"></label>' +
  '<div class="dialog-actions"><button type="button" data-online="resume"></button><button type="submit" class="primary" data-online="create"></button><button type="submit" class="primary" data-online="join"></button></div></form>' +
  '<section id="fp-room" hidden><div class="fp-room-heading"><p id="fp-room-id"></p><button type="button" data-online="copyCode"></button></div><ol id="fp-room-roster"></ol><div class="dialog-actions">' +
  '<button data-online="invite"></button><button class="primary" data-online="ready"></button><button class="primary" data-online="rematch"></button>' +
  '</div></section><p role="status" id="fp-online-error"></p>';

function parseCode(raw) {
  const code=raw.trim().replace(/^4PC[-\s]*/i,"");
  if (/^[0-9]{6}$/.test(code)) return code;
  try {
    const link=new URL(code);
    if (link.origin===location.origin && link.pathname.replace(/index\.html$/,"")===location.pathname.replace(/index\.html$/,"")) {
      return link.searchParams.get("4pcRoom") ?? "";
    }
  } catch {}
  return "";
}

export function mountOnline(root,config,{language,accept,disconnect,announce,visible,refresh}) {
  const dialog = node("dialog");
  dialog.id="fp-online-dialog";
  dialog.className="ichess-room-dialog";
  dialog.setAttribute("aria-labelledby","fp-online-title");
  dialog.innerHTML=markup;
  root.querySelector(".four-shell").append(dialog);
  const $ = id => root.getElementById(id);
  let status = "";
  let active = false;
  let pending = false;
  let matchId = null;
  let tab = "create";
  let botGame=null;
  let botJob=null;
  let botWorker=null;
  let botTimer;
  let claiming=false;
  let lastClaim=0;
  const tr = key => (text[key] ?? text.unavailable)[language()==="vi" ? 0 : 1];
  const button = key => dialog.querySelector('[data-online="'+key+'"]');
  const client = openOnlineClient(config,{
    change(view,game) {
      botGame=game;
      if (!view) disconnect();
      else {
        let rotation=(4-view.seat)%4;
        try {
          const saved=JSON.parse(localStorage.getItem(ONLINE_ROTATION_KEY));
          if (saved?.code===view.code && saved.seat===view.seat && [0,1,2,3].includes(saved.rotation)) rotation=saved.rotation;
          else if (view.code===restoredRoom && [0,1,2,3].includes(saved)) {
            rotation=saved;
            localStorage.setItem(ONLINE_ROTATION_KEY,JSON.stringify({code:view.code,seat:view.seat,rotation}));
          }
        } catch {}
        if (view.match) {
          const players = view.roster.map(entry=>({name:entry?.type==="bot" ? "" : entry?.name ?? "",type:entry?.type ?? "human"}));
          accept({id:view.match.id,rotation,players,game},view);
          if (matchId !== view.match.id) dialog.close();
        } else refresh();
        matchId = view.match?.id;
      }
      draw();
    },
    error(value) {
      status = value;
      draw();
      if (value && active && !dialog.open) announce(tr(value));
      else if (!value && active && !dialog.open) announce("");
    }
  });
  const restoredRoom=client.seat?.code;
  function stopBot() {
    clearTimeout(botTimer);
    botWorker?.terminate();
    botWorker=null;
    botJob=null;
  }
  function driveBot() {
    const {view}=client;
    const match=view?.match;
    const seat=match?.turn;
    const lease=match?.botLease;
    const alive=active && navigator.onLine && !document.hidden && match && !match.result && !match.official && !match.serverBots &&
      botGame && view.roster[seat]?.type==="bot" && !botGame.state.walking?.[seat];
    if (!alive) { if(botJob) stopBot(); return; }
    if (lease?.until>client.time) {
      if (!lease.id || lease.seat!==view.seat || botJob===lease.id) return;
      stopBot();
      botJob=lease.id;
      try {
        botWorker=new Worker(new URL("../bot-worker.mjs",import.meta.url),{type:"module"});
        botWorker.onmessage=({data})=>{
          if (botJob!==lease.id || client.view?.match?.botLease?.id!==lease.id || client.time>=lease.until) return;
          const move=resolveMove(botGame.state,data?.move);
          if (move) client.send("botMove",{seat,lease:lease.id,move:{
            from:squareName(move.from),to:squareName(move.to),...(move.promotion ? {promotion:move.promotion} : {})
          }});
          // Keep the lease marker until a new revision or expiration.
          clearTimeout(botTimer);
          botWorker?.terminate();
          botWorker=null;
        };
        botWorker.onerror=()=>{botWorker?.terminate();botWorker=null;};
        botTimer=setTimeout(()=>{botWorker?.terminate();botWorker=null;},1600);
        botWorker.postMessage({id:lease.id,state:botGame.state,budgetMs:350});
      } catch { botWorker?.terminate();botWorker=null; }
    } else if (!claiming && performance.now()-lastClaim>900) {
      if (botJob) stopBot();
      claiming=true;
      lastClaim=performance.now();
      client.send("botClaim",{seat}).finally(()=>{claiming=false;});
    }
  }
  function draw() {
    const view = client.view;
    const member = view?.roster[view.seat];
    $("fp-online-title").textContent = tr(view ? "info" : "title");
    $("fp-admit").hidden=Boolean(view);
    $("fp-room").hidden=!view;
    for (const item of dialog.querySelectorAll("[data-online-text]")) item.textContent=tr(item.dataset.onlineText);
    for (const item of dialog.querySelectorAll("button[data-online]")) {
      const key=item.dataset.online;
      if (key==="close") {
        item.textContent="×";
        item.setAttribute("aria-label",tr("close"));
      } else if (key==="createTab" || key==="joinTab") {
        item.textContent=tr(key==="createTab"?"create":"enterCode");
        item.setAttribute("aria-pressed",String(key===tab+"Tab"));
      } else item.textContent=tr(key==="ready" && member?.ready || key==="rematch" && member?.rematch ? "unready" : key);
      item.disabled=pending && key!=="close";
    }
    button("resume").hidden=!client.seat;
    $("fp-create-fields").hidden=tab!=="create";
    $("fp-join-field").hidden=tab!=="join";
    button("create").hidden=tab!=="create";
    button("join").hidden=tab!=="join";
    button("ready").hidden=!view || Boolean(view.match);
    const finished=Boolean(view?.match?.result || view?.match?.official);
    button("rematch").hidden=!finished;
    if (view) {
      $("fp-room-id").textContent = "4PC "+view.code+" · "+view.rules+" · "+view.control;
      $("fp-room-roster").replaceChildren(...view.roster.map((entry,seat)=>{
        const color = seatLabels(language())[seat];
        const li=node("li","seat-"+["red","blue","yellow","green"][seat]);
        const player=node("div","fp-room-player");
        player.append(node("strong","",color+(view.seat===seat ? " · "+tr("me") : "")));
        const name=entry ? entry.name || color : tr("empty");
        const ready=entry?.ready && !view.match || entry?.rematch && finished;
        player.append(node("span","",name+(ready && entry.type!=="bot" ? " · "+tr("ready") : "")));
        li.append(player);
        if (view.canConfigureBots && (!entry || entry.type==="bot")) {
          const add=node("button","",tr(entry ? "removeBot" : "addBot"));
          add.type="button";
          add.disabled=pending;
          add.dataset.botSeat=seat;
          add.addEventListener("click",()=>run("botSeat",{seat,enabled:!entry}));
          li.append(add);
        }
        return li;
      }));
    }
    $("fp-online-error").textContent=status ? tr(status) : view && !view.match ? tr("waiting") : "";
  }
  async function run(op, params) {
    if (pending) return;
    pending=true;
    draw();
    try { return await client.send(op,params); }
    finally { pending=false; draw(); }
  }
  function open(code, reconnect = true) {
    if (!visible()) return;
    active=true;
    client.enable();
    if (code) {tab="join";$("fp-online-code").value=code;}
    draw();
    if (!dialog.open) dialog.showModal();
    if (reconnect && client.seat && (!code || client.seat.code===code) && !client.view) {
      run("sync").then(ok=>{if(ok && client.view?.match) dialog.close();});
    }
  }
  function detach() {
    active=false;
    client.disable();
    stopBot();
    dialog.close();
    disconnect();
  }
  dialog.addEventListener("submit",event=>{
    event.preventDefault();
    const name=$("fp-online-name").value;
    if (tab==="create") run("create",{name,rules:$("fp-online-rules").value,control:$("fp-online-time").value,protocol:"r3"});
    else run("join",{code:parseCode($("fp-online-code").value),name});
  });
  dialog.addEventListener("click",event=>{
    const key=event.target.closest("button")?.dataset.online;
    if (key==="close") dialog.close();
    if (key==="resume") run("sync");
    if (key==="createTab" || key==="joinTab") {tab=key==="createTab"?"create":"join";draw();}
    if (key==="ready" || key==="rematch") run(key,{ready:!client.view?.roster[client.view.seat]?.[key]});
    if (key==="copyCode" && client.view) {
      const code=client.view.code;
      navigator.clipboard.writeText(code).then(()=>{status="copiedCode";draw();},()=>window.prompt(tr("code"),code));
    }
    if (key==="invite" && client.view) {
      const url=new URL(window.location.href);
      url.search="";
      url.hash="";
      url.searchParams.set("4pcRoom",client.view.code);
      navigator.clipboard.writeText(url.href).then(()=>{status="copied";draw();},()=>window.prompt(tr("invite"),url.href));
    }
  });
  const timer=setInterval(()=>{
    driveBot();
    const match=client.view?.match;
    if (!active || !match) return;
    for (const clock of root.querySelectorAll("[data-clock-seat]")) {
      const seat=Number(clock.dataset.clockSeat);
      const ticking=seat===match.turn && !match.result && !match.official &&
        !(match.serverBots && client.view.roster[seat]?.type==="bot");
      const elapsed=ticking ? Math.max(0,client.time-match.since) : 0;
      clock.textContent=clockText(match.remaining[seat]-elapsed);
    }
  },200);
  return {
    open, draw,
    move(intent) {return run("move",{move:intent});},
    get pending() {return pending;},
    get hasSeat() {return Boolean(client.seat);},
    get room() {return client.view;},
    tr,
    async exit(callback) {
      if (!window.confirm(tr(client.view?.match ? "leaveGame" : "leaveLobby"))) return;
      if (client.view && !client.view.match && !await run("leave")) return;
      detach();
      callback();
    },
    close() {stopBot();clearInterval(timer); client.close();}
  };
}
