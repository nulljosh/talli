package com.nulljosh.talli

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.nulljosh.talli.res.Res
import com.nulljosh.talli.res.hills
import org.jetbrains.compose.resources.painterResource

// Values from brand/tokens.css. Blue is for actions; gold means counted and is never a button.
val Gold = Color(0xFFFFBC2F)

private val Light = lightColorScheme(
    primary = Color(0xFF2F6FB0),
    onPrimary = Color.White,
    secondaryContainer = Color(0xFFDCE8F5),
    onSecondaryContainer = Color(0xFF1A4C9C),
    background = Color(0xFFF1F2F6),
    onBackground = Color(0xFF1D1D1F),
    surface = Color.White,
    onSurface = Color(0xFF1D1D1F),
    onSurfaceVariant = Color(0xFF6A6A70),
    surfaceVariant = Color(0xFFE9EBF0),
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color.White, // the refresh circle; its own default is pale purple
    outline = Color(0xFF8A8D94),
    outlineVariant = Color(0xFFDDDFE4),
    error = Color(0xFFC62828),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF7DB4EA),
    onPrimary = Color(0xFF06203D),
    secondaryContainer = Color(0xFF1F3F63),
    onSecondaryContainer = Color(0xFFD5E7FA),
    background = Color.Black,
    onBackground = Color(0xFFF5F5F7),
    surface = Color(0xFF1C1C1E),
    onSurface = Color(0xFFF5F5F7),
    onSurfaceVariant = Color(0xFFA1A1A8),
    surfaceVariant = Color(0xFF2C2C2E),
    surfaceContainer = Color(0xFF1C1C1E),
    surfaceContainerHigh = Color(0xFF2C2C2E),
    outline = Color(0xFF7C7C82),
    outlineVariant = Color(0xFF38383A),
    error = Color(0xFFFF8A80),
)

@Composable
fun TalliTheme(content: @Composable () -> Unit) =
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)

/** The icon's hills, standing at the foot of a screen. */
@Composable
fun BoxScope.Hills() = Image(
    painterResource(Res.drawable.hills),
    contentDescription = null,
    contentScale = ContentScale.Crop,
    alignment = Alignment.BottomCenter,
    modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(280.dp),
)

/** The icon's sky: dawn in light, night in dark. Text on it is white. */
@Composable
fun Sky(content: @Composable BoxScope.() -> Unit) {
    WhiteClock()
    val sky = if (isSystemInDarkTheme()) {
        listOf(Color(0xFF050E22), Color(0xFF0F2C5E), Color(0xFF1F4A8C))
    } else {
        listOf(Color(0xFF1A4C9C), Color(0xFF2F74C8), Color(0xFF8FC4F2))
    }
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(sky))) {
        Hills()
        content()
    }
}

/** One scrolling column, 20 at the sides and never wider than a page is comfortable to read. */
@Composable
fun Page(content: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
    Column(
        Modifier.verticalScroll(rememberScrollState()).widthIn(max = 680.dp).fillMaxWidth()
            .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        content = content,
    )
}

@Composable
fun Card(content: @Composable ColumnScope.() -> Unit) = Column(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(MaterialTheme.colorScheme.surface),
    content = content,
)

@Composable
fun Line(inset: Int = 20) = HorizontalDivider(Modifier.padding(start = inset.dp), color = MaterialTheme.colorScheme.outlineVariant)

@Composable
fun Heading(text: String) = Text(
    text,
    style = MaterialTheme.typography.titleSmall,
    color = MaterialTheme.colorScheme.onSurfaceVariant,
    modifier = Modifier.padding(start = 20.dp, top = 8.dp),
)

/** A label on the left and its value on the right, read out as one. */
@Composable
fun Fact(label: String, value: String, detail: String? = null) = Row(
    Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.padding(horizontal = 20.dp, vertical = 12.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Text(label, style = MaterialTheme.typography.bodyLarge)
        if (detail != null) Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    Text(value, style = MaterialTheme.typography.bodyLarge)
}

/** A row you can press. */
@Composable
fun RowButton(icon: ImageVector, title: String, trailing: String? = null, tint: Color = MaterialTheme.colorScheme.primary, onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(24.dp))
    Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
    if (trailing != null) {
        Text(trailing, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
    } else {
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
    }
}

/** A quiet button inside a card. Blue, because it does something. */
@Composable
fun SmallButton(title: String, onClick: () -> Unit) =
    OutlinedButton(onClick, colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.primary)) { Text(title) }
