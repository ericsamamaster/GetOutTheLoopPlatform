import "./admin.ts";
import "./competition.ts";
import { app, api, route, spec } from "./http.ts";
import { q, migrate, env } from "./db.ts";
import "./accounts.ts";
import "./devices.ts";
import "./duels.ts";
import express from "express";
import { resolve } from "node:path";
import { z } from "zod";
await migrate();
route("get", "/features", "public", null, () => ({ email: !env.NODE_ENV || env.NODE_ENV !== "production" || Boolean(env.SMTP_URL && env.MAIL_FROM) }));
route("get", "/games", "public", null, () =>
  q(
    "select g.*,coalesce((select json_agg(m) from modes m where m.game=g.id),'[]') modes from games g order by id",
  ),
);
route("get", "/news", "public", null, () =>
  q(
    "select * from news where published and created_at<=now() order by created_at desc",
  ),
);
route(
  "post",
  "/support",
  "public",
  z.object({
    email: z.email(),
    game: z.string().nullable(),
    category: z.enum(["Contact", "Bug report"]),
    body: z.string().min(5).max(4000),
  }),
  ({ b }) =>
    q("insert into reports(email,game,category,body) values($1,$2,$3,$4)", [
      b.email,
      b.game,
      b.category,
      b.body,
    ]),
);
api.use((_, res) => res.status(404).json({ error: "Not found" }));
app.get("/health", async (_, res) => {
  await q("select 1");
  res.json({ ok: true });
});
app.use("/assets", express.static("assets"));
app.use(express.static("frontend/dist"));
app.get("/{*path}", (_, res) =>
  res.sendFile(resolve("frontend/dist/index.html")),
);
app.use(((err: any, req: any, res: any, next: any) => {
  const code = err.original?.code || err.code;
  const status =
    err instanceof z.ZodError
      ? 400
      : err.status ||
        (code === "23505"
          ? 409
          : code?.startsWith?.("22") || code?.startsWith?.("23")
            ? 400
            : 500);
  console.error(JSON.stringify({ status, code, path: req.route?.path }));
  res
    .status(status)
    .json({
      error:
        err instanceof z.ZodError
          ? err.issues[0].message
          : status === 409
            ? "Already exists"
            : err.status && status < 500
              ? err.message
              : status === 400
                ? "Invalid input"
                : "Service unavailable",
    });
}) as express.ErrorRequestHandler);
export const server = app.listen(
  Number(env.PORT ?? 3100),
  env.HOST || "127.0.0.1",
  () => console.log("Listening", server.address()),
);
