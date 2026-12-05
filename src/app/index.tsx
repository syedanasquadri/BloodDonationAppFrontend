import { View } from "react-native";
import BloodLoader from "@/components/BloodLoader";

/** Shown while the root layout decides between login, onboarding and home. */
export default function Index() {
  return (
    <View className="flex-1 bg-[#FAF8F5]">
      <BloodLoader fill size={72} />
    </View>
  );
}
