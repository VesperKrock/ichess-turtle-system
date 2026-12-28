import { ONLINE_ROTATION_KEY, openOnlineClient } from "./client.mjs";
import { node, seatLabels } from "../presentation.mjs";

const text = {
  online:["Chơi online","Play online"], info:["Thông tin bàn","Table information"], name:["Tên (tùy chọn)","Name (optional)"],
  time:["Thời gian","Time control"], code:["Mã bàn 4PC","4PC room code"], create:["Tạo bàn","Create room"], join:["Vào bàn","Join room"],
  invite:["Link mời","Invite link"], resume:["Kết nối lại","Reconnect"], close:["Đóng","Close"], ready:["Sẵn sàng","Ready"],
  waiting:["Đang chờ đủ người sẵn sàng","Waiting for four ready players"], unready:["Hủy sẵn sàng","Cancel ready"],
  rematch:["Tái đấu","Rematch"], leave:["Rời phòng chờ","Leave lobby"], local:["Về bàn cùng máy","Back to local game"],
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

const markup = '<div class="panel-title"><h2 id="fp-online-title"></h2><button type="button" data-online="close"></button></div>' +
  '<form id="fp-admit"><label><span data-online-text="name"></span><input id="fp-online-name" type="text" maxlength="32"></label>' +
  '<div class="setup-fields"><label><span data-online-text="time"></span><select id="fp-online-time"><option>3+2</option><option selected>5+0</option><option>10+5</option><option>15+10</option></select></label>' +
  '<label><span>FFA / Teams</span><select id="fp-online-rules"><option>FFA</option><option>Teams</option></select></label></div>' +
  '<button type="button" class="primary" data-online="create"></button><label><span data-online-text="code"></span><input maxlength="10" id="fp-online-code" autocomplete="off"></label>' +
  '<div class="dialog-actions"><button type="submit" data-online="join"></button><button type="button" data-online="resume"></button></div></form>' +
  '<section id="fp-room" hidden><p id="fp-room-id"></p><ol id="fp-room-roster"></ol><div class="dialog-actions">' +
  '<button data-online="invite"></button><button class="primary" data-online="ready"></button><button class="primary" data-online="rematch"></button>' +
  '<button data-online="leave"></button><button data-online="local"></button></div></section><p role="status" id="fp-online-error"></p>';

export function mountOnline(root,config,{language,accept,disconnect,announce,visible}) {
  const dialog = node("dialog");
  dialog.id="fp-online-dialog";
  dialog.setAttribute("aria-labelledby","fp-online-title");
  dialog.innerHTML=markup;
  root.querySelector(".four-shell").append(dialog);
  const $ = id => root.getElementById(id);
  let status = "";
  let active = false;
  let pending = false;
  let matchId = null;
  const tr = key => (text[key] ?? text.unavailable)[language()==="vi" ? 0 : 1];
  const button = key => dialog.querySelector('[data-online="'+key+'"]');
  const client = openOnlineClient(config,{
    change(view,game) {
      if (!view) disconnect();
      else {
        let rotation = 0;
        try { rotation = Number(localStorage.getItem(ONLINE_ROTATION_KEY) ?? 0); } catch {}
        if (view.match) {
          const players = view.roster.map(entry=>({name:entry?.name ?? "",type:"human"}));
          accept({id:view.match.id,rotation:rotation%4,players,game},view);
          if (matchId !== view.match.id) dialog.close();
        }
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
  function draw() {
    const view = client.view;
    const member = view?.roster[view.seat];
    $("fp-online-title").textContent = tr(view ? "info" : "online");
    $("fp-admit").hidden=Boolean(view);
    $("fp-room").hidden=!view;
    for (const item of dialog.querySelectorAll("[data-online-text]")) item.textContent=tr(item.dataset.onlineText);
    for (const item of dialog.querySelectorAll("button[data-online]")) {
      const key=item.dataset.online;
      item.textContent=tr(key==="ready" && member?.ready || key==="rematch" && member?.rematch ? "unready" : key);
      item.disabled=pending && key!=="close";
    }
    button("resume").hidden=!client.seat;
    button("ready").hidden=!view || Boolean(view.match);
    button("leave").hidden=!view || Boolean(view.match);
    button("rematch").hidden=!view?.match?.result;
    if (view) {
      $("fp-room-id").textContent = "4PC "+view.code+" · "+view.rules+" · "+view.control;
      $("fp-room-roster").replaceChildren(...view.roster.map((entry,seat)=>{
        const color = seatLabels(language())[seat];
        const name = entry ? entry.name || color : tr("empty");
        const mark = entry?.ready && !view.match || entry?.rematch ? " · "+tr("ready") : "";
        return node("li","",color+" · "+name+(view.seat===seat ? " ("+tr("me")+")" : "")+mark);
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
    if (code) $("fp-online-code").value=code;
    draw();
    if (!dialog.open) dialog.showModal();
    if (reconnect && client.seat && (!code || client.seat.code===code) && !client.view) {
      run("sync").then(ok=>{if(ok && client.view?.match) dialog.close();});
    }
  }
  function detach() {
    active=false;
    client.disable();
    dialog.close();
    disconnect();
  }
  dialog.addEventListener("submit",event=>{
    event.preventDefault();
    const code=$("fp-online-code").value.trim().replace(/^4PC[-\s]*/i,"");
    run("join",{code,name:$("fp-online-name").value});
  });
  dialog.addEventListener("click",event=>{
    const key=event.target.closest("button")?.dataset.online;
    if (key==="close") dialog.close();
    if (key==="local") detach();
    if (key==="resume") run("sync");
    if (key==="create") run("create",{name:$("fp-online-name").value,rules:$("fp-online-rules").value,control:$("fp-online-time").value});
    if (key==="leave") run("leave").then(ok=>{if(ok) detach();});
    if (key==="ready" || key==="rematch") run(key,{ready:!client.view?.roster[client.view.seat]?.[key]});
    if (key==="invite" && client.view) {
      const url=new URL(window.location.href);
      url.search="";
      url.hash="";
      url.searchParams.set("4pcRoom",client.view.code);
      navigator.clipboard.writeText(url.href).then(()=>{status="copied";draw();},()=>window.prompt(tr("invite"),url.href));
    }
  });
  const timer=setInterval(()=>{
    const match=client.view?.match;
    if (!active || !match) return;
    for (const clock of root.querySelectorAll("[data-clock-seat]")) {
      const seat=Number(clock.dataset.clockSeat);
      const elapsed=seat===match.turn && !match.result ? Math.max(0,client.time-match.since) : 0;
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
    close() {clearInterval(timer); client.close();}
  };
}
