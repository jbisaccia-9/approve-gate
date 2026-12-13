import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "./actions";
import { currentPerson } from "../lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "approve-gate inbox",
  description: "Held agent calls waiting for a person's approval. Synthetic demo data.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const person = await currentPerson();
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href={person ? "/inbox" : "/"} className="brand">
            approve-gate <span>inbox</span>
          </Link>
          {person && (
            <nav>
              <Link href="/inbox">Inbox</Link>
              <Link href="/history">History</Link>
              <span className="who" data-testid="signed-in-as">
                {person.user}
              </span>
              <form action={signOut}>
                <button className="link">Sign out</button>
              </form>
            </nav>
          )}
        </header>
        <main>{children}</main>
        <footer>Quillbrook Outfitters is fictional. Every record here is synthetic.</footer>
      </body>
    </html>
  );
}
