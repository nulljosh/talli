package com.nulljosh.talli

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import java.time.LocalDate

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // Test builds can be pointed at the pretend server. A release build only ever talks to Talli.
        val testServer = if (BuildConfig.DEBUG) intent.getStringExtra("server") else null
        val testDay = if (BuildConfig.DEBUG) Day.parse(intent.getStringExtra("day")) else null
        val platform = Platform(
            store = PhoneStore(applicationContext),
            today = { testDay ?: LocalDate.now().let { Day(it.year, it.monthValue, it.dayOfMonth) } },
            version = BuildConfig.VERSION_NAME,
            server = testServer ?: "https://talli.jaybulb.com",
        )
        setContent { App(platform) }
    }
}

/** App-private storage. The manifest keeps it out of backups. */
private class PhoneStore(context: Context) : SessionStore {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    override fun load(): String? = prefs.getString("cookies", null)
    override fun save(value: String?) = prefs.edit().putString("cookies", value).apply()
}

@Composable
actual fun SystemBack(enabled: Boolean, onBack: () -> Unit) = BackHandler(enabled, onBack)

@Composable
actual fun WhiteClock() {
    val view = LocalView.current
    DisposableEffect(view) {
        val window = (view.context as ComponentActivity).window
        val bars = WindowCompat.getInsetsController(window, view)
        val clock = bars.isAppearanceLightStatusBars
        val foot = bars.isAppearanceLightNavigationBars
        bars.isAppearanceLightStatusBars = false
        bars.isAppearanceLightNavigationBars = false
        onDispose {
            bars.isAppearanceLightStatusBars = clock
            bars.isAppearanceLightNavigationBars = foot
        }
    }
}
