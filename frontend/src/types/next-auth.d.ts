import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      role?: string; // admin | viewer | rendidor
      rut?: string; // solo rendidores
      debeCambiarClave?: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: string;
    rut?: string;
    debeCambiarClave?: boolean;
  }
}
