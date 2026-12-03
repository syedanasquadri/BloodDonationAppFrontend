module.exports = {
  expo: {
    name: "DUA",
    slug: "blood_sample",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    scheme: "bloodsample",
    userInterfaceStyle: "automatic",
    ios: {
      icon: "./assets/expo.icon",
    },
    android: {
      package: "com.syedanasquadri.bloodsample",
      versionCode: 1,
      googleServicesFile: "./google-services.json",
      adaptiveIcon: {
        backgroundColor: "#FAF8F5",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        backgroundImage: "./assets/images/android-icon-background.png",
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      predictiveBackGestureEnabled: false,
      permissions: [
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_FINE_LOCATION",
      ],
    },
    web: {
      output: "static",
      favicon: "./assets/images/favicon.png",
    },
    plugins: [
      "expo-router",
      [
        "expo-splash-screen",
        {
          backgroundColor: "#FAF8F5",
          image: "./assets/images/splash-icon.png",
          imageWidth: 76,
        },
      ],
      "expo-image",
      "expo-web-browser",
      "expo-secure-store",
      [
        "expo-notifications",
        {
          icon: "./assets/images/icon.png",
          color: "#B42335",
        },
      ],
      [
        "expo-location",
        {
          locationWhenInUsePermission:
            "Show your approximate location to find nearby blood donors.",
        },
      ],
      "@react-native-google-signin/google-signin",
      "@sentry/react-native",
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    extra: {
      router: {},
      eas: {
        projectId: "fee93067-d46c-46f6-b37a-a044cd11ac2b",
      },
    },
  },
};
