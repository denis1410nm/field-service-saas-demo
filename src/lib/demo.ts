export const DEMO_ROLES = {
  owner: { email: "DEMO_OWNER_EMAIL", password: "DEMO_OWNER_PASSWORD", to: "/dashboard" },
  technician: { email: "DEMO_TECH_EMAIL", password: "DEMO_TECH_PASSWORD", to: "/jobs" },
  customer: { email: "DEMO_CUSTOMER_EMAIL", password: "DEMO_CUSTOMER_PASSWORD", to: "/portal" },
} as const;

/** True when all demo credentials are configured on the server. */
export function demoEnabled() {
  return Object.values(DEMO_ROLES).every(
    (r) => process.env[r.email] && process.env[r.password],
  );
}
