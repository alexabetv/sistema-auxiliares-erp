// src/pages/api/auth/[...nextauth].ts
// Login con usuario/contraseña contra la tabla User de la base de datos
// (usuarios ficticios creados por prisma/seed.ts o por el admin; bcrypt).
//
// La sesion (JWT) lleva: id, role, rut (solo rendidores) y debeCambiarClave
// (contraseña temporal entregada por el admin: se exige cambiarla).
import NextAuth, { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

// Hash de relleno: si el correo no existe se compara igual, para que el tiempo
// de respuesta no revele que cuentas existen.
const HASH_RELLENO = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.0bQe3pkpkD7wJ/0n5F7lYyq4F1yO";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 }, // una jornada laboral
  pages: {
    signIn: "/",
    error: "/",
  },
  providers: [
    CredentialsProvider({
      name: "Credenciales",
      credentials: {
        email: { label: "Correo", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email.toLowerCase().trim() },
        });
        const valido = await bcrypt.compare(credentials.password, user?.password ?? HASH_RELLENO);
        if (!user || !valido) return null;
        if (!user.activo) throw new Error("CuentaDesactivada");

        await prisma.user.update({ where: { id: user.id }, data: { ultimoAcceso: new Date() } });

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          rut: user.rut,
          debeCambiarClave: user.debeCambiarClave,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        const u = user as unknown as { id: string; role: string; rut: string | null; debeCambiarClave: boolean };
        token.id = u.id;
        token.role = u.role;
        token.rut = u.rut ?? undefined;
        token.debeCambiarClave = u.debeCambiarClave;
      }
      // Despues de cambiar la contraseña el cliente llama a update(): se relee la BD
      if (trigger === "update" && token.id) {
        const u = await prisma.user.findUnique({ where: { id: token.id as string } });
        if (u) token.debeCambiarClave = u.debeCambiarClave;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role;
        session.user.rut = token.rut;
        session.user.debeCambiarClave = token.debeCambiarClave;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export default NextAuth(authOptions);
