import { z } from "zod";
import { route, check } from "./http.ts";
import { q, tx } from "./db.ts";
import { match, settle } from "./competition.ts";
// A ranked duel played on two headsets. Both know a secret key for the match (it only travels between them), and each one
// reports the result with its own linked account. Two reports that agree update the ranking at once; anything else is
// never counted on its own: a single report stays open and a disagreement waits for an administrator.
const report = z.strictObject({
  key: z.uuid(),
  version: z.string().max(40),
  side: z.enum(["home", "away"]),
  result: match,
});
const quickest = 15; // seconds: nobody wins five points faster than this
async function standing(sql: any, game: string, mode: string, uid: string) {
  const [r] = await sql(
    "select coalesce(t.rating,r.initial)::int rating,coalesce(t.played,0)::int played,coalesce(t.wins,0)::int wins,(select count(*)::int+1 from ratings o join users u on u.id=o.uid and not u.banned where o.game=r.game and o.mode=r.mode and o.rating>t.rating) rank from rules r left join ratings t on t.game=r.game and t.mode=r.mode and t.uid=$3 where r.game=$1 and r.mode=$2",
    [game, mode, uid],
  );
  return { ...r, rank: r.played ? r.rank : 0 };
}
route("get", "/games/:game/duels/:mode", "device", null, async ({ p, u }) => {
  const [m] = await q("select kind from modes where game=$1 and id=$2", [p.game, p.mode]);
  check(m?.kind === "ranked", 404);
  return standing(q, p.game, p.mode, u.id);
});
route("post", "/games/:game/duels/:mode", "device", report, ({ p, b, u }) =>
  tx(async (sql) => {
    const [m] = await sql(
      "select kind,version from modes join rules on modes.game=rules.game and modes.id=rules.mode where modes.game=$1 and modes.id=$2",
      [p.game, p.mode],
    );
    check(m?.kind === "ranked" && m.version === b.version, 400, "Unsupported version or mode");
    const x = b.result,
      home = b.side === "home";
    // both headsets may arrive at the same moment
    await sql("select pg_advisory_xact_lock(hashtextextended($1,0))", [b.key]);
    let [e] = await sql(
      "select e.* from duels d join events e on e.id=d.event where d.key=$1 for update of e",
      [b.key],
    );
    if (!e) {
      [e] = await sql(
        "insert into events(game,mode,kind,version,request_id,owner_id,opponent,started) values($1,$2,'ranked',$3,$4,$5,$6,now()-$7::int*interval '1 second') returning *",
        [p.game, p.mode, b.version, b.key, home ? u.id : null, home ? null : u.id, x.duration],
      );
      await sql("insert into duels values($1,$2)", [b.key, e.id]);
    }
    check(e.game === p.game && e.mode === p.mode, 409, "Another match");
    const mine = home ? e.owner_id : e.opponent,
      other = home ? e.opponent : e.owner_id;
    check(other !== u.id, 409, "Both sides of a match cannot be the same account");
    check(!mine || mine === u.id, 409, "That side already reported");
    const [prior] = await sql(
      "select body=$3::jsonb same from submissions where event=$1 and uid=$2",
      [e.id, u.id, JSON.stringify(x)],
    );
    check(!prior || prior.same, 409, "Result already submitted");
    if (!prior) {
      check(e.status === "open", 409, "Match closed");
      if (!mine)
        [e] = await sql(
          `update events set ${home ? "owner_id" : "opponent"}=$2 where id=$1 returning *`,
          [e.id, u.id],
        );
      await sql("insert into submissions values($1,$2,$3)", [e.id, u.id, JSON.stringify(x)]);
      await sql("insert into profiles(uid,game) values($1,$2) on conflict do nothing", [u.id, p.game]);
      const rows = await sql(
        "select s.body,u.verified and not u.banned ok from submissions s join users u on u.id=s.uid where s.event=$1",
        [e.id],
      );
      const invalid = rows.some((r: any) => r.body.development || r.body.modified);
      // when somebody leaves, the last point may reach only one of the two: who left is what decides
      const conflict = rows.some(
        ({ body: y }: any) =>
          y.disconnect !== x.disconnect ||
          (x.disconnect === "none" && (y.home !== x.home || y.away !== x.away)) ||
          Math.abs(y.duration - x.duration) > 10,
      );
      const odd = rows.some((r: any) => !r.ok) || (x.disconnect === "none" && x.duration < quickest);
      const status = invalid
        ? "rejected"
        : conflict
          ? "disputed"
          : rows.length < 2
            ? "open"
            : odd
              ? "pending"
              : "valid";
      if (status === "valid") {
        await settle(sql, e);
        await sql("insert into audit(actor,action,target) values(null,'valid matching reports',$1)", [e.id]);
      }
      const flag = invalid
        ? "unofficial build"
        : conflict
          ? "conflicting reports"
          : status === "pending"
            ? "anomaly"
            : x.disconnect !== "none"
              ? "disconnect"
              : null;
      [e] = await sql(
        "update events set status=$1,flag=$2,finished=case when $1='open' then null else now() end where id=$3 returning *",
        [status, flag, e.id],
      );
    }
    const [r] = await sql(
      "select (after_rating-before_rating)::int change from results where event=$1 and uid=$2",
      [e.id, u.id],
    );
    return { status: e.status, change: r?.change ?? 0, ...(await standing(sql, p.game, p.mode, u.id)) };
  }),
);
