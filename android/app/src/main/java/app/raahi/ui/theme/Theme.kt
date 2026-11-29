package app.raahi.ui.theme

import android.content.Context
import android.provider.Settings
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalContext

private val LocalRaahiColors = staticCompositionLocalOf { LightColors }
private val LocalReducedMotion = staticCompositionLocalOf { false }

@Composable
fun RaahiTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val colors = if (dark) DarkColors else LightColors
    val context = LocalContext.current
    val reducedMotion = remember(context) { animationsOff(context) }
    CompositionLocalProvider(LocalRaahiColors provides colors, LocalReducedMotion provides reducedMotion) {
        MaterialTheme(
            colorScheme = remember(colors) { colors.toColorScheme() },
            typography = RaahiTypography,
            shapes = RaahiShapes,
            content = content,
        )
    }
}

/** "Remove animations" (Accessibility) sets the animator scale to 0. */
fun animationsOff(context: Context): Boolean =
    Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

object Raahi {
    val colors: RaahiColors
        @Composable @ReadOnlyComposable get() = LocalRaahiColors.current

    val reducedMotion: Boolean
        @Composable @ReadOnlyComposable get() = LocalReducedMotion.current
}
