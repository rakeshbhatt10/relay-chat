"use client";
import Image from "next/image";
import { useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { profiles } from "@/lib/people";
import { Logo, Avatar } from "./identity";
import { Button } from "./ui/button";

export function SignIn({ demo }: { demo: boolean }) {
  const [pending, setPending] = useState("");
  const [error, setError] = useState(false);
  async function login(profile: string, credentials?: FormData) {
    setPending(profile);
    setError(false);
    try {
      const result = await fetch(
        demo ? "/api/demo" : "/api/auth/sign-in/email",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            credentials ? Object.fromEntries(credentials) : { profile },
          ),
        },
      );
      if (result.ok) {
        window.location.reload();
        return;
      }
    } catch {}
    setPending("");
    setError(true);
  }
  return (
    <main className="login">
      <section>
        <Logo />
        <div className="cover">
          <Image
            src="/ridge-at-dusk.svg"
            width={960}
            height={364}
            alt="Sunset on the ridge"
            unoptimized
          />
        </div>
        <h1>{demo ? "Join the studio" : "Sign in to Relay"}</h1>
        {demo ? (
          <>
            <p>Choose a teammate to explore the demo workspace.</p>
            {profiles.map((p) => (
              <button
                key={p.key}
                className="person-row"
                disabled={!!pending}
                onClick={() => login(p.key)}
              >
                <Avatar
                  person={{ ...p, image: "/people/" + p.key + ".svg" }}
                  size={38}
                />
                <span>
                  <b>{p.name}</b>
                  <small>{p.role}</small>
                </span>
                {pending === p.key ? (
                  <LoaderCircle className="animate-spin" size={17} />
                ) : (
                  <ArrowRight size={17} />
                )}
              </button>
            ))}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void login("email", new FormData(e.currentTarget));
            }}
          >
            <label>
              Email
              <input type="email" name="email" required />
            </label>
            <label>
              Password
              <input name="password" type="password" required />
            </label>
            <Button disabled={!!pending}>Sign in</Button>
          </form>
        )}
        {error && (
          <p role="alert">Sign-in failed. Check your details and try again.</p>
        )}
      </section>
    </main>
  );
}
