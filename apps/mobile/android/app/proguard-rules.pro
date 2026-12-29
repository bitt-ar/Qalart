# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Preserve metadata required for reflection, annotations, and readable crash stack traces.
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep Capacitor core, JS bridge, and plugin classes/methods.
-keep class com.getcapacitor.** { *; }
-keep class io.capawesome.capacitorjs.** { *; }
-keep class com.qalart.MainActivity { *; }
-keep class com.qalart.plugins.** { *; }

-keep @com.getcapacitor.annotation.CapacitorPlugin public class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.Permission <methods>;
    @com.getcapacitor.PluginMethod public <methods>;
}
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Firebase Messaging, Google Play Services, and ML Kit Barcode Scanning.
-keep class com.google.firebase.** { *; }
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.** { *; }

# Keep resource IDs referenced dynamically (e.g., alert sound URIs built by name).
-keep class com.qalart.R$raw { *; }
-keep class com.qalart.R$drawable { *; }
-keep class com.qalart.R$string { *; }

# Suppress optional dependency warnings from OkHttp / Conscrypt / Kotlin annotations / unused Facebook Auth handler.
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn kotlin.annotations.**
-dontwarn com.facebook.**
