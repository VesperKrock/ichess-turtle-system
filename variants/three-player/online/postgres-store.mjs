export function supabaseStore(url, key) {
  const headers = { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" };
  async function rows(method, params, body, prefer = "return=representation") {
    const suffix = new URLSearchParams(params);
    const reply = await fetch(url + "/rest/v1/three_player_rooms?" + suffix, {
      method, headers: { ...headers, Prefer: prefer }, body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(4000), redirect: "error"
    });
    if (!reply.ok) throw new Error("3PC datastore unavailable");
    return reply.json();
  }

  return {
    async read(code) { return (await rows("GET", { code: "eq." + code, select: "room" }))[0]?.room; },
    async owner(hash) { return (await rows("GET", { creator_hash: "eq." + hash, select: "room" }))[0]?.room; },
    async create(room, hash) {
      try {
        return (await rows("POST", { select: "code" }, { code: room.code, creator_hash: hash, room })).length === 1;
      } catch (error) {
        if (await this.read(room.code) || await this.owner(hash)) return false;
        throw error;
      }
    },
    async due(now, limit) {
      return rows("GET", { select: "code,revision,lease_attempts", due_at: "lte." + now, lease_until: "lte." + now,
        order: "due_at.asc,code.asc", limit });
    },
    async lease(code, revision, now, leaseId, attempts = 0) {
      return (await rows("PATCH", { code: "eq." + code, revision: "eq." + revision, due_at: "lte." + now,
        lease_until: "lte." + now, lease_attempts: "eq." + attempts, select: "room" },
        { lease_id: leaseId, lease_until: now + 5000, lease_attempts: Math.min(3, attempts + 1) }))[0]?.room;
    },
    async cas(room, expected, due, lease) {
      return (await rows("PATCH", { code: "eq." + room.code, revision: "eq." + expected, select: "revision",
        ...(lease ? { lease_id: "eq." + lease } : {}) },
        { room, revision: room.revision, due_at: due, lease_id: null, lease_until: 0, lease_attempts: 0 })).length === 1;
    }
  };
}
