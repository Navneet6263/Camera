package com.shootonce.videoengine

import android.content.Context
import android.os.Build
import android.os.PowerManager

/**
 * Maps Android PowerManager thermal status to the shared ThermalState values:
 * nominal | fair | serious | critical | unknown.
 */
class ThermalMonitor(
  private val context: Context,
  private val onChange: (String) -> Unit,
) {
  private var listener: Any? = null

  // Thermal APIs exist from Android 10 (API 29); older devices report "unknown".
  fun start() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || listener != null) return
    val power = context.getSystemService(PowerManager::class.java) ?: return
    val l = PowerManager.OnThermalStatusChangedListener { status -> onChange(map(status)) }
    power.addThermalStatusListener(context.mainExecutor, l)
    listener = l
  }

  fun stop() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val l = listener as? PowerManager.OnThermalStatusChangedListener ?: return
    context.getSystemService(PowerManager::class.java)?.removeThermalStatusListener(l)
    listener = null
  }

  companion object {
    fun currentState(context: Context): String {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "unknown"
      val power = context.getSystemService(PowerManager::class.java) ?: return "unknown"
      return map(power.currentThermalStatus)
    }

    fun map(status: Int): String = when (status) {
      PowerManager.THERMAL_STATUS_NONE -> "nominal"
      PowerManager.THERMAL_STATUS_LIGHT,
      PowerManager.THERMAL_STATUS_MODERATE -> "fair"
      PowerManager.THERMAL_STATUS_SEVERE -> "serious"
      PowerManager.THERMAL_STATUS_CRITICAL,
      PowerManager.THERMAL_STATUS_EMERGENCY,
      PowerManager.THERMAL_STATUS_SHUTDOWN -> "critical"
      else -> "unknown"
    }
  }
}
