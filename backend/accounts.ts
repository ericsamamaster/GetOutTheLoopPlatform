import { scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import nodemailer from "nodemailer";
import { z } from "zod";
import { q, tx, prod, env, Query } from "./db.ts";
import { route, origin, hash, secret, check } from "./http.ts";
const email = z.email().max(254),
  password = z.string().min(12).max(128),
  token = z.string().length(64),
  empty = z.strictObject({});
function derive(p: string, salt = secret()) {
  return new Promise<string>((resolve, reject) =>
    scrypt(
      p,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
      (e, k) => (e ? reject(e) : resolve(salt + ":" + k.toString("hex"))),
    ),
  );
}
async function verify(u: any, p: string) {
  const expected = u?.password_hash || "x";
  const actual = await derive(p, expected.split(":")[0]);
  check(
    u &&
      !u.banned &&
      timingSafeEqual(Buffer.from(actual), Buffer.from(expected)),
    401,
    "Invalid credentials",
  );
}
async function issue(uid: string, kind: string, run: Query = q) {
  const raw = secret();
  await run("insert into tokens values($1,$2,$3,now()+$4::interval)", [
    hash(raw),
    uid,
    kind,
    kind === "web" ? "7 days" : kind === "verify" ? "1 day" : "20 minutes",
  ]);
  return raw;
}
async function consume(raw: string, kind: string, run: Query = q) {
  const [r] = await run(
    "delete from tokens where hash=$1 and kind=$2 and expires>now() returning uid",
    [hash(raw), kind],
  );
  check(r, 400, "Invalid or expired token");
  return r.uid;
}
async function mail(u: any, kind: string) {
  const key = await issue(u.id, kind),
    text = origin + "/" + kind + "#" + key;
  if (env.SMTP_URL)
    await nodemailer
      .createTransport(env.SMTP_URL)
      .sendMail({
        from: env.MAIL_FROM,
        to: u.email,
        subject: "GetOutTheLoop · " + kind,
        text,
      });
  else if (!prod) {
    mkdirSync("outbox", { recursive: true });
    writeFileSync("outbox/" + kind + "-" + u.id + ".txt", text);
  }
}
async function cookie(res: any, id: string) {
  res.cookie("sid", await issue(id, "web"), {
    httpOnly: true,
    sameSite: "strict",
    secure: prod,
    maxAge: 604800000,
  });
}
route(
  "post",
  "/auth/register",
  "public",
  z.strictObject({
    email: email.optional(),
    password,
    username: z.string().regex(/^[A-Za-z0-9_]{3,24}$/),
  }),
  async ({ b }) => {
    const mailEnabled = !prod || Boolean(env.SMTP_URL && env.MAIL_FROM);
    check(!mailEnabled || b.email, 400, "Email is required for verification");
    const [u] = await q(
      "insert into users(username,email,password_hash,verified) values($1,$2,$3,$4) returning id,email",
      [b.username, mailEnabled ? b.email.toLowerCase() : secret() + '@local.invalid', await derive(b.password), !mailEnabled],
    );
    if (mailEnabled) await mail(u, "verify");
  },
);
route("post", "/auth/verify-email", "public", z.object({ token }), ({ b }) =>
  tx(async (run) => {
    await run("update users set verified=true where id=$1", [
      await consume(b.token, "verify", run),
    ]);
  }),
);
route(
  "post",
  "/auth/login",
  "public",
  z.object({ email: z.string().min(3).max(254), password }),
  async ({ b, res }) => {
    const [u] = await q("select * from users where lower(email)=$1 or lower(username)=$1", [
      b.email.toLowerCase(),
    ]);
    await verify(u, b.password);
    check(u.verified, 403, "Verify your email first");
    await cookie(res, u.id);
  },
);
route("post", "/auth/logout", "user", empty, async ({ sid, res }) => {
  await q("delete from tokens where hash=$1", [hash(sid)]);
  res.clearCookie("sid");
});
route(
  "post",
  "/auth/refresh",
  "play",
  empty,
  async ({ u, sid, bearer, res }) => {
    await consume(sid, bearer ? "game" : "web");
    if (bearer) return { token: await issue(u.id, "game"), id: u.id };
    await cookie(res, u.id);
  },
);
route(
  "post",
  "/auth/forgot-password",
  "public",
  z.object({ email }),
  async ({ b }) => {
    check(!prod || (env.SMTP_URL && env.MAIL_FROM), 503, "Password recovery is unavailable until email is configured");
    const [u] = await q("select id,email,verified from users where email=$1", [
      b.email.toLowerCase(),
    ]);
    if (u) await mail(u, u.verified ? "reset" : "verify");
  },
);
async function change(run: Query, id: string, p: string) {
  await run("update users set password_hash=$1 where id=$2", [
    await derive(p),
    id,
  ]);
  await run("delete from tokens where uid=$1", [id]);
}
route(
  "post",
  "/auth/reset-password",
  "public",
  z.object({ token, password }),
  ({ b }) =>
    tx(async (run) =>
      change(run, await consume(b.token, "reset", run), b.password),
    ),
);
route(
  "post",
  "/me/password",
  "user",
  z.object({ password, current: password }),
  async ({ u, b }) => {
    await verify(u, b.current);
    await tx((run) => change(run, u.id, b.password));
  },
);
route("get", "/me", "user", null, ({ u: { password_hash, ...rest } }) => rest);
route(
  "patch",
  "/me",
  "user",
  z.strictObject({
    avatar: z.enum(["⚡", "🪐", "🚀", "🏆"]),
    public: z.boolean(),
  }),
  async ({ u, b }) => {
    await q("update users set avatar=$1,public=$2 where id=$3", [
      b.avatar,
      b.public,
      u.id,
    ]);
  },
);
route(
  "get",
  "/me/export",
  "user",
  null,
  async ({ u: { password_hash, ...user } }) => {
    const data: any = { user };
    for (const t of [
      "profiles",
      "ratings",
      "results",
      "submissions",
      "external_accounts",
      "achievements",
    ])
      data[t] = await q("select * from " + t + " where uid=$1", [user.id]);
    return data;
  },
);
route("delete", "/me", "user", z.object({ password }), async ({ u, b }) => {
  await verify(u, b.password);
  await q("delete from users where id=$1", [u.id]);
});
const mock = !prod && env.META_MOCK === "true";
interface IdentityProvider {
  prove(proof: string): Promise<string>;
}
const provider: IdentityProvider = {
  async prove(proof) {
    check(mock, 503, "Meta linking is not enabled");
    return consume(proof, "proof");
  },
};
route("get", "/me/external-accounts", "user", null, async ({ u }) => ({
  mock,
  accounts: await q(
    "select provider,linked_at from external_accounts where uid=$1",
    [u.id],
  ),
}));
route("post", "/accounts/meta/link", "user", empty, async ({ u }) => {
  check(mock, 503, "Meta linking is not enabled");
  return {
    state: await issue(u.id, "link"),
    proof: await issue(u.id, "proof"),
  };
});
route(
  "post",
  "/accounts/meta/callback",
  "user",
  z.object({ state: token, proof: token }),
  async ({ u, b }) => {
    check((await consume(b.state, "link")) === u.id, 403);
    const id = await provider.prove(b.proof);
    check(id === u.id, 403);
    await q(
      "insert into external_accounts(uid,provider,org_id,app_id,external_id) values($1,'mock',$2,'dev',$2)",
      [u.id, "dev-" + id],
    );
  },
);
route("delete", "/accounts/meta/link", "user", empty, ({ u }) =>
  tx(async (run) => {
    await run("delete from external_accounts where uid=$1", [u.id]);
    await run(
      "delete from tokens where uid=$1 and kind in ('game','link','proof')",
      [u.id],
    );
  }),
);
route(
  "post",
  "/auth/meta/game-session",
  "public",
  z.object({ proof: token }),
  async ({ b }) => {
    const id = await provider.prove(b.proof);
    check(
      (
        await q(
          "select uid from external_accounts where provider='mock' and org_id=$1",
          ["dev-" + id],
        )
      ).length,
      403,
      "Link account first",
    );
    return { id, token: await issue(id, "game") };
  },
);
