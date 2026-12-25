package com.nulljosh.talli

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.nulljosh.talli.res.Res
import com.nulljosh.talli.res.icon
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.painterResource

enum class Tab(val label: String, val icon: ImageVector) {
    Home("Home", Icons.Filled.Home),
    Status("Status", Icons.AutoMirrored.Filled.List),
    Messages("Messages", Icons.Filled.Email),
    Settings("Settings", Icons.Filled.Settings),
}

/** A page one step in from Home. */
enum class Inside(val title: String) { Paydays("Paydays"), Details("Details"), Tax("Tax estimate") }

@Composable
fun App(platform: Platform) = TalliTheme {
    val scope = rememberCoroutineScope()
    val model = remember { AppModel(platform, scope) }
    LaunchedEffect(Unit) { model.start() }
    when {
        model.starting -> Sky {}
        model.signedIn -> Tabs(model)
        else -> SignIn(model)
    }
}

@Composable
private fun Tabs(model: AppModel) {
    var tab by remember { mutableStateOf(Tab.Home) }
    var inside by remember { mutableStateOf<Inside?>(null) }
    SystemBack(enabled = inside != null || tab != Tab.Home) {
        if (inside != null) inside = null else tab = Tab.Home
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            inside?.let { page ->
                Row(Modifier.statusBarsPadding().fillMaxWidth().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { inside = null }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
                    Text(page.title, style = MaterialTheme.typography.titleLarge)
                }
            }
        },
        bottomBar = {
            // Four labels side by side: past this size they break in half, so the bar stops growing here.
            val screen = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(screen.density, screen.fontScale.coerceAtMost(1.3f))) {
                NavigationBar {
                    Tab.entries.forEach { t ->
                        NavigationBarItem(
                            selected = tab == t,
                            onClick = {
                                tab = t
                                inside = null
                            },
                            icon = {
                                BadgedBox(badge = { if (t == Tab.Messages && model.unread > 0) Badge { Text("${model.unread}") } }) {
                                    Icon(t.icon, contentDescription = null)
                                }
                            },
                            label = { Text(t.label) },
                        )
                    }
                }
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize()) {
            if (tab == Tab.Home && inside == null) Box(Modifier.fillMaxSize().padding(bottom = padding.calculateBottomPadding())) { Hills() }
            Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)) {
                when {
                    inside == Inside.Paydays -> PaydaysPage(model)
                    inside == Inside.Details -> DetailsPage(model)
                    inside == Inside.Tax -> TaxPage(model)
                    tab == Tab.Home -> HomePage(model) { inside = it }
                    tab == Tab.Status -> StatusPage(model) { inside = it }
                    tab == Tab.Messages -> MessagesPage(model)
                    else -> SettingsPage(model)
                }
            }
        }
    }
}

@Composable
private fun SignIn(model: AppModel) {
    var user by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    val ready = user.isNotBlank() && pass.isNotEmpty() && !model.busy
    val submit = { if (ready) model.scope.launch { model.signIn(user.trim(), pass) } }

    Sky {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(32.dp))
            Image(painterResource(Res.drawable.icon), contentDescription = null, modifier = Modifier.size(88.dp).clip(RoundedCornerShape(20.dp)))
            Spacer(Modifier.height(16.dp))
            Text("See your next cheque.", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold, color = Color.White, textAlign = TextAlign.Center)
            Text("Sign in with your BCeID.", style = MaterialTheme.typography.bodyLarge, color = Color.White, modifier = Modifier.padding(top = 8.dp, bottom = 24.dp))
            Column(
                Modifier.widthIn(max = 440.dp).fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(MaterialTheme.colorScheme.surface).padding(20.dp),
            ) {
                OutlinedTextField(
                    value = user,
                    onValueChange = { user = it },
                    label = { Text("BCeID username") },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = pass,
                    onValueChange = { pass = it },
                    label = { Text("Password") },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Password, imeAction = ImeAction.Go),
                    keyboardActions = KeyboardActions(onGo = { submit() }, onDone = { submit() }),
                    modifier = Modifier.fillMaxWidth(),
                )
                model.notice?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 12.dp).semantics { liveRegion = LiveRegionMode.Polite })
                }
                Spacer(Modifier.height(20.dp))
                Button(onClick = { submit() }, enabled = ready, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    if (model.busy) {
                        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.size(8.dp))
                    }
                    Text(if (model.busy) "Signing in" else "Sign in")
                }
                Text(
                    "Talli isn't part of the BC government. It uses your BCeID to read My Self Serve for you, and this app doesn't keep your password.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 16.dp),
                )
            }
        }
    }
}
