import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  UserRound,
  Menu,
  X,
  Trophy,
  Glasses,
  Images,
} from "lucide-react";
import "./style.css";
import "./portal.css";
import { Admin, Profile, Boards, LinkHeadset } from "./portal";
export async function api(
  path: string,
  body?: any,
  method = body ? "POST" : "GET",
) {
  const r = await fetch("/api/v1" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw Error(j.error);
  return j.data;
}
const en = {
  "/": "Home",
  "/games": "Games",
  "/leaderboards": "Leaderboards",
  "/news": "News",
  "/about": "About Us",
  "/support": "Support",
};
const locales: Record<string, typeof en> = { en };
const nav = locales[document.documentElement.lang] || en;
function Brand() {
  return (
    <Link className="brand" to="/">
      <img src="/assets/brand/logo.svg" alt="GetOutTheLoop" />
    </Link>
  );
}
function Hero({ game: g, detail = false }: any) {
  const [slide, set] = useState(0),
    [open, show] = useState(false);
  const pics = [
    g.metadata.cover,
    ...g.metadata.gallery.filter((s: string) => s !== g.metadata.cover),
  ];
  const move = (n: number) => set((slide + n + pics.length) % pics.length);
  const [title, sub] = g.name.split(": ");
  return (
    <section className="hero">
      <img
        className="scene"
        key={slide}
        src={pics[slide]}
        alt="Arena concept art"
      />
      <div className="copy">
        <small>
          <em /> {g.status}
        </small>
        <h1>
          {title}
          <strong>{sub}</strong>
        </h1>
        <p>{g.description}</p>
        <div className="actions">
          <Link
            className="primary"
            to={detail ? "/leaderboards?game=" + g.id : "/games/" + g.id}
          >
            {detail ? "Leaderboards" : "Explore Game"} <ArrowRight size={19} />
          </Link>
          <button onClick={() => show(true)}>
            <Images size={18} /> View Gallery
          </button>
        </div>
        <div className="platform">
          <Glasses />
          {g.metadata.platforms}
        </div>
      </div>
      <div className="controls">
        <span>Concept art</span>
        <button aria-label="Previous image" onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
        0{slide + 1} / 0{pics.length}
        <button aria-label="Next image" onClick={() => move(1)}>
          <ChevronRight />
        </button>
      </div>
      {open && (
        <dialog open onKeyDown={(e) => e.key === "Escape" && show(false)}>
          <button autoFocus onClick={() => show(false)} aria-label="Close">
            <X />
          </button>
          <img src={pics[slide]} alt="Concept art" />
          <button onClick={() => move(1)}>
            Next concept <ArrowRight />
          </button>
        </dialog>
      )}
    </section>
  );
}
function News({ news }: any) {
  return (
    <section>
      <small>From the studio</small>
      <h2>Latest news</h2>
      {news.map((n: any) => (
        <article key={n.id}>
          <small>
            {n.category} / {n.created_at.slice(0, 10)}
          </small>
          <h3>{n.title}</h3>
          <p>{n.body}</p>
        </article>
      ))}
    </section>
  );
}
function About() {
  return (
    <section>
      <small>Independent game studio</small>
      <h2>GetOutTheLoop</h2>
      <p>
        We make games that get you moving. Our first project takes the timing
        and touch of racket sports into a virtual arena.
      </p>
      <img
        loading="lazy"
        src="/assets/brand/banner.svg"
        alt="GetOutTheLoop indie game studio"
      />
    </section>
  );
}
function Form({ path }: any) {
  const [msg, set] = useState(""),
    [emailEnabled, setEmailEnabled] = useState(true),
    support = path === "support",
    register = path === "register";
  useEffect(() => { api('/features').then(x => setEmailEnabled(x.email)).catch(() => {}); }, []);
  return (
    <section className="form">
      <small>GetOutTheLoop</small>
      <h2>
        {support
          ? "Support"
          : register
            ? "Create account"
            : path === "login"
              ? "Sign In"
              : path.replace("-", " ")}
      </h2>
      {support && (
        <details>
          <summary>Can I play yet?</summary>
          <p>
            Our first game is in development for Meta Quest 3 and 3S. No release
            date has been announced.
          </p>
        </details>
      )}
      {!emailEnabled && register && <p>Register with a username and password. Email verification and password recovery are unavailable for now.</p>}
      {!emailEnabled && path === 'forgot-password' && <p>Password recovery is unavailable for now.</p>}
      <form
        hidden={!emailEnabled && path === 'forgot-password'}
        onSubmit={async (e) => {
          e.preventDefault();
          const b: any = Object.fromEntries(new FormData(e.currentTarget));
          if (support) b.game = null;
          if (["verify", "reset"].includes(path))
            b.token = location.hash.slice(1);
          try {
            await api(
              support
                ? "/support"
                : "/auth/" +
                    ((
                      { verify: "verify-email", reset: "reset-password" } as any
                    )[path] || path),
              b,
            );
          } catch (err: any) {
            set(err.message);
            return;
          }
          if (path === "login") {
            const next = sessionStorage.getItem("linking") ? "/link" : "/me";
            sessionStorage.removeItem("linking");
            location.assign(next);
          }
          else
            set(
              support
                ? "Message received."
                : register && emailEnabled || path === "forgot-password"
                  ? "Check your email."
                  : register ? "Account created. You can now sign in." : "Done. You can now sign in.",
            );
        }}
      >
        {register && <input name="username" required placeholder="Username" />}
        {!["verify", "reset"].includes(path) && (support || emailEnabled || path !== 'register') && (
          <input name="email" required type={emailEnabled || support || path === 'forgot-password' ? 'email' : 'text'} placeholder={!emailEnabled && path === 'login' ? 'Username' : 'Email'} />
        )}
        {support ? (
          <>
            <select name="category">
              <option>Contact</option>
              <option>Bug report</option>
            </select>
            <textarea
              name="body"
              placeholder="How can we help?"
              required
              minLength={5}
            />
          </>
        ) : (
          !["verify", "forgot-password"].includes(path) && (
            <input
              type="password"
              name="password"
              placeholder="Password (12+ characters)"
              required
              minLength={12}
            />
          )
        )}
        <button className="primary">
          {support ? "Send message" : path === "login" ? "Sign In" : "Continue"}
          <ArrowRight />
        </button>
        <p role="status">{msg}</p>
      </form>
      {!support && (
        <div className="actions">
          <Link to={path === "login" ? "/register" : "/login"}>
            {path === "login" ? "Create account" : "Sign In"}
          </Link>
          {emailEnabled && <Link to="/forgot-password">Forgot password?</Link>}
        </div>
      )}
    </section>
  );
}
function App() {
  const [games, G] = useState<any[]>([]),
    [news, N] = useState([]),
    [user, U] = useState<any>(),
    [menu, M] = useState(false),
    loc = useLocation();
  useEffect(() => {
    api("/games").then(G);
    api("/news").then(N);
    api("/me")
      .then(U)
      .catch(() => {});
  }, []);
  useEffect(() => {
    M(false);
    scrollTo(0, 0);
  }, [loc]);
  const g = games[0];
  return (
    <>
      <header>
        <Brand />
        <nav className={menu ? "open" : ""}>
          {Object.entries(nav).map(([url, label]) => (
            <NavLink key={url} to={url}>
              {label}
            </NavLink>
          ))}
        </nav>
        <Link className="login" to={user ? "/me" : "/login"}>
          <UserRound size={17} />
          {user?.username || "Sign In"}
        </Link>
        <button
          className="menu"
          aria-label="Navigation"
          onClick={() => M(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </header>
      <main key={loc.pathname}>
        <Routes>
          <Route
            path="/"
            element={
              g && (
                <>
                  <Hero game={g} />
                  <section className="strip">
                    <div>
                      <small>Competition</small>
                      <h2>Leaderboards</h2>
                    </div>
                    <Link to="/leaderboards">
                      View rankings <ArrowUpRight />
                    </Link>
                  </section>
                  <News news={news} />
                  <About />
                </>
              )
            }
          />
          <Route
            path="/games"
            element={
              <section>
                <small>GetOutTheLoop</small>
                <h2>Games</h2>
                {games.map((game) => (
                  <Link
                    className="catalog"
                    key={game.id}
                    to={"/games/" + game.id}
                  >
                    <img src={game.metadata.gallery[0]} />
                    <h3>
                      {game.name} <ArrowUpRight />
                    </h3>
                    {game.status}
                  </Link>
                ))}
              </section>
            }
          />
          {games.map((game) => (
            <Route
              key={game.id}
              path={"/games/" + game.id}
              element={
                <>
                  <Hero game={game} detail />
                  <section>
                    <small>In the works</small>
                    <h2>Game modes</h2>
                    {game.metadata.logo && (
                      <img src={game.metadata.logo} alt={game.name} />
                    )}
                    {game.metadata.video && (
                      <video controls src={game.metadata.video} />
                    )}
                    {game.metadata.store && (
                      <a href={game.metadata.store}>Official store</a>
                    )}
                    <p>{game.metadata.features.join(" · ")}</p>
                    {game.modes.map((m: any) => (
                      <article key={m.id}>
                        <h3>{m.name}</h3>
                        <p>{m.description}</p>
                      </article>
                    ))}
                    <p>{game.metadata.support}</p>
                    <Link to="/support">Get support →</Link>
                  </section>
                  <News news={news.filter((n: any) => n.game === game.id)} />
                </>
              }
            />
          ))}
          <Route
            path="/leaderboards"
            element={<Boards games={games} user={user} />}
          />
          <Route path="/news" element={<News news={news} />} />
          <Route path="/about" element={<About />} />
          {[
            "support",
            "login",
            "verify",
            "reset",
            "forgot-password",
            "register",
          ].map((path) => (
            <Route
              path={"/" + path}
              key={path}
              element={<Form path={path} />}
            />
          ))}
          <Route path="/me" element={<Profile user={user} />} />
          <Route path="/link" element={<LinkHeadset user={user} />} />
          <Route path="/players/:name" element={<Profile user={user} />} />
          <Route
            path="/admin"
            element={
              user?.admin ? (
                <Admin />
              ) : (
                <section>Administrator access required.</section>
              )
            }
          />
          {["Privacy", "Terms"].map((name) => (
            <Route
              key={name}
              path={"/" + name.toLowerCase()}
              element={
                <section>
                  <h2>{name}</h2>Draft pending legal review.
                  <p>
                    {name === "Privacy"
                      ? "We use email to manage your account and a session cookie to keep you signed in. Your alias and verified scores can appear on leaderboards. Public profiles are optional."
                      : "Use your own account, submit accurate results and respect other players. Disputed scores are subject to review."}
                  </p>
                </section>
              }
            />
          ))}
          <Route path="*" element={<section>Page not found</section>} />
        </Routes>
      </main>
      <footer>
        <Brand />
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/support">Support</Link>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
