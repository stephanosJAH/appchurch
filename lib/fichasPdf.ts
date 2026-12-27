import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { ReunionConAsistencia } from "./queries/reuniones";

type Registro = Pick<ReunionConAsistencia, "fecha" | "tema" | "ofrenda_total" | "asistencias">;
const meses = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const importe = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

export async function generarFichas(
  plantilla: Uint8Array,
  grupo: { nombre: string; lider: string; horario: string },
  historial: Registro[],
  nombres: Map<string, string>,
) {
  const pdf = await PDFDocument.create();
  const [fondo] = await pdf.embedPdf(plantilla);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const caracteres = new Set(normal.getCharacterSet());
  const porMes = new Map<string, Registro[]>();
  for (const r of [...historial].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const mes = r.fecha.slice(0, 7);
    if (!porMes.has(mes)) porMes.set(mes, []);
    porMes.get(mes)!.push(r);
  }

  for (const [mes, reuniones] of porMes) {
    const [anio, numero] = mes.split("-");
    const presentes = reuniones.map(r =>
      new Set(r.asistencias.filter(a => a.presente).map(a => a.miembro_id)));
    const ids = [...new Set(presentes.flatMap(s => [...s]))];
    ids.sort((a, b) => nombres.get(a)!.localeCompare(nombres.get(b)!, "es"));
    const asistencias = presentes.reduce((n, s) => n + s.size, 0);
    // La ficha impresa admite cinco fechas y catorce personas por hoja.
    for (let inicio = 0; inicio < reuniones.length; inicio += 5) {
      const fechas = reuniones.slice(inicio, inicio + 5);
      for (let fila = 0; fila < Math.max(1, ids.length); fila += 14) {
        const hoja = pdf.addPage([fondo.width, fondo.height]);
        hoja.drawPage(fondo);
        // Coordenadas medidas desde arriba en el modelo a 1,25x.
        const k = fondo.width / 1052.4;
        function texto(x: number, y: number, valor: string, ancho: number, tam = 15, fuerte = false) {
          const font = fuerte ? negrita : normal;
          const limpio = Array.from(valor.normalize("NFC").replace(/\s+/g, " ").trim())
            .map(c => caracteres.has(c.codePointAt(0)!) ? c : "?").join("");
          if (!limpio) return;
          const size = Math.max(11, Math.min(tam, ancho / font.widthOfTextAtSize(limpio, 1)));
          let t = limpio;
          if (font.widthOfTextAtSize(t, size) > ancho) {
            t = t.slice(0, Math.ceil(ancho / size * 5));
            while (font.widthOfTextAtSize(t + "…", size) > ancho) t = t.slice(0, -1);
            t += "…";
          }
          hoja.drawText(t, { x: x*k, y: fondo.height - y*k, font, size: size*k, color: rgb(.09,.2,.34) });
        }
        function cubrir(x: number, y: number, w: number, h: number, gris = 1) {
          hoja.drawRectangle({ x: x*k, y: fondo.height-(y+h)*k, width: w*k, height: h*k, color: rgb(gris,gris,gris) });
        }
        if (anio !== "2026") {
          cubrir(221, 65, 99, 36);
          texto(228, 95, anio, 86, 36, true);
        }
        texto(605, 47, grupo.lider, 193, 17, true);
        texto(629, 86, grupo.horario, 205, 16);
        texto(886, 86, meses[Number(numero)-1], 126, 17, true);
        const personas = ids.slice(fila, fila + 14);
        personas.forEach((id, j) => texto(484, 203+j*26.6, nombres.get(id)!, 178));
        fechas.forEach((r, i) => {
          const x = [703, 773, 843, 913, 978][i];
          const fecha = r.fecha.slice(8) + "/" + numero;
          cubrir(x-24, 149, 48, 30, .95);
          texto(x-20, 167, fecha, 42, 16, true);
          personas.forEach((id, j) => {
            if (presentes[inicio+i].has(id)) texto(x-5, 203+j*26.6, "X", 16, 15, true);
          });
          texto(94, 160+i*28.3, fecha + "   " + (r.tema?.trim() || "Sin tema"), 300, 14);
          if (!fila) texto(126, 329+i*26.7, r.ofrenda_total == null ? "—" : importe.format(r.ofrenda_total), 75, 16);
        });
        if (!fila) {
          const total = fechas.reduce((s, r) => s + Number(r.ofrenda_total), 0);
          texto(201, 502, fechas.some(r => r.ofrenda_total == null) ? "—" : importe.format(total), 102, 18, true);
        }
        texto(235, 589, grupo.nombre + "   ·   La X indica asistencia.", 765);
        texto(96, 615, `Fechas del mes: ${reuniones.length}.   Fechas con asistencia: ${presentes.filter(s => s.size).length}.   Asistencias acumuladas: ${asistencias}.`, 895);
        if (fila) texto(96, 642, "Continuación de asistentes. Las ofrendas figuran en la primera hoja de estas fechas.", 895);
        else if (reuniones.length > 5) texto(96, 642, "El total corresponde solo a las fechas de esta hoja.", 895);
      }
    }
  }
  return pdf.save();
}
