package com.shootonce.procamera

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

// Mirror ProSettings and ProVideoSpec in src/core/capture/pro.ts. Field names must match.

class ProSettingsRecord : Record {
  @Field val exposureMode: String = "auto"
  @Field val iso: Int = 100
  @Field val exposureNs: Double = 0.0
  @Field val aeCompensationSteps: Int = 0
  @Field val aeLocked: Boolean = false
  @Field val focusMode: String = "auto"
  @Field val focusDiopters: Double = 0.0
  @Field val awbMode: String = "auto"
  @Field val awbLocked: Boolean = false
  @Field val zoomRatio: Double = 1.0
  @Field val torch: Boolean = false
  @Field val stabilization: Boolean = false
  @Field val fpsMin: Int = 30
  @Field val fpsMax: Int = 30
}

/** Mirrors Viewport in src/core/capture/monitor.ts (source and dest rects, flattened). */
class ProViewportRecord : Record {
  @Field val sx: Double = 0.0
  @Field val sy: Double = 0.0
  @Field val sw: Double = 1.0
  @Field val sh: Double = 1.0
  @Field val dx: Double = 0.0
  @Field val dy: Double = 0.0
  @Field val dw: Double = 1.0
  @Field val dh: Double = 1.0
}

class ProVideoSpecRecord : Record {
  @Field val width: Int = 1920
  @Field val height: Int = 1080
  @Field val fps: Int = 30
  @Field val codec: String = "h264"
  @Field val videoBitrate: Int = 20_000_000
  @Field val audio: Boolean = true
  @Field val audioBitrate: Int = 384_000
  @Field val audioSampleRate: Int = 48_000
}
