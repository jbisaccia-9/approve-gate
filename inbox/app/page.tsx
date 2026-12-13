import { redirect } from "next/navigation";
import { signIn } from "./actions";
import { USERS } from "../lib/hub";
import { currentPerson } from "../lib/session";

export default async function SignInPage() {
  if (await currentPerson()) redirect("/inbox");
  return (
    <section className="signin">
      <h1>Who is approving?</h1>
      <p className="muted">
        Demo sign-in: pick a user. There is no password. The choice is kept in a session cookie, and the gate takes
        the approver from that cookie, never from the form. A real deployment puts this behind an identity provider.
      </p>
      <form action={signIn} className="users">
        {USERS.map((u) => (
          <button key={u} name="user" value={u} className="user">
            Sign in as <strong>{u}</strong>
          </button>
        ))}
      </form>
    </section>
  );
}
