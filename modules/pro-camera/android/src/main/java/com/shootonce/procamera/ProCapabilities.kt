package com.shootonce.procamera

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraMetadata
import android.media.MediaRecorder
import android.os.Build

/** Reads what each camera can do. Reports facts only; the app decides what to use. */
object ProCapabilities {
  val AWB_NAMES = mapOf(
    CameraMetadata.CONTROL_AWB_MODE_AUTO to "auto",
    CameraMetadata.CONTROL_AWB_MODE_INCANDESCENT to "incandescent",
    CameraMetadata.CONTROL_AWB_MODE_FLUORESCENT to "fluorescent",
    CameraMetadata.CONTROL_AWB_MODE_WARM_FLUORESCENT to "warm-fluorescent",
    CameraMetadata.CONTROL_AWB_MODE_DAYLIGHT to "daylight",
    CameraMetadata.CONTROL_AWB_MODE_CLOUDY_DAYLIGHT to "cloudy-daylight",
    CameraMetadata.CONTROL_AWB_MODE_TWILIGHT to "twilight",
    CameraMetadata.CONTROL_AWB_MODE_SHADE to "shade",
  )

  fun list(context: Context): List<Map<String, Any?>> {
    val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    return manager.cameraIdList.mapNotNull { id ->
      try {
        describe(id, manager.getCameraCharacteristics(id))
      } catch (e: Exception) {
        null
      }
    }
  }

  private fun range(min: Number, max: Number) = mapOf("min" to min.toDouble(), "max" to max.toDouble())

  private fun describe(id: String, c: CameraCharacteristics): Map<String, Any?> {
    val facing = when (c.get(CameraCharacteristics.LENS_FACING)) {
      CameraMetadata.LENS_FACING_BACK -> "back"
      CameraMetadata.LENS_FACING_FRONT -> "front"
      else -> "external"
    }
    val level = when (c.get(CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL)) {
      CameraMetadata.INFO_SUPPORTED_HARDWARE_LEVEL_LEGACY -> "legacy"
      CameraMetadata.INFO_SUPPORTED_HARDWARE_LEVEL_FULL -> "full"
      CameraMetadata.INFO_SUPPORTED_HARDWARE_LEVEL_3 -> "level3"
      CameraMetadata.INFO_SUPPORTED_HARDWARE_LEVEL_EXTERNAL -> "external"
      else -> "limited"
    }
    val caps = c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES) ?: IntArray(0)
    val iso = c.get(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE)
    val exposure = c.get(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE)
    val physical = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)
    val compRange = c.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_RANGE)
    val compStep = c.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_STEP)
    val map = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
    val zoom = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      c.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE)
    } else {
      null
    }
    val stabModes = c.get(CameraCharacteristics.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES) ?: IntArray(0)

    return mapOf(
      "id" to id,
      "facing" to facing,
      "hardwareLevel" to level,
      "manualSensor" to (
        caps.contains(CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_MANUAL_SENSOR) &&
          iso != null && exposure != null
        ),
      "isoRange" to range(iso?.lower ?: 0, iso?.upper ?: 0),
      "exposureNsRange" to range(exposure?.lower ?: 0L, exposure?.upper ?: 0L),
      "minFocusDiopters" to (c.get(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE) ?: 0f).toDouble(),
      "focalLengthsMm" to (c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.map { it.toDouble() } ?: emptyList()),
      "sensorWidthMm" to (physical?.width ?: 0f).toDouble(),
      "sensorHeightMm" to (physical?.height ?: 0f).toDouble(),
      "awbModes" to (c.get(CameraCharacteristics.CONTROL_AWB_AVAILABLE_MODES)?.toList()?.mapNotNull { AWB_NAMES[it] } ?: emptyList()),
      "aeCompensation" to mapOf(
        "min" to (compRange?.lower ?: 0),
        "max" to (compRange?.upper ?: 0),
        "step" to (compStep?.toDouble() ?: 0.0),
      ),
      "fpsRanges" to (c.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES)?.map { range(it.lower, it.upper) } ?: emptyList()),
      "videoSizes" to (map?.getOutputSizes(MediaRecorder::class.java)?.map { mapOf("width" to it.width, "height" to it.height) } ?: emptyList()),
      "zoomRatio" to range(zoom?.lower ?: 1f, zoom?.upper ?: 1f),
      "videoStabilization" to stabModes.contains(CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_ON),
      "torch" to (c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true),
      "sensorOrientation" to (c.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 0),
    )
  }
}
