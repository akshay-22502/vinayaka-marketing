import { Segmented } from "@/components/admin/ListToolbar";

/** Switch between the three team pages. */
export function TeamTabs({ current }: { current: "members" | "roles" | "log" }) {
  return (
    <div className="mt-4">
      <Segmented
        label="Team pages"
        options={[
          { href: "/admin/team", label: "Team members", active: current === "members" },
          { href: "/admin/team/roles", label: "Roles", active: current === "roles" },
          { href: "/admin/team/log", label: "Sign-in log", active: current === "log" },
        ]}
      />
    </div>
  );
}
