# La pantalla llama a estas funciones por su nombre.
-keepattributes *Annotation*
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
