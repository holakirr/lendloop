"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Button as SnowButton } from "@holakirr/snow-ui";
import { useAuth, SignInButton, UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Wrench,
  ArrowUpRight,
  Leaf,
  Plus,
  ShieldCheck,
  ArrowRight,
  Search,
  Check,
  X,
  RotateCcw,
  Trash2,
  Pencil,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id, Doc } from "@/convex/_generated/dataModel";
import { authConfigured } from "@/app/providers";
const categories = [
  "All tools",
  "Power tools",
  "Garden",
  "Kitchen",
  "Camping",
  "Hand tools",
  "Other",
];
const categoryIcons: Record<string, string> = {
  "Power tools": "⌁",
  Garden: "♧",
  Kitchen: "♨",
  Camping: "△",
  "Hand tools": "⌘",
  Other: "◇",
};
const readableError = (err: unknown) =>
  err instanceof Error
    ? err.message
        .replace(/\[CONVEX[^\n]*\]\s*/g, "")
        .replace(/Uncaught ConvexError: /, "")
        .split("\n")[0]
    : "Something went wrong. Please try again.";
export function Board() {
  if (!process.env.NEXT_PUBLIC_CONVEX_URL) return <Setup />;
  return authConfigured ? <AuthenticatedGate /> : <PublicBoard />;
}
function AuthenticatedGate() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { isSignedIn } = useAuth();
  return isAuthenticated ? (
    <Dashboard />
  ) : (
    <PublicBoard waiting={isLoading || !!isSignedIn} />
  );
}
function Header({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header className="site-header">
      <Link className="brand" href="/" aria-label="LendLoop home">
        <span className="brand-mark">
          <Wrench size={20} />
        </span>
        LendLoop<span className="brand-dot">.</span>
      </Link>
      <span className="header-note">GOOD TOOLS. GREAT NEIGHBORS.</span>
      <div className="header-action">
        {signedIn ? (
          <UserButton />
        ) : authConfigured ? (
          <SignInButton mode="modal">
            <button className="text-button">
              Sign in <ArrowUpRight size={16} />
            </button>
          </SignInButton>
        ) : (
          <span className="setup-note">Sign-in setup needed</span>
        )}
      </div>
    </header>
  );
}
function Setup() {
  return (
    <>
      <Header />
      <main className="setup-page">
        <span className="eyebrow">WELCOME TO LENDLOOP</span>
        <h1>
          Your neighborhood
          <br />
          has what you need.
        </h1>
        <p>Connect Convex and Clerk to open your neighborhood tool library.</p>
        <p className="muted">
          Follow the local setup in the README. No sample listings are presented
          as live data.
        </p>
      </main>
    </>
  );
}
function PublicBoard({ waiting = false }: { waiting?: boolean }) {
  const tools = useQuery(api.tools.publicList);
  const [category, setCategory] = useState("All tools");
  const visible = tools?.filter(
    (t) => category === "All tools" || t.category === category,
  );
  return (
    <>
      <Header />
      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="live-dot" /> A NEIGHBORHOOD OF POSSIBILITIES
            </span>
            <h1>
              Big projects.
              <br />
              Small footprints.
            </h1>
            <p>
              Borrow what you need.
              <br />
              Lend what you don’t.
            </p>
            {authConfigured ? (
              <SignInButton mode="modal">
                <button className="button primary">
                  Sign in to lend or borrow <ArrowUpRight size={18} />
                </button>
              </SignInButton>
            ) : (
              <p className="setup-note">
                Clerk is not configured. See README to enable sign-in.
              </p>
            )}
            <span className="hero-footnote">
              A little sharing goes a long way.
            </span>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-grid" />
            <span className="art-tag">THE COMMUNITY TOOL SHED</span>
            <div className="tool-illustration">
              <Wrench strokeWidth={1} size={180} />
            </div>
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="art-caption">
              <span>
                LESS BUYING.
                <br />
                MORE DOING.
              </span>
              <span className="art-leaf">
                <Leaf size={28} />
              </span>
            </div>
          </div>
        </section>
        <section className="catalog">
          <div className="section-heading">
            <div>
              <span className="eyebrow">GOOD THINGS, CLOSE BY</span>
              <h2>
                In the neighborhood
                <span className="count">{tools?.length ?? "…"}</span>
              </h2>
            </div>
            <p>Someone nearby has just the thing.</p>
          </div>
          <CategoryFilter value={category} onChange={setCategory} />
          {waiting && (
            <p role="status" className="notice">
              Connecting your secure session…
            </p>
          )}
          {tools === undefined ? (
            <p role="status" className="notice">
              Opening the tool shed…
            </p>
          ) : visible?.length ? (
            <div className="tool-grid">
              {visible.map((tool, index) => (
                <article className="tool-card" key={`${tool.name}-${index}`}>
                  <div
                    className={`tool-art art-${categories.indexOf(tool.category) % 4}`}
                    aria-hidden="true"
                  >
                    <span>{categoryIcons[tool.category] ?? "◇"}</span>
                    <small>{tool.category}</small>
                  </div>
                  <div className="card-content">
                    <span className="mini-label">{tool.category}</span>
                    <h3>{tool.name}</h3>
                    <span className="public-lock">
                      <ShieldCheck size={14} /> Sign in to view details
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title="Room for the first good thing."
              text="Sign in and share a tool with your neighbors."
            />
          )}
        </section>
        <section className="sharing-note">
          <Leaf size={28} />
          <p>
            A drill spends most of its life on a shelf.
            <br />
            <strong>Let’s give yours a better story.</strong>
          </p>
          <span>SHARE A TOOL. BUILD A CONNECTION.</span>
        </section>
      </main>
      <Footer />
    </>
  );
}
function CategoryFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      className="category-filter"
      role="group"
      aria-label="Filter by category"
    >
      {categories.map((c) => (
        <SnowButton
          variant="bare"
          type="button"
          key={c}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={value === c ? "chip selected" : "chip"}
        >
          {c}
        </SnowButton>
      ))}
    </div>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <Wrench size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function Footer() {
  return (
    <footer>
      <span className="brand small">LendLoop.</span>
      <span>A little closer. A little greener.</span>
      <span>Made for sharing, with care.</span>
    </footer>
  );
}
type Tool = Doc<"tools"> & {
  trusted: boolean;
  availability: string;
  reservations: { start: string; end: string }[];
};
function Dashboard() {
  const me = useQuery(api.tools.me);
  const tools = useQuery(api.tools.list);
  const loans = useQuery(api.loans.list);
  const save = useMutation(api.tools.save);
  const remove = useMutation(api.tools.remove);
  const request = useMutation(api.loans.request);
  const transition = useMutation(api.loans.transition);
  const trust = useMutation(api.tools.trust);
  const retry = useMutation(api.automation.retry);
  const [view, setView] = useState("Browse tools");
  const [category, setCategory] = useState("All tools");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Tool | null | undefined>();
  const [borrowing, setBorrowing] = useState<Tool | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    error: boolean;
    text: string;
  } | null>(null);
  async function act(work: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      setMessage({ error: false, text: success });
      return true;
    } catch (e) {
      setMessage({ error: true, text: readableError(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const incoming = loans?.filter((l) => l.owner === me?.subject);
  const mine = loans?.filter((l) => l.borrower === me?.subject);
  const tabs = [
    "Browse tools",
    "My listings",
    "My requests",
    "Incoming requests",
    ...(me?.admin ? ["Admin"] : []),
  ];
  const visible = tools?.filter(
    (t) =>
      (view !== "My listings" || t.owner === me?.subject) &&
      (category === "All tools" || t.category === category) &&
      `${t.name} ${t.description}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <Header signedIn />
      <main className="dashboard">
        <div className="dashboard-heading">
          <div>
            <span className="eyebrow">YOUR NEIGHBORHOOD TOOL SHED</span>
            <h1>Good to see you.</h1>
            <p>What are we making today?</p>
          </div>
          <button className="button primary" onClick={() => setEditor(null)}>
            <Plus size={18} /> List a tool
          </button>
        </div>
        <nav className="tabs" aria-label="Your workspace">
          {tabs.map((tab) => (
            <button
              key={tab}
              aria-current={view === tab ? "page" : undefined}
              className={view === tab ? "active" : ""}
              onClick={() => setView(tab)}
            >
              {tab}
              {tab === "Incoming requests" &&
                !!incoming?.filter((l) => l.status === "pending").length && (
                  <span className="tab-count">
                    {incoming.filter((l) => l.status === "pending").length}
                  </span>
                )}
            </button>
          ))}
        </nav>
        {message && (
          <div
            role={message.error ? "alert" : "status"}
            className={`notice ${message.error ? "error" : "success"}`}
          >
            {message.text}
            <button
              aria-label="Dismiss message"
              onClick={() => setMessage(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {!me || !tools || !loans ? (
          <p role="status">Loading your workspace…</p>
        ) : (
          <>
            {["Browse tools", "My listings", "Admin"].includes(view) && (
              <>
                <div className="board-toolbar">
                  <CategoryFilter value={category} onChange={setCategory} />
                  <label className="search">
                    <Search size={16} />
                    <input
                      aria-label="Search tools"
                      placeholder="Find a tool…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                </div>
                {visible?.length ? (
                  <div className="tool-grid">
                    {visible.map((tool) => (
                      <article key={tool._id} className="tool-card">
                        <div
                          className={`tool-art art-${categories.indexOf(tool.category) % 4}`}
                          aria-hidden="true"
                        >
                          <span>{categoryIcons[tool.category]}</span>
                          <small>{tool.category}</small>
                        </div>
                        <div className="card-content">
                          <div className="card-kicker">
                            <span className="mini-label">{tool.condition}</span>
                            <span
                              className={`status ${tool.availability === "Available" ? "available" : ""}`}
                            >
                              {tool.availability}
                            </span>
                          </div>
                          <h3>{tool.name}</h3>
                          <p className="tool-description">{tool.description}</p>
                          {tool.trusted && (
                            <span className="trusted">
                              <ShieldCheck size={14} />
                              Trusted lender
                            </span>
                          )}
                          {tool.reservations.length > 0 && (
                            <details className="reserved">
                              <summary>Reserved dates (UTC)</summary>
                              {tool.reservations.map((r, i) => (
                                <p key={i}>
                                  {r.start} → {r.end}
                                </p>
                              ))}
                            </details>
                          )}
                          <div className="card-actions">
                            {tool.owner === me.subject ? (
                              <>
                                <button
                                  disabled={busy}
                                  className="button secondary"
                                  onClick={() => setEditor(tool)}
                                >
                                  <Pencil size={14} />
                                  Edit
                                </button>
                                <button
                                  disabled={busy}
                                  className="icon-button"
                                  aria-label={`Delete ${tool.name}`}
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        "Remove this listing? Loan history will be retained.",
                                      )
                                    )
                                      void act(
                                        () => remove({ id: tool._id }),
                                        "Listing removed.",
                                      );
                                  }}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </>
                            ) : (
                              <button
                                className="button secondary"
                                onClick={() => setBorrowing(tool)}
                              >
                                Request to borrow
                                <ArrowRight size={16} />
                              </button>
                            )}
                            {view === "Admin" && (
                              <>
                                <button
                                  disabled={busy}
                                  className="text-button"
                                  onClick={() =>
                                    void act(
                                      () =>
                                        trust({
                                          owner: tool.owner,
                                          trusted: !tool.trusted,
                                        }),
                                      "Lender trust updated.",
                                    )
                                  }
                                >
                                  {tool.trusted
                                    ? "Remove trust"
                                    : "Trust lender"}
                                </button>
                                {tool.owner !== me.subject && (
                                  <button
                                    disabled={busy}
                                    className="icon-button"
                                    aria-label={`Admin remove ${tool.name}`}
                                    onClick={() => {
                                      if (
                                        window.confirm(
                                          "Remove this listing for everyone?",
                                        )
                                      )
                                        void act(
                                          () => remove({ id: tool._id }),
                                          "Listing removed.",
                                        );
                                    }}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty
                    title="Nothing here yet."
                    text={
                      view === "My listings"
                        ? "List a tool and help a neighbor start their next project."
                        : "Try another category or search."
                    }
                  />
                )}
              </>
            )}
            {["My requests", "Incoming requests", "Admin"].includes(view) && (
              <section className="loan-section">
                <h2>{view === "Admin" ? "All loans" : view}</h2>
                {(view === "Admin"
                  ? loans
                  : view === "My requests"
                    ? mine
                    : incoming
                )?.length ? (
                  <div className="loan-list">
                    {(view === "Admin"
                      ? loans
                      : view === "My requests"
                        ? mine
                        : incoming
                    )?.map((loan) => (
                      <article className="loan-card" key={loan._id}>
                        <div className="loan-summary">
                          <div>
                            <span className="mini-label">
                              {loan.borrower === me.subject
                                ? "BORROWING"
                                : "LENDING"}
                            </span>
                            <h3>{loan.toolName}</h3>
                            <p>
                              {loan.start} <span aria-label="to">→</span>{" "}
                              {loan.end}
                              <span className="muted"> · UTC dates</span>
                            </p>
                          </div>
                          <span className={`status ${loan.status}`}>
                            {loan.status === "approved" &&
                            loan.end < new Date().toISOString().slice(0, 10)
                              ? "Overdue"
                              : loan.status}
                          </span>
                        </div>
                        <div className="loan-actions">
                          {loan.status === "pending" &&
                            loan.owner === me.subject && (
                              <>
                                <button
                                  disabled={busy}
                                  className="button secondary"
                                  onClick={() =>
                                    void act(
                                      () =>
                                        transition({
                                          id: loan._id,
                                          status: "approved",
                                        }),
                                      "Request approved.",
                                    )
                                  }
                                >
                                  <Check size={16} />
                                  Approve
                                </button>
                                <button
                                  disabled={busy}
                                  className="text-button"
                                  onClick={() =>
                                    void act(
                                      () =>
                                        transition({
                                          id: loan._id,
                                          status: "declined",
                                        }),
                                      "Request declined.",
                                    )
                                  }
                                >
                                  Decline
                                </button>
                              </>
                            )}
                          {loan.status === "pending" &&
                            loan.borrower === me.subject && (
                              <button
                                disabled={busy}
                                className="text-button"
                                onClick={() =>
                                  void act(
                                    () =>
                                      transition({
                                        id: loan._id,
                                        status: "cancelled",
                                      }),
                                    "Request cancelled.",
                                  )
                                }
                              >
                                Cancel request
                              </button>
                            )}
                          {loan.status === "approved" &&
                            (loan.owner === me.subject ||
                              loan.borrower === me.subject) && (
                              <button
                                disabled={busy}
                                className="button secondary"
                                onClick={() =>
                                  void act(
                                    () =>
                                      transition({
                                        id: loan._id,
                                        status: "returned",
                                      }),
                                    "Tool marked returned.",
                                  )
                                }
                              >
                                <RotateCcw size={16} />
                                Mark returned
                              </button>
                            )}
                        </div>
                        <details className="activity">
                          <summary>
                            Automation activity · {loan.activity.length}
                          </summary>
                          <div className="activity-items">
                            {loan.activity.map((a) => (
                              <div key={a._id} className="activity-item">
                                <span>
                                  {a.kind === "reminder"
                                    ? "Overdue reminder"
                                    : `${a.status} notification`}
                                </span>
                                <span>
                                  {a.state === "skipped"
                                    ? "No longer needed"
                                    : a.state === "delivered"
                                      ? `Mock notification logged ${new Date(a.deliveredAt!).toLocaleString()}`
                                      : a.state === "failed"
                                        ? "Delivery failed"
                                        : a.attempts
                                          ? `Retry pending (${a.attempts}/5)`
                                          : "Queued"}
                                </span>
                                {a.error && <p>{a.error}</p>}
                                {me.admin && a.state === "failed" && (
                                  <button
                                    disabled={busy}
                                    className="text-button"
                                    onClick={() =>
                                      void act(
                                        () => retry({ eventId: a._id }),
                                        "Retry queued.",
                                      )
                                    }
                                  >
                                    Retry delivery
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </details>
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty
                    title="A project starts with a request."
                    text="Your loan requests and their progress will appear here."
                  />
                )}
              </section>
            )}
            {view === "Admin" && <IntegrationErrors />}
          </>
        )}
        {editor !== undefined && (
          <Modal
            title={editor ? "Edit your listing" : "Share something useful"}
            close={() => setEditor(undefined)}
            busy={busy}
            error={message?.error ? message.text : undefined}
          >
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (
                  await act(
                    () =>
                      save({
                        id: editor?._id,
                        name: String(f.get("name")),
                        category: String(f.get("category")),
                        condition: String(f.get("condition")),
                        description: String(f.get("description")),
                      }),
                    "Listing saved.",
                  )
                )
                  setEditor(undefined);
              }}
            >
              <label>
                Tool name
                <input
                  autoFocus
                  name="name"
                  required
                  minLength={2}
                  maxLength={80}
                  defaultValue={editor?.name}
                  placeholder="e.g. Cordless drill"
                />
              </label>
              <div className="form-row">
                <label>
                  Category
                  <select
                    name="category"
                    defaultValue={editor?.category ?? "Power tools"}
                  >
                    {categories.slice(1).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Condition
                  <select
                    name="condition"
                    defaultValue={editor?.condition ?? "Good"}
                  >
                    {["Like new", "Good", "Well used"].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                A little about it
                <textarea
                  name="description"
                  required
                  minLength={5}
                  maxLength={500}
                  defaultValue={editor?.description}
                  placeholder="What should your neighbor know?"
                />
              </label>
              <p className="muted form-hint">
                Keep phone numbers, addresses and other personal details out of
                listings.
              </p>
              <button disabled={busy} className="button primary" type="submit">
                {busy ? "Saving…" : "Save listing"}
                <ArrowUpRight size={16} />
              </button>
            </form>
          </Modal>
        )}
        {borrowing && (
          <Modal
            title={`Borrow ${borrowing.name}`}
            close={() => setBorrowing(null)}
            busy={busy}
            error={message?.error ? message.text : undefined}
          >
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (
                  await act(
                    () =>
                      request({
                        toolId: borrowing._id as Id<"tools">,
                        start: String(f.get("start")),
                        end: String(f.get("end")),
                      }),
                    "Request sent. Your neighbor will review it.",
                  )
                )
                  setBorrowing(null);
              }}
            >
              <p>Choose your dates. The lender will confirm availability.</p>
              <div className="form-row">
                <label>
                  Pick-up date
                  <input
                    autoFocus
                    type="date"
                    name="start"
                    required
                    min={new Date().toISOString().slice(0, 10)}
                  />
                </label>
                <label>
                  Return date
                  <input
                    type="date"
                    name="end"
                    required
                    min={new Date().toISOString().slice(0, 10)}
                  />
                </label>
              </div>
              <p className="muted form-hint">
                Dates include both pick-up and return day, in UTC. Up to 90
                days. Check reserved dates before requesting.
              </p>
              <button disabled={busy} className="button primary" type="submit">
                {busy ? "Sending…" : "Send request"}
                <ArrowUpRight size={16} />
              </button>
            </form>
          </Modal>
        )}
      </main>
      <Footer />
    </>
  );
}
function IntegrationErrors() {
  const errors = useQuery(api.automation.errors);
  return (
    <section className="integration-errors">
      <h2>Workflow failures</h2>
      {errors?.length ? (
        errors.map((e) => (
          <p key={e._id}>
            Workflow {e.workflow} · Execution {e.executionId} ·{" "}
            {new Date(e.at).toLocaleString()}
          </p>
        ))
      ) : (
        <p className="muted">No reported workflow failures.</p>
      )}
    </section>
  );
}
function Modal({
  title,
  children,
  close,
  busy,
  error,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
  busy: boolean;
  error?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      className="modal"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="modal-heading">
        <h2>{title}</h2>
        <button
          disabled={busy}
          className="icon-button"
          aria-label="Close dialog"
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {children}
    </dialog>
  );
}
