import { randomInt } from "node:crypto";
import { z } from "zod";
import { q, tx } from "./db.ts";
import { route, origin, hash, secret, check } from "./http.ts";
import { run } from "./competition.ts";
// A headset shows a short code, the signed-in player types it at /link, and the headset receives its own token.
// No password is ever typed in the game. Letters and digits that look alike are left out of the code.
const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
  empty = z.strictObject({}),
  device = z.string().regex(/^[a-f0-9]{64}$/);
route("post", "/auth/device/start", "public", empty, async () => {
  await q("delete from device_links where expires<now()");
  const raw = secret(),
    code = Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join("");
  await q(
    "insert into device_links(code,device,expires) values($1,$2,now()+interval '10 minutes')",
    [hash(code), hash(raw)],
  );
  return {
    device: raw,
    code: code.slice(0, 4) + "-" + code.slice(4),
    url: origin + "/link",
    seconds: 600,
  };
});
route(
  "post",
  "/auth/device/claim",
  "public",
  z.strictObject({ device }),
  ({ b }) =>
    tx(async (sql) => {
      const [link] = await sql(
        "select l.uid,u.username from device_links l left join users u on u.id=l.uid and not u.banned where device=$1 and expires>now() for update of l",
        [hash(b.device)],
      );
      check(link, 404, "Code expired");
      if (!link.uid) return { status: "pending" };
      await sql("delete from device_links where device=$1", [hash(b.device)]);
      check(link.username, 403, "Account unavailable");
      const token = secret();
      await sql(
        "insert into tokens values($1,$2,'device',now()+interval '365 days')",
        [hash(token), link.uid],
      );
      return { status: "linked", token, username: link.username };
    }),
);
route(
  "post",
  "/accounts/devices",
  "user",
  z.strictObject({ code: z.string().max(20) }),
  async ({ u, b }) => {
    const [link] = await q(
      "update device_links set uid=$1 where code=$2 and uid is null and expires>now() returning code",
      [u.id, hash(b.code.toUpperCase().replace(/[^A-Z0-9]/g, ""))],
    );
    check(link, 400, "That code is wrong or has expired");
  },
);
route("get", "/me/devices", "user", null, async ({ u }) => {
  const [row] = await q(
    "select count(*)::int linked from tokens where uid=$1 and kind='device' and expires>now()",
    [u.id],
  );
  return row;
});
route("delete", "/me/devices", "user", empty, async ({ u }) => {
  await q("delete from tokens where uid=$1 and kind='device'", [u.id]);
});
// The headset's own view of the link.
route("get", "/device", "device", null, ({ u }) => ({ username: u.username }));
route("delete", "/device", "device", empty, async ({ sid }) => {
  await q("delete from tokens where hash=$1 and kind='device'", [hash(sid)]);
});
// Best result of a solo mode, sent after the run (or later, if the headset was offline). Only an improvement is stored.
// It appears on the player's own profile at once; the public leaderboard still needs the usual review.
route(
  "post",
  "/games/:game/personal-bests/:mode",
  "device",
  run.extend({ requestId: z.uuid(), version: z.string().max(40) }),
  ({ p, b, u }) =>
    tx(async (sql) => {
      const { requestId, version, ...body } = b;
      const [m] = await sql(
        "select kind,version from modes join rules on modes.game=rules.game and modes.id=rules.mode where modes.game=$1 and modes.id=$2",
        [p.game, p.mode],
      );
      check(m?.kind === "run" && m.version === version, 400, "Unsupported version or mode");
      await sql("select id from users where id=$1 for update", [u.id]); // one at a time per player
      const [old] = await sql(
        "select max((s.body->>'score')::int) best from events e join submissions s on s.event=e.id and s.uid=$3 where e.game=$1 and e.mode=$2 and e.owner_id=$3 and e.status in ('pending','valid')",
        [p.game, p.mode, u.id],
      );
      if (old.best !== null && old.best >= b.score)
        return { registered: false, best: old.best };
      const invalid = b.development || b.modified;
      const flag = invalid
        ? "unofficial build"
        : b.score > b.duration * 10000 || b.bosses > b.level / 10
          ? "anomaly"
          : null;
      const [e] = await sql(
        "insert into events(game,mode,kind,version,request_id,owner_id,started,finished,status,flag) values($1,$2,'run',$3,$4,$5,now()-$6::int*interval '1 second',now(),$7,$8) on conflict(owner_id,request_id) do nothing returning id",
        [p.game, p.mode, version, requestId, u.id, b.duration, invalid ? "rejected" : "pending", flag],
      );
      check(e, 409, "Result already submitted");
      await sql("insert into submissions values($1,$2,$3)", [e.id, u.id, JSON.stringify(body)]);
      await sql(
        "insert into profiles(uid,game) values($1,$2) on conflict do nothing",
        [u.id, p.game],
      );
      return { registered: !invalid, best: invalid ? old.best : b.score };
    }),
);
