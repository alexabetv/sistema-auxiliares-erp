import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html lang="es" className="light">
      <Head>
        <meta name="theme-color" content="#d7001f" />
        <meta name="description" content="Rendiciones de gastos y fondos por rendir (proyecto de título, datos ficticios)." />
      </Head>
      <body className="antialiased">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
