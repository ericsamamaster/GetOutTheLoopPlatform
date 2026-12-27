import { Sequelize, QueryTypes } from "sequelize";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
export const env = process.env,
  prod = env.NODE_ENV === "production";
if (prod) {
  const missing = ["DATABASE_URL", "ORIGIN"].filter(
    (name) => !env[name],
  );
  if (missing.length) throw Error(`Missing production variables: ${missing.join(", ")}`);
  if (!env.ORIGIN!.startsWith("https://"))
    throw Error("ORIGIN must be the public HTTPS address");
  if (env.META_MOCK === "true")
    throw Error("META_MOCK must be disabled in production");
  if (Boolean(env.SMTP_URL) !== Boolean(env.MAIL_FROM))
    throw Error("Configure SMTP_URL and MAIL_FROM together");
}
const db = env.DATABASE_URL
  ? new Sequelize(env.DATABASE_URL, { logging: false })
  : null;
const local = db
  ? null
  : new PGlite(env.NODE_ENV === "test" ? "memory://" : ".local-web");
export type Query = (sql: string, args?: any[]) => Promise<any[]>;
export const q: Query = async (sql, args = []) =>
  db
    ? db.query(sql, { bind: args, type: QueryTypes.SELECT })
    : (await local!.query(sql, args)).rows;
export async function tx<T>(fn: (query: Query) => Promise<T>) {
  if (db)
    return db.transaction((t) =>
      fn((sql, bind = []) =>
        db.query(sql, { bind, type: QueryTypes.SELECT, transaction: t }),
      ),
    );
  return local!.transaction((t) =>
    fn(async (sql, args = []) => (await t.query(sql, args)).rows),
  );
}
export async function migrate() {
  await q("create table if not exists migrations(version int primary key)");
  await tx(async (run) => {
    await run("lock table migrations in exclusive mode");
    for (const version of [1, 2, 3]) {
      if ((await run("select * from migrations where version=$1", [version])).length)
        continue;
      for (const sql of readFileSync(
        "backend/migrations/00" + version + ".sql",
        "utf8",
      )
        .split(";")
        .filter((x) => x.trim()))
        await run(sql);
      await run("insert into migrations values($1)", [version]);
    }
  });
}
