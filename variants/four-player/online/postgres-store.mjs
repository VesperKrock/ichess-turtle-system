export function supabaseStore(url, serverKey) {
  const headers = {apikey:serverKey,Authorization:"Bearer "+serverKey,"Content-Type":"application/json"};
  async function rpc(name, args) {
    const response = await fetch(url+"/rest/v1/rpc/four_player_"+name,{
      method:"POST",headers,body:JSON.stringify(args),signal:AbortSignal.timeout(4000),redirect:"error"
    });
    if (!response.ok) throw new Error("4PC datastore unavailable");
    return response.json();
  }
  return {
    read:code=>rpc("room_read",{p_code:code}),
    head:(code,revision,digest)=>rpc("room_head",{p_code:code,p_revision:revision,p_digest:digest}),
    owner:digest=>rpc("room_owner",{p_owner:digest}),
    create:(code,digest,room)=>rpc("room_create",{p_code:code,p_owner:digest,p_room:room}),
    due:ticket=>rpc("room_due",{p_ticket:ticket}),
    cas:(code,revision,room)=>rpc("room_cas",{p_code:code,p_revision:revision,p_room:room})
  };
}
