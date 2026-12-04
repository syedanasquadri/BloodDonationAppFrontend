import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Text, View } from "react-native";

type Props = {
  message?: string;
};

const RING_OFFSETS_MS = [0, 800, 1600] as const;
const RING_DURATION_MS = 2400;
const STATIC_RINGS = [
  { scale: 1.8, opacity: 0.35 },
  { scale: 2.5, opacity: 0.22 },
  { scale: 3.2, opacity: 0.12 },
] as const;

export default function RadarSearch({
  message = "Scanning nearby compatible donors...",
}: Props) {
  const [reduceMotion, setReduceMotion] = useState(false);

  const rings = useRef(
    RING_OFFSETS_MS.map(() => ({
      scale: new Animated.Value(1),
      opacity: new Animated.Value(0.8),
    })),
  ).current;

  useEffect(() => {
    let active = true;
    const animations: Animated.CompositeAnimation[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];

    const startAnimations = () => {
      rings.forEach((ring, index) => {
        ring.scale.setValue(1);
        ring.opacity.setValue(0.8);

        const loop = Animated.loop(
          Animated.parallel([
            Animated.timing(ring.scale, {
              toValue: 3.4,
              duration: RING_DURATION_MS,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(ring.opacity, {
              toValue: 0,
              duration: RING_DURATION_MS,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
          { resetBeforeIteration: true },
        );

        animations.push(loop);
        const delay = RING_OFFSETS_MS[index];
        if (delay === 0) {
          loop.start();
        } else {
          timers.push(
            setTimeout(() => {
              if (active) {
                loop.start();
              }
            }, delay),
          );
        }
      });
    };

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!active) return;
        if (enabled) {
          setReduceMotion(true);
          return;
        }
        startAnimations();
      })
      .catch(() => {
        if (active) {
          startAnimations();
        }
      });

    return () => {
      active = false;
      timers.forEach((timer) => clearTimeout(timer));
      animations.forEach((animation) => animation.stop());
    };
  }, [rings]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={message}
      className="items-center justify-center py-8"
    >
      <View
        className="items-center justify-center"
        style={{ width: 220, height: 220 }}
      >
        {reduceMotion
          ? STATIC_RINGS.map((ring, index) => (
              <View
                key={index}
                style={{
                  position: "absolute",
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  borderWidth: 2,
                  borderColor: "#B91C1C",
                  opacity: ring.opacity,
                  transform: [{ scale: ring.scale }],
                }}
              />
            ))
          : rings.map((ring, index) => (
              <Animated.View
                key={index}
                style={{
                  position: "absolute",
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  borderWidth: 2,
                  borderColor: "#B91C1C",
                  opacity: ring.opacity,
                  transform: [{ scale: ring.scale }],
                }}
              />
            ))}

        <View
          className="h-16 w-16 items-center justify-center rounded-full bg-primary"
          style={{ zIndex: 1 }}
        >
          <Text className="text-2xl">🩸</Text>
        </View>
      </View>

      <Text className="mt-2 text-center text-sm text-muted">{message}</Text>
    </View>
  );
}
