import { useEffect, useState } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import { useReduceMotion } from "@/hooks/use-reduce-motion";

type Props = {
  /** Height and width of the drop. Use about 18 inside buttons. */
  size?: number;
  color?: string;
  trackColor?: string;
  message?: string;
  /** Centres the loader in all the available space. */
  fill?: boolean;
};

// Native-driven loops only play once on web.
const USE_NATIVE_DRIVER = Platform.OS !== "web";
const CYCLE_MS = 2000;

/** The app's loading animation: a drop that fills with blood, then beats. */
export default function BloodLoader({
  size = 56,
  color = "#B91C1C",
  trackColor = "#F8D7D9",
  message,
  fill = false,
}: Props) {
  const reduceMotion = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(0.6);
      return;
    }

    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: CYCLE_MS,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, reduceMotion]);

  // A square with one sharp corner, rotated 45 degrees, makes the drop.
  const body = size * 0.72;
  const level = body * 1.5;

  const fillOffset = progress.interpolate({
    inputRange: [0, 0.15, 0.3, 0.45, 0.6, 0.9, 1],
    outputRange: [level, level * 0.82, level * 0.5, level * 0.18, 0, 0, level],
  });
  const beat = progress.interpolate({
    inputRange: [0, 0.6, 0.66, 0.72, 0.78, 0.86, 1],
    outputRange: [1, 1, 1.14, 1, 1.1, 1, 1],
  });

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={message ?? "Loading"}
      className={fill ? "flex-1 items-center justify-center" : "items-center justify-center"}
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "flex-end",
          transform: [{ scale: beat }],
        }}
      >
        <View
          style={{
            width: body,
            height: body,
            marginBottom: size * 0.04,
            borderRadius: body / 2,
            borderTopLeftRadius: body * 0.06,
            backgroundColor: trackColor,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
            transform: [{ rotate: "45deg" }],
          }}
        >
          <View
            style={{
              width: level,
              height: level,
              transform: [{ rotate: "-45deg" }],
            }}
          >
            <Animated.View
              style={{
                width: level,
                height: level,
                backgroundColor: color,
                transform: [{ translateY: fillOffset }],
              }}
            />
          </View>
        </View>
      </Animated.View>
      {message ? (
        <Text className="mt-4 text-center text-sm text-muted">{message}</Text>
      ) : null}
    </View>
  );
}

/** White version for use on coloured buttons. */
export function ButtonLoader() {
  return (
    <BloodLoader size={22} color="#FFFFFF" trackColor="rgba(255,255,255,0.35)" />
  );
}
