package com.shootonce.videoengine

import android.content.Context
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Bridge only: validates the shape of calls and decides nothing. Every size,
 * codec, bitrate, crop and cut arrives resolved from src/core
 * (see src/core/engine/contract.ts).
 */
class VideoEngineModule : Module() {
  private var thermalMonitor: ThermalMonitor? = null
  private var exporter: VideoExporter? = null
  private val main = Handler(Looper.getMainLooper())

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** Created lazily on the main thread, where Transformer must live. */
  private fun exporterOnMain(): VideoExporter =
    exporter ?: VideoExporter(context.applicationContext).also { exporter = it }

  override fun definition() = ModuleDefinition {
    Name("VideoEngine")

    Events(EVENT_EXPORT_PROGRESS, EVENT_THERMAL_STATE)

    AsyncFunction("probe") { uri: String ->
      MediaProber(context).probe(uri)
    }

    AsyncFunction("getEncoderCapabilities") {
      EncoderCapabilitiesReader.read()
    }

    AsyncFunction("exportVariant") { job: ExportJobRecord, promise: Promise ->
      main.post {
        try {
          exporterOnMain().start(
            job,
            onProgress = { progress ->
              sendEvent(EVENT_EXPORT_PROGRESS, mapOf("jobId" to job.jobId, "progress" to progress))
            },
            onDone = { result -> promise.resolve(result) },
            onError = { error -> promise.reject(error) },
          )
        } catch (e: Exception) {
          promise.reject(ExportFailedException(e.message ?: "could not start", e))
        }
      }
      Unit
    }

    AsyncFunction("cancel") { jobId: String ->
      main.post { exporter?.cancel(jobId) }
      Unit
    }

    AsyncFunction("extractFrame") { uri: String, timeMs: Double, maxSize: Int, outputUri: String ->
      FrameTools(context).extract(uri, timeMs, maxSize, outputUri)
    }

    AsyncFunction("measureFrames") { uri: String, timesMs: List<Double>, size: Int ->
      FrameTools(context).measure(uri, timesMs, size)
    }

    AsyncFunction("analyzeAudio") { uri: String, windowMs: Int ->
      AudioAnalyzer(context).analyze(uri, windowMs)
    }

    AsyncFunction("startExportService") { title: String, text: String ->
      try {
        ExportService.startOrUpdate(context, title, text)
      } catch (e: Exception) {
        // Android 12+ refuses to start it from the background; exports still run in the foreground.
        throw ServiceFailedException(e)
      }
    }

    AsyncFunction("stopExportService") {
      ExportService.stop(context)
    }

    Function("getThermalState") {
      ThermalMonitor.currentState(context)
    }

    OnStartObserving(EVENT_THERMAL_STATE) {
      val monitor = ThermalMonitor(context) { state ->
        sendEvent(EVENT_THERMAL_STATE, mapOf("state" to state))
      }
      monitor.start()
      thermalMonitor = monitor
    }

    OnStopObserving(EVENT_THERMAL_STATE) {
      thermalMonitor?.stop()
      thermalMonitor = null
    }

    OnDestroy {
      thermalMonitor?.stop()
      thermalMonitor = null
      main.post {
        exporter?.cancelAll()
        exporter = null
      }
    }
  }

  companion object {
    const val EVENT_EXPORT_PROGRESS = "onExportProgress"
    const val EVENT_THERMAL_STATE = "onThermalStateChange"
  }
}
