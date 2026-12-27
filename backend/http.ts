import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { q, env, prod } from "./db.ts";
export const app = express(),
  api = express.Router(),
  origin = env.ORIGIN || "http://127.0.0.1:3100";
export const secret = () => randomBytes(32).toString("hex"),
  hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function check(
  value: unknown,
  status = 400,
  message = "Invalid request",
): asserts value {
  if (!value) throw Object.assign(Error(message), { status });
}
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": prod ? [] : null,
        "img-src": ["'self'", "https:", "data:"],
        "media-src": ["'self'", "https:"],
      },
    },
  }),
);
if (prod) app.set("trust proxy", 1);
app.use("/api/v1", api);
api.use(express.json({ limit: "48kb" }), (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET") {
    check(
      !req.headers.origin || req.headers.origin === origin,
      403,
      "Origin denied",
    );
    check(req.is("application/json"), 415, "JSON required");
  }
  next();
});
const limit = (n: number) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    // a headset waiting for its code asks every few seconds; its key is 256 random bits and the general limit still applies
    skip: (req) => n < 100 && req.originalUrl === "/api/v1/auth/device/claim",
    message: { error: "Too many requests" },
  });
api.use(limit(240));
api.use(["/auth", "/support", "/accounts"], limit(25));
export const spec: any = {
  openapi: "3.1.0",
  info: { title: "GetOutTheLoop", version: "1.0.0" },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: {
      session: { type: "apiKey", in: "cookie", name: "sid" },
      game: { type: "http", scheme: "bearer" },
      device: { type: "http", scheme: "bearer" },
    },
  },
  paths: {},
};
api.get("/openapi.json", (_, res) => res.json(spec));
export function route(
  method: "get" | "post" | "patch" | "delete",
  path: string,
  role: "public" | "user" | "admin" | "play" | "device",
  schema: z.ZodType | null,
  fn: (ctx: any) => any,
) {
  const parameters: any[] = [];
  const key = path.replace(/:(\w+)/g, (_, name) => {
    parameters.push({
      name,
      in: "path",
      required: true,
      schema: { type: "string" },
    });
    return "{" + name + "}";
  });
  if (method === "get")
    for (const name of [
      "page",
      "limit",
      "search",
      "period",
      "period_id",
      "season",
      "around",
      "game",
      "status",
    ])
      parameters.push({ name, in: "query", schema: { type: "string" } });
  (spec.paths[key] ??= {})[method] = {
    summary: role + " · " + path,
    parameters,
    security:
      role === "public"
        ? []
        : role === "play"
          ? [{ session: [] }, { game: [] }]
          : role === "device"
            ? [{ device: [] }]
            : [{ session: [] }],
    requestBody: schema
      ? {
          required: true,
          content: {
            "application/json": {
              schema: z.toJSONSchema(schema, { io: "input" }),
            },
          },
        }
      : undefined,
    responses: {
      200: {
        description: "Success",
        content: {
          "application/json": {
            schema: { type: "object", properties: { data: {} } },
          },
        },
      },
      default: {
        description: "Request failed",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: { error: { type: "string" } },
            },
          },
        },
      },
    },
  };
  api[method](path, async (req, res) => {
    const bearer = req.headers.authorization?.match(
        /^Bearer ([a-f0-9]{64})$/,
      )?.[1],
      sid =
        bearer || req.headers.cookie?.match(/(?:^|; *)sid=([a-f0-9]{64})/)?.[1];
    const [u] = sid
      ? await q(
          "select u.* from users u join tokens t on t.uid=u.id where hash=$1 and kind=$2 and expires>now() and not banned",
          [hash(sid), role === "device" ? "device" : bearer ? "game" : "web"],
        )
      : [];
    if (role !== "public") {
      check(
        u && (role === "device" ? bearer : !bearer || role === "play"),
        401,
        "Sign in required",
      );
      if (role === "admin")
        check(u.admin, 403, "Administrator access required");
    }
    const data = await fn({
      u,
      sid,
      bearer,
      res,
      p: req.params,
      f: req.query,
      b: schema?.parse(req.body),
    });
    res.json({ data: data ?? true });
  });
}
export function paging(f: any) {
  const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .parse(f.limit || 20),
    page = z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .parse(f.page || 1);
  return {
    limit,
    offset: (page - 1) * limit,
    search: z
      .string()
      .max(80)
      .parse(f.search || ""),
  };
}
