import { headers } from "next/headers";
import { auth } from "@/server/auth";
import { WorkspaceApp } from "@/components/workspace";
import { SignIn } from "@/components/sign-in";

export default async function Page() {
  const params = await headers();
  const session = await auth().api.getSession({ headers: params });
  if (!session)
    return (
      <SignIn
        demo={
          !!process.env.DEMO_PASSWORD &&
          process.env.BETTER_AUTH_URL?.startsWith("http://localhost:") === true
        }
      />
    );
  return <WorkspaceApp owner={session.user.id} />;
}
