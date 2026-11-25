// /admin/politicas — politica de rendicion vista desde el panel.
// El contenido se lee de content/politicas/*.md en el build (getStaticProps).
import { GetStaticProps } from "next";
import AdminLayout from "@/layouts/AdminLayout";
import VistaPolitica from "@/components/politica/VistaPolitica";
import { leerPolitica, Politica } from "@/lib/politica";

export const getStaticProps: GetStaticProps<{ politica: Politica }> = async () => ({
  props: { politica: leerPolitica("politica-rendicion-gastos.md") },
});

export default function PoliticasPanel({ politica }: { politica: Politica }) {
  return <VistaPolitica politica={politica} Layout={AdminLayout} volverA="/admin" textoVolver="Volver al panel" />;
}
