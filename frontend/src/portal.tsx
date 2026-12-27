import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "./main";
function useData(path: string) {
  const [state, S] = useState<any>();
  useEffect(() => {
    let alive = true;
    S(null);
    if (path)
      api(path)
        .then((data) => alive && S(data))
        .catch((e) => alive && S({ error: e.message }));
    return () => {
      alive = false;
    };
  }, [path]);
  return state;
}
function Pager({ page, P, next }: any) {
  return (
    <div className="actions">
      <button disabled={page === 1} onClick={() => P(page - 1)}>
        Previous
      </button>
      {page}
      <button disabled={!next} onClick={() => P(page + 1)}>
        Next
      </button>
    </div>
  );
}
export function Boards({ games, user }: any) {
  const [id, I] = useState(new URLSearchParams(location.search).get("game")),
    [mode, M] = useState(""),
    [period, T] = useState("all_time"),
    [date, D] = useState(""),
    [search, S] = useState(""),
    [page, P] = useState(1),
    [around, A] = useState(false),
    [season, H] = useState("");
  const game = games.find((g: any) => g.id === id) || games[0],
    modes = game?.modes.filter((m: any) => ["run", "ranked"].includes(m.kind)),
    m = modes?.find((x: any) => x.id === mode) || modes?.[0];
  const seasons = useData(game ? "/games/" + game.id + "/seasons" : "");
  const data = useData(
    m
      ? "/games/" +
          game.id +
          "/leaderboards/" +
          m.id +
          "?" +
          new URLSearchParams({
            period,
            period_id: date,
            search,
            page: String(page),
            around: around ? "me" : "",
            season,
          })
      : "",
  );
  return (
    <section>
      <small>Competition</small>
      <h2>Leaderboards</h2>
      <div className="actions" onChange={() => P(1)}>
        <select
          aria-label="Game"
          value={game?.id}
          onChange={(e) => {
            I(e.target.value);
            M("");
            H("");
          }}
        >
          {games.map((g: any) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Mode"
          value={m?.id}
          onChange={(e) => {
            M(e.target.value);
            H("");
          }}
        >
          {modes?.map((x: any) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Period"
          value={period}
          disabled={!!season}
          onChange={(e) => {
            T(e.target.value);
            D("");
          }}
        >
          <option value="all_time">All Time</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
        {period !== "all_time" && !season && (
          <input
            aria-label="Period containing date"
            type="date"
            value={date}
            onChange={(e) => D(e.target.value)}
          />
        )}
        {seasons?.length > 0 && (
          <select value={season} onChange={(e) => H(e.target.value)}>
            <option value="">All seasons</option>
            {seasons
              .filter((x: any) => x.mode === m?.id)
              .map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        )}
        <input
          aria-label="Search"
          placeholder="Search players"
          value={search}
          onChange={(e) => S(e.target.value)}
        />
        {user && (
          <button
            onClick={() => {
              A(!around);
              P(1);
              S("");
            }}
          >
            {around ? "All players" : "Around me"}
          </button>
        )}
      </div>
      {m?.kind === "ranked" && (period !== "all_time" || season) && (
        <p>Competitive points · Minimum {data?.minimum} matches</p>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Rank",
                "Player",
                m?.kind === "run"
                  ? "Score"
                  : period === "all_time" && !season
                    ? "ELO"
                    : "Points",
                m?.kind === "run" ? "Level" : "",
                "Record date",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data?.rows?.map((r: any) => (
              <tr key={r.rank}>
                <td>{r.rank}</td>
                <td>
                  {r.avatar}{" "}
                  {r.profile ? (
                    <Link to={"/players/" + r.profile}>{r.username}</Link>
                  ) : (
                    r.username
                  )}
                  {r.mine ? " (you)" : ""}
                </td>
                <td>{r.score}</td>
                <td>{r.level}</td>
                <td>{r.finished?.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data?.rows?.length && (
        <p>
          {data?.error ||
            (!m
              ? "No competitive modes."
              : !data
                ? "Loading…"
                : around
                  ? "You have no qualifying score yet."
                  : "No verified scores found.")}
        </p>
      )}
      <Pager page={page} P={P} next={data?.rows?.length === 20} />
    </section>
  );
}
async function action(path: string, b: any, method?: string) {
  try {
    await api(path, b, method);
    location.reload();
  } catch (e: any) {
    alert(e.message);
  }
}
export function Profile({ user }: any) {
  const { name } = useParams(),
    self = !name,
    id = name || user?.username,
    d = useData(id ? "/players/" + id : ""),
    ext = useData(self && user ? "/me/external-accounts" : "");
  if (!d || d.error)
    return <section>{d?.error || <Link to="/login">Sign In</Link>}</section>;
  return (
    <section>
      <small>Player profile</small>
      <h2>
        {d.avatar} {id}
      </h2>
      <p>
        {Math.round(
          d.history.reduce((sum: number, h: any) => sum + h.duration, 0) / 60,
        )}{" "}
        minutes played · {d.history.length} verified results
      </p>
      {d.bests?.map((x: any) => (
        <article key={"best" + x.game + x.mode}>
          <h3>
            Personal best · {x.name}
          </h3>
          <p>
            {x.score.toLocaleString("en")} points · Level {x.level} ·{" "}
            {x.finished.slice(0, 10)}
          </p>
          <p>
            {x.status === "valid"
              ? "Verified"
              : "Registered · waiting for review before it enters the leaderboard"}
          </p>
        </article>
      ))}
      {self &&
        Array.from(
          new Set<string>(
            d.history
              .filter((x: any) => x.level || x.after_rating != null)
              .map((x: any) => x.game + "/" + x.mode),
          ),
        ).map((pair) => <Personal key={pair} pair={pair} />)}
      {d.profiles.map((x: any) => (
        <p key={x.game}>
          {x.game} ·{" "}
          {Object.entries(x.progression)
            .map(([k, v]) => k + " " + v)
            .join(", ") || "No progression yet"}
        </p>
      ))}
      {d.ratings.map((x: any) => (
        <article key={x.game + x.mode}>
          {x.game} / {x.mode} · {x.rating} ELO · {x.wins} wins ·{" "}
          {x.played - x.wins} losses · {Math.round((x.wins / x.played) * 100)}%
        </article>
      ))}
      {d.achievements.map((x: any) => (
        <p key={x.game + x.name}>
          {x.game} · {x.name}
        </p>
      ))}
      {d.history.length > 0 && (
        <details>
          <summary>Match history</summary>
          {d.history.map((x: any, i: number) => (
            <p key={i}>
              {x.finished.slice(0, 10)} · {x.game} / {x.mode} · {x.score}{" "}
              {x.level ? "Level " + x.level : x.won ? "Win" : "Loss"}{" "}
              {x.after_rating && x.before_rating + " → " + x.after_rating}
            </p>
          ))}
        </details>
      )}
      {self && (
        <>
          <Link to="/leaderboards">View rankings →</Link>
          <h3>Account settings</h3>
          <div className="actions">
            <select
              aria-label="Avatar"
              value={user.avatar}
              onChange={(e) =>
                action(
                  "/me",
                  { avatar: e.target.value, public: user.public },
                  "PATCH",
                )
              }
            >
              {["⚡", "🪐", "🚀", "🏆"].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={user.public}
                onChange={() =>
                  action(
                    "/me",
                    { public: !user.public, avatar: user.avatar },
                    "PATCH",
                  )
                }
              />{" "}
              Public profile
            </label>
            {ext?.accounts?.length ? (
              <button
                onClick={() => action("/accounts/meta/link", {}, "DELETE")}
              >
                Unlink Meta (test)
              </button>
            ) : ext?.mock ? (
              <button
                onClick={async () =>
                  action(
                    "/accounts/meta/callback",
                    await api("/accounts/meta/link", {}),
                  )
                }
              >
                Link Meta Account (simulation)
              </button>
            ) : (
              <span>Meta linking unavailable</span>
            )}
            <Link to="/link">Link headset</Link>
            <a download="account.json" href="/api/v1/me/export">
              Export data
            </a>
            {user.admin && <Link to="/admin">Admin</Link>}
            <button
              onClick={async () => {
                await api("/auth/logout", {});
                location.assign("/");
              }}
            >
              Sign Out
            </button>
          </div>
          <details>
            <summary>Change password or delete account</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  current = f.get("current"),
                  password = f.get("password");
                try {
                  if (password)
                    await api("/me/password", { current, password });
                  else if (confirm("Permanently delete your account?"))
                    await api("/me", { password: current }, "DELETE");
                  else return;
                  location.assign("/login");
                } catch (err: any) {
                  alert(err.message);
                }
              }}
            >
              <input
                name="current"
                required
                type="password"
                placeholder="Current password"
              />
              <input
                name="password"
                minLength={12}
                type="password"
                placeholder="New password • leave blank for deletion"
              />
              <button>Apply account change</button>
            </form>
          </details>
        </>
      )}
    </section>
  );
}
export function LinkHeadset({ user }: any) {
  const [msg, set] = useState(""),
    [done, D] = useState(false),
    devices = useData(user ? "/me/devices" : "");
  return (
    <section className="form">
      <small>RICOCHET: OVERLOAD</small>
      <h2>Link your headset</h2>
      {done ? (
        <>
          <p role="status">
            Headset linked. Your best score in The Pit will appear on your
            profile.
          </p>
          <Link to="/me">Go to my profile →</Link>
        </>
      ) : user ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const code = new FormData(e.currentTarget).get("code");
            try {
              await api("/accounts/devices", { code });
              D(true);
            } catch (err: any) {
              set(err.message);
            }
          }}
        >
          <p>
            In the game open Settings → Profile &amp; More → Web Account, choose
            Link Account and type the code here.
          </p>
          <input
            name="code"
            aria-label="Code"
            required
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="ABCD-1234"
          />
          <button className="primary">Link headset</button>
          <p role="status">{msg}</p>
        </form>
      ) : (
        <>
          <p>Sign in first. You will come back to this page to type the code.</p>
          <div className="actions">
            <Link
              to="/login"
              onClick={() => sessionStorage.setItem("linking", "1")}
            >
              Sign In
            </Link>
            <Link
              to="/register"
              onClick={() => sessionStorage.setItem("linking", "1")}
            >
              Create account
            </Link>
          </div>
        </>
      )}
      {devices?.linked > 0 && (
        <div className="actions">
          <span>
            {devices.linked} headset{devices.linked > 1 ? "s" : ""} linked
          </span>
          <button
            onClick={() =>
              confirm("Unlink every headset from this account?") &&
              action("/me/devices", {}, "DELETE")
            }
          >
            Unlink
          </button>
        </div>
      )}
    </section>
  );
}
function Personal({ pair }: { pair: string }) {
  const [game, mode] = pair.split("/");
  const base =
    "/games/" + game + "/leaderboards/" + mode + "?around=me&period=";
  const all = useData(base + "all_time"),
    week = useData(base + "weekly"),
    month = useData(base + "monthly");
  return (
    <article>
      <h3>
        {game} / {mode}
      </h3>
      {[all, week, month].map((data, i) => {
        const record = data?.rows?.find((x: any) => x.mine);
        return (
          <p key={i}>
            {["All Time", "Weekly", "Monthly"][i]} ·{" "}
            {record ? "#" + record.rank + " · " + record.score : "Unranked"}
          </p>
        );
      })}
    </article>
  );
}
export function Admin() {
  const [t, T] = useState("events"),
    [page, P] = useState(1),
    [s, S] = useState(""),
    [status, F] = useState(""),
    [edit, E] = useState(""),
    [details, D] = useState("");
  const path = "/admin/" + t,
    rows = useData(
      path +
        "?" +
        new URLSearchParams({ search: s, status, page: String(page) }),
    ),
    stats = useData("/dashboard");
  const editable = !["audit", "ratings", "events"].includes(t);
  return (
    <section>
      <small>Operations</small>
      <h2>Administration</h2>
      {stats?.[0] && (
        <p>
          {stats[0].players} players · {stats[0].pending} pending ·{" "}
          {stats[0].reports} open reports
        </p>
      )}
      <div className="actions">
        <select
          value={t}
          onChange={(e) => {
            T(e.target.value);
            P(1);
            F("");
            E("");
            D("");
            S("");
          }}
        >
          {"events users games modes rules news seasons reports ratings audit"
            .split(" ")
            .map((x) => (
              <option key={x}>{x}</option>
            ))}
        </select>
        <input
          placeholder="Search"
          value={s}
          onChange={(e) => {
            S(e.target.value);
            P(1);
          }}
        />
        <input
          placeholder="Exact status"
          value={status}
          onChange={(e) => {
            F(e.target.value);
            P(1);
          }}
        />
      </div>
      {editable && (
        <>
          <p>Edit a record or enter a new JSON object with a unique ID.</p>
          <textarea
            aria-label="Record"
            value={edit}
            onChange={(e) => E(e.target.value)}
          />
          <button
            onClick={() => {
              try {
                const data = JSON.parse(edit);
                if (confirm("Save changes to " + t + "?")) action(path, data);
              } catch {
                alert("Invalid JSON");
              }
            }}
          >
            Save
          </button>
        </>
      )}
      {rows?.error ||
        rows?.map((r: any, i: number) => (
          <article key={i}>
            <pre>{JSON.stringify(r, null, 2)}</pre>
            {editable && (
              <button
                onClick={() => {
                  E(JSON.stringify(r, null, 2));
                  scrollTo(0, 0);
                }}
              >
                Edit
              </button>
            )}
            {t === "events" && (
              <>
                <button
                  onClick={async () =>
                    D(JSON.stringify(await api(path + "/" + r.id), null, 2))
                  }
                >
                  Review reports
                </button>
                {details.includes(r.id) && (
                  <>
                    <pre>{details}</pre>
                    {["valid", "rejected"].map((decision) => (
                      <button
                        key={decision}
                        onClick={() => {
                          const reason = prompt(
                            "Mark " +
                              decision +
                              "? Provide independent evidence.",
                          );
                          if (reason)
                            action(path + "/" + r.id, { decision, reason });
                        }}
                      >
                        {decision}
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
          </article>
        ))}
      <Pager page={page} P={P} next={rows?.length === 20} />
    </section>
  );
}
