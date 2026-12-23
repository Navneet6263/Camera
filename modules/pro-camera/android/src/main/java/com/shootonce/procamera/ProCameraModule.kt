package com.shootonce.procamera

import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RecordingFailedException(cause: Throwable?) :
  CodedException("ERR_RECORDING_FAILED", cause?.message ?: "Recording could not start", cause)

/**
 * Camera2 "Pro" camera for Android: manual ISO, shutter, focus and white balance,
 * which the main camera library does not offer on Android.
 */
class ProCameraModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ProCamera")

    AsyncFunction("getCameras") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      ProCapabilities.list(context)
    }

    View(ProCameraView::class) {
      Events("onReady", "onCameraError", "onStats")

      Prop("cameraId") { view: ProCameraView, id: String? -> view.setCameraId(id) }
      Prop("active") { view: ProCameraView, value: Boolean -> view.setActive(value) }
      Prop("videoSpec") { view: ProCameraView, value: ProVideoSpecRecord -> view.setVideoSpec(value) }
      Prop("settings") { view: ProCameraView, value: ProSettingsRecord -> view.setSettings(value) }
      Prop("viewports") { view: ProCameraView, value: List<ProViewportRecord> -> view.setViewports(value) }

      OnViewDidUpdateProps { view: ProCameraView -> view.commit() }

      AsyncFunction("startRecording") { view: ProCameraView, path: String, rotationDegrees: Int, promise: Promise ->
        view.startRecording(path, rotationDegrees) { error ->
          if (error == null) promise.resolve(null) else promise.reject(RecordingFailedException(error))
        }
      }.runOnQueue(Queues.MAIN)

      /** Resolves with the file path, or null when nothing usable was recorded. */
      AsyncFunction("stopRecording") { view: ProCameraView, promise: Promise ->
        view.stopRecording { path -> promise.resolve(path) }
      }.runOnQueue(Queues.MAIN)
    }
  }
}
