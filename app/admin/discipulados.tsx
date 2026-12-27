import { useRouter } from "expo-router";
import { useMemo } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { BotonFlotante } from "../../components/BotonFlotante";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Chip, Label, Screen } from "../../components/ui";
import { formatHora } from "../../lib/date";
import { enPausaHoy } from "../../lib/pausa";
import { colors, fonts } from "../../lib/theme";
import { DIAS_SEMANA, SEXO_LABEL } from "../../lib/types";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { nombreDePerfil, useProfiles } from "../../lib/queries/profiles";

function InicialGrupo({ nombre }: { nombre: string }) {
  return (
    <View className="h-11 w-11 items-center justify-center rounded-full bg-navy-container">
      <Text style={{ fontFamily: fonts.serifBold, fontSize: 18, color: colors.onPrimary }}>
        {nombre.trim().charAt(0).toUpperCase() || "D"}
      </Text>
    </View>
  );
}

export default function AdminDiscipulados() {
  const router = useRouter();
  const consulta = useDiscipulados();
  const discipulados = consulta.data ?? [];
  const { data: profiles = [], isPending: cargandoPerfiles } = useProfiles();

  const nombreLider = useMemo(() => {
    const m = new Map(profiles.map((p) => [p.id, nombreDePerfil(p)]));
    return (id: string | null) => (id ? m.get(id) ?? null : null);
  }, [profiles]);

  let contenido;
  if (consulta.isPending) {
    contenido = <FilasCargando />;
  } else if (consulta.isError && !consulta.data) {
    contenido = <ErrorCarga reintentar={() => void consulta.refetch()} />;
  } else if (discipulados.length === 0) {
    contenido = (
      <EstadoVacio
        icono="git-network-outline"
        titulo="Todavía no hay discipulados"
        detalle="Creá el primero con el botón + y asignale su discipulador."
      />
    );
  } else {
    contenido = (
      <>
        <Label className="mb-2 px-1">Discipulados activos · {discipulados.length}</Label>
        <BloqueLista>
          {discipulados.map((d, i) => {
            const nombre = d.nombre ?? d.descripcion_etaria ?? "Discipulado";
            const lider = nombreLider(d.discipulador_id);
            const horario = `${DIAS_SEMANA[d.dia_semana]} · ${formatHora(d.hora_inicio)}`;
            const textoLider = lider ?? (cargandoPerfiles ? "…" : "Sin discipulador");
            return (
              <FilaLista
                key={d.id}
                primero={i === 0}
                inicio={<InicialGrupo nombre={nombre} />}
                titulo={nombre}
                detalle={`${horario} · ${textoLider}`}
                pie={
                  <View className="mt-1.5 flex-row flex-wrap gap-1.5">
                    <Chip tone="navy">{SEXO_LABEL[d.sexo] ?? d.sexo}</Chip>
                    {enPausaHoy(d) && <Chip tone="neutral">En pausa</Chip>}
                    {!d.discipulador_id && <Chip tone="danger">Sin discipulador</Chip>}
                  </View>
                }
                onPress={() => router.push(`/discipulado/${d.id}`)}
                accessibilityLabel={`${nombre}. ${horario}. ${textoLider}`}
              />
            );
          })}
        </BloqueLista>
      </>
    );
  }

  return (
    <Screen>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={consulta.isRefetching} onRefresh={() => void consulta.refetch()} />
        }
      >
        {contenido}
      </ScrollView>
      <BotonFlotante etiqueta="Nuevo discipulado" onPress={() => router.push("/discipulado/editar")} />
    </Screen>
  );
}
