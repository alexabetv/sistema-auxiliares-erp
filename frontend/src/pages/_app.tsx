//src/pages/_app.tsx
import "@/styles/globals.css";
import type { AppProps } from "next/app";
import type { NextPage } from "next";
import { ReactElement, ReactNode } from "react";
import { SessionProvider } from "next-auth/react";
import dynamic from "next/dynamic";

const Toaster = dynamic(
  () => import("@/components/ui/sonner").then((mod) => mod.Toaster),
  { ssr: false }
);

// 1) Se extiende la definición de NextPage para que acepte la propiedad getLayout
export type NextPageWithLayout<P = {}, IP = P> = NextPage<P, IP> & {
  // getLayout recibe la página y devuelve un ReactNode
  getLayout?: (page: ReactElement) => ReactNode;
};

// 2) Igual para AppProps
type AppPropsWithLayout = AppProps & {
  Component: NextPageWithLayout;
};

// 3) Se envuelve la app en `SessionProvider` para manejar autenticación
export default function App({ Component, pageProps }: AppPropsWithLayout) {
  const getLayout = Component.getLayout ?? ((page) => page);

  return (
    <SessionProvider session={pageProps.session}>
      {getLayout(<Component {...pageProps} />)}
      <Toaster />
    </SessionProvider>
  );
}
