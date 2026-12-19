import { z } from "zod";
import { q, tx } from "./db.ts";
import { check, route, paging } from "./http.ts";
const slug = z.string().regex(/^[a-z0-9-]{1,48}$/),
  label = z.string().min(1).max(100),
  body = z.string().min(1).max(12000),
  media = z.string().regex(/^(https:\/\/[^\s]+|\/assets\/[\w.-]+)$/);
const schemas: Record<string, [string[], z.ZodType]> = {
  games: [
    ["id"],
    z.strictObject({
      id: slug,
      name: label,
      status: label,
      description: body,
      metadata: z.strictObject({
        cover: media,
        gallery: z.array(media).min(1),
        logo: media.optional(),
        video: media.optional(),
        store: z.url({ protocol: /^https$/ }).optional(),
        features: z.array(label),
        support: body,
        platforms: label,
      }),
    }),
  ],
  modes: [
    ["game", "id"],
    z.strictObject({
      game: slug,
      id: slug,
      name: label,
      description: body,
      kind: z.enum(["story", "friendly", "ranked", "run"]),
    }),
  ],
  rules: [
    ["game", "mode"],
    z.strictObject({
      game: slug,
      mode: slug,
      version: label,
      k: z.int().min(1).max(120),
      initial: z.int().min(1).max(5000),
      minimum: z.int().min(1).max(500),
      placements: z.int().min(0).max(50),
    }),
  ],
  news: [
    ["id"],
    z.strictObject({
      id: z.uuid(),
      game: slug.nullable(),
      title: label,
      category: label,
      body,
      published: z.boolean(),
      created_at: z.iso.datetime(),
    }),
  ],
  seasons: [
    ["id"],
    z.strictObject({
      id: z.uuid(),
      game: slug,
      mode: slug,
      name: label,
      starts: z.iso.datetime(),
      ends: z.iso.datetime(),
    }),
  ],
};
const tables: Record<string, string> = {
  games: "*",
  modes: "*",
  rules: "*",
  news: "*",
  seasons: "*",
  users: "id,username,verified,banned,created_at",
  reports: "*",
  events: "*",
  ratings: "*",
  audit: "*",
};
route("get", "/admin/:table", "admin", null, async ({ p, f }) => {
  const t = p.table;
  check(Object.hasOwn(tables, t));
  const { limit, offset, search } = paging(f);
  return q(
    `select * from (select ${tables[t]} from ${t}) x where x::text ilike $1 and ($2='' or to_jsonb(x)->>'status'=$2) order by 1,2 limit $3 offset $4`,
    ["%" + search + "%", f.status || "", limit, offset],
  );
});
route("get", "/admin/events/:id", "admin", null, ({ p }) =>
  q("select * from submissions where event=$1", [p.id]),
);
route("get", "/dashboard", "admin", null, () =>
  q(
    "select (select count(*) from users) players,(select count(*) from events where status='pending') pending,(select count(*) from reports where status='open') reports",
  ),
);
route(
  "post",
  "/admin/:table",
  "admin",
  z.record(z.string(), z.unknown()),
  ({ p, b, u }) =>
    tx(async (sql) => {
      const t = p.table;
      if (t === "users") {
        const { id, banned } = z
          .object({ id: z.uuid(), banned: z.boolean() })
          .parse(b);
        check(id !== u.id);
        check(
          (
            await sql(
              "update users set banned=$1 where id=$2 and not admin returning id",
              [banned, id],
            )
          ).length,
        );
        if (banned) await sql("delete from tokens where uid=$1", [id]);
      } else if (t === "reports") {
        const { id, status } = z
          .object({ id: z.uuid(), status: z.enum(["open", "closed"]) })
          .parse(b);
        await sql("update reports set status=$1 where id=$2", [status, id]);
      } else {
        check(Object.hasOwn(schemas, t));
        const [keys, schema] = schemas[t],
          row: any = schema.parse(b),
          cols = Object.keys(row);
        if (t === "modes")
          check(
            !(
              await sql(
                "select 1 from modes where game=$1 and id=$2 and kind<>$3",
                [row.game, row.id, row.kind],
              )
            ).length,
            409,
            "Mode type is immutable",
          );
        await sql(
          `insert into ${t}(${cols}) values(${cols.map((_, i) => "$" + (i + 1))}) on conflict(${keys}) do update set ${cols.filter((c) => !keys.includes(c)).map((c) => c + "=excluded." + c)}`,
          Object.values(row),
        );
      }
      await sql("insert into audit(actor,action,target) values($1,$2,$3)", [
        u.id,
        "save " + t,
        JSON.stringify(t === "reports" ? { id: b.id, status: b.status } : b),
      ]);
    }),
);
route("get", "/games/:game", "public", null, async ({ p }) => {
  const [g] = await q("select * from games where id=$1", [p.game]);
  check(g, 404);
  return g;
});
for (const t of ["modes", "seasons"])
  route("get", "/games/:game/" + t, "public", null, ({ p }) =>
    q("select * from " + t + " where game=$1", [p.game]),
  );
