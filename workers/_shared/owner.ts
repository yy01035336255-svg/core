// معرّف المستخدم اللي البيانات متسجلة بيه (uid سوبابيز القديم للمالك).
// صاحب الحساب (إيميله = OWNER_EMAIL) بيتحوّل لـOWNER_APP_UID، وأي حساب تاني بمعرّفه.
import type { FirebaseUser } from "./auth.ts";

export interface OwnerEnv {
  OWNER_EMAIL?: string;
  OWNER_APP_UID?: string;
}

export function appUserId(env: OwnerEnv, user: FirebaseUser | null): string {
  if (!user) return "";
  const owner = String(env.OWNER_EMAIL || "").toLowerCase();
  if (owner && user.email === owner && env.OWNER_APP_UID) return String(env.OWNER_APP_UID);
  return user.uid;
}
