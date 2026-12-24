import { Linking } from "react-native";

// Acciones de contacto con un teléfono del directorio. El número llega tal como
// lo cargó la persona; para WhatsApp solo se dejan los dígitos.
const soloDigitos = (tel: string) => tel.replace(/\D/g, "");

export function llamar(tel: string) {
  Linking.openURL(`tel:${tel}`).catch(() => {});
}

// `texto` precarga el mensaje (p. ej. el saludo de cumpleaños); quien envía
// puede cambiarlo antes de mandarlo.
export function abrirWhatsApp(tel: string, texto?: string) {
  const mensaje = texto ? `?text=${encodeURIComponent(texto)}` : "";
  Linking.openURL(`https://wa.me/${soloDigitos(tel)}${mensaje}`).catch(() => {});
}
