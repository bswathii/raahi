package app.raahi

import android.app.Application
import android.content.Context
import app.raahi.data.ActiveOrderSource
import app.raahi.data.EarningsDb
import app.raahi.data.UiPrefs
import app.raahi.order.OrderScanner
import app.raahi.safety.EmergencyContacts
import app.raahi.safety.SafetyMonitor
import app.raahi.ui.theme.preloadFonts
import kotlin.concurrent.thread

/**
 * Process-wide objects. Safety lives here rather than in a ViewModel: a crash alert must run with
 * the screen locked and the ride screen gone, driven by the ride's foreground service.
 */
class RaahiApp : Application() {
    val db by lazy { EarningsDb(this) }
    val contacts by lazy { EmergencyContacts(this) }
    val safety by lazy { SafetyMonitor(this, db, contacts) }
    /** The active order, and the scanner that reads one from a shared screenshot, picked image or photo. */
    val orders by lazy { ActiveOrderSource(this) }
    val scanner by lazy { OrderScanner() }
    val uiPrefs by lazy { UiPrefs(this) }

    override fun onCreate() {
        super.onCreate()
        thread(name = "font-preload") { preloadFonts(this) }
    }
}

val Context.raahi: RaahiApp get() = applicationContext as RaahiApp
