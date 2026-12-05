module.exports = {
  expo: {
    name: "DUA",
    slug: "bloodsample",
    owner: "ilm-foundations-team",
    version: "1.0.2",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    scheme: "bloodsample",
    userInterfaceStyle: "automatic",
    ios: {
      icon: "./assets/expo.icon",
    },
    android: {
      package: "com.syedanasquadri.bloodsample",
      versionCode: 3,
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
          imageWidth: 120,
        },
      ],
      "expo-image",
      "expo-web-browser",
      "expo-secure-store",
      [
        "expo-notifications",
        {
          icon: "./assets/images/notification-icon.png",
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
        projectId: "29116094-3add-4484-b700-f637bc8c2621",
      },
    },
  },
};
