import { z } from "zod";
import { route, check, paging } from "./http.ts";
import { q, tx } from "./db.ts";
const num = z.int().min(0).max(100000000),
  base = {
    schema: z.literal(1),
    duration: num.min(1),
    modified: z.boolean(),
    development: z.boolean(),
  };
export const run = z.strictObject({
  ...base,
  score: num,
  level: num.min(1),
  enemies: num,
  bosses: num,
  combo: num,
  extra: z.record(z.string(), z.unknown()).optional(),
});
const match = z
  .strictObject({
    ...base,
    home: num.max(5),
    away: num.max(5),
    disconnect: z.enum(["none", "home", "away"]),
  })
  .refine((x) =>
    x.disconnect !== "none"
      ? Math.max(x.home, x.away) < 5
      : Math.max(x.home, x.away) === 5 && x.home !== x.away,
  );
const start = {
  requestId: z.uuid(),
  version: z.string().max(40),
  mode: z.string().max(40),
};
for (const solo of [true, false]) {
  const path = "/games/:game/" + (solo ? "runs" : "matches");
  route(
    "post",
    path + (solo ? "/start" : ""),
    "play",
    solo
      ? z.strictObject(start)
      : z.strictObject({ ...start, opponent: z.uuid() }),
    ({ p, b, u }) =>
      tx(async (sql) => {
        const [m] = await sql(
          "select kind,version from modes join rules on modes.game=rules.game and modes.id=rules.mode where modes.game=$1 and modes.id=$2",
          [p.game, b.mode],
        );
        check(
          m &&
            m.version === b.version &&
            (solo ? m.kind === "run" : ["friendly", "ranked"].includes(m.kind)),
          400,
          "Unsupported version or mode",
        );
        if (!solo)
          check(
            b.opponent !== u.id &&
              (
                await sql(
                  "select id from users where id=$1 and verified and not banned",
                  [b.opponent],
                )
              ).length,
          );
        const [e] = await sql(
          "insert into events(game,mode,kind,version,request_id,owner_id,opponent) values($1,$2,$3,$4,$5,$6,$7) on conflict(owner_id,request_id) do update set request_id=excluded.request_id returning *",
          [
            p.game,
            b.mode,
            m.kind,
            b.version,
            b.requestId,
            u.id,
            b.opponent ?? null,
          ],
        );
        check(
          e.game === p.game &&
            e.mode === b.mode &&
            e.version === b.version &&
            e.opponent === (b.opponent ?? null),
          409,
          "Request ID conflict",
        );
        await sql(
          "insert into profiles(uid,game) values($1,$2) on conflict do nothing",
          [u.id, p.game],
        );
        return e;
      }),
  );
  const lookup =
    "select * from events where game=$1 and id=$2 and (owner_id=$3 or opponent=$3) and " +
    (solo ? "kind='run'" : "kind in ('ranked','friendly')");
  route("get", path + "/:id", "play", null, async ({ p, u }) => {
    const [e] = await q(lookup, [p.game, p.id, u.id]);
    check(e, 404);
    return e;
  });
  route(
    "post",
    path + "/:id/" + (solo ? "finish" : "result"),
    "play",
    solo ? run : match,
    ({ p, b, u }) =>
      tx(async (sql) => {
        const [e] = await sql(lookup + " for update", [p.game, p.id, u.id]);
        check(e, 404);
        const [prior] = await sql(
          "select body=$3::jsonb same from submissions where event=$1 and uid=$2",
          [e.id, u.id, JSON.stringify(b)],
        );
        if (prior) {
          check(prior.same, 409, "Result already submitted");
          return e;
        }
        check(e.status === "open", 409);
        await sql("insert into submissions values($1,$2,$3)", [
          e.id,
          u.id,
          JSON.stringify(b),
        ]);
        await sql(
          "insert into profiles(uid,game) values($1,$2) on conflict do nothing",
          [u.id, p.game],
        );
        const rows = await sql("select body from submissions where event=$1", [
          e.id,
        ]);
        const invalid = rows.some(({ body: x }) => x.development || x.modified);
        const conflict = rows.some(
          ({ body: x }) =>
            x.home !== b.home ||
            x.away !== b.away ||
            x.disconnect !== b.disconnect ||
            Math.abs(x.duration - b.duration) > 10,
        );
        const status = invalid
          ? "rejected"
          : conflict
            ? "disputed"
            : solo || rows.length === 2
              ? "pending"
              : "open";
        const flag = invalid
          ? "unofficial build"
          : conflict
            ? "conflicting reports"
            : b.duration > (Date.now() - Date.parse(e.started)) / 1000 + 60 ||
                (solo &&
                  (b.score > b.duration * 10000 ||
                    b.combo > b.enemies ||
                    b.bosses > b.level / 10))
              ? "anomaly"
              : b.disconnect && b.disconnect !== "none"
                ? "disconnect"
                : null;
        return (
          await sql(
            "update events set status=$1,flag=$2,finished=case when $1='open' then null else now() end where id=$3 returning *",
            [status, flag, e.id],
          )
        )[0];
      }),
  );
}
export function elo(a: number, b: number, win: boolean, k: number) {
  return Math.round(k * ((win ? 1 : 0) - 1 / (1 + 10 ** ((b - a) / 400))));
}
route(
  "post",
  "/admin/events/:id",
  "admin",
  z.strictObject({
    decision: z.enum(["valid", "rejected"]),
    reason: z.string().min(4).max(300),
  }),
  ({ p, b, u }) =>
    tx(async (sql) => {
      const [e] = await sql("select * from events where id=$1 for update", [
        p.id,
      ]);
      check(e, 404);
      check(
        e.status === "pending" ||
          (e.status === "disputed" && b.decision === "rejected"),
        409,
        "Not reviewable",
      );
      check(
        u.id !== e.owner_id && u.id !== e.opponent,
        403,
        "Independent review required",
      );
      if (b.decision === "valid") {
        const ids = e.kind === "run" ? [e.owner_id] : [e.owner_id, e.opponent];
        const inputs = await sql(
          "select s.* from submissions s join users u on s.uid=u.id where s.event=$1 and not u.banned and u.verified order by uid",
          [e.id],
        );
        check(
          inputs.length === ids.length &&
            ids.every((id) => inputs.some((i) => i.uid === id)),
        );
        const x = inputs.find((i) => i.uid === e.owner_id).body;
        const [r] = await sql(
          "select * from rules where game=$1 and mode=$2 for update",
          [e.game, e.mode],
        );
        check(r.version === e.version);
        const ranked = e.kind === "ranked";
        const ratings = await sql(
          "select * from ratings where game=$1 and mode=$2 and uid in ($3,$4)",
          [e.game, e.mode, e.owner_id, e.opponent],
        );
        const old = ids.map(
          (id) =>
            ratings.find((t) => t.uid === id) || {
              rating: r.initial,
              played: 0,
            },
        );
        const homeWins =
          x.disconnect === "away" ||
          (x.disconnect === "none" && x.home > x.away);
        const delta = ranked
          ? elo(
              old[0].rating,
              old[1].rating,
              homeWins,
              r.k * (old.some((o) => o.played < r.placements) ? 2 : 1),
            )
          : 0;
        for (const [i, id] of ids.entries()) {
          const win = i ? !homeWins : homeWins,
            after = old[i].rating + (i ? -delta : delta);
          await sql("insert into results values($1,$2,$3,$4,$5,$6,$7)", [
            e.id,
            id,
            x.score ?? (i ? x.away : x.home),
            x.level ?? null,
            e.kind === "run" ? null : win,
            ranked ? old[i].rating : null,
            ranked ? after : null,
          ]);
          if (ranked)
            await sql(
              "insert into ratings values($1,$2,$3,$4,1,$5) on conflict(game,mode,uid) do update set rating=excluded.rating,played=ratings.played+1,wins=ratings.wins+excluded.wins",
              [e.game, e.mode, id, after, Number(win)],
            );
        }
      }
      await sql("update events set status=$1 where id=$2", [b.decision, e.id]);
      await sql("insert into audit(actor,action,target) values($1,$2,$3)", [
        u.id,
        b.decision + " " + b.reason,
        e.id,
      ]);
    }),
);
export function bounds(period: string, date: Date) {
  const a = new Date(date);
  a.setUTCHours(0, 0, 0, 0);
  if (period === "weekly")
    a.setUTCDate(a.getUTCDate() - ((a.getUTCDay() + 6) % 7));
  else a.setUTCDate(1);
  const b = new Date(a);
  if (period === "weekly") b.setUTCDate(a.getUTCDate() + 7);
  else b.setUTCMonth(a.getUTCMonth() + 1);
  return [a, b];
}
route(
  "get",
  "/games/:game/leaderboards/:mode",
  "public",
  null,
  async ({ p, f, u }) => {
    const [m] = await q(
      "select kind,minimum from modes m join rules r on m.game=r.game and m.id=r.mode where m.game=$1 and m.id=$2",
      [p.game, p.mode],
    );
    check(m && ["ranked", "run"].includes(m.kind), 404);
    const period = z
      .enum(["all_time", "weekly", "monthly"])
      .parse(f.period || "all_time");
    let [a, b] =
      period === "all_time"
        ? ["0001-01-01", "9999-12-31"]
        : bounds(
            period,
            f.period_id
              ? new Date(z.iso.date().parse(f.period_id))
              : new Date(),
          );
    if (f.season) {
      const [s] = await q(
        "select * from seasons where id=$1 and game=$2 and mode=$3",
        [f.season, p.game, p.mode],
      );
      check(s);
      a = s.starts;
      b = s.ends;
    }
    const { limit, offset, search } = paging(f);
    const all = m.kind === "ranked" && period === "all_time" && !f.season;
    const source = all
      ? "select uid,rating score,null::int level,null::timestamptz finished from ratings where game=$1 and mode=$2"
      : `with valid as (select r.*,e.finished from results r join events e on r.event=e.id where e.game=$1 and e.mode=$2 and e.status='valid' and e.finished>=$3 and e.finished<$4) ` +
        (m.kind === "run"
          ? "select distinct on(uid) uid,score,level,finished from valid order by uid,score desc,level desc,finished,event"
          : "select uid,round(1000*(count(*) filter(where won)+2.0)/(count(*)+4)) score,null::int level,max(finished) finished from valid group by uid having count(*)>=" +
            Number(m.minimum));
    const rows = await q(
      `with best as (${source}),board as (select row_number() over(order by score desc,level desc,finished,username)::int rank,username,avatar,case when public then username end profile,score::int,level,finished,u.id=$5 mine from best join users u on best.uid=u.id where not banned and $3::timestamptz<$4::timestamptz) select * from board where username ilike $6 and ($7::boolean=false or abs(rank-(select rank from board where mine))<=5) order by rank limit $8 offset $9`,
      [
        p.game,
        p.mode,
        a,
        b,
        u?.id ?? null,
        "%" + search + "%",
        f.around === "me",
        limit,
        offset,
      ],
    );
    return { rows, from: a, to: b, minimum: m.minimum };
  },
);
route("get", "/players/:name", "public", null, async ({ p, u }) => {
  const [player] = await q(
    "select id,username,avatar from users where username=$1 and (public or id=$2) and not banned",
    [p.name, u?.id ?? null],
  );
  check(player, 404, "Private or missing profile");
  const { id, ...safe } = player;
  return {
    ...safe,
    ratings: await q(
      "select game,mode,rating,played,wins from ratings where uid=$1",
      [id],
    ),
    history: await q(
      "select game,mode,finished,score,level,won,before_rating,after_rating,(body->>'duration')::int duration from events e join results r on r.event=e.id join submissions s using(event,uid) where uid=$1 order by finished desc",
      [id],
    ),
    // the best result sent for each solo mode; other players only see it once it has been reviewed
    bests: await q(
      "select distinct on(e.game,e.mode) e.game,e.mode,m.name,(s.body->>'score')::int score,(s.body->>'level')::int level,e.finished,e.status from events e join modes m on m.game=e.game and m.id=e.mode join submissions s on s.event=e.id and s.uid=$1 where e.owner_id=$1 and e.kind='run' and (e.status='valid' or ($2::boolean and e.status='pending')) order by e.game,e.mode,(s.body->>'score')::int desc,e.finished",
      [id, id === u?.id],
    ),
    achievements: await q("select game,name from achievements where uid=$1", [
      id,
    ]),
    profiles:
      id === u?.id
        ? await q("select game,progression from profiles where uid=$1", [id])
        : [],
  };
});
