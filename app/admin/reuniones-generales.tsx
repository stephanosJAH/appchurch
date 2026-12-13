import { useRouter } from "expo-router";
import { ReunionesConActa } from "../../components/ReunionesConActa";
import { Button } from "../../components/ui";
import { usePredicas } from "../../lib/queries/predicas";
import {
  useAsistenciasGenerales,
  useRegistrarReunionGeneral,
  useReunionesGenerales,
} from "../../lib/queries/reunionesGenerales";

// Reunión general: participantes + resumen de lo tratado. Misma UI que la
// reunión de obreros (components/ReunionesConActa.tsx) contra sus propias
// tablas. Ver supabase/migrations/0041_reuniones_generales.sql.
//
// La prédica de cada reunión (0046) es su cara pública, en tabla aparte y
// vinculada por fecha: desde acá se salta a verla o a cargarla.
export default function AdminReunionesGenerales() {
  const router = useRouter();
  const { data: predicas = [] } = usePredicas();
  return (
    <ReunionesConActa
      accionExtra={(r) => {
        const predica = predicas.find((p) => p.fecha === r.fecha);
        return predica ? (
          <Button
            title={predica.publicada ? "Ver prédica" : "Prédica (borrador)"}
            icon="book-outline"
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: "/predica/[id]", params: { id: predica.id } })}
          />
        ) : (
          <Button
            title="Cargar prédica"
            icon="add"
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: "/predica/editar", params: { fecha: r.fecha } })}
          />
        );
      }}
      useListado={useReunionesGenerales}
      useAsistencias={useAsistenciasGenerales}
      useRegistrar={useRegistrarReunionGeneral}
      textos={{
        nombre: "Reunión general",
        nombreCorto: "reunión general",
        intro:
          "Las reuniones generales de la iglesia: quiénes participaron y el resumen de lo que se trató. No registran ofrenda.",
        vacio:
          "Todavía no hay reuniones generales registradas. La primera que cargues aparece acá, de la más nueva a la más vieja.",
        etiquetaResumen: "Resumen de la reunión",
        placeholderResumen: "Temas tratados, anuncios, decisiones…",
        ayudaResumen:
          "Lo lee cualquier administrador. Los temas delicados sobre una persona van en las notas de su ficha, no acá.",
      }}
    />
  );
}
