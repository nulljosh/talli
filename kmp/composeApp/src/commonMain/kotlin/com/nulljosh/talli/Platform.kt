package com.nulljosh.talli

import androidx.compose.runtime.Composable

/** What each system does its own way. */
class Platform(
    val store: SessionStore,
    val today: () -> Day,
    val version: String,
    val server: String = "https://talli.jaybulb.com",
)

/** Android's back button and gesture. Nothing on a computer. */
@Composable
expect fun SystemBack(enabled: Boolean, onBack: () -> Unit)

/** The phone's clock and battery in white, for as long as the sky is behind them. */
@Composable
expect fun WhiteClock()
