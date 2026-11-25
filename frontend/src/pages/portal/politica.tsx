// /portal/politica — la misma politica, vista por el rendidor.
import { GetStaticProps } from "next";
import PortalLayout from "@/layouts/PortalLayout";
import VistaPolitica from "@/components/politica/VistaPolitica";
import { leerPolitica, Politica } from "@/lib/politica";

export const getStaticProps: GetStaticProps<{ politica: Politica }> = async () => ({
  props: { politica: leerPolitica("politica-rendicion-gastos.md") },
});

export default function PoliticaPortal({ politica }: { politica: Politica }) {
  return <VistaPolitica politica={politica} Layout={PortalLayout} volverA="/portal" textoVolver="Volver a mis rendiciones" />;
}
