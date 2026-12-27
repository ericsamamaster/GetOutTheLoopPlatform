import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
Object.assign(process.env, {
  PORT: "0",
  NODE_ENV: "test",
  META_MOCK: "true",
  DATABASE_URL: "",
  SMTP_URL: "",
});
const { server } = await import("../backend/start.ts");
const { q } = await import("../backend/db.ts");
const { bounds } = await import("../backend/competition.ts");
if (!server.listening) await new Promise((r) => server.once("listening", r));
const url = "http://127.0.0.1:" + (server.address() as any).port + "/api/v1";
let n = 0;
function client() {
  let cookie = "";
  return async (
    path: string,
    b?: any,
    status = 200,
    method = b ? "POST" : "GET",
  ) => {
    const res = await fetch(url + path, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(b),
    });
    const j = await res.json();
    assert.equal(res.status, status, path + " " + JSON.stringify(j));
    n++;
    if (res.headers.get("set-cookie"))
      cookie = res.headers.get("set-cookie")!.split(";")[0];
    return j.data;
  };
}
const a = client(),
  b = client(),
  admin = client();
async function register(call: ReturnType<typeof client>, username: string) {
  const email = username.toLowerCase() + "@test.invalid",
    password = randomUUID();
  await call("/auth/register", { email, password, username });
  const [{ id }] = await q("select id from users where email=$1", [email]);
  const token = readFileSync("outbox/verify-" + id + ".txt", "utf8").split(
    "#",
  )[1];
  await call("/auth/verify-email", { token });
  await call("/auth/login", { email, password });
  return id;
}
const A = await register(a, "Alpha"),
  B = await register(b, "Beta"),
  C = await register(admin, "Staff");
await q("update users set admin=true where id=$1", [C]);
await a("/admin/users", undefined, 403);
await client()("/me", undefined, 401);
await a("/players/Beta", undefined, 404);
const link = await a("/accounts/meta/link", {});
await b("/accounts/meta/callback", { ...link, state: "x".repeat(64) }, 400);
await a("/accounts/meta/callback", link);
await a("/accounts/meta/callback", link, 400);
await a("/auth/meta/game-session", { proof: link.proof }, 400);
await a("/auth/meta/game-session", {
  proof: (await a("/accounts/meta/link", {})).proof,
});
await a("/accounts/meta/link", {}, 200, "DELETE");
const game = "/games/ricochet/",
  version = "1.0.0",
  start = { version, mode: "pit", requestId: randomUUID() },
  base = { schema: 1, duration: 20, development: false, modified: false };
const e = await a(game + "runs/start", start);
assert.equal((await a(game + "runs/start", start)).id, e.id);
const finish = game + "runs/" + e.id + "/finish",
  data = { ...base, level: 2, enemies: 4, combo: 2, bosses: 0, score: 400 };
await b(finish, data, 404);
await a(finish, data);
await a(finish, data);
await a(finish, { ...data, score: 500 }, 409);
const approve = (id: string, status = 200) =>
  admin(
    "/admin/events/" + id,
    { decision: "valid", reason: "test only" },
    status,
  );
await approve(e.id);
await approve(e.id, 409);
assert.equal(
  (await a(game + "leaderboards/pit?period=weekly")).rows[0].score,
  400,
);
await a("/games/other/runs/" + e.id, undefined, 404);
async function match(mode: string, conflict = false) {
  const m = await a(game + "matches", {
    version,
    mode,
    requestId: randomUUID(),
    opponent: B,
  });
  const path = game + "matches/" + m.id + "/result",
    body = { ...base, home: 5, away: 2, disconnect: "none" };
  await a(path, body);
  await approve(m.id, 409);
  await b(path, { ...body, away: conflict ? 3 : 2 });
  await approve(m.id, conflict ? 409 : 200);
  await approve(m.id, 409);
}
await match("quick");
await match("nexus", true);
assert.equal((await a(game + "leaderboards/nexus")).rows.length, 0);
await match("nexus");
assert.equal((await a(game + "leaderboards/nexus")).rows[0].score, 1032);
assert.equal(
  (await a(game + "leaderboards/nexus?period=monthly")).rows.length,
  0,
);
await a("/players/Alpha");
assert.equal(
  bounds("weekly", new Date("2026-01-04T23:59Z"))[1].toISOString(),
  "2026-01-05T00:00:00.000Z",
);
assert.equal(
  bounds("monthly", new Date("2024-02-29"))[1].toISOString(),
  "2024-03-01T00:00:00.000Z",
);
await admin("/admin/users");
await admin("/admin/events?status=valid");
await admin("/admin/games", {
  ...(await a("/games/ricochet")),
  id: "other",
  name: "Test game",
});
await admin("/admin/modes", {
  game: "other",
  id: "pit",
  name: "Survival",
  description: "Test",
  kind: "run",
});
await admin("/admin/rules", {
  game: "other",
  mode: "pit",
  version,
  k: 32,
  initial: 1000,
  minimum: 5,
  placements: 5,
});
assert.equal((await a("/games/other/leaderboards/pit")).rows.length, 0);
const testRun = await a(game + "runs/start", {
  ...start,
  requestId: randomUUID(),
});
assert.equal(
  (
    await a(game + "runs/" + testRun.id + "/finish", {
      ...data,
      development: true,
    })
  ).status,
  "rejected",
);
await approve(testRun.id, 409);
// Headset link and personal bests
function headset(token: string) {
  return async (path: string, b?: any, status = 200, method = b ? "POST" : "GET") => {
    const res = await fetch(url + path, {
      method,
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify(b),
    });
    const j = await res.json();
    assert.equal(res.status, status, path + " " + JSON.stringify(j));
    n++;
    return j.data;
  };
}
const guest = client();
const pair = await guest("/auth/device/start", {});
assert.match(pair.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
assert.equal((await guest("/auth/device/claim", { device: pair.device })).status, "pending");
await guest("/accounts/devices", { code: pair.code }, 401);
await b("/accounts/devices", { code: "AAAA-AAAA" }, 400);
await b("/accounts/devices", { code: pair.code.toLowerCase().replace("-", " ") });
await a("/accounts/devices", { code: pair.code }, 400);
const linked = await guest("/auth/device/claim", { device: pair.device });
assert.equal(linked.username, "Beta");
await guest("/auth/device/claim", { device: pair.device }, 404);
const quest = headset(linked.token);
assert.equal((await quest("/device")).username, "Beta");
await quest("/me", undefined, 401);
await b("/device", undefined, 401);
const best = game + "personal-bests/pit",
  record = { ...data, version, requestId: randomUUID(), duration: 600, level: 12, enemies: 90, bosses: 1, combo: 9, score: 5000 };
await guest(best, record, 401);
assert.deepEqual(await quest(best, record), { registered: true, best: 5000 });
assert.deepEqual(await quest(best, record), { registered: false, best: 5000 });
assert.equal((await quest(best, { ...record, requestId: randomUUID(), score: 4000 })).registered, false);
assert.equal((await quest(best, { ...record, requestId: randomUUID(), score: 7000 })).best, 7000);
assert.deepEqual(
  await quest(best, { ...record, requestId: randomUUID(), score: 9000, development: true }),
  { registered: false, best: 7000 },
);
await quest(best, { ...record, requestId: randomUUID(), score: 9000, version: "0.1" }, 400);
await quest(game + "personal-bests/story", { ...record, requestId: randomUUID(), score: 9000 }, 400);
const own = (await b("/players/Beta")).bests;
assert.deepEqual([own.length, own[0].score, own[0].level, own[0].status], [1, 7000, 12, "pending"]);
await b("/me", { public: true, avatar: "⚡" }, 200, "PATCH");
assert.equal((await a("/players/Beta")).bests.length, 0);
assert.equal((await a(game + "leaderboards/pit")).rows.length, 1);
const [sent] = await q("select e.id from events e join submissions s on s.event=e.id where s.uid=$1 and (s.body->>'score')::int=7000", [B]);
await approve(sent.id);
assert.equal((await a(game + "leaderboards/pit")).rows[0].score, 7000);
assert.equal((await a("/players/Beta")).bests[0].status, "valid");
// Ranked duels: two headsets report the same match, the ranking moves by itself only when they agree
const { hash } = await import("../backend/http.ts"); // linked directly: the link itself is tested above and /auth is rate limited
await q("insert into tokens values($1,$2,'device',now()+interval '1 day')", [hash("a".repeat(64)), A]);
const questA = headset("a".repeat(64));
const duels = game + "duels/nexus",
  won = { ...base, duration: 200, home: 5, away: 3, disconnect: "none" },
  duel = (key: string, side: string, result: any) => ({ key, version, side, result });
const before = [await questA(duels), await quest(duels)];
assert.equal(before[0].rating + before[1].rating, 2000);
let key = randomUUID();
await guest(duels, duel(key, "home", won), 401);
await a(duels, duel(key, "home", won), 401);
assert.equal((await quest(duels, duel(key, "away", won))).status, "open"); // the guest may be first
assert.equal((await quest(duels, duel(key, "away", won))).status, "open"); // asking again changes nothing
await quest(duels, duel(key, "home", won), 409); // nobody plays both sides
assert.deepEqual([(await questA(duels)).rating, (await quest(duels)).rating], [before[0].rating, before[1].rating]);
const [ra, rb] = [await questA(duels, duel(key, "home", won)), await quest(duels, duel(key, "away", won))];
assert.deepEqual([ra.status, rb.status], ["valid", "valid"]);
assert.ok(ra.change > 0 && rb.change === -ra.change);
assert.deepEqual([ra.rating, rb.rating], [before[0].rating + ra.change, before[1].rating + rb.change]);
assert.equal(ra.played, before[0].played + 1);
assert.equal(ra.rank, 1);
assert.equal((await questA(duels, duel(key, "home", won))).rating, ra.rating); // sent twice, counted once
await questA(duels, duel(key, "home", { ...won, away: 4 }), 409);
key = randomUUID(); // they disagree
await questA(duels, duel(key, "home", won));
assert.equal((await quest(duels, duel(key, "away", { ...won, home: 3, away: 5 }))).status, "disputed");
key = randomUUID(); // both at the same moment
const both = await Promise.all([questA(duels, duel(key, "home", { ...won, home: 1, away: 5 })), quest(duels, duel(key, "away", { ...won, home: 1, away: 5 }))]);
assert.deepEqual(both.map((r) => r.status).sort(), ["open", "valid"]);
key = randomUUID(); // the host leaves: both say so, the last point reached only one of them
await questA(duels, duel(key, "home", { ...won, home: 2, away: 1, disconnect: "home" }));
const left = await quest(duels, duel(key, "away", { ...won, home: 2, away: 2, disconnect: "home" }));
assert.ok(left.status === "valid" && left.change > 0);
key = randomUUID(); // impossible match: a person looks at it
await questA(duels, duel(key, "home", { ...won, duration: 5 }));
assert.equal((await quest(duels, duel(key, "away", { ...won, duration: 5 }))).status, "pending");
key = randomUUID();
assert.equal((await questA(duels, duel(key, "home", { ...won, development: true }))).status, "rejected");
await questA(game + "duels/pit", duel(randomUUID(), "home", won), 400);
await questA(duels, duel(randomUUID(), "home", { ...won, home: 4 }), 400);
const board = (await a(game + "leaderboards/nexus")).rows;
assert.equal(board[0].score + board[1].score, 2000);
assert.equal((await b("/me/devices")).linked, 1);
await b("/me/devices", {}, 200, "DELETE");
await quest("/device", undefined, 401);
await a("/me", { public: true, avatar: "🚀" }, 200, "PATCH");
assert.ok(!("email" in (await b("/players/Alpha"))));
await a("/auth/forgot-password", { email: "alpha@test.invalid" });
const token = readFileSync("outbox/reset-" + A + ".txt", "utf8").split("#")[1];
await a("/auth/reset-password", { token, password: randomUUID() });
await a("/me", undefined, 401);
console.log("Passed", n, "HTTP checks and UTC boundaries");
server.close();
