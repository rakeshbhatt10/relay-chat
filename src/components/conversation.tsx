import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Virtuoso } from "react-virtuoso";
import {
  Check,
  CheckCheck,
  ChevronDown,
  Download,
  FileText,
  ImageIcon,
  LoaderCircle,
  SquareCheckBig,
  X,
} from "lucide-react";
import { type Channel, type Change, type Entry, emoji } from "@/lib/model";
import { request, useTimeline } from "@/lib/client";
import { discard, retry, usePending, type Pending } from "@/lib/offline";
import { Avatar } from "./identity";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Composer, Picker } from "./composer";

const Live = dynamic(() => import("./live"), { ssr: false });
type Update = (action: Exclude<Change, { action: "read" }>) => void;
type Props = {
  channel: Channel;
  owner: string;
  online: boolean;
  electric: boolean;
  showDetails: boolean;
  close: () => void;
};
const art = "ridge-at-dusk.svg";

function Task({ row, update }: { row: Entry; update: Update }) {
  return (
    <button
      className="task"
      role="checkbox"
      aria-checked={row.done}
      onClick={() => update({ action: "task", id: row.id, done: !row.done })}
    >
      <span>{row.done && <Check size={13} strokeWidth={3} />}</span>
      {row.content}
    </button>
  );
}
function FileLink({ file, open }: { file: string; open: () => void }) {
  if (file === art)
    return (
      <button className="file" onClick={open}>
        <ImageIcon size={17} />
        <span>{file}</span>
      </button>
    );
  return (
    <a href={"/" + file} className="file" download>
      <FileText size={17} />
      <span>{file}</span>
      <Download size={14} />
    </a>
  );
}
function Bubble({
  row,
  channel,
  owner,
  update,
  open,
}: {
  row: Entry | Pending;
  channel: Channel;
  owner: string;
  update: Update;
  open: () => void;
}) {
  const pending = "state" in row;
  const person = channel.members.find(
    (p) => p.id === (pending ? row.owner : row.senderId),
  );
  const mine = person?.id === owner;
  const timestamp = new Date(pending ? row.created : row.createdAt);
  const seen =
    !pending &&
    channel.members.some((p) => p.id !== owner && p.read >= row.sequence);
  function react(value: (typeof emoji)[number]) {
    if (!pending)
      update({
        action: "react",
        id: row.id,
        emoji: value,
        active: !row.reactions[value]?.includes(owner),
      });
  }
  return (
    <article className="post">
      <Avatar person={person} size={37} />
      <div className="post-body">
        <div className="byline">
          <b>{person?.name ?? "Former member"}</b>
          <time dateTime={timestamp.toISOString()}>
            {timestamp.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
            })}
          </time>
          {mine &&
            !pending &&
            (seen ? (
              <CheckCheck
                size={15}
                className="text-primary"
                aria-label="Read by a teammate"
              />
            ) : (
              <Check size={14} aria-label="Sent" />
            ))}
        </div>
        {row.kind === "task" && !pending ? (
          <div className="inline-task">
            <span>
              <SquareCheckBig size={14} />
              Task
            </span>
            <Task row={row} update={update} />
          </div>
        ) : (
          <p>
            {pending && row.kind === "task" ? "Task · " : ""}
            {row.content}
          </p>
        )}
        {!pending &&
          row.file &&
          (row.file === art ? (
            <button
              className="preview"
              aria-label="Preview ridge at dusk"
              onClick={open}
            >
              <Image
                unoptimized
                src={"/" + art}
                width={960}
                height={364}
                alt="Illustrated sunset over a mountain lake"
              />
            </button>
          ) : (
            <FileLink file={row.file} open={open} />
          ))}
        {pending ? (
          <div className="pending">
            {row.state === "failed" ? (
              <>
                Failed{" "}
                <button onClick={() => retry(row.clientId)}>Retry</button>
                <button onClick={() => discard(row.clientId)}>Discard</button>
              </>
            ) : row.state === "sending" ? (
              "Sending…"
            ) : (
              "Queued"
            )}
          </div>
        ) : (
          <>
            <div className="reactions">
              {emoji.map((value) => {
                const who = row.reactions[value];
                if (!who?.length) return null;
                return (
                  <button
                    key={value}
                    aria-pressed={who.includes(owner)}
                    title={channel.members
                      .filter((p) => who.includes(p.id))
                      .map((p) => p.name)
                      .join(", ")}
                    onClick={() => react(value)}
                  >
                    {value}
                    <span>{who.length}</span>
                  </button>
                );
              })}
            </div>
            <div className="react">
              <Picker label="Add reaction" onChoose={react} />
            </div>
          </>
        )}
      </div>
    </article>
  );
}

export function Conversation({
  channel,
  owner,
  online,
  electric,
  showDetails,
  close,
}: Props) {
  const { id } = channel;
  const client = useQueryClient();
  const scroller = useRef<HTMLElement | null>(null);
  const attach = useCallback((el: HTMLElement | Window | null) => {
    scroller.current = el instanceof HTMLElement ? el : null;
  }, []);
  const [bottom, setBottom] = useState(false);
  const [preview, setPreview] = useState(false);
  const { history, older, change } = useTimeline(owner, id, electric);
  const saved = history.data?.rows ?? [];
  const pending = usePending(owner, id);
  const items = [
    ...saved,
    ...pending.filter(
      (p) =>
        !saved.some((r) => r.clientId === p.clientId && r.senderId === owner),
    ),
  ];
  const last = saved.at(-1)?.sequence ?? 0;
  const read = channel.members.find((m) => m.id === owner)?.read ?? 0;
  const cursor = history.data?.cursor ?? 0;
  const { data: summary, isError } = useQuery({
    queryKey: ["details", owner, id, cursor],
    queryFn: () => request<Entry[]>("/api/channels/" + id + "/details", owner),
    enabled: showDetails && !!history.data,
    placeholderData: (previous) => previous,
    gcTime: 60000,
  });
  const tasks = summary?.filter((row) => row.kind === "task") ?? [];
  const files = summary?.flatMap((row) => (row.file ? [row.file] : [])) ?? [];
  const open = () => setPreview(true);
  const update = change.mutate;
  const scroll = useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  // Row estimates change as the virtualizer measures text and previews.
  // Follow those measurements until the reader chooses a scroll position.
  const anchored = useRef(true);
  const release = () => {
    anchored.current = false;
  };
  const measured = useCallback(() => {
    if (anchored.current)
      requestAnimationFrame(() => {
        if (anchored.current) scroll();
      });
  }, [scroll]);
  useEffect(() => {
    if (!bottom || !online || last <= read) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function mark() {
      if (document.visibilityState !== "visible" || stopped) return;
      try {
        await request("/api/channels/" + id, owner, "PATCH", {
          action: "read",
          sequence: last,
        });
        await client.invalidateQueries({ queryKey: ["workspace"] });
      } catch {
        if (!stopped) timer = setTimeout(mark, 5000);
      }
    }
    void mark();
    document.addEventListener("visibilitychange", mark);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [last, read, bottom, client, id, owner, online]);
  return (
    <div className="chat-content">
      {electric && history.data && (
        <Live id={id} owner={owner} cursor={cursor} />
      )}
      <section className="thread" aria-label="Conversation">
        {history.data ? (
          <Virtuoso
            scrollerRef={attach}
            totalListHeightChanged={measured}
            onWheelCapture={release}
            onTouchStartCapture={release}
            onKeyDownCapture={release}
            onPointerDownCapture={release}
            defaultItemHeight={75}
            className="history"
            data={items}
            firstItemIndex={1000000 + (saved[0]?.sequence ?? 1)}
            atBottomStateChange={setBottom}
            followOutput={bottom ? "auto" : false}
            computeItemKey={(_, row) =>
              ("state" in row ? row.owner : row.senderId) + row.clientId
            }
            increaseViewportBy={{ top: 300, bottom: 200 }}
            itemContent={(index, row) => {
              const i = index - 1000000 - (saved[0]?.sequence ?? 1);
              const date = (item: Pending | Entry) =>
                new Date(
                  "state" in item ? item.created : item.createdAt,
                ).toDateString();
              const day = date(row);
              return (
                <>
                  {!i && history.data.more && (
                    <div className="flex justify-center pt-4">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={older.isPending}
                        onClick={() => older.mutate()}
                      >
                        {older.isError ? "Retry" : "Load older messages"}
                      </Button>
                    </div>
                  )}
                  {(!items[i - 1] || date(items[i - 1]) !== day) && (
                    <div className="day">
                      {day === new Date().toDateString() ? "Today" : day}
                    </div>
                  )}
                  <Bubble
                    row={row}
                    channel={channel}
                    owner={owner}
                    open={open}
                    update={update}
                  />
                </>
              );
            }}
          />
        ) : (
          <div className="grid flex-1 place-items-center">
            {history.error ? (
              <Button onClick={() => history.refetch()}>Retry loading</Button>
            ) : (
              <LoaderCircle
                className="animate-spin"
                aria-label="Loading messages"
              />
            )}
          </div>
        )}
        {!bottom && items.length > 0 && (
          <Button variant="outline" size="sm" className="jump" onClick={scroll}>
            <ChevronDown size={14} />
            Latest
          </Button>
        )}
        {change.isError && (
          <button className="error" onClick={() => change.reset()}>
            Couldn’t save that change. Dismiss
          </button>
        )}
        <Composer
          id={id}
          owner={owner}
          online={online}
          name={(channel.direct ? "" : "#") + channel.name}
          onSend={() => setTimeout(scroll, 90)}
        />
      </section>
      {showDetails && (
        <>
          <button
            className="scrim info-scrim"
            aria-label="Dismiss details"
            onClick={close}
          />
          <aside className="details" aria-label="Channel details">
            <div>
              <h2>{channel.direct ? "Chat" : "Channel"} details</h2>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Close details"
                onClick={close}
              >
                <X size={18} />
              </Button>
            </div>
            <section>
              <h3>
                Tasks{" "}
                <span>
                  {tasks.filter((t) => t.done).length}/{tasks.length}
                </span>
              </h3>
              {!!tasks.length && (
                <div className="progress">
                  <div
                    style={{
                      width:
                        (tasks.filter((t) => t.done).length / tasks.length) *
                          100 +
                        "%",
                    }}
                  />
                </div>
              )}
              {tasks.map((row) => (
                <Task key={row.id} row={row} update={update} />
              ))}
              {!tasks.length && (
                <p>
                  {isError
                    ? "Tasks unavailable"
                    : summary
                      ? "Use /task to add the first task."
                      : "Loading…"}
                </p>
              )}
            </section>
            <section>
              <h3>
                Shared files <span>{files.length}</span>
              </h3>
              {files.map((file) => (
                <FileLink key={file} file={file} open={open} />
              ))}
              {!files.length && (
                <p>
                  {isError
                    ? "Files unavailable"
                    : summary
                      ? "No files shared yet."
                      : "Loading…"}
                </p>
              )}
            </section>
            <section>
              <h3>
                Members <span>{channel.members.length}</span>
              </h3>
              {channel.members.map((p) => (
                <div key={p.id} className="member">
                  <Avatar person={p} size={29} />
                  {p.name}
                  {p.id === owner && <span>You</span>}
                </div>
              ))}
            </section>
          </aside>
        </>
      )}
      <Dialog open={preview} onOpenChange={setPreview} title="Ridge at dusk">
        <Image
          unoptimized
          src={"/" + art}
          width={960}
          height={364}
          alt="Sunset over the mountain lake"
          className="rounded-lg mb-4"
        />
        <Button asChild>
          <a href={"/" + art} download>
            <Download size={15} />
            Download SVG
          </a>
        </Button>
      </Dialog>
    </div>
  );
}
