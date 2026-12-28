import Image from "next/image";
import type { Person, Channel } from "@/lib/model";
import { Hash } from "lucide-react";
import icon from "@/app/icon.svg";

export function Logo() {
  return (
    <div className="brand">
      <Image src={icon} width={32} height={32} alt="" unoptimized />
      Relay
    </div>
  );
}
export function Avatar({
  person,
  size = 34,
}: {
  person?: Pick<Person, "name" | "image">;
  size?: number;
}) {
  if (!person?.image || !/^\/people\/[a-z]+\.svg$/.test(person.image))
    return (
      <span className="fallback" style={{ width: size, height: size }}>
        {person?.name[0] ?? "?"}
      </span>
    );
  return (
    <Image
      unoptimized
      className="avatar"
      src={person.image}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
    />
  );
}
export function ChannelIcon({
  channel,
  owner,
  size = 23,
}: {
  channel: Channel;
  owner: string;
  size?: number;
}) {
  return channel.direct ? (
    <Avatar size={size} person={channel.members.find((p) => p.id !== owner)} />
  ) : (
    <Hash size={size - 4} strokeWidth={1.9} />
  );
}
