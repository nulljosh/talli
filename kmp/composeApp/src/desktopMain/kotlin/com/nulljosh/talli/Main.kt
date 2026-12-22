package com.nulljosh.talli

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.type
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import com.nulljosh.talli.res.Res
import com.nulljosh.talli.res.icon
import org.jetbrains.compose.resources.painterResource
import java.awt.Dimension
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.nio.file.attribute.PosixFilePermissions
import java.time.LocalDate

fun main() {
    // Tests can point the app at a pretend server, but only one on this same computer.
    val testServer = System.getenv("TALLI_TEST_SERVER")?.takeIf { it.matches(Regex("""http://localhost:\d+""")) }
    val testDay = if (testServer != null) Day.parse(System.getenv("TALLI_TEST_DAY")) else null
    val platform = Platform(
        store = FileStore(),
        today = { testDay ?: LocalDate.now().let { Day(it.year, it.monthValue, it.dayOfMonth) } },
        version = System.getProperty("jpackage.app-version") ?: "from source",
        server = testServer ?: "https://talli.jaybulb.com",
    )
    application {
        Window(
            onCloseRequest = ::exitApplication,
            title = "Talli",
            icon = painterResource(Res.drawable.icon),
            state = rememberWindowState(size = DpSize(480.dp, 800.dp)),
            onKeyEvent = { key ->
                val back = escape?.takeIf { key.key == Key.Escape && key.type == KeyEventType.KeyDown }
                back?.invoke()
                back != null
            },
        ) {
            window.minimumSize = Dimension(360, 560)
            App(platform)
        }
    }
}

/** One small file only this user can read. */
private class FileStore : SessionStore {
    private val folder: File = System.getenv("APPDATA")?.let { File(it, "Talli") }
        ?: File(System.getenv("XDG_CONFIG_HOME")?.takeIf { it.isNotEmpty() } ?: "${System.getProperty("user.home")}/.config", "talli")
    private val file = File(folder, "session")

    override fun load(): String? = runCatching { file.readText() }.getOrNull()

    override fun save(value: String?) {
        if (value == null) {
            file.delete()
            return
        }
        folder.mkdirs()
        val posix = "posix" in folder.toPath().fileSystem.supportedFileAttributeViews()
        val private = if (posix) arrayOf(PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------"))) else emptyArray()
        val draft = Files.createTempFile(folder.toPath(), "session", null, *private)
        Files.writeString(draft, value)
        Files.move(draft, file.toPath(), StandardCopyOption.REPLACE_EXISTING)
    }
}

@Composable
actual fun SystemBack(enabled: Boolean, onBack: () -> Unit) {
    val latest by rememberUpdatedState(onBack)
    DisposableEffect(enabled) {
        escape = if (enabled) ({ latest() }) else null
        onDispose { escape = null }
    }
}

/** What the Escape key does now. */
private var escape: (() -> Unit)? = null

@Composable
actual fun WhiteClock() = Unit
