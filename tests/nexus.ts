// Two copies of the real game play a ranked match against a local copy of this site, in memory.
// Usage: PORT=5199 npx tsx tests/nexus.ts [seconds]   Games: -nexus a|b -webRoot http://127.0.0.1:5199
import { randomUUID } from "node:crypto";
Object.assign(process.env, { NODE_ENV: "test", META_MOCK: "false", DATABASE_URL: "", SMTP_URL: "" });
const { server } = await import("../backend/start.ts");
const { q } = await import("../backend/db.ts");
const { hash } = await import("../backend/http.ts");
if (!server.listening) await new Promise((r) => server.once("listening", r));
for (const [name, letter] of [["Alpha", "a"], ["Beta", "b"]]) {
  const [{ id }] = await q("insert into users(username,email,password_hash,verified) values($1,$2,$3,true) returning id", [name, name + "@test.invalid", randomUUID()]);
  await q("insert into tokens values($1,$2,'device',now()+interval '1 day')", [hash(letter.repeat(64)), id]);
}
console.log("NEXUS SITE READY");
const show = async () => {
  const events = await q("select e.kind,e.mode,e.status,e.flag,json_agg(json_build_object('user',u.username,'body',s.body,'change',r.after_rating-r.before_rating) order by u.username) reports from events e join submissions s on s.event=e.id join users u on u.id=s.uid left join results r on r.event=e.id and r.uid=s.uid group by e.id order by e.started");
  for (const e of events) console.log("EVENT", JSON.stringify(e));
  console.log("RATINGS", JSON.stringify(await q("select username,rating,played,wins from ratings join users on id=uid order by username")));
};
setTimeout(async () => { await show(); process.exit(0); }, Number(process.argv[2] || 150) * 1000);
