export const ROLES = {
  ADMIN: "admin",
  USER: "user",
};

export function hasRole(user: any, role: string) {
  return user?.role === role;
}