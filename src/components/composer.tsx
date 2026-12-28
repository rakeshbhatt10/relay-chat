import { useEffect, useRef, useState } from "react";
import { ArrowUp, SquareCheckBig, Smile, Slash } from "lucide-react";
import { Popover } from "radix-ui";
import { drafts, enqueue } from "@/lib/offline";
import { compose, emoji, sendSchema } from "@/lib/model";
import { Button } from "./ui/button";

export function Picker({
  onChoose,
  label,
}: {
  onChoose: (value: (typeof emoji)[number]) => void;
  label: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button size="icon" variant="ghost" aria-label={label} title={label}>
          <Smile size={18} />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="picker"
          side="top"
          sideOffset={4}
          collisionPadding={12}
        >
          {emoji.map((value) => (
            <Popover.Close key={value} asChild>
              <button onClick={() => onChoose(value)}>{value}</button>
            </Popover.Close>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Composer({
  owner,
  id,
  name,
  online,
  onSend,
}: {
  owner: string;
  id: string;
  name: string;
  online: boolean;
  onSend: () => void;
}) {
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const key = owner + ":" + id;
  const parsed = compose(text);
  const task = parsed.kind === "task";
  useEffect(() => {
    let active = true;
    drafts
      .get(key)
      .then((d) => {
        if (active) {
          setText(d?.text ?? "");
          setReady(true);
        }
      })
      .catch(() => setError("Allow browser storage to send messages."));
    return () => {
      active = false;
    };
  }, [key]);
  function write(value: string) {
    setText(value);
    setError("");
    void drafts
      .put({ key, text: value })
      .catch(() => setError("Could not save draft."));
  }
  async function send() {
    if (!ready || saving || !parsed.content) return;
    const message = sendSchema.safeParse({
      ...parsed,
      clientId: crypto.randomUUID(),
    });
    if (!message.success) {
      setError(
        task
          ? "Use 180 characters or fewer."
          : "Use 2,000 characters or fewer.",
      );
      return;
    }
    setSaving(true);
    try {
      await enqueue(owner, id, message.data);
      setText("");
      setError("");
      onSend();
    } catch {
      setError("Could not queue this message. Check browser storage.");
    } finally {
      setSaving(false);
      field.current?.focus();
    }
  }
  function switchKind() {
    write(task ? parsed.content : "/task " + text);
    field.current?.focus();
  }
  return (
    <div className="compose-wrap">
      {!online && (
        <p className="offline-note">
          Offline · Messages will send when you reconnect.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          ref={field}
          aria-label="Message"
          rows={1}
          placeholder={"Message " + name}
          value={text}
          disabled={!ready}
          readOnly={saving}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Create task"
            title="Create task"
            aria-pressed={task}
            onClick={switchKind}
          >
            <SquareCheckBig size={17} />
          </Button>
          <Picker
            label="Insert emoji"
            onChoose={(value) => {
              write(text + value);
              field.current?.focus();
            }}
          />
          <span className="hint">
            <Slash size={11} />
            {task ? "Creating a task" : "task to create a task"}
          </span>
          <Button
            type="submit"
            size="icon"
            disabled={!parsed.content || saving}
            aria-label={task ? "Send task" : "Send message"}
          >
            <ArrowUp size={20} />
          </Button>
        </div>
      </form>
    </div>
  );
}
