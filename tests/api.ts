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
await a("/me", { public: true, avatar: "🚀" }, 200, "PATCH");
assert.ok(!("email" in (await b("/players/Alpha"))));
await a("/auth/forgot-password", { email: "alpha@test.invalid" });
const token = readFileSync("outbox/reset-" + A + ".txt", "utf8").split("#")[1];
await a("/auth/reset-password", { token, password: randomUUID() });
await a("/me", undefined, 401);
console.log("Passed", n, "HTTP checks and UTC boundaries");
server.close();
