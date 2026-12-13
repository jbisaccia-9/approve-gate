import { cookies } from "next/headers";
import { z } from "zod";
import type { Caller } from "../../src/gate.js";
import { USERS, type DemoUser } from "./hub";

/**
 * Fake sign-in. The person picks a demo user and the choice lives in an
 * httpOnly session cookie. There is no password: a real deployment puts the
 * inbox behind an identity provider. What matters for the gate is that the
 * person always comes from the session, never from a form field.
 */

export const USER_COOKIE = "ag_user";
export const SESSION_COOKIE = "ag_session";

const UserSchema = z.enum(USERS);
const SessionSchema = z.string().regex(/^[a-f0-9]{16}$/);

export interface Person extends Caller {
  user: DemoUser;
}

export async function currentPerson(): Promise<Person | null> {
  const jar = await cookies();
  const user = UserSchema.safeParse(jar.get(USER_COOKIE)?.value);
  const session = SessionSchema.safeParse(jar.get(SESSION_COOKIE)?.value);
  if (!user.success || !session.success) return null;
  return { user: user.data, session: session.data };
}

export function parseUser(value: unknown): DemoUser | null {
  const r = UserSchema.safeParse(value);
  return r.success ? r.data : null;
}
