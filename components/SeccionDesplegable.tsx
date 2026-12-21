import { PropsWithChildren, useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

// Medir el contenido sin imponer un alto fijo a textos, errores o listas.
export function SeccionDesplegable({ abierta, children }: PropsWithChildren<{ abierta: boolean }>) {
  const [montada, setMontada] = useState(abierta);
  const altura = useSharedValue(0);
  const progreso = useSharedValue(0);

  useEffect(() => {
    if (abierta) setMontada(true);
    progreso.value = withTiming(abierta ? 1 : 0, { duration: 200 }, fin => {
      if (fin && !abierta) runOnJS(setMontada)(false);
    });
  }, [abierta, progreso]);

  const estilo = useAnimatedStyle(() => ({
    height: altura.value * progreso.value,
    opacity: progreso.value,
  }));

  if (!abierta && !montada) return null;
  return (
    <Animated.View style={[{ overflow: "hidden" }, estilo]}
      pointerEvents={abierta ? "auto" : "none"} accessibilityElementsHidden={!abierta}
      importantForAccessibility={abierta ? "auto" : "no-hide-descendants"}>
      <View style={{ position: "absolute", left: 0, right: 0, top: 0 }}
        onLayout={e => { altura.value = e.nativeEvent.layout.height; }}>
        {children}
      </View>
    </Animated.View>
  );
}
