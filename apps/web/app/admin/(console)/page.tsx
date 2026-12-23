// /admin opens on the live numbers, the one page every staff role may read.
import { redirect } from "next/navigation";

export default function AdminHome() {
  redirect("/admin/live");
}
