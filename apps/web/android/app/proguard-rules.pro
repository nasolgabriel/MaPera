# ProGuard / R8 keep rules for MaPera (Capacitor 8 + SQLCipher + BiometricAuth).

-keepattributes SourceFile,LineNumberTable
-keepattributes *Annotation*

# Capacitor core & plugins
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}

# @capacitor-community/sqlite + SQLCipher
-keep class com.getcapacitor.community.database.sqlite.** { *; }
-keep class net.sqlcipher.** { *; }
-keep class net.zetetic.** { *; }

# @aparajita/capacitor-biometric-auth
-keep class com.aparajita.capacitor.biometricauth.** { *; }

# Google Tink (pulled by androidx.security:security-crypto) compile-only JSR-305 annotations
-dontwarn javax.annotation.Nullable
-dontwarn javax.annotation.concurrent.GuardedBy

# MaperaNative JavascriptInterface bridge
-keepclassmembers class com.mapera.app.MainActivity$* {
    @android.webkit.JavascriptInterface <methods>;
}
