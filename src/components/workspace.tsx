"use client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  CircleOff,
  CloudCheck,
  LogOut,
  Menu,
  PanelRight,
  Search,
  X,
  LoaderCircle,
} from "lucide-react";
import type { Workspace, Channel } from "@/lib/model";
import { request, useUI } from "@/lib/client";
import { useOutbox } from "@/lib/offline";
import { Avatar, ChannelIcon, Logo } from "./identity";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Conversation } from "./conversation";

const query = "(min-width: 1180px)";
function onResize(fn: () => void) {
  const screen = matchMedia(query);
  screen.addEventListener("change", fn);
  return () => screen.removeEventListener("change", fn);
}

export function WorkspaceApp({ owner }: { owner: string }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <WorkspaceView owner={owner} />
    </QueryClientProvider>
  );
}
function WorkspaceView({ owner }: { owner: string }) {
  const { active, go, sidebar, toggle, details, search } = useUI();
  const [overlay, setOverlay] = useState(false);
  const wide = useSyncExternalStore(
    onResize,
    () => matchMedia(query).matches,
    () => false,
  );
  const [filter, setFilter] = useState("");
  const [leaving, setLeaving] = useState(false);
  const online = useOutbox(owner);
  const { data, error, refetch } = useQuery({
    queryKey: ["workspace", owner],
    queryFn: () => request<Workspace>("/api/workspace", owner),
    refetchInterval: 6000,
  });
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toggle("search", true);
      }
      if (e.key === "Escape") {
        toggle("sidebar", false);
        setOverlay(false);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [toggle]);
  if (!data)
    return (
      <main className="grid h-dvh place-content-center justify-items-center gap-4">
        <Logo />
        {error ? (
          <Button onClick={() => refetch()}>Retry connection</Button>
        ) : (
          <LoaderCircle
            className="animate-spin"
            aria-label="Loading workspace"
          />
        )}
      </main>
    );
  const { me, channels } = data;
  const channel = channels.find((c) => c.id === active) ?? channels[0];
  if (!channel)
    return (
      <main className="grid h-dvh place-content-center">
        No channel memberships.
      </main>
    );
  const connected = online && !error;
  const showDetails = wide ? details : overlay;
  const toggleDetails = () => (wide ? toggle("details") : setOverlay(!overlay));
  const list = (room: Channel) => (
    <button
      className="room"
      key={room.id}
      onClick={() => {
        go(room.id);
        setFilter("");
      }}
      aria-current={room.id === channel.id ? "page" : undefined}
    >
      <ChannelIcon channel={room} owner={owner} />
      <span className="truncate">{room.name}</span>
      {room.id !== channel.id && room.unread > 0 && <b>{room.unread}</b>}
    </button>
  );
  const term = filter.trim().replace(/^#/, "").toLowerCase();
  const results = channels.filter((c) => c.name.toLowerCase().includes(term));
  return (
    <main className="workspace">
      {sidebar && (
        <button
          aria-label="Close conversations"
          className="scrim nav-scrim"
          onClick={() => toggle("sidebar", false)}
        />
      )}
      <aside
        className={"sidebar " + (sidebar ? "visible" : "")}
        aria-label="Conversations"
      >
        <div className="logo-row">
          <Logo />
          <Button
            variant="ghost"
            size="icon"
            className="mobile"
            aria-label="Close menu"
            onClick={() => toggle("sidebar", false)}
          >
            <X size={18} />
          </Button>
        </div>
        <button className="quick" onClick={() => toggle("search", true)}>
          <Search size={16} />
          Find a chat<kbd>⌘ K</kbd>
        </button>
        <nav>
          <h2>Channels</h2>
          {channels.filter((c) => !c.direct).map(list)}
          <h2>Direct messages</h2>
          {channels.filter((c) => c.direct).map(list)}
        </nav>
        <footer>
          <Avatar person={me} size={37} />
          <div>
            <b>{me.name}</b>
            <small className={connected ? "online" : "offline"}>
              {connected ? <CloudCheck size={14} /> : <CircleOff size={14} />}
              {connected ? "Synced" : online ? "Reconnecting" : "Offline"}
            </small>
          </div>
          <Button
            variant="ghost"
            size="icon"
            title="Sign out"
            aria-label="Sign out"
            disabled={!online || leaving}
            onClick={async () => {
              setLeaving(true);
              try {
                await fetch("/api/auth/sign-out", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: "{}",
                });
                window.location.reload();
              } finally {
                setLeaving(false);
              }
            }}
          >
            <LogOut size={17} />
          </Button>
        </footer>
      </aside>
      <section className="chat">
        <header className="channel-head">
          <Button
            variant="ghost"
            size="icon"
            className="mobile"
            aria-label="Open conversations"
            onClick={() => toggle("sidebar", true)}
          >
            <Menu size={21} />
          </Button>
          <div className="channel-name">
            <h1>
              <ChannelIcon channel={channel} owner={owner} size={25} />
              {channel.name}
            </h1>
            <p>{channel.topic}</p>
          </div>
          <button
            className="faces"
            title="Channel details"
            onClick={toggleDetails}
            aria-label="View members"
          >
            {channel.members.slice(0, 3).map((p) => (
              <Avatar key={p.id} person={p} size={30} />
            ))}
            {channel.members.length > 3 && (
              <span>+{channel.members.length - 3}</span>
            )}
          </button>
          <Button
            size="icon"
            variant="ghost"
            aria-pressed={showDetails}
            aria-label="Toggle channel details"
            title="Channel details"
            onClick={toggleDetails}
          >
            <PanelRight size={19} />
          </Button>
        </header>
        <Conversation
          key={channel.id}
          channel={channel}
          owner={owner}
          online={online}
          electric={data.electric}
          showDetails={showDetails}
          close={toggleDetails}
        />
      </section>
      <Dialog
        title="Find a chat"
        open={search}
        onOpenChange={(v) => {
          toggle("search", v);
          setFilter("");
        }}
      >
        <input
          className="search-input"
          placeholder="Channel or teammate"
          aria-label="Channel or teammate"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) {
              go(results[0].id);
              setFilter("");
            }
          }}
        />
        {results.length ? (
          results.map(list)
        ) : (
          <p className="my-5 text-center text-sm">No results</p>
        )}
      </Dialog>
    </main>
  );
}
