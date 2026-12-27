// The real game against a local copy of this site, in memory. Usage: PORT=5199 npx tsx tests/headset.ts <game log>
// Start the game with: -webRecords -webRoot http://127.0.0.1:5199
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
Object.assign(process.env, { NODE_ENV: "test", META_MOCK: "false", DATABASE_URL: "", SMTP_URL: "" });
const { server } = await import("../backend/start.ts");
const { q } = await import("../backend/db.ts");
if (!server.listening) await new Promise((r) => server.once("listening", r));
const url = "http://127.0.0.1:" + (server.address() as any).port + "/api/v1";
let cookie = "";
async function call(path: string, b?: any) {
  const res = await fetch(url + path, {
    method: b ? "POST" : "GET",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(b),
  });
  const j = await res.json();
  assert.equal(res.status, 200, path + " " + JSON.stringify(j));
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  return j.data;
}
const email = "tester@test.invalid", password = randomUUID();
await call("/auth/register", { email, password, username: "Tester" });
const [{ id }] = await q("select id from users where email=$1", [email]);
await call("/auth/verify-email", { token: readFileSync("outbox/verify-" + id + ".txt", "utf8").split("#")[1] });
await call("/auth/login", { email, password });
const log = process.argv[2];
async function wait(mark: RegExp, seconds: number) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 300))) {
    const m = existsSync(log) && readFileSync(log, "utf8").match(mark);
    if (m) return m[1];
  }
  throw Error("The game never wrote " + mark);
}
try {
  await call("/accounts/devices", { code: await wait(/WEB_CODE (\S+)/, 90) });
  await wait(/(WEB_READY)/, 90);
  const { bests } = await call("/players/Tester");
  console.log("profile", JSON.stringify(bests));
  assert.deepEqual([bests.length, bests[0].score, bests[0].level, bests[0].status], [1, 8000, 25, "pending"]);
  const sent = await q("select s.body,e.flag from submissions s join events e on s.event=e.id where uid=$1 order by e.finished", [id]);
  console.log("received", JSON.stringify(sent));
  assert.deepEqual(sent.map((x: any) => x.body.score), [5000, 7000, 8000]);
  await wait(/WEB ok   (unlinked)/, 30);
  assert.equal((await call("/me/devices")).linked, 0);
  console.log("HEADSET OK");
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
}
