# Android build and emulator toolchain for the Update Night Expo app
# (apps/native). Base: the pool's bun image (bun 1.4.5, node 22).
#   docker build --build-arg BASE=oven/bun:1.3 -t un-android:1 apps/native/android-build
# The emulator layer is only needed for on-device smoke tests.
ARG BASE=pool-bun:1.4.5
FROM eclipse-temurin:17-jdk-noble AS jdk
FROM ${BASE}
COPY --from=jdk /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk \
    ANDROID_HOME=/opt/android-sdk \
    ANDROID_SDK_ROOT=/opt/android-sdk
ENV PATH=/opt/java/openjdk/bin:$PATH:/opt/android-sdk/cmdline-tools/latest/bin:/opt/android-sdk/platform-tools:/opt/android-sdk/emulator
RUN apt-get update && apt-get install -y --no-install-recommends unzip file libpulse0 libgl1 libnss3 libxcomposite1 libxcursor1 libxi6 libxtst6 libasound2t64 libxkbfile1 libx11-6 libxdamage1 libxrandr2 libdrm2 libgbm1 libbsd0 && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /opt/android-sdk/cmdline-tools \
 && curl -fsSL -o /tmp/ct.zip https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip \
 && unzip -q /tmp/ct.zip -d /opt/android-sdk/cmdline-tools \
 && mv /opt/android-sdk/cmdline-tools/cmdline-tools /opt/android-sdk/cmdline-tools/latest \
 && rm /tmp/ct.zip
RUN yes | sdkmanager --licenses >/dev/null \
 && sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0" "build-tools;35.0.0" "ndk;27.1.12297006" "cmake;3.22.1" >/dev/null
RUN sdkmanager "emulator" "system-images;android-35;google_apis;x86_64" >/dev/null
