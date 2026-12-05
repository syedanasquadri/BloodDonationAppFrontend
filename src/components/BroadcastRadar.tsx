import { memo, useEffect, useState } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import { useReduceMotion } from "@/hooks/use-reduce-motion";

type Props = {
  currentWave: number;
  notifiedCount: number;
  /** Stops the moving ripples once the search is over. */
  searching: boolean;
};

// Native-driven loops only play once on web.
const USE_NATIVE_DRIVER = Platform.OS !== "web";
const SIZE = 300;
const MAX_RADIUS = SIZE / 2 - 12;
const MIN_RADIUS = 34;
const WAVE_SIZE = 10;
const MAX_RINGS = 4;
const DOT_SIZE = 16;
const RIPPLE_MS = 2700;
const RIPPLE_OFFSETS = [0, 1 / 3, 2 / 3];

type RingProps = {
  wave: number;
  radius: number;
  donorCount: number;
  isLatest: boolean;
  reduceMotion: boolean;
};

/** One wave: a circle that grows to its radius, then its donors pop in around it. */
function WaveRing({ wave, radius, donorCount, isLatest, reduceMotion }: RingProps) {
  const [animatedRadius] = useState(() => new Animated.Value(MIN_RADIUS));
  const [dots] = useState(() =>
    Array.from({ length: WAVE_SIZE }, () => new Animated.Value(0)),
  );

  useEffect(() => {
    if (reduceMotion) {
      animatedRadius.setValue(radius);
      return;
    }
    const animation = Animated.timing(animatedRadius, {
      toValue: radius,
      duration: 1100,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [animatedRadius, radius, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      dots.forEach((dot) => dot.setValue(1));
      return;
    }
    const animation = Animated.stagger(
      130,
      dots.map((dot) =>
        Animated.spring(dot, {
          toValue: 1,
          friction: 5,
          tension: 120,
          delay: 700,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ),
    );
    animation.start();
    return () => animation.stop();
  }, [dots, reduceMotion]);

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        width: SIZE,
        height: SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={{
          position: "absolute",
          width: MAX_RADIUS * 2,
          height: MAX_RADIUS * 2,
          borderRadius: MAX_RADIUS,
          borderWidth: 2,
          borderColor: isLatest ? "rgba(185,28,28,0.55)" : "rgba(185,28,28,0.22)",
          backgroundColor: "rgba(185,28,28,0.05)",
          transform: [{ scale: Animated.divide(animatedRadius, MAX_RADIUS) }],
        }}
      />
      {dots.slice(0, donorCount).map((dot, index) => {
        // Offset each wave so donors on neighbouring circles do not line up.
        const angle = (index / donorCount) * Math.PI * 2 + wave * 0.9 - Math.PI / 2;
        return (
          <Animated.View
            key={index}
            style={{
              position: "absolute",
              width: DOT_SIZE,
              height: DOT_SIZE,
              borderRadius: DOT_SIZE / 2,
              borderWidth: 3,
              borderColor: "#FFFFFF",
              backgroundColor: isLatest ? "#B91C1C" : "#E08A8F",
              opacity: dot.interpolate({
                inputRange: [0, 0.2, 1],
                outputRange: [0, 1, 1],
                extrapolate: "clamp",
              }),
              transform: [
                { translateX: Animated.multiply(animatedRadius, Math.cos(angle)) },
                { translateY: Animated.multiply(animatedRadius, Math.sin(angle)) },
                { scale: dot },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

/** Shows each wave of a broadcast as a wider circle of alerted donors. */
function BroadcastRadar({
  currentWave,
  notifiedCount,
  searching,
}: Props) {
  const reduceMotion = useReduceMotion();
  const [ripple] = useState(() => new Animated.Value(0));
  const [reach] = useState(() => new Animated.Value(MIN_RADIUS));

  const lastWave = Math.max(1, currentWave);
  const ringCount = Math.min(lastWave, MAX_RINGS);
  const firstWave = lastWave - ringCount + 1;
  const radiusFor = (position: number) =>
    MIN_RADIUS + ((MAX_RADIUS - MIN_RADIUS) * position) / Math.max(ringCount, 3);
  const outerRadius = radiusFor(ringCount);

  const rings = Array.from({ length: ringCount }, (_, index) => {
    const wave = firstWave + index;
    // Every wave before the last one is a full group of 10.
    const donorCount = Math.min(
      WAVE_SIZE,
      Math.max(0, notifiedCount - (wave - 1) * WAVE_SIZE),
    );
    return { wave, donorCount, radius: radiusFor(index + 1) };
  });

  useEffect(() => {
    const animation = Animated.timing(reach, {
      toValue: outerRadius,
      duration: reduceMotion ? 0 : 1100,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [reach, outerRadius, reduceMotion]);

  const showRipples = searching && !reduceMotion;
  useEffect(() => {
    if (!showRipples) return;
    ripple.setValue(0);
    const loop = Animated.loop(
      Animated.timing(ripple, {
        toValue: 1,
        duration: RIPPLE_MS,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [ripple, showRipples]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${notifiedCount} donors alerted`}
      style={{
        width: SIZE,
        height: SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {showRipples
        ? RIPPLE_OFFSETS.map((offset) => {
            // Shift each ripple by a third of the cycle.
            const phase = Animated.modulo(Animated.add(ripple, offset), 1);
            return (
              <Animated.View
                key={offset}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  width: MAX_RADIUS * 2,
                  height: MAX_RADIUS * 2,
                  borderRadius: MAX_RADIUS,
                  backgroundColor: "#B91C1C",
                  opacity: phase.interpolate({
                    inputRange: [0, 0.15, 1],
                    outputRange: [0, 0.2, 0],
                  }),
                  transform: [
                    {
                      scale: Animated.multiply(
                        phase.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.2, 1],
                        }),
                        Animated.divide(reach, MAX_RADIUS),
                      ),
                    },
                  ],
                }}
              />
            );
          })
        : null}

      {rings.map((ring) => (
        <WaveRing
          key={ring.wave}
          wave={ring.wave}
          radius={ring.radius}
          donorCount={ring.donorCount}
          isLatest={ring.wave === lastWave}
          reduceMotion={reduceMotion}
        />
      ))}

      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          borderWidth: 4,
          borderColor: "#FFFFFF",
          backgroundColor: "#B91C1C",
          alignItems: "center",
          justifyContent: "center",
          elevation: 4,
        }}
      >
        <Text style={{ fontSize: 20 }}>🩸</Text>
      </View>
    </View>
  );
}

// The screen re-renders every second for its countdown.
export default memo(BroadcastRadar);
