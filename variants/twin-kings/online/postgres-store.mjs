export function supabaseStore(url, serverKey, browserKey, prefix = "tk") {
  const headers = { apikey: serverKey, Authorization: "Bearer " + serverKey, "Content-Type": "application/json" };
  async function rpc(name, args) {
    const response = await fetch(url + "/rest/v1/rpc/" + prefix + "_" + name, {
      method: "POST", headers, body: JSON.stringify(args), redirect: "error", signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw new Error("Twin Kings datastore unavailable");
    return response.json();
  }
  return {
    read: code => rpc("room_read", { p_code: code }),
    owner: digest => rpc("room_owner", { p_owner: digest }),
    create: (code, owner, state) => rpc("room_create", { p_code: code, p_owner: owner, p_state: state }),
    cas: (code, revision, state) => rpc("room_cas", { p_code: code, p_revision: revision, p_state: state }),
    admit: scope => rpc("admit", { p_scope: scope }),
    async legacyExists(code) {
      const params = new URLSearchParams({ select: "room_code", room_code: "eq." + code, status: "neq.abandoned", limit: "1" });
      const response = await fetch(url + "/rest/v1/online_rooms?" + params, {
        headers: { apikey: browserKey }, redirect: "error", signal: AbortSignal.timeout(4000)
      });
      if (!response.ok) throw new Error("Standard room lookup unavailable");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("Invalid Standard room lookup");
      return rows.length > 0;
    }
  };
}
