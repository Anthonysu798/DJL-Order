// Row-level security is worth nothing on a login it doesn't bind: a superuser, one with BYPASSRLS, or the owner of the
// tables reads and writes every restaurant's rows (RT-021). One wrong address at a deploy would switch the whole wall off
// and every page would still work, so a hosted server asks what it is before it says it is ready.
import type { Pool } from "pg";

export type LoginGroup = "app_rw" | "app_system";
interface Facts { su: boolean; bypass: boolean; owner: boolean; member: boolean; system: boolean }

/** Null: a login of `group` that row rules bind. Otherwise what is wrong with it, without naming the login or its address. */
export async function loginProblem(pool: Pick<Pool, "query">, group: LoginGroup): Promise<string | null> {
  const { rows } = await pool.query<Facts>(
    `SELECT r.rolsuper AS su, r.rolbypassrls AS bypass, pg_has_role(current_user, $1, 'MEMBER') AS member, pg_has_role(current_user, 'app_system', 'MEMBER') AS system,
            EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = 'public.orders'::regclass AND pg_has_role(current_user, c.relowner, 'MEMBER')) AS owner
       FROM pg_roles r WHERE r.rolname = current_user`, [group]);
  const f = rows[0];
  if (!f) return "the database login can't be read";
  if (f.su) return `the database login is a superuser; use a login of ${group}`;
  if (f.bypass) return `the database login bypasses row rules; use a login of ${group}`;
  if (f.owner) return `the database login owns the tables; use a login of ${group}`;
  if (!f.member) return `the database login isn't a member of ${group}`;
  if (group === "app_rw" && f.system) return "the database login of the request path must not be a member of app_system";
  return null;
}

/** Ready only on the right kind of login. Asked until it is answered once; a wrong answer is final until a restart. */
export function safeLogins(logins: readonly { readonly pool: Pick<Pool, "query">; readonly group: LoginGroup }[], refused: (why: string) => void): () => Promise<boolean> {
  let answer: boolean | null = null;
  return async () => {
    if (answer !== null) return answer;
    try {
      const problems = (await Promise.all(logins.map((l) => loginProblem(l.pool, l.group)))).filter((p) => p !== null);
      answer = problems.length === 0;
      for (const p of problems) refused(p);
      return answer;
    } catch { return false; } // out of reach, or not migrated yet: asked again
  };
}
