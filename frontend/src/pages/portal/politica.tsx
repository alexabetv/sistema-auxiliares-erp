// /portal/politica — la politica vista por el rendidor: mismas secciones,
// sin plan de cuentas ni mensajes tecnicos (src/lib/politica.ts).
import { GetStaticProps } from "next";
import PortalLayout from "@/layouts/PortalLayout";
import VistaPolitica from "@/components/politica/VistaPolitica";
import { leerPolitica, Politica, versionTrabajador } from "@/lib/politica";

export const getStaticProps: GetStaticProps<{ politica: Politica }> = async () => ({
  props: { politica: versionTrabajador(leerPolitica("politica-rendicion-gastos.md")) },
});

export default function PoliticaPortal({ politica }: { politica: Politica }) {
  return <VistaPolitica politica={politica} Layout={PortalLayout} volverA="/portal" textoVolver="Volver a mis rendiciones" />;
}
