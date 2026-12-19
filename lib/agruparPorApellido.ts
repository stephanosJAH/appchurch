type Persona = { nombre: string; apellido: string | null };

const ordenar = new Intl.Collator("es", { sensitivity: "base" });

function inicial(m: Persona) {
  const letra = (m.apellido?.trim() || m.nombre.trim()).normalize("NFC").charAt(0).toUpperCase();
  return letra === "Ñ" ? letra : letra.normalize("NFD").charAt(0) || "#";
}

export function agruparPorApellido<T extends Persona>(personas: readonly T[]) {
  const grupos = new Map<string, T[]>();
  for (const m of personas) {
    const letra = inicial(m);
    const grupo = grupos.get(letra);
    if (grupo) grupo.push(m);
    else grupos.set(letra, [m]);
  }
  return Array.from(grupos, ([title, data]) => ({
    title,
    data: data.sort((a, b) =>
      ordenar.compare(a.apellido?.trim() || a.nombre, b.apellido?.trim() || b.nombre)
      || ordenar.compare(a.nombre, b.nombre)),
  })).sort((a, b) => ordenar.compare(a.title, b.title));
}
